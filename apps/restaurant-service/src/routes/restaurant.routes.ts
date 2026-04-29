import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma } from '@citygo/database';
import { UnauthorizedError, NotFoundError, ForbiddenError, haversineKm } from '@citygo/utils';

const restaurantListSchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  radius: z.coerce.number().optional().default(8),
  category: z.string().optional(),
  search: z.string().optional(),
  sort: z.enum(['distance', 'rating', 'delivery_time']).optional().default('distance'),
  openNow: z.coerce.boolean().optional(),
  minRating: z.coerce.number().optional(),
  freeDelivery: z.coerce.boolean().optional(),
  page: z.coerce.number().optional().default(1),
  limit: z.coerce.number().optional().default(20),
});

const menuItemSchema = z.object({
  categoryId: z.string().uuid(),
  name: z.string().min(1).max(255),
  description: z.string().optional(),
  basePrice: z.number().positive(),
  imageUrl: z.string().url().optional(),
  allergens: z.array(z.string()).optional().default([]),
  dietaryTags: z.array(z.string()).optional().default([]),
  calories: z.number().int().positive().optional(),
  sortOrder: z.number().int().optional().default(0),
});

const categorySchema = z.object({
  name: z.string().min(1).max(255),
  description: z.string().optional(),
  sortOrder: z.number().int().optional().default(0),
});

