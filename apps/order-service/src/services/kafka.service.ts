import { Kafka, type Producer } from 'kafkajs';
import { kafkaConfig } from '@citygo/config';
import type { OrderStatus } from '@citygo/types';

const kafka = new Kafka({
  clientId: 'order-service',
  brokers: kafkaConfig.brokers,
});

let producer: Producer | null = null;

export async function getProducer(): Promise<Producer> {
  if (!producer) {
    producer = kafka.producer();
    await producer.connect();
  }
  return producer;
}

export async function publishOrderEvent(
  event: 'order.created' | 'order.status_changed' | 'order.cancelled',
  payload: {
    orderId: string;
    orderNumber: string;
    customerId: string;
    restaurantId: string;
    courierId?: string | null;
    fromStatus?: OrderStatus;
    toStatus: OrderStatus;
    totalAmount?: number;
    cancelledBy?: string;
    reason?: string;
  }
): Promise<void> {
  try {
    const p = await getProducer();
    await p.send({
      topic: event,
      messages: [
        {
          key: payload.orderId,
          value: JSON.stringify({ ...payload, timestamp: new Date().toISOString() }),
        },
      ],
    });
  } catch (error) {
    // Non-blocking: log but don't fail the order operation
    console.error('[Kafka] Failed to publish event:', event, error);
  }
}

export async function disconnectProducer(): Promise<void> {
  if (producer) {
    await producer.disconnect();
    producer = null;
  }
}
