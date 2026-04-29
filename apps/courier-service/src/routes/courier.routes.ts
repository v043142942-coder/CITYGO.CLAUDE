import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma } from '@citygo/database';
import { UnauthorizedError, NotFoundError, ForbiddenError } from '@citygo/utils';
import {
  updateCourierLocation,
  publishLocationUpdate,
} from '../services/location.service.js';
import { respondToOffer } from '../services/dispatch.service.js';

const locationSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  heading: z.number().min(0).max(360).optional(),
  speed: z.number().min(0).optional(),
  accuracy: z.number().min(0).optional(),
});

const statusSchema = z.object({
  status: z.enum(['ONLINE', 'OFFLINE', 'ON_BREAK']),
});

const offerResponseSchema = z.object({
  orderId: z.string().uuid(),
  accepted: z.boolean(),
});

const deliveryUpdateSchema = z.object({
  photoProof: z.string().optional(),
  signatureImage: z.string().optional(),
  notes: z.string().optional(),
});

export async function courierRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', async (req) => {
    const userId = req.headers['x-user-id'] as string;
    const userRole = req.headers['x-user-role'] as string;
    if (!userId || userRole !== 'COURIER') throw new UnauthorizedError('Courier access required');
    (req as any).userId = userId;

    const courier = await prisma.courier.findUnique({ where: { userId } });
    if (!courier) throw new NotFoundError('Courier profile');
    if (!courier.isApproved) throw new ForbiddenError('Courier account pending approval');
    (req as any).courierId = courier.id;
    (req as any).courier = courier;
  });

  // PUT /courier/location — update GPS (called every 5s)
  app.put('/location', async (req, reply) => {
    const body = locationSchema.parse(req.body);
    const courierId = (req as any).courierId as string;

    await updateCourierLocation(courierId, body.lat, body.lng, body.heading, body.speed, body.accuracy);

    // If courier has active order, publish to tracking channel
    const activeOrder = await prisma.order.findFirst({
      where: { courierId, status: { in: ['PICKED_UP', 'IN_TRANSIT'] } },
    });
    if (activeOrder) {
      await publishLocationUpdate(activeOrder.id, courierId, body.lat, body.lng, body.heading);
    }

    reply.send({ success: true, data: { updated: true } });
  });

  // PUT /courier/status
  app.put('/status', async (req, reply) => {
    const body = statusSchema.parse(req.body);
    const courierId = (req as any).courierId as string;

    const { removeCourierFromGeo } = await import('../services/location.service.js');

    await prisma.courier.update({ where: { id: courierId }, data: { status: body.status } });

    if (body.status === 'OFFLINE') {
      await removeCourierFromGeo(courierId);
    }

    reply.send({ success: true, data: { status: body.status } });
  });

  // POST /courier/shift/start
  app.post('/shift/start', async (req, reply) => {
    const courierId = (req as any).courierId as string;
    const shift = await prisma.courierShift.create({
      data: { courierId, startedAt: new Date() },
    });
    await prisma.courier.update({ where: { id: courierId }, data: { status: 'ONLINE' } });
    reply.code(201).send({ success: true, data: shift });
  });

  // POST /courier/shift/end
  app.post('/shift/end', async (req, reply) => {
    const courierId = (req as any).courierId as string;
    const shift = await prisma.courierShift.findFirst({
      where: { courierId, status: 'ACTIVE' },
    });
    if (shift) {
      await prisma.courierShift.update({
        where: { id: shift.id },
        data: { endedAt: new Date(), status: 'COMPLETED' },
      });
    }
    await prisma.courier.update({ where: { id: courierId }, data: { status: 'OFFLINE' } });
    const { removeCourierFromGeo } = await import('../services/location.service.js');
    await removeCourierFromGeo(courierId);
    reply.send({ success: true, data: { message: 'Shift ended' } });
  });

  // GET /courier/orders/active
  app.get('/orders/active', async (req, reply) => {
    const courierId = (req as any).courierId as string;
    const orders = await prisma.order.findMany({
      where: {
        courierId,
        status: { in: ['READY_FOR_PICKUP', 'PICKED_UP', 'IN_TRANSIT'] },
      },
      include: { restaurant: true, deliveryAddress: true, items: true },
    });
    reply.send({ success: true, data: orders });
  });

  // POST /courier/offers/respond
  app.post('/offers/respond', async (req, reply) => {
    const body = offerResponseSchema.parse(req.body);
    const courierId = (req as any).courierId as string;
    await respondToOffer(courierId, body.orderId, body.accepted);
    reply.send({ success: true, data: { message: body.accepted ? 'Offer accepted' : 'Offer declined' } });
  });

  // POST /courier/orders/:id/arrived-restaurant
  app.post('/orders/:id/arrived-restaurant', async (req, reply) => {
    const { id } = req.params as { id: string };
    const courierId = (req as any).courierId as string;
    await validateCourierOrder(id, courierId);
    reply.send({ success: true, data: { message: 'Arrival at restaurant confirmed' } });
  });

  // POST /courier/orders/:id/picked-up
  app.post('/orders/:id/picked-up', async (req, reply) => {
    const { id } = req.params as { id: string };
    const courierId = (req as any).courierId as string;
    await validateCourierOrder(id, courierId);
    await updateCourierOrderStatus(id, 'PICKED_UP');
    reply.send({ success: true, data: { message: 'Pickup confirmed' } });
  });

  // POST /courier/orders/:id/delivered
  app.post('/orders/:id/delivered', async (req, reply) => {
    const { id } = req.params as { id: string };
    const courierId = (req as any).courierId as string;
    const body = deliveryUpdateSchema.parse(req.body);

    await validateCourierOrder(id, courierId);
    await updateCourierOrderStatus(id, 'DELIVERED');

    // Mark courier as available again
    await prisma.courier.update({
      where: { id: courierId },
      data: {
        status: 'ONLINE',
        totalDeliveries: { increment: 1 },
      },
    });

    reply.send({ success: true, data: { message: 'Delivery confirmed' } });
  });

  // GET /courier/earnings
  app.get('/earnings', async (req, reply) => {
    const courierId = (req as any).courierId as string;
    const earnings = await prisma.courierEarning.findMany({
      where: { courierId },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    const total = earnings.reduce((sum: number, e: { totalAmount: number }) => sum + e.totalAmount, 0);
    reply.send({ success: true, data: { earnings, total } });
  });
}

async function validateCourierOrder(orderId: string, courierId: string): Promise<void> {
  const order = await prisma.order.findFirst({ where: { id: orderId, courierId } });
  if (!order) throw new ForbiddenError('Order not assigned to this courier');
}

async function updateCourierOrderStatus(orderId: string, status: 'PICKED_UP' | 'DELIVERED'): Promise<void> {
  const { Kafka } = await import('kafkajs');
  await prisma.order.update({
    where: { id: orderId },
    data: {
      status,
      ...(status === 'PICKED_UP' ? { pickedUpAt: new Date() } : { deliveredAt: new Date() }),
    },
  });
}
