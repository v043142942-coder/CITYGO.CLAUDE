FROM node:22-alpine AS base
WORKDIR /app
RUN npm install -g turbo

FROM base AS builder
COPY package.json turbo.json ./
COPY apps/user-service/package.json ./apps/user-service/
COPY packages/*/package.json ./packages/
RUN npm install --workspace=@citygo/user-service
COPY . .
RUN npx prisma generate --schema=packages/database/prisma/schema.prisma
RUN npx turbo run build --filter=@citygo/user-service

FROM node:22-alpine AS runner
WORKDIR /app
COPY --from=builder /app/apps/user-service/dist ./dist
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages ./packages
EXPOSE 3002
CMD ["node", "dist/index.js"]
