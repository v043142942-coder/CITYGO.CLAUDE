import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { CourierStatus, OrderStatus, RestaurantStatus, UserStatus } from '@citygo/types';
import {
  getDashboardStats,
  getRevenueAnalytics,
  listUsers,
  updateUserStatus,
  listRestaurants,
  updateRestaurantStatus,
  listCouriers,
  approveCourier,
  updateCourierStatus,
  listOrders,
  forceUpdateOrderStatus,
  listPromoCodes,
  createPromoCode,
  deactivatePromoCode,
} from '../services/admin.service.js';

const paginationSchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export async function adminRoutes(app: FastifyInstance) {
  // Admin-only guard
  app.addHook('preHandler', async (req, reply) => {
    const role = req.headers['x-user-role'];
    if (role !== 'ADMIN') {
      return reply.code(403).send({ success: false, error: { code: 'FORBIDDEN', message: 'Admin access required' } });
    }
  });

  // ─── Dashboard ──────────────────────────────────────────────────────────────

  app.get('/dashboard', async (_req, reply) => {
    const stats = await getDashboardStats();
    return reply.send({ success: true, data: stats });
  });

  app.get('/analytics/revenue', async (req, reply) => {
    const { days } = z.object({ days: z.coerce.number().int().min(1).max(365).default(30) }).parse(req.query);
    const data = await getRevenueAnalytics(days);
    return reply.send({ success: true, data });
  });

  // ─── Users ──────────────────────────────────────────────────────────────────

  app.get('/users', async (req, reply) => {
    const raw = paginationSchema
      .extend({
        role: z.string().optional(),
        status: z.string().optional(),
        search: z.string().optional(),
      })
      .parse(req.query);

    const result = await listUsers({
      page: raw.page,
      limit: raw.limit,
      ...(raw.role !== undefined && { role: raw.role }),
      ...(raw.status !== undefined && { status: raw.status }),
      ...(raw.search !== undefined && { search: raw.search }),
    });
    return reply.send({ success: true, ...result });
  });

  app.patch('/users/:id/status', async (req, reply) => {
    const { id } = req.params as { id: string };
    const { status } = z.object({ status: z.nativeEnum(UserStatus) }).parse(req.body);

    const user = await updateUserStatus(id, status);
    return reply.send({ success: true, data: user });
  });

  // ─── Restaurants ────────────────────────────────────────────────────────────

  app.get('/restaurants', async (req, reply) => {
    const raw = paginationSchema
      .extend({
        status: z.string().optional(),
        search: z.string().optional(),
      })
      .parse(req.query);

    const result = await listRestaurants({
      page: raw.page,
      limit: raw.limit,
      ...(raw.status !== undefined && { status: raw.status }),
      ...(raw.search !== undefined && { search: raw.search }),
    });
    return reply.send({ success: true, ...result });
  });

  app.patch('/restaurants/:id/status', async (req, reply) => {
    const { id } = req.params as { id: string };
    const { status } = z.object({ status: z.nativeEnum(RestaurantStatus) }).parse(req.body);

    const restaurant = await updateRestaurantStatus(id, status);
    return reply.send({ success: true, data: restaurant });
  });

  // ─── Couriers ───────────────────────────────────────────────────────────────

  app.get('/couriers', async (req, reply) => {
    const raw = paginationSchema
      .extend({
        status: z.string().optional(),
        isApproved: z
          .string()
          .optional()
          .transform((v) => (v === undefined ? undefined : v === 'true')),
      })
      .parse(req.query);

    const result = await listCouriers({
      page: raw.page,
      limit: raw.limit,
      ...(raw.status !== undefined && { status: raw.status }),
      ...(raw.isApproved !== undefined && { isApproved: raw.isApproved }),
    });
    return reply.send({ success: true, ...result });
  });

  app.post('/couriers/:id/approve', async (req, reply) => {
    const { id } = req.params as { id: string };
    const courier = await approveCourier(id);
    return reply.send({ success: true, data: courier });
  });

  app.patch('/couriers/:id/status', async (req, reply) => {
    const { id } = req.params as { id: string };
    const { status } = z.object({ status: z.nativeEnum(CourierStatus) }).parse(req.body);

    const courier = await updateCourierStatus(id, status);
    return reply.send({ success: true, data: courier });
  });

  // ─── Orders ─────────────────────────────────────────────────────────────────

  app.get('/orders', async (req, reply) => {
    const raw = paginationSchema
      .extend({
        status: z.string().optional(),
        restaurantId: z.string().optional(),
        courierId: z.string().optional(),
        from: z.string().optional(),
        to: z.string().optional(),
      })
      .parse(req.query);

    const result = await listOrders({
      page: raw.page,
      limit: raw.limit,
      ...(raw.status !== undefined && { status: raw.status }),
      ...(raw.restaurantId !== undefined && { restaurantId: raw.restaurantId }),
      ...(raw.courierId !== undefined && { courierId: raw.courierId }),
      ...(raw.from !== undefined && { from: raw.from }),
      ...(raw.to !== undefined && { to: raw.to }),
    });
    return reply.send({ success: true, ...result });
  });

  app.patch('/orders/:id/status', async (req, reply) => {
    const { id } = req.params as { id: string };
    const adminId = req.headers['x-user-id'] as string;
    const { status } = z.object({ status: z.nativeEnum(OrderStatus) }).parse(req.body);

    const order = await forceUpdateOrderStatus(id, status, adminId);
    return reply.send({ success: true, data: order });
  });

  // ─── Promo Codes ────────────────────────────────────────────────────────────

  app.get('/promo-codes', async (req, reply) => {
    const raw = paginationSchema
      .extend({
        active: z
          .string()
          .optional()
          .transform((v) => (v === undefined ? undefined : v === 'true')),
      })
      .parse(req.query);

    const result = await listPromoCodes({
      page: raw.page,
      limit: raw.limit,
      ...(raw.active !== undefined && { active: raw.active }),
    });
    return reply.send({ success: true, ...result });
  });

  app.post('/promo-codes', async (req, reply) => {
    const adminId = req.headers['x-user-id'] as string;

    const body = z
      .object({
        code: z.string().min(3).max(20),
        description: z.string().min(1),
        type: z.enum(['PERCENTAGE_DISCOUNT', 'FIXED_DISCOUNT', 'FREE_DELIVERY']),
        discountValue: z.number().positive(),
        minOrderAmount: z.number().positive().optional(),
        maxDiscountAmount: z.number().positive().optional(),
        maxUsesTotal: z.number().int().positive().optional(),
        maxUsesPerUser: z.number().int().positive().optional(),
        validFrom: z.string().datetime(),
        validUntil: z.string().datetime(),
        applicableTo: z.enum(['ALL', 'NEW_USERS', 'SPECIFIC_RESTAURANT']).optional(),
      })
      .parse(req.body);

    const promo = await createPromoCode({
      code: body.code,
      description: body.description,
      type: body.type,
      discountValue: body.discountValue,
      validFrom: body.validFrom,
      validUntil: body.validUntil,
      adminId,
      ...(body.minOrderAmount !== undefined && { minOrderAmount: body.minOrderAmount }),
      ...(body.maxDiscountAmount !== undefined && { maxDiscountAmount: body.maxDiscountAmount }),
      ...(body.maxUsesTotal !== undefined && { maxUsesTotal: body.maxUsesTotal }),
      ...(body.maxUsesPerUser !== undefined && { maxUsesPerUser: body.maxUsesPerUser }),
      ...(body.applicableTo !== undefined && { applicableTo: body.applicableTo }),
    });
    return reply.code(201).send({ success: true, data: promo });
  });

  app.delete('/promo-codes/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    await deactivatePromoCode(id);
    return reply.send({ success: true });
  });
}