export async function restaurantRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', async (req) => {
    const userId = req.headers['x-user-id'] as string | undefined;
    (req as any).userId = userId;
    (req as any).userRole = req.headers['x-user-role'] as string | undefined;
    (req as any).restaurantId = req.headers['x-restaurant-id'] as string | undefined;
  });

  // ─── Public endpoints ───────────────────────────────────────────────────────

  // GET /restaurants — list with geo filter
  app.get('/', async (req, reply) => {
    const query = restaurantListSchema.parse(req.query);
    const skip = (query.page - 1) * query.limit;

    const restaurants = await prisma.restaurant.findMany({
      where: {
        status: 'ACTIVE',
        ...(query.openNow ? { isAcceptingOrders: true } : {}),
        ...(query.minRating ? { rating: { gte: query.minRating } } : {}),
        ...(query.freeDelivery ? { freeDeliveryAbove: { not: null } } : {}),
        ...(query.category ? { cuisineTypes: { has: query.category } } : {}),
        ...(query.search
          ? { OR: [{ name: { contains: query.search, mode: 'insensitive' } }, { description: { contains: query.search, mode: 'insensitive' } }] }
          : {}),
      },
      select: {
        id: true, name: true, slug: true, logoUrl: true, coverImageUrl: true,
        cuisineTypes: true, rating: true, ratingCount: true,
        deliveryFee: true, prepTimeMin: true, minOrderAmount: true,
        freeDeliveryAbove: true, isAcceptingOrders: true,
        lat: true, lng: true, addressCity: true,
      },
    });

    // Filter by radius & compute distance
    type RestRow = (typeof restaurants)[number];
    type RestWithDistance = RestRow & { distanceKm: number };
    const withDistance = restaurants
      .map((r: RestRow): RestWithDistance => ({ ...r, distanceKm: haversineKm(query.lat, query.lng, r.lat, r.lng) }))
      .filter((r: RestWithDistance) => r.distanceKm <= query.radius);

    // Sort
    if (query.sort === 'distance') withDistance.sort((a: RestWithDistance, b: RestWithDistance) => a.distanceKm - b.distanceKm);
    if (query.sort === 'rating') withDistance.sort((a: RestWithDistance, b: RestWithDistance) => b.rating - a.rating);
    if (query.sort === 'delivery_time') withDistance.sort((a: RestWithDistance, b: RestWithDistance) => a.prepTimeMin - b.prepTimeMin);

    const paginated = withDistance.slice(skip, skip + query.limit);

    reply.send({
      success: true,
      data: paginated,
      meta: { page: query.page, limit: query.limit, total: withDistance.length, hasMore: skip + query.limit < withDistance.length },
    });
  });

  // GET /restaurants/:slug — full restaurant page
  app.get('/:slug', async (req, reply) => {
    const { slug } = req.params as { slug: string };
    const restaurant = await prisma.restaurant.findUnique({
      where: { slug, status: 'ACTIVE' },
      include: {
        categories: {
          where: { isAvailable: true },
          orderBy: { sortOrder: 'asc' },
          include: {
            items: {
              where: { isAvailable: true },
              orderBy: { sortOrder: 'asc' },
              include: { modifierGroups: { include: { options: true } } },
            },
          },
        },
        operatingHours: true,
      },
    });

    if (!restaurant) throw new NotFoundError('Restaurant');
    reply.send({ success: true, data: restaurant });
  });

  // GET /restaurants/:id/reviews
  app.get('/:id/reviews', async (req, reply) => {
    const { id } = req.params as { id: string };
    const query = req.query as { page?: string; limit?: string };
    const page = parseInt(query.page ?? '1');
    const limit = Math.min(parseInt(query.limit ?? '20'), 50);

    const [reviews, total] = await Promise.all([
      prisma.review.findMany({
        where: { restaurantId: id, isVisible: true },
        include: {
          customer: { select: { firstName: true, avatarUrl: true } },
          response: true,
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.review.count({ where: { restaurantId: id, isVisible: true } }),
    ]);

    reply.send({ success: true, data: reviews, meta: { page, limit, total } });
  });

  // ─── Business Owner endpoints ───────────────────────────────────────────────

  app.register(async (businessApp) => {
    businessApp.addHook('preHandler', async (req) => {
      if ((req as any).userRole !== 'BUSINESS_OWNER' && (req as any).userRole !== 'ADMIN') {
        throw new UnauthorizedError('Business owner access required');
      }
    });

    // GET /business/restaurant
    businessApp.get('/business/restaurant', async (req, reply) => {
      const restaurantId = (req as any).restaurantId as string;
      if (!restaurantId) throw new NotFoundError('Restaurant');
      const restaurant = await prisma.restaurant.findUnique({ where: { id: restaurantId }, include: { categories: { include: { items: true } }, operatingHours: true } });
      if (!restaurant) throw new NotFoundError('Restaurant');
      reply.send({ success: true, data: restaurant });
    });

    // PUT /business/restaurant/toggle-orders
    businessApp.put('/business/restaurant/toggle-orders', async (req, reply) => {
      const restaurantId = (req as any).restaurantId as string;
      const restaurant = await prisma.restaurant.findUnique({ where: { id: restaurantId } });
      if (!restaurant) throw new NotFoundError('Restaurant');
      const updated = await prisma.restaurant.update({
        where: { id: restaurantId },
        data: { isAcceptingOrders: !restaurant.isAcceptingOrders },
      });
      reply.send({ success: true, data: { isAcceptingOrders: updated.isAcceptingOrders } });
    });

    // POST /business/categories
    businessApp.post('/business/categories', async (req, reply) => {
      const body = categorySchema.parse(req.body);
      const restaurantId = (req as any).restaurantId as string;
      const category = await prisma.menuCategory.create({ data: { ...body, restaurantId } });
      reply.code(201).send({ success: true, data: category });
    });

    // POST /business/items
    businessApp.post('/business/items', async (req, reply) => {
      const body = menuItemSchema.parse(req.body);
      const restaurantId = (req as any).restaurantId as string;
      const item = await prisma.menuItem.create({ data: { ...body, restaurantId } });
      reply.code(201).send({ success: true, data: item });
    });

    // PUT /business/items/:id/toggle
    businessApp.put('/business/items/:id/toggle', async (req, reply) => {
      const { id } = req.params as { id: string };
      const restaurantId = (req as any).restaurantId as string;
      const item = await prisma.menuItem.findFirst({ where: { id, restaurantId } });
      if (!item) throw new NotFoundError('Menu item', id);
      const updated = await prisma.menuItem.update({ where: { id }, data: { isAvailable: !item.isAvailable } });
      reply.send({ success: true, data: { isAvailable: updated.isAvailable } });
    });

    // GET /business/orders
    businessApp.get('/business/orders', async (req, reply) => {
      const restaurantId = (req as any).restaurantId as string;
      const query = req.query as { status?: string };
      const orders = await prisma.order.findMany({
        where: { restaurantId, ...(query.status ? { status: query.status as any } : { status: { in: ['CONFIRMED', 'PREPARING', 'READY_FOR_PICKUP'] } }) },
        include: { items: true, customer: { select: { firstName: true, phone: true } } },
        orderBy: { placedAt: 'desc' },
      });
      reply.send({ success: true, data: orders });
    });

    // GET /business/analytics/overview
    businessApp.get('/business/analytics/overview', async (req, reply) => {
      const restaurantId = (req as any).restaurantId as string;
      const today = new Date(); today.setHours(0, 0, 0, 0);

      const [totalOrders, revenue, avgRating] = await Promise.all([
        prisma.order.count({ where: { restaurantId, status: 'DELIVERED', deliveredAt: { gte: today } } }),
        prisma.order.aggregate({ where: { restaurantId, status: 'DELIVERED', deliveredAt: { gte: today } }, _sum: { subtotal: true } }),
        prisma.review.aggregate({ where: { restaurantId }, _avg: { restaurantRating: true } }),
      ]);

      reply.send({ success: true, data: { totalOrders, revenue: revenue._sum.subtotal ?? 0, avgRating: avgRating._avg.restaurantRating ?? 0 } });
    });
  });
}

