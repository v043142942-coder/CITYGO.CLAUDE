import { prisma } from '@citygo/database';

export async function updateCourierLocation(
  courierId: string,
  lat: number,
  lng: number,
  heading?: number,
  speed?: number,
  accuracy?: number
): Promise<void> {
  await prisma.courierLocation.create({
    data: { courierId, lat, lng, heading, speed, accuracy },
  });
}

export async function getCourierLocation(
  courierId: string
): Promise<{ lat: number; lng: number; heading?: number | null; ts: number } | null> {
  const loc = await prisma.courierLocation.findFirst({
    where: { courierId },
    orderBy: { recordedAt: 'desc' },
    select: { lat: true, lng: true, heading: true, recordedAt: true },
  });

  if (!loc) return null;
  return { lat: loc.lat, lng: loc.lng, heading: loc.heading, ts: loc.recordedAt.getTime() };
}

export async function getNearbyCouriers(
  restaurantLat: number,
  restaurantLng: number,
  radiusKm: number
): Promise<Array<{ courierId: string; distanceKm: number; lat: number; lng: number }>> {
  // PostGIS: find latest location per courier within radius
  const rows = await prisma.$queryRaw<Array<{ courierId: string; distanceKm: number; lat: number; lng: number }>>`
    SELECT DISTINCT ON (cl."courierId")
      cl."courierId",
      ST_Distance(
        ST_SetSRID(ST_MakePoint(cl.lng, cl.lat), 4326)::geography,
        ST_SetSRID(ST_MakePoint(${restaurantLng}, ${restaurantLat}), 4326)::geography
      ) / 1000.0 AS "distanceKm",
      cl.lat,
      cl.lng
    FROM courier_locations cl
    WHERE
      ST_DWithin(
        ST_SetSRID(ST_MakePoint(cl.lng, cl.lat), 4326)::geography,
        ST_SetSRID(ST_MakePoint(${restaurantLng}, ${restaurantLat}), 4326)::geography,
        ${radiusKm * 1000}
      )
      AND cl."recordedAt" > NOW() - INTERVAL '2 minutes'
    ORDER BY cl."courierId", cl."recordedAt" DESC
  `;

  return rows;
}

// publishLocationUpdate is now a no-op — Supabase Realtime picks up courier_locations inserts
export async function publishLocationUpdate(
  _orderId: string,
  _courierId: string,
  _lat: number,
  _lng: number,
  _heading?: number,
  _etaMinutes?: number
): Promise<void> {
  // Handled by Supabase Realtime postgres_changes on courier_locations table
}

export async function removeCourierFromGeo(_courierId: string): Promise<void> {
  // No-op: courier_locations entries are kept for history; status change handles availability
}
