import { type PrismaClient } from '@prisma/client';
import { prisma } from '@citygo/database';
import { CourierStatus, OrderStatus, RestaurantStatus, UserStatus } from '@citygo/types';

// ─── Dashboard Stats ──────────────────────────────────────────────────────────

export async function getDashboardStats() {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const tomorrow = new Date(today);
  tomorrow.setDate(today.getDate() + 1);

  const [
    totalUsers,
    newUsersToday,
    totalRestaurants,
    activeRestaurants,
    totalCouriers,
    onlineCouriers,
    todayOrders,
    activeOrders,
    todayRevenue,
    pendingApprovals,
  ] = await Promise.all([
    prisma.user.count(),
    prisma.user.count({ where: { createdAt: { gte: today } } }),
    prisma.restaurant.count(),
    prisma.restaurant.count({ where: { status: RestaurantStatus.ACTIVE, isAcceptingOrders: true } }),
    prisma.courier.count(),
    prisma.courier.count({ where: { status: CourierStatus.ONLINE } }),
    prisma.order.count({ where: { createdAt: { gte: today, lt: tomorrow } } }),
    prisma.order.count({
      where: {
        status: {
          notIn: [
            OrderStatus.DELIVERED,
            OrderStatus.CANCELLED,
            OrderStatus.PAYMENT_FAILED,
          ] as any,
        },
      },
    }),
    prisma.payment.aggregate({
      where: {
        status: 'CAPTURED',
        createdAt: { gte: today, lt: tomorrow },
      },
      _sum: { amount: true },
    }),
    prisma.courier.count({ where: { isApproved: false } }),
  ]);

  return {
    users: { total: totalUsers, newToday: newUsersToday },
    restaurants: { total: totalRestaurants, active: activeRestaurants },
    couriers: { total: totalCouriers, online: onlineCouriers, pendingApprovals },
    orders: { today: todayOrders, active: activeOrders },
    revenue: { today: todayRevenue._sum.amount ?? 0 },
  };
}

// ─── Revenue Analytics ────────────────────────────────────────────────────────

export async function getRevenueAnalytics(days: number = 30) {
  const from = new Date();
  from.setDate(from.getDate() - days);
  from.setHours(0, 0, 0, 0);

  const payments = await prisma.payment.findMany({
    where: { status: 'CAPTURED', createdAt: { gte: from } },
    select: { amount: true, createdAt: true },
    orderBy: { createdAt: 'asc' },
  });

  // Group by day
  const byDay: Record<string, number> = {};
  for (const p of payments) {
    const day = p.createdAt.toISOString().slice(0, 10);
    byDay[day] = (byDay[day] ?? 0) + p.amount;
  }

  const total = payments.reduce((s: number, p: { amount: number }) => s + p.amount, 0);
  const avgPerDay = total / days;

  return {
    total,
    avgPerDay,
    days: Object.entries(byDay).map(([date, revenue]) => ({ date, revenue })),
  };
}

// ─── User Management ──────────────────────────────────────────────────────────

export async function listUsers(params: {
  page: number;
  limit: number;
  role?: string;
  status?: string;
  search?: string;
}) {
  const { page, limit, role, status, search } = params;
  const skip = (page - 1) * limit;

  const where: any = {};
  if (role) where.role = role;
  if (status) where.status = status;
  if (search) {
    where.OR = [
      { email: { contains: search, mode: 'insensitive' } },
      { firstName: { contains: search, mode: 'insensitive' } },
      { lastName: { contains: search, mode: 'insensitive' } },
      { phone: { contains: search } },
    ];
  }

  const [users, total] = await Promise.all([
    prisma.user.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        email: true,
        phone: true,
        firstName: true,
        lastName: true,
        role: true,
        status: true,
        emailVerified: true,
        phoneVerified: true,
        createdAt: true,
        _count: { select: { orders: true } },
      },
    }),
    prisma.user.count({ where }),
  ]);

  return { users, total, page, limit, pages: Math.ceil(total / limit) };
}

export async function updateUserStatus(userId: string, status: UserStatus) {
  return prisma.user.update({
    where: { id: userId },
    data: { status },
    select: { id: true, email: true, status: true },
  });
}

// ─── Restaurant Management ────────────────────────────────────────────────────

export async function listRestaurants(params: {
  page: number;
  limit: number;
  status?: string;
  search?: string;
}) {
  const { page, limit, status, search } = params;
  const skip = (page - 1) * limit;

  const where: any = {};
  if (status) where.status = status;
  if (search) {
    where.OR = [
      { name: { contains: search, mode: 'insensitive' } },
      { addressCity: { contains: search, mode: 'insensitive' } },
    ];
  }

  const [restaurants, total] = await Promise.all([
    prisma.restaurant.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        name: true,
        slug: true,
        status: true,
        isAcceptingOrders: true,
        addressCity: true,
        rating: true,
        ratingCount: true,
        createdAt: true,
        owner: { select: { id: true, email: true, firstName: true, lastName: true } },
        _count: { select: { orders: true } },
      },
    }),
    prisma.restaurant.count({ where }),
  ]);

  return { restaurants, total, page, limit, pages: Math.ceil(total / limit) };
}

