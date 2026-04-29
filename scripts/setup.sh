#!/bin/bash
# CityGO — First-time setup script

set -e

echo "═══════════════════════════════════════"
echo "  CityGO Setup"
echo "═══════════════════════════════════════"

# 1. Copy env
if [ ! -f .env ]; then
  cp .env.example .env
  echo "✓ Created .env from example"
else
  echo "✓ .env already exists"
fi

# 2. Install dependencies
echo "⟳ Installing dependencies..."
npm install
echo "✓ Dependencies installed"

# 3. Start infrastructure
echo "⟳ Starting Docker services (postgres, redis, kafka)..."
docker compose up -d postgres redis zookeeper kafka
sleep 8

# 4. Run DB migrations
echo "⟳ Running database migrations..."
cd packages/database
npx prisma generate
npx prisma migrate dev --name init
cd ../..
echo "✓ Database ready"

echo ""
echo "═══════════════════════════════════════"
echo "  Setup complete!"
echo ""
echo "  Start all services:  npm run dev"
echo "  DB Studio:           npm run db:studio"
echo "  Kafka UI:            http://localhost:8080"
echo "═══════════════════════════════════════"
