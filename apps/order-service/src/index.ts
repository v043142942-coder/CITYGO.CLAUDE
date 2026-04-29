import Fastify from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import { serviceConfig } from '@citygo/config';
import { AppError, InvalidTransitionError } from '@citygo/utils';
import { orderRoutes } from './routes/order.routes.js';
import { webhookRoutes } from './routes/webhook.routes.js';
import { disconnectProducer } from './services/kafka.service.js';
import { ZodError } from 'zod';

const app = Fastify({ logger: true, trustProxy: true });

await app.register(helmet);
await app.register(cors, { origin: true });

// Webhook must be registered before the JSON body parser (uses raw Buffer)
await app.register(webhookRoutes, { prefix: '/api/v1/webhooks' });
await app.register(orderRoutes, { prefix: '/api/v1/orders' });

app.get('/health', async () => ({ status: 'ok', service: 'order-service' }));

app.setErrorHandler((error, _req, reply) => {
  if (error instanceof ZodError) {
    return reply.code(422).send({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Invalid input', details: error.errors } });
  }
  if (error instanceof AppError) {
    return reply.code(error.statusCode).send({ success: false, error: { code: error.code, message: error.message } });
  }
  app.log.error(error);
  return reply.code(500).send({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Internal server error' } });
});

process.on('SIGTERM', async () => {
  await disconnectProducer();
  await app.close();
});

await app.listen({ port: serviceConfig.orderPort, host: '0.0.0.0' });
console.log(`Order Service running on port ${serviceConfig.orderPort}`);
