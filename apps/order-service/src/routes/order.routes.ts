import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { OrderStatus } from '@citygo/types';
import * as orderService from '../services/order.service.js';
import { UnauthorizedError } from '@citygo/utils';

const createOrderSchema = z.object({
  restaurantId: z.string().min(1),
  items: z.array(z.object({
    menuItemId: z.string().min(1),
    quantity: z.number().int().min(1).max(20),
    modifiers: z.array(z.object({
      groupId: z.string().min(1),
      optionId: z.string().min(1),
    })).optional().default([]),
    notes: z.string().max(200).optional(),
  })).min(1),
  deliveryAddressId: z.string().min(1).optional(),
  paymentMethodId: z.string().optional(),
  promoCode: z.string().optional(),
  tipAmount: z.number().min(0).optional().default(0),
  specialInstructions: z.string().max(500).optional(),
  orderType: z.enum(['DELIVERY', 'PICKUP']).optional().default('DELIVERY'),
  scheduledFor: z.string().datetime().optional(),
});

const confirmPaymentSchema = z.object({
  paymentIntentId: z.string(),
});

const cancelSchema = z.object({
  reason: z.string().min(1).max(500),
});

const updateStatusSchema = z.object({
  status: z.nativeEnum(OrderStatus),
  reason: z.string().optional(),
});

export async function orderRoutes(app: FastifyInstance): Promise<void> {
  // Middleware: extract user from JWT header (set by API Gateway)
  app.addHook('preHandler', async (req) => {
    const userId = req.headers['x-user-id'] as string;
    const userRole = req.headers['x-user-role'] as string;
    if (!userId || !userRole) throw new UnauthorizedError();
    (req as any).userId = userId;
    (req as any).userRole = userRole;
    (req as any).restaurantId = req.headers['x-restaurant-id'] as string;
  });

  // POST /orders — create new order
  app.post('/', async (req, reply) => {
    const body = createOrderSchema.parse(req.body);
    const result = await orderService.createOrder((req as any).userId, body);
    reply.code(201).send({ success: true, data: result });
  });

  // POST /orders/:id/confirm-payment
  app.post('/:id/confirm-payment', async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = confirmPaymentSchema.parse(req.body);
    await orderService.confirmPayment(id, (req as any).userId, body.paymentIntentId);
    reply.send({ success: true, data: { message: 'Order confirmed' } });
  });

  // GET /orders/:id/tracking
  app.get('/:id/tracking', async (req, reply) => {
    const { id } = req.params as { id: string };
    const result = await orderService.getOrderTracking(id, (req as any).userId);
    reply.send({ success: true, data: result });
  });

  // GET /orders/:id
  app.get('/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const result = await orderService.getOrderTracking(id, (req as any).userId);
    reply.send({ success: true, data: result });
  });

  // POST /orders/:id/cancel
  app.post('/:id/cancel', async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = cancelSchema.parse(req.body);
    const role = (req as any).userRole as string;
    const cancelledBy = role === 'ADMIN' ? 'admin' :
                        role === 'BUSINESS_OWNER' ? 'restaurant' : 'customer';
    await orderService.cancelOrder(id, cancelledBy as 'customer' | 'restaurant' | 'admin', body.reason, (req as any).userId);
    reply.send({ success: true, data: { message: 'Order cancelled' } });
  });

  // PUT /orders/:id/status — for restaurant dashboard
  app.put('/:id/status', async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = updateStatusSchema.parse(req.body);
    const role = (req as any).userRole as string;
    if (!['BUSINESS_OWNER', 'ADMIN'].includes(role)) {
      throw new UnauthorizedError('Only restaurant owners can update order status');
    }
    await orderService.updateOrderStatus(id, body.status, role.toLowerCase(), body.reason, (req as any).userId);
    reply.send({ success: true, data: { message: 'Status updated' } });
  });
}
