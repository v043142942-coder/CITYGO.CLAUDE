# CityGO — מערכת ניהול משלוחים ושליחים

## הרצה מהירה

```bash
# 1. העתק קובץ env
cp .env.example .env

# 2. הפעל תשתית (Docker)
docker compose up -d postgres redis zookeeper kafka

# 3. התקן dependencies
npm install

# 4. הרץ migrations + seed
cd packages/database
npx prisma generate
npx prisma migrate dev --name init
npx tsx src/seed.ts
cd ../..

# 5. הרץ את כל השירותים
npm run dev
```

## Gateway

- **API Gateway**: http://localhost:3000
- **WebSocket Tracking**: ws://localhost:3000/ws/track/:orderId?token=JWT
- **Kafka UI**: http://localhost:8080
- **Prisma Studio**: `npm run db:studio`

## Services

| Service | Port | תיאור |
|---------|------|-------|
| api-gateway | 3000 | Proxy + WebSocket |
| auth-service | 3001 | אימות משתמשים |
| user-service | 3002 | פרופיל וכתובות |
| restaurant-service | 3003 | מסעדות ותפריטים |
| order-service | 3004 | הזמנות ותשלומים |
| courier-service | 3005 | שליחים ו-dispatch |
| notification-service | 3006 | התראות (Kafka consumer) |

## משתמשי test

| תפקיד | Email | סיסמה |
|-------|-------|-------|
| לקוח | customer@test.com | Password123! |
| בעל עסק | owner@test.com | Password123! |
| שליח | courier@test.com | Password123! |
| מנהל | admin@citygo.co.il | Password123! |

## API דוגמאות

```bash
# התחברות
curl -X POST http://localhost:3000/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"phoneOrEmail":"customer@test.com","password":"Password123!"}'

# רשימת מסעדות ליד תל אביב
curl "http://localhost:3000/api/v1/restaurants?lat=32.0765&lng=34.7745"

# יצירת הזמנה
curl -X POST http://localhost:3000/api/v1/orders \
  -H "Authorization: Bearer TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "restaurantId": "...",
    "items": [{"menuItemId": "...", "quantity": 1}],
    "deliveryAddressId": "addr-customer-1",
    "orderType": "DELIVERY"
  }'
```
