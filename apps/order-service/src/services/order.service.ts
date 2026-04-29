import { type PrismaClient } from '@prisma/client';
import { prisma } from '@citygo/database';
import { OrderStatus } from '@citygo/types';
import type { CreateOrderRequest } from '@citygo/types';
import {
  isValidTransition,
  canCustomerCancel,
  generateOrderNumber,
  calculateDeliveryFee,
  calculateServiceFee,
  NotFoundError,
  ForbiddenError,
  InvalidTransitionError,
  AppError,
} from '@citygo/utils';
import { publishOrderEvent } from './kafka.service.js';
import { createPaymentIntent, capturePayment } from './payment.service.js';

type Tx = Omit<PrismaClient, '$connect' | '$disconnect' | '$on' | '$transaction' | '$use' | '$extends'>;

export async function createOrder(
  customerId: string,
  input: CreateOrderRequest
): Promise<{ orderId: string; orderNumber: string; clientSecret?: string; priceBreakdown: object; estimatedDeliveryAt: Date }> {
  const restaurant = await prisma.restaurant.findUnique({ where: { id: input.restaurantId } });
  if (!restaurant) throw new NotFoundError('Restaurant', input.restaurantId);
  if (!restaurant.isAcceptingOrders) {
    throw new AppError('RESTAURANT_NOT_ACCEPTING', 'Restaurant is not accepting orders', 422);
  }

  const address = input.deliveryAddressId
    ? await prisma.address.findFirst({ where: { id: input.deliveryAddressId, userId: customerId } })
    : null;

  if (!address && input.orderType !== 'PICKUP') {
    throw new NotFoundError('Address', input.deliveryAddressId ?? 'unknown');
  }

  // Build order items & calculate subtotal
  let subtotal = 0;
  const itemsData: Array<{
    menuItemId: string;
    menuItemName: string;
    quantity: number;
    unitPrice: number;
    totalPrice: number;
    specialNotes?: string;
    modifiers: object[];
  }> = [];

  for (const item of input.items) {
    const menuItem = await prisma.menuItem.findFirst({
      where: { id: item.menuItemId, restaurantId: input.restaurantId, isAvailable: true },
      include: { modifierGroups: { include: { options: true } } },
    });
    if (!menuItem) {
      throw new AppError('ITEM_UNAVAILABLE', `Menu item ${item.menuItemId} is not available`, 422);
    }

    let unitPrice = menuItem.basePrice;
    const modifiers: Array<{ groupName: string; optionName: string; priceDelta: number }> = [];

    for (const sel of item.modifiers ?? []) {
      const group = menuItem.modifierGroups.find((g: { id: string }) => g.id === sel.groupId);
      const option = group?.options.find((o: { id: string; isAvailable: boolean }) => o.id === sel.optionId && o.isAvailable);
      if (group && option) {
        unitPrice += option.priceDelta;
        modifiers.push({ groupName: group.name, optionName: option.name, priceDelta: option.priceDelta });
      }
    }

    const totalPrice = unitPrice * item.quantity;
    subtotal += totalPrice;
    const entry: (typeof itemsData)[number] = {
      menuItemId: item.menuItemId,
      menuItemName: menuItem.name,
      quantity: item.quantity,
      unitPrice,
      totalPrice,
      modifiers,
    };
    if (item.notes !== undefined) entry.specialNotes = item.notes;
    itemsData.push(entry);
  }

  if (subtotal < restaurant.minOrderAmount) {
    throw new AppError('BELOW_MINIMUM_ORDER', `Minimum order amount is ₪${restaurant.minOrderAmount}`, 422);
  }

  const deliveryFee =
    input.orderType === 'PICKUP'
      ? 0
      : calculateDeliveryFee({
          restaurantLat: restaurant.lat,
          restaurantLng: restaurant.lng,
          customerLat: address?.lat ?? restaurant.lat,
          customerLng: address?.lng ?? restaurant.lng,
          restaurantBaseDeliveryFee: restaurant.deliveryFee,
          restaurantFreeDeliveryAbove: restaurant.freeDeliveryAbove,
          subtotal,
        });

  const serviceFee = calculateServiceFee(subtotal);

  // Promo code validation
  let discountAmount = 0;
  let promoCodeId: string | undefined;
  if (input.promoCode) {
    const promo = await prisma.promoCode.findUnique({
      where: { code: input.promoCode.toUpperCase(), isActive: true },
      include: { usages: { where: { userId: customerId } } },
    });

    if (promo && promo.validFrom <= new Date() && promo.validUntil >= new Date()) {
      const userUsages = promo.usages.length;
      const totalUsages = promo.currentUses;

      if (
        userUsages < promo.maxUsesPerUser &&
        (promo.maxUsesTotal == null || totalUsages < promo.maxUsesTotal) &&
        subtotal >= promo.minOrderAmount
      ) {
        if (promo.type === 'PERCENTAGE_DISCOUNT' && promo.discountValue) {
          discountAmount = (subtotal * promo.discountValue) / 100;
          if (promo.maxDiscountAmount) discountAmount = Math.min(discountAmount, promo.maxDiscountAmount);
        } else if (promo.type === 'FIXED_DISCOUNT' && promo.discountValue) {
          discountAmount = Math.min(promo.discountValue, subtotal);
        } else if (promo.type === 'FREE_DELIVERY') {
          discountAmount = deliveryFee;
        }
        promoCodeId = promo.id;
      }
    }
  }

  const tipAmount = input.tipAmount ?? 0;
  const totalAmount = subtotal + deliveryFee + serviceFee - discountAmount + tipAmount;

  const orderNumber = generateOrderNumber();
  const estimatedDeliveryAt = new Date(Date.now() + (restaurant.prepTimeMin + 25) * 60 * 1000);

  let clientSecret: string | undefined;
  let stripePaymentIntentId: string | undefined;

  if (input.paymentMethodId && input.orderType !== 'PICKUP') {
    const pi = await createPaymentIntent(totalAmount, customerId, orderNumber);
    clientSecret = pi.clientSecret;
    stripePaymentIntentId = pi.paymentIntentId;
  }

  const order = await prisma.$transaction(async (tx: Tx) => {
    const o = await tx.order.create({
      data: {
        orderNumber,
        customerId,
        restaurantId: input.restaurantId,
        deliveryAddressId: address?.id,
        deliveryLat: address?.lat ?? restaurant.lat,
        deliveryLng: address?.lng ?? restaurant.lng,
        deliveryNotes: input.specialInstructions,
        orderType: input.orderType === 'PICKUP' ? 'PICKUP' : 'DELIVERY',
        paymentMethod: input.paymentMethodId ? 'CARD' : 'CASH',
        subtotal,
        deliveryFee,
        serviceFee,
        discountAmount,
        tipAmount,
        totalAmount,
        promoCodeId,
        estimatedPrepTime: restaurant.prepTimeMin,
        estimatedDeliveryTime: 25,
        estimatedDeliveryAt,
        specialInstructions: input.specialInstructions,
        items: { create: itemsData },
        statusLog: {
          create: { toStatus: OrderStatus.PENDING, changedByRole: 'customer' },
        },
      },
    });

    await tx.payment.create({
      data: {
        orderId: o.id,
        customerId,
        amount: totalAmount,
        currency: 'ILS',
        method: input.paymentMethodId ? 'CARD' : 'CASH',
        status: 'PENDING',
        provider: input.paymentMethodId ? 'stripe' : 'cash',
        providerPaymentId: stripePaymentIntentId,
      },
    });

    if (promoCodeId) {
      await tx.promoCode.update({
        where: { id: promoCodeId },
        data: { currentUses: { increment: 1 } },
      });
      await tx.promoUsage.create({
        data: { promoId: promoCodeId, userId: customerId, orderId: o.id, discountApplied: discountAmount },
      });
    }

    return o;
  });

  await publishOrderEvent('order.created', {
    orderId: order.id,
    orderNumber,
    customerId,
    restaurantId: input.restaurantId,
    toStatus: OrderStatus.PENDING,
    totalAmount,
  });

  const result: { orderId: string; orderNumber: string; clientSecret?: string; priceBreakdown: object; estimatedDeliveryAt: Date } = {
    orderId: order.id,
    orderNumber,
    priceBreakdown: { subtotal, deliveryFee, serviceFee, discountAmount, tipAmount, total: totalAmount },
    estimatedDeliveryAt,
  };
  if (clientSecret !== undefined) result.clientSecret = clientSecret;
  return result;
}

