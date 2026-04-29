#!/bin/bash
# Start all services in parallel for local development

echo "Starting CityGO services..."
docker compose up -d postgres redis kafka 2>/dev/null

export $(cat .env | xargs) 2>/dev/null

npx turbo run dev --parallel \
  --filter=@citygo/auth-service \
  --filter=@citygo/order-service \
  --filter=@citygo/courier-service \
  --filter=@citygo/notification-service
