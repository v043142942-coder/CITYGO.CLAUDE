function required(key: string): string {
  const val = process.env[key];
  if (!val) throw new Error(`Missing required env var: ${key}`);
  return val;
}

function optional(key: string, fallback: string): string {
  return process.env[key] ?? fallback;
}

function optionalNum(key: string, fallback: number): number {
  const val = process.env[key];
  return val ? parseInt(val, 10) : fallback;
}

export const env = {
  NODE_ENV: optional('NODE_ENV', 'development'),
  isDev: optional('NODE_ENV', 'development') === 'development',
  isProd: optional('NODE_ENV', 'development') === 'production',
} as const;

export const dbConfig = {
  url: optional('DATABASE_URL', 'postgresql://citygo:citygo@localhost:5432/citygo'),
} as const;

export const redisConfig = {
  url: optional('REDIS_URL', 'redis://localhost:6379'),
  prefix: optional('REDIS_PREFIX', 'citygo:'),
} as const;

export const jwtConfig = {
  accessSecret: optional('JWT_ACCESS_SECRET', 'dev-access-secret-change-in-prod'),
  refreshSecret: optional('JWT_REFRESH_SECRET', 'dev-refresh-secret-change-in-prod'),
  accessExpiresIn: optional('JWT_ACCESS_EXPIRES', '15m'),
  refreshExpiresIn: optional('JWT_REFRESH_EXPIRES', '30d'),
} as const;

export const twilioConfig = {
  accountSid: optional('TWILIO_ACCOUNT_SID', ''),
  authToken: optional('TWILIO_AUTH_TOKEN', ''),
  fromNumber: optional('TWILIO_FROM_NUMBER', ''),
} as const;

export const stripeConfig = {
  secretKey: optional('STRIPE_SECRET_KEY', ''),
  webhookSecret: optional('STRIPE_WEBHOOK_SECRET', ''),
  publishableKey: optional('STRIPE_PUBLISHABLE_KEY', ''),
} as const;

export const fcmConfig = {
  projectId: optional('FCM_PROJECT_ID', ''),
  privateKey: optional('FCM_PRIVATE_KEY', ''),
  clientEmail: optional('FCM_CLIENT_EMAIL', ''),
} as const;

export const googleMapsConfig = {
  apiKey: optional('GOOGLE_MAPS_API_KEY', ''),
} as const;

export const supabaseConfig = {
  url: optional('SUPABASE_URL', ''),
  anonKey: optional('SUPABASE_ANON_KEY', ''),
} as const;

export const kafkaConfig = {
  brokers: optional('KAFKA_BROKERS', 'localhost:9092').split(','),
  groupIdPrefix: optional('KAFKA_GROUP_ID_PREFIX', 'citygo'),
} as const;

export const serviceConfig = {
  authPort: optionalNum('AUTH_SERVICE_PORT', 3001),
  userPort: optionalNum('USER_SERVICE_PORT', 3002),
  restaurantPort: optionalNum('RESTAURANT_SERVICE_PORT', 3003),
  orderPort: optionalNum('ORDER_SERVICE_PORT', 3004),
  courierPort: optionalNum('COURIER_SERVICE_PORT', 3005),
  notificationPort: optionalNum('NOTIFICATION_SERVICE_PORT', 3006),
  adminPort: optionalNum('ADMIN_SERVICE_PORT', 3007),
  gatewayPort: optionalNum('GATEWAY_PORT', 3000),
} as const;

export const pricingConfig = {
  serviceFeeRate: 0.05,        // 5%
  maxServiceFee: 10,           // ₪10 max
  deliveryFeePerKm: 2.5,       // ₪2.5 per km above base
  baseDeliveryFee: 5,          // ₪5 base
  maxDeliveryFee: 20,          // ₪20 max
  surgeThresholds: [
    { ratio: 1.5, multiplier: 1.2 },
    { ratio: 2.0, multiplier: 1.5 },
    { ratio: 3.0, multiplier: 2.0 },
  ],
} as const;

export const dispatchConfig = {
  initialRadiusKm: 8,
  expandedRadiusKm: 12,
  offerTimeoutMs: 25_000,
  maxAttempts: 3,
  maxCandidates: 20,
  retryDelayMs: 30_000,
} as const;