export async function confirmPayment(
  orderId: string,
  customerId: string,
  paymentIntentId: string
): Promise<void> {
  const order = await prisma.order.findFirst({ where: { id: orderId, customerId }, include: { payment: true } });
  if (!order) throw new NotFoundError('Order', orderId);
  if (order.status !== OrderStatus.PENDING) throw new AppError('ORDER_ALREADY_PROCESSED', 'Order already processed', 422);

  // Step 1: mark payment as authorized (PENDING → PAYMENT_AUTHORIZED)
  await updateOrderStatus(orderId, OrderStatus.PAYMENT_AUTHORIZED, 'system', 'Payment authorized by client');

  // Step 2: capture the funds
  await capturePayment(paymentIntentId);

  // Step 3: update payment record to CAPTURED
  if (order.payment) {
    await prisma.payment.update({
      where: { id: order.payment.id },
      data: { status: 'CAPTURED', capturedAt: new Date() },
    });
  }

  // Step 4: confirm order (PAYMENT_AUTHORIZED → CONFIRMED)
  await updateOrderStatus(orderId, OrderStatus.CONFIRMED, 'system', 'Payment captured — order confirmed');
}

// Called by Stripe webhook: handles payment_intent.succeeded without client confirmation
export async function handlePaymentSuccess(paymentIntentId: string): Promise<void> {
  const payment = await prisma.payment.findFirst({
    where: { providerPaymentId: paymentIntentId },
    include: { order: true },
  });
  if (!payment || !payment.order) return;

  const { order } = payment;
  if (order.status !== OrderStatus.PENDING && order.status !== OrderStatus.PAYMENT_AUTHORIZED) return;

  if (order.status === OrderStatus.PENDING) {
    await updateOrderStatus(order.id, OrderStatus.PAYMENT_AUTHORIZED, 'system', 'Payment authorized via webhook');
  }

  await prisma.payment.update({
    where: { id: payment.id },
    data: { status: 'CAPTURED', capturedAt: new Date() },
  });

  await updateOrderStatus(order.id, OrderStatus.CONFIRMED, 'system', 'Payment confirmed via Stripe webhook');
}

