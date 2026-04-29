import { OrderStatus } from '@citygo/types';

const VALID_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  [OrderStatus.PENDING]: [OrderStatus.PAYMENT_AUTHORIZED, OrderStatus.CANCELLED],
  [OrderStatus.PAYMENT_AUTHORIZED]: [OrderStatus.CONFIRMED, OrderStatus.PAYMENT_FAILED, OrderStatus.CANCELLED],
  [OrderStatus.CONFIRMED]: [OrderStatus.PREPARING, OrderStatus.CANCELLED],
  [OrderStatus.PREPARING]: [OrderStatus.READY_FOR_PICKUP, OrderStatus.CANCELLED],
  [OrderStatus.READY_FOR_PICKUP]: [OrderStatus.PICKED_UP],
  [OrderStatus.PICKED_UP]: [OrderStatus.IN_TRANSIT],
  [OrderStatus.IN_TRANSIT]: [OrderStatus.DELIVERED, OrderStatus.DELIVERY_FAILED],
  [OrderStatus.DELIVERED]: [],
  [OrderStatus.CANCELLED]: [],
  [OrderStatus.PAYMENT_FAILED]: [],
  [OrderStatus.DELIVERY_FAILED]: [OrderStatus.IN_TRANSIT, OrderStatus.CANCELLED],
};

export function isValidTransition(from: OrderStatus, to: OrderStatus): boolean {
  return (VALID_TRANSITIONS[from] ?? []).includes(to);
}

export function isTerminalStatus(status: OrderStatus): boolean {
  return status === OrderStatus.DELIVERED || status === OrderStatus.CANCELLED || status === OrderStatus.PAYMENT_FAILED;
}

export function canCustomerCancel(status: OrderStatus): boolean {
  return status === OrderStatus.PENDING || status === OrderStatus.PAYMENT_AUTHORIZED || status === OrderStatus.CONFIRMED;
}

export function canRestaurantCancel(status: OrderStatus): boolean {
  return status === OrderStatus.CONFIRMED || status === OrderStatus.PREPARING;
}

export function generateOrderNumber(): string {
  const now = new Date();
  const date = now.toISOString().slice(2, 10).replace(/-/g, '');
  const random = Math.floor(Math.random() * 90000) + 10000;
  return `ORD-${date}-${random}`;
}

export function getStatusLabel(status: OrderStatus): string {
  const labels: Record<OrderStatus, string> = {
    [OrderStatus.PENDING]: 'ממתין לאישור',
    [OrderStatus.PAYMENT_AUTHORIZED]: 'תשלום אושר',
    [OrderStatus.CONFIRMED]: 'ההזמנה אושרה',
    [OrderStatus.PREPARING]: 'המסעדה מכינה את ההזמנה',
    [OrderStatus.READY_FOR_PICKUP]: 'מוכן לאיסוף',
    [OrderStatus.PICKED_UP]: 'השליח איסף את ההזמנה',
    [OrderStatus.IN_TRANSIT]: 'ההזמנה בדרך אליך',
    [OrderStatus.DELIVERED]: 'ההזמנה נמסרה',
    [OrderStatus.CANCELLED]: 'ההזמנה בוטלה',
    [OrderStatus.PAYMENT_FAILED]: 'התשלום נכשל',
    [OrderStatus.DELIVERY_FAILED]: 'המסירה נכשלה',
  };
  return labels[status] ?? status;
}
