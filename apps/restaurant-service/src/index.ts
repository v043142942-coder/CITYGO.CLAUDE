import Fastify from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import { serviceConfig } from '@citygo/config';
import { AppError } from '@citygo/utils';
import { restaurantRoutes } from './routes/restaurant.routes.js';
import { ZodError } from 'zod';

const app = Fastify({ logger: true, trustProxy: true });

await app.register(helmet);
await app.register(cors, { origin: true });
await app.register(restaurantRoutes, { prefix: '/api/v1' });

app.get('/health', async () => ({ status: 'ok', service: 'restaurant-service' }));

app.setErrorHandler((error, _req, reply) => {
  if (error instanceof ZodError) return reply.code(422).send({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Invalid input', details: error.errors } });
  if (error instanceof AppError) return reply.code(error.statusCode).send({ success: false, error: { code: error.code, message: error.message } });
  app.log.error(error);
  return reply.code(500).send({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Internal server error' } });
});

await app.listen({ port: serviceConfig.restaurantPort, host: '0.0.0.0' });
console.log(`Restaurant Service running on port ${serviceConfig.restaurantPort}`);
