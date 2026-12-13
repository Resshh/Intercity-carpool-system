import { Router } from 'express';
import { z } from 'zod';
import { one, q, mongo, tx } from '../db.js';
import { requireVerifiedDriver, requireRideDriver, signShareToken } from '../auth.js';
import { parse, id, townName, HttpError, etaAt } from '../http.js';
import { routeOptions } from '../routing.js';
import { searchRides, driverRatings } from '../search.js';
import { bookSeat, stopOf } from '../booking-ops.js';
import { loadRide, canViewRide, activeBookings } from '../rides-store.js';
import { quoteFare, defaultFuelCostPerKm } from '../fare.js';
import { allowedStops } from '../ai/stops.js';
import { produce, T } from '../kafka.js';
import { razorpayEnabled, settleRefunds } from '../razorpay.js';

const r = Router();
const asDriver = requireRideDriver(loadRide);


r.get('/routes/options', async (req, res) => {
  const { from, to } = parse(z.object({ from: townName, to: townName }), req.query);
  const { routes, cacheHit } = await routeOptions(from, to);
  res.set('X-Cache', cacheHit ? 'HIT' : 'MISS').json({ routes, defaultFuelCostPerKm: defaultFuelCostPerKm() });
});

// Public (mounted before requireAuth): signed-out visitors can search; booking still needs login.
export const publicRides = Router();
publicRides.get('/rides/search', async (req, res) => {
  const s = parse(
    z.object({ from: townName, to: townName, date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), seats: z.coerce.number().int().min(1).max(6).default(1) }),
    req.query,
  );
  const t0 = performance.now();
  const { value, hit } = await searchRides(s);
  res.set('X-Cache', hit ? 'HIT' : 'MISS').set('X-Search-Ms', (performance.now() - t0).toFixed(1)).json(value);
});

const postRide = z.object({
  from: townName,
  to: townName,
  routeIndex: z.number().int().min(0).max(2),
  stops: z.array(townName).max(15),
  departAt: z.iso.datetime({ offset: true }),
  seats: z.number().int().min(1).max(6),
  fuelCostPerKm: z.number().min(1).max(50),
  tollTotal: z.number().min(0).max(5000).default(0),
  luggageCapacity: z.enum(['small', 'medium', 'large']).default('medium'),
});

r.post('/rides', requireVerifiedDriver, async (req, res) => {
  const b = parse(postRide, req.body);
  if (new Date(b.departAt) < new Date()) throw new HttpError(400, 'Departure must be in the future');
  const { routes } = await routeOptions(b.from, b.to);
  const route = routes[b.routeIndex];
  if (!route) throw new HttpError(400, 'Pick one of the suggested routes');
  // Server keeps origin + destination and only stops that really lie on the chosen route (never client coordinates).
  const wanted = new Set(b.stops.map((s) => s.toLowerCase()));
  const middle = (await allowedStops(b.from, b.to, b.routeIndex, route))
    .filter((s) => s.km > 0 && s.km < route.distanceKm && wanted.has(s.name.toLowerCase()))
    .map(({ name, lat, lng, km }) => ({ name, lat, lng, km }))
    .sort((x, y) => x.km - y.km);
  const stops = [route.stops[0], ...middle, route.stops.at(-1)];
  const ride = await one(
    `INSERT INTO rides (driver_id, origin_name, dest_name, route_polyline, stops, distance_km, duration_min, depart_at,
                        seats_total, seats_left, luggage_capacity, fuel_cost_per_km, toll_total)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$9,$10,$11,$12) RETURNING id`,
    [req.user.id, stops[0].name, stops.at(-1).name, JSON.stringify(route.polyline), JSON.stringify(stops), route.distanceKm,
     route.durationMin, b.departAt, b.seats, b.luggageCapacity, b.fuelCostPerKm, b.tollTotal],
  );
  res.status(201).json(ride);
});

r.get('/rides/:id', async (req, res) => {
  const ride = await loadRide(parse(id, req.params.id));
  if (!ride) throw new HttpError(404, 'Ride not found');
  const quote = parse(z.object({ pickup: townName.optional(), drop: townName.optional(), seats: z.coerce.number().int().min(1).max(6).default(1) }), req.query);
  const driver = await one(
    `SELECT u.id, u.name, d.vehicle_model, d.vehicle_last4, d.status FROM users u JOIN driver_profiles d ON d.user_id = u.id WHERE u.id = $1`,
    [ride.driver_id],
  );
  const bookings = await activeBookings(ride.id);
  const reviews = await mongo.collection('reviews').find({ toUserId: ride.driver_id }).sort({ createdAt: -1 }).limit(5).toArray();
  const p = quote.pickup && stopOf(ride, quote.pickup), d = quote.drop && stopOf(ride, quote.drop);
  const fareFor = p && d && p.km < d.km
    ? quoteFare(
        { distanceKm: ride.distance_km, fuelCostPerKm: ride.fuel_cost_per_km, tollTotal: ride.toll_total },
        bookings.map((b) => ({ pickupKm: b.pickup_km, dropKm: b.drop_km, seats: b.seats })),
        { pickupKm: p.km, dropKm: d.km, seats: quote.seats },
      )
    : null;
  const costPerKm = ride.fuel_cost_per_km + ride.toll_total / ride.distance_km;
  res.json({
    ...ride,
    stops: ride.stops.map((s) => ({ ...s, eta: etaAt(ride, s.km) })),
    driver: { id: driver.id, name: driver.name.split(' ')[0], vehicle: driver.vehicle_model, verified: driver.status === 'verified', ...(await driverRatings([driver.id]))[driver.id] },
    passengersBooked: bookings.reduce((n, b) => n + b.seats, 0),
    reviews: reviews.map(({ rating, text, createdAt }) => ({ rating, text, createdAt })),
    quote: fareFor && {
      pickup: p.name, drop: d.name, seats: quote.seats, km: Math.round((d.km - p.km) * 10) / 10, fare: fareFor,
      fuelShare: Math.round(fareFor * (ride.fuel_cost_per_km / costPerKm)), tollShare: Math.round(fareFor * (ride.toll_total / ride.distance_km / costPerKm)),
    },
    isMine: ride.driver_id === req.user.id,
  });
});

