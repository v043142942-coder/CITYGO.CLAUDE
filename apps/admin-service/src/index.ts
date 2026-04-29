import Fastify from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import { serviceConfig } from '@citygo/config';
import { AppError } from '@citygo/utils';
import { adminRoutes } from './routes/admin.routes.js';
import { ZodError } from 'zod';

const app = Fastify({ logger: true, trustProxy: true });

await app.register(helmet);
await app.register(cors, {
  origin: process.env['ALLOWED_ORIGINS']?.split(',') ?? ['http://localhost:3000'],
  credentials: true,
});
await app.register(rateLimit, {
  max: 200,
  timeWindow: '1 minute',
  keyGenerator: (req) => req.ip,
});

await app.register(adminRoutes, { prefix: '/api/v1/admin' });

app.get('/health', async () => ({ status: 'ok', service: 'admin-service' }));

app.setErrorHandler((error, _req, reply) => {
  if (error instanceof ZodError) {
    return reply.code(422).send({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: 'Invalid input', details: error.errors },
    });
  }

  if (error instanceof AppError) {
    return reply.code(error.statusCode).send({
      success: false,
      error: { code: error.code, message: error.message },
    });
  }

  app.log.error(error);
  return reply.code(500).send({
    success: false,
    error: { code: 'INTERNAL_ERROR', message: 'Internal server error' },
  });
});

const port = serviceConfig.adminPort;
await app.listen({ port, host: '0.0.0.0' });
console.log(`Admin Service running on port ${port}`);
