import Fastify from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import { serviceConfig } from '@citygo/config';
import { AppError } from '@citygo/utils';
import { authRoutes } from './routes/auth.routes.js';
import { ZodError } from 'zod';

const app = Fastify({ logger: true, trustProxy: true });

await app.register(helmet);
await app.register(cors, {
  origin: process.env['ALLOWED_ORIGINS']?.split(',') ?? ['http://localhost:3000'],
  credentials: true,
});
await app.register(rateLimit, {
  max: 100,
  timeWindow: '1 minute',
  keyGenerator: (req) => req.ip,
});

// Routes
await app.register(authRoutes, { prefix: '/api/v1/auth' });

// Health check
app.get('/health', async () => ({ status: 'ok', service: 'auth-service' }));

// Error handler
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
      error: { code: error.code, message: error.message, details: error.details },
    });
  }

  if (error instanceof Error && error.message === 'TOO_MANY_OTP_REQUESTS') {
    return reply.code(429).send({
      success: false,
      error: { code: 'RATE_LIMITED', message: 'Too many OTP requests. Try again later.' },
    });
  }

  app.log.error(error);
  return reply.code(500).send({
    success: false,
    error: { code: 'INTERNAL_ERROR', message: 'Internal server error' },
  });
});

const port = serviceConfig.authPort;
await app.listen({ port, host: '0.0.0.0' });
console.log(`Auth Service running on port ${port}`);