export async function updateRestaurantStatus(restaurantId: string, status: RestaurantStatus) {
  return prisma.restaurant.update({
    where: { id: restaurantId },
    data: { status },
    select: { id: true, name: true, status: true },
  });
}

// ─── Courier Management ───────────────────────────────────────────────────────

export async function listCouriers(params: {
  page: number;
  limit: number;
  status?: string;
  isApproved?: boolean;
}) {
  const { page, limit, status, isApproved } = params;
  const skip = (page - 1) * limit;

  const where: any = {};
  if (status) where.status = status;
  if (isApproved !== undefined) where.isApproved = isApproved;

  const [couriers, total] = await Promise.all([
    prisma.courier.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: {
        user: { select: { id: true, email: true, firstName: true, lastName: true, phone: true } },
      },
    }),
    prisma.courier.count({ where }),
  ]);

  return { couriers, total, page, limit, pages: Math.ceil(total / limit) };
}

export async function approveCourier(courierId: string) {
  return prisma.courier.update({
    where: { id: courierId },
    data: { isApproved: true },
    include: { user: { select: { email: true, firstName: true } } },
  });
}

export async function updateCourierStatus(courierId: string, status: CourierStatus) {
  return prisma.courier.update({
    where: { id: courierId },
    data: { status },
    select: { id: true, status: true },
  });
}

// ─── Order Management ─────────────────────────────────────────────────────────

export async function listOrders(params: {
  page: number;
  limit: number;
  status?: string;
  restaurantId?: string;
  courierId?: string;
  from?: string;
  to?: string;
}) {
  const { page, limit, status, restaurantId, courierId, from, to } = params;
  const skip = (page - 1) * limit;

  const where: any = {};
  if (status) where.status = status;
  if (restaurantId) where.restaurantId = restaurantId;
  if (courierId) where.courierId = courierId;
  if (from || to) {
    where.createdAt = {};
    if (from) where.createdAt.gte = new Date(from);
    if (to) where.createdAt.lte = new Date(to);
  }

  const [orders, total] = await Promise.all([
    prisma.order.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: {
        customer: { select: { id: true, firstName: true, lastName: true, email: true } },
        restaurant: { select: { id: true, name: true } },
        courier: {
          include: { user: { select: { firstName: true, lastName: true } } },
        },
      },
    }),
    prisma.order.count({ where }),
  ]);

  return { orders, total, page, limit, pages: Math.ceil(total / limit) };
}

export async function forceUpdateOrderStatus(orderId: string, status: OrderStatus, adminId: string) {
  return prisma.$transaction(async (tx: Omit<PrismaClient, '$connect' | '$disconnect' | '$on' | '$transaction' | '$use' | '$extends'>) => {
    const order = await tx.order.update({
      where: { id: orderId },
      data: { status } as any,
    });

    await tx.orderStatusLog.create({
      data: {
        orderId,
        toStatus: status,
        changedByRole: 'admin',
        reason: `Force updated by admin ${adminId}`,
      },
    });

    return order;
  });
}

// ─── Promo Code Management ────────────────────────────────────────────────────

export async function listPromoCodes(params: { page: number; limit: number; active?: boolean }) {
  const { page, limit, active } = params;
  const skip = (page - 1) * limit;
  const now = new Date();

  const where: any = {};
  if (active === true) where.validUntil = { gte: now };
  if (active === false) where.validUntil = { lt: now };

  const [codes, total] = await Promise.all([
    prisma.promoCode.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' },
    }),
    prisma.promoCode.count({ where }),
  ]);

  return { codes, total, page, limit, pages: Math.ceil(total / limit) };
}

export async function createPromoCode(data: {
  code: string;
  description: string;
  type: string;
  discountValue: number;
  minOrderAmount?: number;
  maxDiscountAmount?: number;
  maxUsesTotal?: number;
  maxUsesPerUser?: number;
  validFrom: string;
  validUntil: string;
  applicableTo?: string;
  adminId: string;
}) {
  return prisma.promoCode.create({
    data: {
      code: data.code.toUpperCase(),
      description: data.description,
      type: data.type as any,
      discountValue: data.discountValue,
      minOrderAmount: data.minOrderAmount,
      maxDiscountAmount: data.maxDiscountAmount,
      maxUsesTotal: data.maxUsesTotal,
      maxUsesPerUser: data.maxUsesPerUser ?? 1,
      validFrom: new Date(data.validFrom),
      validUntil: new Date(data.validUntil),
      applicableTo: data.applicableTo as any,
      createdById: data.adminId,
    },
  });
}

export async function deactivatePromoCode(codeId: string) {
  return prisma.promoCode.update({
    where: { id: codeId },
    data: { validUntil: new Date() },
  });
}
