import { dispatchConfig } from '@citygo/config';
import { prisma } from '@citygo/database';
import { haversineKm, estimateEtaMinutes } from '@citygo/utils';
import { OrderStatus } from '@citygo/types';
import { getNearbyCouriers, getCourierLocation } from './location.service.js';

interface DispatchCandidate {
  courierId: string;
  distanceToRestaurant: number;
  totalEtaMin: number;
  score: number;
}

export async function dispatchOrder(orderId: string): Promise<boolean> {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: { restaurant: true },
  });

  if (!order || order.status !== OrderStatus.CONFIRMED) return false;
  if (order.courierId) return true;

  // Blacklist: couriers who already rejected this order
  const rejected = await prisma.dispatchOffer.findMany({
    where: { orderId, response: 'REJECTED' },
    select: { courierId: true },
  });
  const blacklisted = rejected.map((r) => r.courierId);

  let candidates = await findCandidates(
    order.restaurant.lat,
    order.restaurant.lng,
    dispatchConfig.initialRadiusKm,
    blacklisted
  );

  if (candidates.length === 0 && order.dispatchAttempts >= 1) {
    candidates = await findCandidates(
      order.restaurant.lat,
      order.restaurant.lng,
      dispatchConfig.expandedRadiusKm,
      blacklisted
    );
  }

  if (candidates.length === 0) {
    await prisma.order.update({
      where: { id: orderId },
      data: { dispatchAttempts: { increment: 1 } },
    });
    if (order.dispatchAttempts >= dispatchConfig.maxAttempts) {
      console.error(`[Dispatch] No couriers found for order ${orderId} after ${order.dispatchAttempts + 1} attempts`);
    }
    return false;
  }

  const ranked = await scoreCandidates(
    candidates,
    order.restaurant.lat,
    order.restaurant.lng,
    order.deliveryLat,
    order.deliveryLng
  );

  for (const candidate of ranked) {
    const accepted = await offerOrderToCourier(orderId, candidate.courierId);
    if (accepted) {
      await assignCourierToOrder(orderId, candidate.courierId);
      return true;
    }
  }

  await prisma.order.update({
    where: { id: orderId },
    data: { dispatchAttempts: { increment: 1 } },
  });

  return false;
}

async function findCandidates(
  restaurantLat: number,
  restaurantLng: number,
  radiusKm: number,
  blacklisted: string[]
): Promise<Array<{ courierId: string; distanceKm: number }>> {
  const nearby = await getNearbyCouriers(restaurantLat, restaurantLng, radiusKm);
  const filtered = nearby.filter((c) => !blacklisted.includes(c.courierId));
  if (filtered.length === 0) return [];

  const courierIds = filtered.map((c) => c.courierId);
  const approved = await prisma.courier.findMany({
    where: { id: { in: courierIds }, status: 'ONLINE', isApproved: true, acceptanceRate: { gte: 60 } },
    select: { id: true },
  });

  const approvedSet = new Set(approved.map((c: { id: string }) => c.id));
  return filtered.filter((c) => approvedSet.has(c.courierId));
}

async function scoreCandidates(
  candidates: Array<{ courierId: string; distanceKm: number }>,
  restaurantLat: number,
  restaurantLng: number,
  customerLat: number,
  customerLng: number
): Promise<DispatchCandidate[]> {
  const courierIds = candidates.map((c) => c.courierId);
  const couriers = await prisma.courier.findMany({
    where: { id: { in: courierIds } },
    select: { id: true, rating: true, acceptanceRate: true, totalEarnings: true },
  });

  type CourierData = (typeof couriers)[number];
  const courierMap = new Map<string, CourierData>(couriers.map((c: CourierData) => [c.id, c]));
  const maxDistance = Math.max(...candidates.map((c) => c.distanceKm), 0.1);
  const DAILY_TARGET = 500;

  const scored: DispatchCandidate[] = [];

  for (const c of candidates) {
    const loc = await getCourierLocation(c.courierId);
    const courierData = courierMap.get(c.courierId);
    if (!courierData || !loc) continue;

    const distanceToRestaurant = haversineKm(loc.lat, loc.lng, restaurantLat, restaurantLng);
    const distanceToCustomer = haversineKm(restaurantLat, restaurantLng, customerLat, customerLng);
    const totalEtaMin = estimateEtaMinutes(distanceToRestaurant) + estimateEtaMinutes(distanceToCustomer);

    const distanceScore = 1 - distanceToRestaurant / maxDistance;
    const etaScore = 1 - Math.min(totalEtaMin / 60, 1);
    const ratingScore = (courierData.rating - 1) / 4;
    const acceptanceScore = courierData.acceptanceRate / 100;
    const earningsNeedScore = Math.max(0, 1 - courierData.totalEarnings / DAILY_TARGET);

    const score =
      0.4 * distanceScore +
      0.25 * etaScore +
      0.20 * ratingScore +
      0.10 * acceptanceScore +
      0.05 * earningsNeedScore;

    scored.push({ courierId: c.courierId, distanceToRestaurant, totalEtaMin, score });
  }

  return scored.sort((a, b) => b.score - a.score);
}

async function offerOrderToCourier(orderId: string, courierId: string): Promise<boolean> {
  const expiresAt = new Date(Date.now() + dispatchConfig.offerTimeoutMs);

  const offer = await prisma.dispatchOffer.create({
    data: { orderId, courierId, expiresAt },
  });

  console.log(`[Dispatch] Offering order ${orderId} to courier ${courierId}`);

  // Poll DB for courier response
  const startTime = Date.now();
  while (Date.now() - startTime < dispatchConfig.offerTimeoutMs) {
    await sleep(1000);
    const updated = await prisma.dispatchOffer.findUnique({
      where: { id: offer.id },
      select: { response: true },
    });
    if (updated?.response) {
      return updated.response === 'ACCEPTED';
    }
  }

  // Timeout — mark as expired
  await prisma.dispatchOffer.update({
    where: { id: offer.id },
    data: { response: 'REJECTED', respondedAt: new Date() },
  });

  return false;
}

async function assignCourierToOrder(orderId: string, courierId: string): Promise<void> {
  await prisma.$transaction([
    prisma.order.update({
      where: { id: orderId },
      data: { courierId, status: OrderStatus.PREPARING },
    }),
    prisma.courier.update({
      where: { id: courierId },
      data: { status: 'BUSY' },
    }),
  ]);

  console.log(`[Dispatch] Courier ${courierId} assigned to order ${orderId}`);
}

export async function respondToOffer(
  courierId: string,
  orderId: string,
  accepted: boolean
): Promise<void> {
  const offer = await prisma.dispatchOffer.findFirst({
    where: { orderId, courierId, response: null },
    orderBy: { id: 'desc' },
  });

  if (!offer) return;

  await prisma.dispatchOffer.update({
    where: { id: offer.id },
    data: { response: accepted ? 'ACCEPTED' : 'REJECTED', respondedAt: new Date() },
  });

  if (!accepted) {
    await prisma.courier.update({
      where: { id: courierId },
      data: { acceptanceRate: { decrement: 1 } },
    });
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
