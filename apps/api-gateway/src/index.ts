import Fastify from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import websocket from '@fastify/websocket';
import httpProxy from '@fastify/http-proxy';
import { createClient } from '@supabase/supabase-js';
import jwt from 'jsonwebtoken';
import { serviceConfig, jwtConfig, supabaseConfig } from '@citygo/config';
import { prisma } from '@citygo/database';

const app = Fastify({ logger: true, trustProxy: true });

const supabase = supabaseConfig.url
  ? createClient(supabaseConfig.url, supabaseConfig.anonKey, {
      realtime: { params: { eventsPerSecond: 10 } },
    })
  : null;

await app.register(helmet);
await app.register(cors, {
  origin: process.env['ALLOWED_ORIGINS']?.split(',') ?? ['http://localhost:5173', 'http://localhost:3000'],
  credentials: true,
});
await app.register(rateLimit, { max: 300, timeWindow: '1 minute', keyGenerator: (req) => req.ip });
await app.register(websocket);

// ─── JWT Auth Middleware ──────────────────────────────────────────────────────

function extractUser(authHeader?: string): { userId: string; role: string; restaurantId?: string } | null {
  if (!authHeader?.startsWith('Bearer ')) return null;
  try {
    const payload = jwt.verify(authHeader.slice(7), jwtConfig.accessSecret) as any;
    return { userId: payload.sub, role: payload.role, restaurantId: payload.restaurantId };
  } catch {
    return null;
  }
}

function injectUserHeaders(req: any, user: { userId: string; role: string; restaurantId?: string }) {
  req.headers['x-user-id'] = user.userId;
  req.headers['x-user-role'] = user.role;
  if (user.restaurantId) req.headers['x-restaurant-id'] = user.restaurantId;
}

const PUBLIC_ROUTES = ['/api/v1/auth/', '/api/v1/restaurants', '/health'];

app.addHook('preHandler', async (req, reply) => {
  const isPublic = PUBLIC_ROUTES.some((r) => req.url.startsWith(r));
  if (isPublic) return;

  const user = extractUser(req.headers['authorization']);
  if (!user) return reply.code(401).send({ success: false, error: { code: 'UNAUTHORIZED', message: 'Authentication required' } });
  injectUserHeaders(req, user);
});

// ─── WebSocket Real-time Tracking ─────────────────────────────────────────────

app.get('/ws/track/:orderId', { websocket: true }, async (socket, req) => {
  const { orderId } = req.params as { orderId: string };
  const token = (req.query as any).token as string;

  let userId: string;
  try {
    const payload = jwt.verify(token, jwtConfig.accessSecret) as any;
    userId = payload.sub;
  } catch {
    socket.send(JSON.stringify({ error: 'Unauthorized' }));
    socket.close();
    return;
  }

  console.log(`[WS] Client ${userId} subscribed to order ${orderId}`);

  // Get order to find the assigned courier
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    select: { courierId: true, customerId: true },
  });

  if (!order) {
    socket.send(JSON.stringify({ error: 'Order not found' }));
    socket.close();
    return;
  }

  if (!order.courierId) {
    socket.send(JSON.stringify({ event: 'status', message: 'Waiting for courier assignment' }));
    socket.close();
    return;
  }

  if (!supabase) {
    socket.send(JSON.stringify({ error: 'Realtime not configured' }));
    socket.close();
    return;
  }

  // Subscribe to Supabase Realtime — listen for new courier_locations rows
  const channel = supabase
    .channel(`order-tracking-${orderId}`)
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'courier_locations',
        filter: `courierId=eq.${order.courierId}`,
      },
      (payload) => {
        if (socket.readyState === socket.OPEN) {
          const loc = payload.new as { lat: number; lng: number; heading?: number };
          socket.send(JSON.stringify({ event: 'courier:location', lat: loc.lat, lng: loc.lng, heading: loc.heading, ts: Date.now() }));
        }
      }
    )
    .subscribe();

  socket.on('close', async () => {
    console.log(`[WS] Client ${userId} disconnected from order ${orderId}`);
    await supabase.removeChannel(channel);
  });

  socket.on('error', async () => {
    await supabase.removeChannel(channel);
  });
});

// ─── Proxy Routes ─────────────────────────────────────────────────────────────

await app.register(httpProxy, { upstream: `http://localhost:${serviceConfig.authPort}`, prefix: '/api/v1/auth', rewritePrefix: '/api/v1/auth' });
await app.register(httpProxy, { upstream: `http://localhost:${serviceConfig.userPort}`, prefix: '/api/v1/customers', rewritePrefix: '/api/v1/customers' });
await app.register(httpProxy, { upstream: `http://localhost:${serviceConfig.restaurantPort}`, prefix: '/api/v1/restaurants', rewritePrefix: '/api/v1' });
await app.register(httpProxy, { upstream: `http://localhost:${serviceConfig.restaurantPort}`, prefix: '/api/v1/business', rewritePrefix: '/api/v1/business' });
await app.register(httpProxy, { upstream: `http://localhost:${serviceConfig.orderPort}`, prefix: '/api/v1/orders', rewritePrefix: '/api/v1/orders' });
await app.register(httpProxy, { upstream: `http://localhost:${serviceConfig.courierPort}`, prefix: '/api/v1/courier', rewritePrefix: '/api/v1/courier' });
await app.register(httpProxy, { upstream: `http://localhost:${serviceConfig.adminPort}`, prefix: '/api/v1/admin', rewritePrefix: '/api/v1/admin' });

app.get('/health', async () => ({
  status: 'ok',
  service: 'api-gateway',
  services: {
    auth: `http://localhost:${serviceConfig.authPort}`,
    user: `http://localhost:${serviceConfig.userPort}`,
    restaurant: `http://localhost:${serviceConfig.restaurantPort}`,
    order: `http://localhost:${serviceConfig.orderPort}`,
    courier: `http://localhost:${serviceConfig.courierPort}`,
    admin: `http://localhost:${serviceConfig.adminPort}`,
  },
}));

await app.listen({ port: serviceConfig.gatewayPort, host: '0.0.0.0' });
console.log(`API Gateway running on port ${serviceConfig.gatewayPort}`);
console.log(`WebSocket tracking: ws://localhost:${serviceConfig.gatewayPort}/ws/track/:orderId`);
