import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma } from '@citygo/database';
import { UnauthorizedError, NotFoundError } from '@citygo/utils';

const updateProfileSchema = z.object({
  firstName: z.string().min(1).max(100).optional(),
  lastName: z.string().min(1).max(100).optional(),
  avatarUrl: z.string().url().optional(),
  locale: z.string().optional(),
});

const addressSchema = z.object({
  label: z.string().max(100).optional(),
  street: z.string().min(1).max(255),
  city: z.string().min(1).max(100),
  zipCode: z.string().optional(),
  floor: z.string().optional(),
  apartment: z.string().optional(),
  entryCode: z.string().optional(),
  deliveryNotes: z.string().max(300).optional(),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  isDefault: z.boolean().optional().default(false),
});

const deviceTokenSchema = z.object({
  token: z.string().min(1),
  platform: z.enum(['ios', 'android', 'web']),
});

export async function userRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', async (req) => {
    const userId = req.headers['x-user-id'] as string;
    if (!userId) throw new UnauthorizedError();
    (req as any).userId = userId;
  });

  // GET /customers/me
  app.get('/customers/me', async (req, reply) => {
    const user = await prisma.user.findUnique({
      where: { id: (req as any).userId, deletedAt: null },
      select: { id: true, email: true, phone: true, firstName: true, lastName: true, avatarUrl: true, role: true, locale: true, createdAt: true },
    });
    if (!user) throw new NotFoundError('User');
    reply.send({ success: true, data: user });
  });

  // PUT /customers/me
  app.put('/customers/me', async (req, reply) => {
    const body = updateProfileSchema.parse(req.body);
    const user = await prisma.user.update({
      where: { id: (req as any).userId },
      data: body,
      select: { id: true, email: true, phone: true, firstName: true, lastName: true, avatarUrl: true, role: true },
    });
    reply.send({ success: true, data: user });
  });

  // DELETE /customers/me — GDPR soft delete
  app.delete('/customers/me', async (req, reply) => {
    await prisma.user.update({
      where: { id: (req as any).userId },
      data: { status: 'DELETED', deletedAt: new Date(), email: `deleted_${Date.now()}@deleted.com`, phone: `deleted_${Date.now()}` },
    });
    await prisma.session.updateMany({ where: { userId: (req as any).userId }, data: { revoked: true } });
    reply.send({ success: true, data: { message: 'Account deleted' } });
  });

  // GET /customers/me/addresses
  app.get('/customers/me/addresses', async (req, reply) => {
    const addresses = await prisma.address.findMany({
      where: { userId: (req as any).userId },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
    });
    reply.send({ success: true, data: addresses });
  });

  // POST /customers/me/addresses
  app.post('/customers/me/addresses', async (req, reply) => {
    const body = addressSchema.parse(req.body);
    const userId = (req as any).userId as string;

    if (body.isDefault) {
      await prisma.address.updateMany({ where: { userId }, data: { isDefault: false } });
    }

    const address = await prisma.address.create({ data: { ...body, userId } });
    reply.code(201).send({ success: true, data: address });
  });

  // PUT /customers/me/addresses/:id
  app.put('/customers/me/addresses/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = addressSchema.partial().parse(req.body);
    const userId = (req as any).userId as string;

    if (body.isDefault) {
      await prisma.address.updateMany({ where: { userId }, data: { isDefault: false } });
    }

    const address = await prisma.address.updateMany({ where: { id, userId }, data: body });
    if (address.count === 0) throw new NotFoundError('Address', id);
    reply.send({ success: true, data: { updated: true } });
  });

  // DELETE /customers/me/addresses/:id
  app.delete('/customers/me/addresses/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const userId = (req as any).userId as string;
    const result = await prisma.address.deleteMany({ where: { id, userId } });
    if (result.count === 0) throw new NotFoundError('Address', id);
    reply.send({ success: true, data: { deleted: true } });
  });

  // POST /customers/me/device-tokens — register FCM token
  app.post('/customers/me/device-tokens', async (req, reply) => {
    const body = deviceTokenSchema.parse(req.body);
    const userId = (req as any).userId as string;
    await prisma.deviceToken.upsert({
      where: { token: body.token },
      create: { userId, ...body },
      update: { userId, updatedAt: new Date() },
    });
    reply.send({ success: true, data: { registered: true } });
  });

  // GET /customers/me/orders
  app.get('/customers/me/orders', async (req, reply) => {
    const query = req.query as { page?: string; limit?: string; status?: string };
    const page = parseInt(query.page ?? '1');
    const limit = Math.min(parseInt(query.limit ?? '20'), 50);
    const skip = (page - 1) * limit;

    const where = {
      customerId: (req as any).userId as string,
      ...(query.status ? { status: query.status as any } : {}),
    };

    const [orders, total] = await Promise.all([
      prisma.order.findMany({
        where,
        include: { restaurant: { select: { name: true, logoUrl: true } }, items: { select: { menuItemName: true, quantity: true } } },
        orderBy: { placedAt: 'desc' },
        skip,
        take: limit,
      }),
      prisma.order.count({ where }),
    ]);

    reply.send({ success: true, data: orders, meta: { page, limit, total, hasMore: skip + limit < total } });
  });
}
