FROM node:22-alpine AS base
WORKDIR /app
RUN npm install -g turbo

FROM base AS builder
COPY package.json turbo.json ./
COPY apps/admin-service/package.json ./apps/admin-service/
COPY packages/*/package.json ./packages/
RUN npm install --workspace=@citygo/admin-service
COPY . .
RUN npx turbo run build --filter=@citygo/admin-service

FROM node:22-alpine AS runner
WORKDIR /app
COPY --from=builder /app/apps/admin-service/dist ./dist
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages ./packages
EXPOSE 3007
CMD ["node", "dist/index.js"]
