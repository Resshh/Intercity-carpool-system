// Ride search: rides whose confirmed stops include pickup then drop. Cached in Redis.
import { q, mongo } from './db.js';
import { cached, searchVersion } from './cache.js';
import { quoteFare } from './fare.js';
import { etaAt } from './http.js';

export async function driverRatings(ids) {
  const rows = await mongo
    .collection('reviews')
    .aggregate([{ $match: { toUserId: { $in: ids } } }, { $group: { _id: '$toUserId', avg: { $avg: '$rating' }, n: { $sum: 1 } } }])
    .toArray();
  return Object.fromEntries(rows.map((r) => [r._id, { rating: Math.round(r.avg * 10) / 10, reviews: r.n }]));
}

/** Open rides (verified driver, seats free), optionally on one India-time date. */
export const listOpenRides = (date, seats = 1) =>
  q(
    `SELECT r.id, r.driver_id, r.origin_name, r.dest_name, r.stops, r.distance_km, r.duration_min, r.depart_at,
            r.seats_left, r.luggage_capacity, r.fuel_cost_per_km, r.toll_total, u.name AS driver_name, d.vehicle_model
     FROM rides r JOIN users u ON u.id = r.driver_id JOIN driver_profiles d ON d.user_id = r.driver_id
     WHERE r.status = 'scheduled' AND r.seats_left >= $1 AND d.status = 'verified' AND NOT u.is_blocked
       AND r.depart_at > now()
       AND ($2::date IS NULL OR (r.depart_at AT TIME ZONE 'Asia/Kolkata')::date = $2::date)
     ORDER BY r.depart_at LIMIT 200`,
    [seats, date || null],
  );

/** date = YYYY-MM-DD in India time, optional. */
export async function searchRides({ from, to, date, seats = 1 }) {
  const key = `search:${await searchVersion()}:${from}|${to}|${date || 'any'}|${seats}`.toLowerCase();
  // Results are cached for 2 minutes, so drop rides that departed since they were cached.
  const result = await cached('search', key, 120, async () => {
    const rides = await listOpenRides(date, seats);
    const lc = (s) => s.toLowerCase();
    const matches = rides
      .map((r) => ({ r, p: r.stops.find((s) => lc(s.name) === lc(from)), d: r.stops.find((s) => lc(s.name) === lc(to)) }))
      .filter(({ p, d }) => p && d && p.km < d.km);
    if (!matches.length) return [];
    const ids = matches.map(({ r }) => r.id);
    const booked = await q(`SELECT ride_id, pickup_km, drop_km, seats FROM bookings WHERE ride_id = ANY($1) AND status <> 'cancelled'`, [ids]);
    const ratings = await driverRatings([...new Set(matches.map(({ r }) => r.driver_id))]);
    return matches.map(({ r, p, d }) => ({
      id: r.id,
      origin: r.origin_name,
      destination: r.dest_name,
      pickup: { name: p.name, km: p.km, time: etaAt(r, p.km) },
      drop: { name: d.name, km: d.km, time: etaAt(r, d.km) },
      departAt: r.depart_at,
      segmentKm: Math.round((d.km - p.km) * 10) / 10,
      seatsLeft: r.seats_left,
      luggageCapacity: r.luggage_capacity,
      pricePerSeat: quoteFare(
        { distanceKm: r.distance_km, fuelCostPerKm: r.fuel_cost_per_km, tollTotal: r.toll_total },
        booked.filter((b) => b.ride_id === r.id).map((b) => ({ pickupKm: b.pickup_km, dropKm: b.drop_km, seats: b.seats })),
        { pickupKm: p.km, dropKm: d.km, seats: 1 },
      ),
      driver: { id: r.driver_id, name: r.driver_name.split(' ')[0], verified: true, vehicle: r.vehicle_model, ...ratings[r.driver_id] },
    }));
  });
  return { ...result, value: result.value.filter((r) => new Date(r.departAt) > Date.now()) };
}
