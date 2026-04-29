// Standard API response wrappers

export interface ApiResponse<T> {
  success: true;
  data: T;
  meta?: {
    page?: number;
    limit?: number;
    total?: number;
    hasMore?: boolean;
  };
}

export interface ApiError {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export type ApiResult<T> = ApiResponse<T> | ApiError;

// Common pagination
export interface PaginationQuery {
  page?: number;
  limit?: number;
}

// Auth
export interface LoginRequest {
  phoneOrEmail: string;
  password: string;
}

export interface RegisterRequest {
  phone: string;
  email: string;
  password: string;
  firstName: string;
  lastName: string;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

export interface AuthResponse {
  tokens: AuthTokens;
  user: {
    id: string;
    email: string;
    phone: string;
    firstName: string;
    lastName: string;
    role: string;
    avatarUrl?: string;
  };
}

// Orders
export interface CreateOrderRequest {
  restaurantId: string;
  items: Array<{
    menuItemId: string;
    quantity: number;
    modifiers?: Array<{ groupId: string; optionId: string }> | undefined;
    notes?: string | undefined;
  }>;
  deliveryAddressId?: string | undefined;
  paymentMethodId?: string | undefined;
  promoCode?: string | undefined;
  tipAmount?: number | undefined;
  specialInstructions?: string | undefined;
  orderType?: 'DELIVERY' | 'PICKUP' | undefined;
  scheduledFor?: string | undefined;
}

export interface OrderTrackingResponse {
  orderId: string;
  orderNumber: string;
  status: string;
  courier?: {
    id: string;
    name: string;
    phone: string;
    avatarUrl?: string;
    vehicleType: string;
    rating: number;
    location?: { lat: number; lng: number };
    heading?: number;
  };
  restaurant: {
    name: string;
    address: string;
    location: { lat: number; lng: number };
  };
  deliveryAddress: {
    street: string;
    city: string;
    location: { lat: number; lng: number };
  };
  timeline: Array<{
    status: string;
    label: string;
    timestamp?: Date;
    completed: boolean;
  }>;
  etaMinutes?: number;
  polyline?: string;
}

// Restaurants
export interface RestaurantListQuery extends PaginationQuery {
  lat: number;
  lng: number;
  radius?: number;
  category?: string;
  search?: string;
  sort?: 'relevance' | 'distance' | 'rating' | 'delivery_time';
  dietary?: string[];
  maxDeliveryFee?: number;
  minRating?: number;
  openNow?: boolean;
  freeDelivery?: boolean;
}

// WebSocket events
export interface WsOrderUpdate {
  event: 'order:status_updated';
  orderId: string;
  status: string;
  timestamp: Date;
}

export interface WsCourierLocation {
  event: 'courier:location';
  lat: number;
  lng: number;
  heading?: number;
  etaMinutes?: number;
}

export type WsEvent = WsOrderUpdate | WsCourierLocation;