r.post('/rides/:id/book', async (req, res) => {
  if (razorpayEnabled()) throw new HttpError(402, 'Pay with Razorpay to book: use /payments/order');
  const b = parse(
    z.object({ pickup: townName, drop: townName, seats: z.number().int().min(1).max(6).default(1), luggage: z.enum(['none', 'small', 'medium', 'large']).default('small') }),
    req.body,
  );
  res.status(201).json(await bookSeat(req.user, parse(id, req.params.id), b));
});

r.post('/rides/:id/start', asDriver, async (req, res) => {
  if (req.ride.status !== 'scheduled') throw new HttpError(409, `Ride is ${req.ride.status}`);
  res.json(await one(`UPDATE rides SET status = 'active' WHERE id = $1 RETURNING id, status`, [req.ride.id]));
});

r.post('/rides/:id/complete', asDriver, async (req, res) => {
  if (req.ride.status !== 'active') throw new HttpError(409, 'Start the ride first');
  await tx(async (c) => {
    await c.query(`UPDATE bookings SET status = 'dropped' WHERE ride_id = $1 AND status IN ('booked','picked_up')`, [req.ride.id]);
    await c.query(
      `UPDATE escrow_payments SET status = 'released', updated_at = now()
       WHERE status = 'held' AND booking_id IN (SELECT id FROM bookings WHERE ride_id = $1 AND status = 'dropped')`,
      [req.ride.id],
    );
    await c.query(`UPDATE rides SET status = 'completed' WHERE id = $1`, [req.ride.id]);
  });
  await settleRefunds((await q('SELECT id FROM bookings WHERE ride_id = $1', [req.ride.id])).map((b) => b.id));
  res.json({ id: req.ride.id, status: 'completed' });
});

r.post('/rides/:id/cancel', asDriver, async (req, res) => {
  if (req.ride.status !== 'scheduled') throw new HttpError(409, 'Only upcoming rides can be cancelled');
  await tx(async (c) => {
    await c.query(`UPDATE escrow_payments SET status = 'refunded', updated_at = now() WHERE booking_id IN (SELECT id FROM bookings WHERE ride_id = $1)`, [req.ride.id]);
    await c.query(`UPDATE bookings SET status = 'cancelled' WHERE ride_id = $1`, [req.ride.id]);
    await c.query(`UPDATE rides SET status = 'cancelled' WHERE id = $1`, [req.ride.id]);
  });
  await settleRefunds((await q('SELECT id FROM bookings WHERE ride_id = $1', [req.ride.id])).map((b) => b.id));
  res.json({ id: req.ride.id, status: 'cancelled' });
});

const gpsPoint = z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180), speed: z.number().min(0).max(250).optional() });

r.post('/rides/:id/gps', asDriver, async (req, res) => {
  if (req.ride.status !== 'active') throw new HttpError(409, 'Ride is not active');
  const p = { rideId: req.ride.id, ...parse(gpsPoint, req.body), ts: new Date().toISOString() };
  await mongo.collection('gps_logs').insertOne({ ...p, ts: new Date(p.ts) });
  await produce(T.gps, p.rideId, p);
  res.status(202).json({ ok: true });
});

async function liveData(rideId, withPeople) {
  const ride = await loadRide(rideId);
  if (!ride) throw new HttpError(404, 'Ride not found');
  const last = await mongo.collection('gps_logs').find({ rideId }).sort({ ts: -1 }).limit(1).next();
  const out = {
    id: ride.id, status: ride.status, origin: ride.origin_name, destination: ride.dest_name,
    polyline: ride.route_polyline, stops: ride.stops.map((s) => ({ ...s, eta: etaAt(ride, s.km) })),
    position: last && { lat: last.lat, lng: last.lng, ts: last.ts },
  };
  if (withPeople) {
    out.bookings = await q(
      `SELECT b.id, b.passenger_id, u.name, b.pickup_stop, b.drop_stop, b.seats, b.status, b.fare FROM bookings b JOIN users u ON u.id = b.passenger_id
       WHERE b.ride_id = $1 AND b.status <> 'cancelled' ORDER BY b.pickup_km`,
      [rideId],
    );
    out.driverId = ride.driver_id;
  }
  return out;
}

r.get('/rides/:id/live', async (req, res) => {
  const rideId = parse(id, req.params.id);
  if (!(await canViewRide(req.user, rideId))) throw new HttpError(403, 'Not your trip');
  res.json(await liveData(rideId, true));
});

r.post('/rides/:id/share', async (req, res) => {
  const rideId = parse(id, req.params.id);
  if (!(await canViewRide(req.user, rideId))) throw new HttpError(403, 'Not your trip');
  const token = signShareToken(rideId);
  res.json({ token, path: `/track/${rideId}?token=${token}` });
});

export { liveData };
export default r;