// Called by Stripe webhook: handles payment_intent.payment_failed
export async function handlePaymentFailure(paymentIntentId: string, failureReason: string): Promise<void> {
  const payment = await prisma.payment.findFirst({
    where: { providerPaymentId: paymentIntentId },
    include: { order: true },
  });
  if (!payment || !payment.order) return;

  const { order } = payment;
  if (order.status !== OrderStatus.PENDING && order.status !== OrderStatus.PAYMENT_AUTHORIZED) return;

  await prisma.payment.update({
    where: { id: payment.id },
    data: { status: 'FAILED', failedAt: new Date(), providerResponse: { reason: failureReason } },
  });

  await updateOrderStatus(order.id, OrderStatus.PAYMENT_FAILED, 'system', `Payment failed: ${failureReason}`);
}

export async function updateOrderStatus(
  orderId: string,
  newStatus: OrderStatus,
  changedByRole: string,
  reason?: string,
  changedById?: string
): Promise<void> {
  const order = await prisma.order.findUnique({ where: { id: orderId } });
  if (!order) throw new NotFoundError('Order', orderId);

  if (!isValidTransition(order.status as OrderStatus, newStatus)) {
    throw new InvalidTransitionError(order.status, newStatus);
  }

  const timestampFields: Partial<Record<OrderStatus, string>> = {
    [OrderStatus.CONFIRMED]: 'confirmedAt',
    [OrderStatus.PREPARING]: 'preparingAt',
    [OrderStatus.READY_FOR_PICKUP]: 'readyAt',
    [OrderStatus.PICKED_UP]: 'pickedUpAt',
    [OrderStatus.DELIVERED]: 'deliveredAt',
    [OrderStatus.CANCELLED]: 'cancelledAt',
  };

  const field = timestampFields[newStatus];
  const extraData: Record<string, unknown> = field ? { [field]: new Date() } : {};

  await prisma.$transaction([
    prisma.order.update({ where: { id: orderId }, data: { status: newStatus, ...extraData } }),
    prisma.orderStatusLog.create({
      data: {
        orderId,
        fromStatus: order.status as OrderStatus,
        toStatus: newStatus,
        changedById,
        changedByRole,
        reason,
      },
    }),
  ]);

  await publishOrderEvent('order.status_changed', {
    orderId,
    orderNumber: order.orderNumber,
    customerId: order.customerId,
    restaurantId: order.restaurantId,
    courierId: order.courierId,
    fromStatus: order.status as OrderStatus,
    toStatus: newStatus,
  });
}

