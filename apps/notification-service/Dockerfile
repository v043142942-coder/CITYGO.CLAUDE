FROM node:22-alpine AS base
WORKDIR /app
RUN npm install -g turbo

FROM base AS builder
COPY package.json turbo.json ./
COPY apps/notification-service/package.json ./apps/notification-service/
COPY packages/*/package.json ./packages/
RUN npm install --workspace=@citygo/notification-service
COPY . .
RUN npx prisma generate --schema=packages/database/prisma/schema.prisma
RUN npx turbo run build --filter=@citygo/notification-service

FROM node:22-alpine AS runner
WORKDIR /app
COPY --from=builder /app/apps/notification-service/dist ./dist
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages ./packages
CMD ["node", "dist/index.js"]
