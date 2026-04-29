FROM node:22-alpine AS base
WORKDIR /app
RUN npm install -g turbo

FROM base AS builder
COPY package.json turbo.json ./
COPY apps/auth-service/package.json ./apps/auth-service/
COPY packages/*/package.json ./packages/
RUN npm install --workspace=@citygo/auth-service
COPY . .
RUN npx turbo run build --filter=@citygo/auth-service

FROM node:22-alpine AS runner
WORKDIR /app
COPY --from=builder /app/apps/auth-service/dist ./dist
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages ./packages
EXPOSE 3001
CMD ["node", "dist/index.js"]
