import { Kafka } from 'kafkajs';
import { kafkaConfig } from '@citygo/config';
import { prisma } from '@citygo/database';
import { sendPushToUser } from '../services/push.service.js';
import type { OrderStatus } from '@citygo/types';

const kafka = new Kafka({ clientId: 'notification-service', brokers: kafkaConfig.brokers });

interface OrderEvent {
  orderId: string;
  orderNumber: string;
  customerId: string;
  restaurantId: string;
  courierId?: string;
  fromStatus?: OrderStatus;
  toStatus: OrderStatus;
  totalAmount?: number;
  cancelledBy?: string;
  reason?: string;
  timestamp: string;
}

type NotificationTemplate = {
  customer?: { title: string; body: (e: OrderEvent) => string };
  restaurant?: { title: string; body: (e: OrderEvent) => string };
  courier?: { title: string; body: (e: OrderEvent) => string };
};

const NOTIFICATION_TEMPLATES: Partial<Record<OrderStatus, NotificationTemplate>> = {
  CONFIRMED: {
    customer: {
      title: '✅ ההזמנה אושרה!',
      body: (e) => `הזמנה #${e.orderNumber} אושרה. המסעדה מתחילה להכין.`,
    },
    restaurant: {
      title: '🔔 הזמנה חדשה!',
      body: (e) => `הזמנה #${e.orderNumber} נכנסה. אנא אשר ותתחיל להכין.`,
    },
  },
  PREPARING: {
    customer: {
      title: '👨‍🍳 בהכנה!',
      body: (e) => `הזמנה #${e.orderNumber} בהכנה. כבר בדרך אליך!`,
    },
  },
  PICKED_UP: {
    customer: {
      title: '🛵 השליח בדרך!',
      body: (e) => `ההזמנה נאספה ובדרך אליך. עקוב אחר המשלוח בזמן אמת!`,
    },
  },
  DELIVERED: {
    customer: {
      title: '🎉 ההזמנה הגיעה!',
      body: (e) => `הזמנה #${e.orderNumber} נמסרה בהצלחה. בתיאבון! ⭐ דרג את החוויה`,
    },
  },
  CANCELLED: {
    customer: {
      title: '❌ ההזמנה בוטלה',
      body: (e) =>
        e.cancelledBy === 'restaurant'
          ? `לצערנו, המסעדה ביטלה את הזמנה #${e.orderNumber}. ₪${e.totalAmount} יוחזר אליך.`
          : `הזמנה #${e.orderNumber} בוטלה.`,
    },
  },
  PAYMENT_FAILED: {
    customer: {
      title: '⚠️ תשלום נכשל',
      body: () => 'התשלום להזמנה לא הצליח. אנא בדוק את פרטי התשלום שלך.',
    },
  },
};

export async function startOrderConsumer(): Promise<void> {
  const consumer = kafka.consumer({ groupId: `${kafkaConfig.groupIdPrefix}-notifications` });

  await consumer.connect();
  await consumer.subscribe({ topics: ['order.created', 'order.status_changed', 'order.cancelled'], fromBeginning: false });

  console.log('[Notification] Kafka consumer connected, listening for order events...');

  await consumer.run({
    eachMessage: async ({ topic, message }) => {
      if (!message.value) return;

      let event: OrderEvent;
      try {
        event = JSON.parse(message.value.toString());
      } catch {
        console.error('[Notification] Failed to parse message');
        return;
      }

      try {
        await handleOrderEvent(event);
      } catch (error) {
        console.error('[Notification] Error handling event:', error);
      }
    },
  });
}

async function handleOrderEvent(event: OrderEvent): Promise<void> {
  const status = event.toStatus;
  const template = NOTIFICATION_TEMPLATES[status];
  if (!template) return;

  // Save to DB + send push in parallel
  const promises: Promise<void>[] = [];

  if (template.customer) {
    const title = template.customer.title;
    const body = template.customer.body(event);
    promises.push(
      saveAndSendNotification(event.customerId, status, title, body, { orderId: event.orderId })
    );
  }

  if (template.restaurant) {
    const owner = await prisma.restaurant.findUnique({
      where: { id: event.restaurantId },
      select: { ownerId: true },
    });
    if (owner) {
      const title = template.restaurant.title;
      const body = template.restaurant.body(event);
      promises.push(
        saveAndSendNotification(owner.ownerId, status, title, body, { orderId: event.orderId })
      );
    }
  }

  if (template.courier && event.courierId) {
    const courier = await prisma.courier.findUnique({
      where: { id: event.courierId },
      select: { userId: true },
    });
    if (courier) {
      const title = template.courier.title;
      const body = template.courier.body(event);
      promises.push(
        saveAndSendNotification(courier.userId, status, title, body, { orderId: event.orderId })
      );
    }
  }

  await Promise.allSettled(promises);

  // Schedule review request for DELIVERED (5 min delay)
  if (status === 'DELIVERED') {
    setTimeout(async () => {
      await sendPushToUser(event.customerId, {
        title: '⭐ איך היה?',
        body: 'דרג את חוויית ההזמנה שלך — זה עוזר לנו לשפר!',
        data: { orderId: event.orderId, action: 'REVIEW' },
      });
    }, 5 * 60 * 1000);
  }
}

async function saveAndSendNotification(
  userId: string,
  type: string,
  title: string,
  body: string,
  data?: Record<string, string>
): Promise<void> {
  await prisma.notification.create({ data: { userId, type, title, body, data } });
  const pushNotif: { title: string; body: string; data?: Record<string, string> } = { title, body };
  if (data !== undefined) pushNotif.data = data;
  await sendPushToUser(userId, pushNotif);
}
