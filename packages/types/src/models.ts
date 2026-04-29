import type {
  UserRole,
  UserStatus,
  OrderStatus,
  OrderType,
  RestaurantStatus,
  CourierStatus,
  VehicleType,
  PaymentMethod,
  PaymentStatus,
  PromoType,
  ModifierType,
} from './enums.js';

export interface Coordinates {
  lat: number;
  lng: number;
}

// ─── Users ───────────────────────────────────────────────────────────────────

export interface User {
  id: string;
  email: string;
  phone: string;
  phoneVerified: boolean;
  emailVerified: boolean;
  firstName: string;
  lastName: string;
  avatarUrl?: string;
  role: UserRole;
  status: UserStatus;
  locale: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface Address {
  id: string;
  userId: string;
  label?: string;
  street: string;
  city: string;
  zipCode?: string;
  floor?: string;
  apartment?: string;
  entryCode?: string;
  deliveryNotes?: string;
  location: Coordinates;
  isDefault: boolean;
  createdAt: Date;
}

// ─── Restaurants ─────────────────────────────────────────────────────────────

export interface Restaurant {
  id: string;
  ownerId: string;
  name: string;
  slug: string;
  description?: string;
  cuisineTypes: string[];
  logoUrl?: string;
  coverImageUrl?: string;
  location: Coordinates;
  address: { street: string; city: string; zip?: string };
  phone?: string;
  status: RestaurantStatus;
  isAcceptingOrders: boolean;
  prepTimeMin: number;
  maxActiveOrders: number;
  deliveryRadiusKm: number;
  minOrderAmount: number;
  deliveryFee: number;
  freeDeliveryAbove?: number;
  rating: number;
  ratingCount: number;
  commissionRate: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface OperatingHours {
  id: string;
  restaurantId: string;
  dayOfWeek: number; // 0=Sun, 6=Sat
  openTime: string; // "09:00"
  closeTime: string; // "23:00"
  isClosed: boolean;
}

export interface MenuCategory {
  id: string;
  restaurantId: string;
  name: string;
  description?: string;
  imageUrl?: string;
  sortOrder: number;
  isAvailable: boolean;
  availableFrom?: string;
  availableUntil?: string;
}

export interface MenuItem {
  id: string;
  categoryId: string;
  restaurantId: string;
  name: string;
  description?: string;
  imageUrl?: string;
  basePrice: number;
  isAvailable: boolean;
  availableStock?: number;
  calories?: number;
  allergens: string[];
  dietaryTags: string[];
  sortOrder: number;
  modifierGroups?: ModifierGroup[];
}

export interface ModifierGroup {
  id: string;
  menuItemId: string;
  name: string;
  type: ModifierType;
  isRequired: boolean;
  minSelections: number;
  maxSelections: number;
  sortOrder: number;
  options: ModifierOption[];
}

export interface ModifierOption {
  id: string;
  groupId: string;
  name: string;
  priceDelta: number;
  isAvailable: boolean;
  sortOrder: number;
}

// ─── Orders ──────────────────────────────────────────────────────────────────

export interface Order {
  id: string;
  orderNumber: string;
  customerId: string;
  restaurantId: string;
  courierId?: string;
  deliveryAddressId: string;
  deliveryLocation: Coordinates;
  deliveryNotes?: string;
  status: OrderStatus;
  orderType: OrderType;
  placedAt: Date;
  confirmedAt?: Date;
  preparingAt?: Date;
  readyAt?: Date;
  pickedUpAt?: Date;
  deliveredAt?: Date;
  cancelledAt?: Date;
  estimatedPrepTime?: number;
  estimatedDeliveryTime?: number;
  estimatedDeliveryAt?: Date;
  subtotal: number;
  deliveryFee: number;
  serviceFee: number;
  discountAmount: number;
  tipAmount: number;
  totalAmount: number;
  promoCodeId?: string;
  paymentMethod: PaymentMethod;
  specialInstructions?: string;
  cancellationReason?: string;
  cancelledBy?: 'customer' | 'restaurant' | 'system' | 'admin';
  items: OrderItem[];
  createdAt: Date;
  updatedAt: Date;
}

export interface OrderItem {
  id: string;
  orderId: string;
  menuItemId: string;
  menuItemName: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  specialNotes?: string;
  modifiers: Array<{
    groupName: string;
    optionName: string;
    priceDelta: number;
  }>;
}

export interface OrderStatusLog {
  id: string;
  orderId: string;
  fromStatus?: OrderStatus;
  toStatus: OrderStatus;
  changedByRole?: string;
  reason?: string;
  createdAt: Date;
}

// ─── Couriers ────────────────────────────────────────────────────────────────

export interface Courier {
  id: string;
  userId: string;
  vehicleType: VehicleType;
  vehiclePlate?: string;
  vehicleModel?: string;
  status: CourierStatus;
  isApproved: boolean;
  rating: number;
  ratingCount: number;
  totalDeliveries: number;
  totalEarnings: number;
  acceptanceRate: number;
  completionRate: number;
  idVerified: boolean;
  licenseVerified: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface CourierLocation {
  courierId: string;
  location: Coordinates;
  heading?: number;
  speed?: number;
  accuracy?: number;
  recordedAt: Date;
}

// ─── Payments ────────────────────────────────────────────────────────────────

export interface Payment {
  id: string;
  orderId: string;
  customerId: string;
  amount: number;
  currency: string;
  method: PaymentMethod;
  status: PaymentStatus;
  provider: string;
  providerPaymentId?: string;
  cardLast4?: string;
  cardBrand?: string;
  authorizedAt?: Date;
  capturedAt?: Date;
  createdAt: Date;
}

// ─── Promotions ──────────────────────────────────────────────────────────────

export interface PromoCode {
  id: string;
  code: string;
  description?: string;
  type: PromoType;
  discountValue?: number;
  maxDiscountAmount?: number;
  minOrderAmount: number;
  applicableTo: string;
  restaurantIds: string[];
  maxUsesTotal?: number;
  maxUsesPerUser: number;
  currentUses: number;
  validFrom: Date;
  validUntil: Date;
  isActive: boolean;
}

// ─── Pricing ─────────────────────────────────────────────────────────────────

export interface PriceBreakdown {
  subtotal: number;
  deliveryFee: number;
  serviceFee: number;
  discountAmount: number;
  tipAmount: number;
  total: number;
  surgeMultiplier?: number;
}