export async function cancelOrder(
  orderId: string,
  cancelledBy: 'customer' | 'restaurant' | 'admin' | 'system',
  reason: string,
  requesterId: string
): Promise<void> {
  const order = await prisma.order.findUnique({ where: { id: orderId }, include: { payment: true } });
  if (!order) throw new NotFoundError('Order', orderId);

  if (cancelledBy === 'customer' && !canCustomerCancel(order.status as OrderStatus)) {
    throw new ForbiddenError('Order cannot be cancelled at this stage');
  }

  await prisma.order.update({ where: { id: orderId }, data: { cancellationReason: reason, cancelledBy } });
  await updateOrderStatus(orderId, OrderStatus.CANCELLED, cancelledBy, reason, requesterId);

  if (order.payment?.status === 'CAPTURED' || order.payment?.status === 'AUTHORIZED') {
    await prisma.refund.create({
      data: {
        paymentId: order.payment.id,
        orderId,
        amount: order.totalAmount,
        reason,
        requestedById: requesterId,
      },
    });
  }

  await publishOrderEvent('order.cancelled', {
    orderId,
    orderNumber: order.orderNumber,
    customerId: order.customerId,
    restaurantId: order.restaurantId,
    courierId: order.courierId,
    toStatus: OrderStatus.CANCELLED,
    cancelledBy,
    reason,
  });
}

export async function getOrderTracking(orderId: string, requesterId: string) {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: {
      restaurant: true,
      deliveryAddress: true,
      items: true,
      courier: {
        include: {
          user: true,
          locations: { orderBy: { recordedAt: 'desc' }, take: 1 },
        },
      },
      statusLog: { orderBy: { createdAt: 'asc' } },
    },
  });

  if (!order) throw new NotFoundError('Order', orderId);
  if (order.customerId !== requesterId) throw new ForbiddenError('Access denied');

  const allStatuses: OrderStatus[] = [
    OrderStatus.CONFIRMED,
    OrderStatus.PREPARING,
    OrderStatus.READY_FOR_PICKUP,
    OrderStatus.PICKED_UP,
    OrderStatus.IN_TRANSIT,
    OrderStatus.DELIVERED,
  ];

  const timeline = allStatuses.map((status) => {
    const log = order.statusLog.find((l: { toStatus: string }) => l.toStatus === status);
    return { status, label: getStatusLabel(status), timestamp: log?.createdAt, completed: !!log };
  });

  const latestLocation = order.courier?.locations[0];

  return {
    orderId: order.id,
    orderNumber: order.orderNumber,
    status: order.status,
    courier: order.courier
      ? {
          id: order.courier.id,
          name: `${order.courier.user.firstName} ${order.courier.user.lastName}`,
          phone: order.courier.user.phone,
          avatarUrl: order.courier.user.avatarUrl,
          vehicleType: order.courier.vehicleType,
          rating: order.courier.rating,
          location: latestLocation ? { lat: latestLocation.lat, lng: latestLocation.lng } : null,
          heading: latestLocation?.heading,
        }
      : null,
    restaurant: {
      name: order.restaurant.name,
      address: `${order.restaurant.addressStreet}, ${order.restaurant.addressCity}`,
      location: { lat: order.restaurant.lat, lng: order.restaurant.lng },
    },
    deliveryAddress: order.deliveryAddress
      ? {
          street: order.deliveryAddress.street,
          city: order.deliveryAddress.city,
          location: { lat: order.deliveryAddress.lat, lng: order.deliveryAddress.lng },
        }
      : null,
    timeline,
    etaMinutes: order.estimatedDeliveryAt
      ? Math.max(0, Math.ceil((order.estimatedDeliveryAt.getTime() - Date.now()) / 60000))
      : null,
  };
}

function getStatusLabel(status: OrderStatus): string {
  const labels: Record<OrderStatus, string> = {
    [OrderStatus.PENDING]: 'ממתין',
    [OrderStatus.PAYMENT_AUTHORIZED]: 'תשלום אושר',
    [OrderStatus.CONFIRMED]: 'הזמנה אושרה',
    [OrderStatus.PREPARING]: 'בהכנה',
    [OrderStatus.READY_FOR_PICKUP]: 'מוכן לאיסוף',
    [OrderStatus.PICKED_UP]: 'נאסף',
    [OrderStatus.IN_TRANSIT]: 'בדרך',
    [OrderStatus.DELIVERED]: 'נמסר',
    [OrderStatus.CANCELLED]: 'בוטל',
    [OrderStatus.PAYMENT_FAILED]: 'תשלום נכשל',
    [OrderStatus.DELIVERY_FAILED]: 'מסירה נכשלה',
  };
  return labels[status] ?? status;
}
