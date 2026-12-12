// Event handlers: CDC (Debezium) + app topics -> real-time pushes, notifications, alerts.
import { one, q, redis, mongo } from './db.js';
import { emitTo, notify, io } from './realtime.js';
import { bumpSearchVersion } from './cache.js';
import { verifyDriver } from './verification.js';
import { rideGeometry, forgetGeometry } from './rides-store.js';
import { projectOnPolyline, haversineKm } from './geo.js';
import { produce, T } from './kafka.js';
import { m } from './metrics.js';
import { log } from './logger.js';

const once = (key, ttlSec = 86400) => redis.set(`once:${key}`, '1', 'EX', ttlSec, 'NX').then((r) => r === 'OK');
const passengersOf = (rideId) =>
  q(`SELECT DISTINCT passenger_id FROM bookings WHERE ride_id = $1 AND status <> 'cancelled'`, [rideId]).then((r) => r.map((x) => x.passenger_id));

const DEVIATION_KM = 2;
const NEAR_PICKUP_KM = 10;

export const handlers = {
  // CDC: a booking row was inserted/updated in Postgres.
  async [T.cdcBookings](b) {
    const ride = await one('SELECT id, driver_id FROM rides WHERE id = $1', [b.ride_id]);
    const p = await one('SELECT name FROM users WHERE id = $1', [b.passenger_id]);
    if (b.__op === 'c') {
      await notify(ride.driver_id, 'booking', 'New booking', `${p.name} booked ${b.seats} seat(s): ${b.pickup_stop} → ${b.drop_stop}`, { rideId: ride.id, bookingId: b.id });
    } else if (b.status === 'cancelled' && (await once(`cancel:${b.id}`))) {
      await notify(ride.driver_id, 'booking', 'Booking cancelled', `${p.name} cancelled ${b.pickup_stop} → ${b.drop_stop}`, { rideId: ride.id });
    }
    emitTo(`ride:${ride.id}`, 'bookings-changed', { rideId: ride.id });
  },

  // CDC: ride row changed -> live seat counts, cache invalidation, trip start/end notices.
  async [T.cdcRides](r) {
    await bumpSearchVersion();
    forgetGeometry(r.id);
    io?.emit('seats', { rideId: r.id, seatsLeft: r.seats_left, status: r.status });
    emitTo(`ride:${r.id}`, 'ride-update', { rideId: r.id, seatsLeft: r.seats_left, status: r.status });
    if (r.status === 'active' && (await once(`start:${r.id}`))) {
      for (const pid of await passengersOf(r.id))
        await notify(pid, 'trip', 'Your trip has started', `${r.origin_name} → ${r.dest_name}. Track it live and share with family.`, { rideId: r.id });
    }
  },

  // CDC: driver profile changed -> run legacy verification or tell the driver the result.
  async [T.cdcDrivers](d) {
    if (d.status === 'pending') return verifyDriver(d.user_id);
    if (!(await once(`verify:${d.user_id}:${d.status}:${d.updated_at}`))) return;
    if (d.status === 'verified') await notify(d.user_id, 'verification', "You're verified ✅", 'You can now offer rides. Your rides show a Verified badge.');
    if (d.status === 'rejected') await notify(d.user_id, 'verification', 'Verification failed', d.reject_reason || 'Please check your details and try again.');
  },

  // CDC: escrow released -> tell the driver their wallet went up.
  async [T.cdcEscrow](e) {
    if (e.status !== 'released' || !(await once(`escrow:${e.id}`))) return;
    const r = await one(
      `SELECT r.driver_id, r.id AS ride_id, b.drop_stop FROM bookings b JOIN rides r ON r.id = b.ride_id WHERE b.id = $1`,
      [e.booking_id],
    );
    await notify(r.driver_id, 'wallet', `₹${e.amount} released to your wallet`, `Passenger dropped safely at ${r.drop_stop}.`, { rideId: r.ride_id });
    emitTo(`user:${r.driver_id}`, 'wallet-changed', {});
  },

  // App topic: live GPS point.
  async [T.gps](p) {
    const g = await rideGeometry(p.rideId);
    if (!g) return;
    const { distKm, kmAlong } = projectOnPolyline([p.lat, p.lng], g.polyline);
    emitTo(`ride:${p.rideId}`, 'position', { ...p, kmAlong, offRouteKm: distKm });

    if (distKm > DEVIATION_KM && (await once(`dev:${p.rideId}`, 60))) {
      m.deviations.inc();
      await produce(T.alerts, p.rideId, {
        type: 'ROUTE_DEVIATION', rideId: p.rideId, userId: g.driverId, lat: p.lat, lng: p.lng,
        distanceOffRouteKm: Math.round(distKm * 10) / 10, ts: p.ts,
      });
    }

    // "Driver is ~X min away" for passengers whose pickup is coming up.
    const waiting = await q(`SELECT id, passenger_id, pickup_stop, pickup_km FROM bookings WHERE ride_id = $1 AND status = 'booked'`, [p.rideId]);
    for (const b of waiting) {
      const stop = g.stops.find((s) => s.name === b.pickup_stop);
      if (!stop || b.pickup_km < kmAlong) continue;
      const km = haversineKm([p.lat, p.lng], [stop.lat, stop.lng]);
      if (km <= NEAR_PICKUP_KM && (await once(`near:${b.id}`))) {
        const min = Math.max(1, Math.round((km / 45) * 60));
        await notify(b.passenger_id, 'pickup', `Driver is ~${min} min away`, `Be ready at ${b.pickup_stop}.`, { rideId: p.rideId });
      }
    }
  },

  // App topic: SOS / deviation / arrival alerts -> store + admin control room.
  async [T.alerts](a) {
    const doc = { ...a, ts: new Date(a.ts || Date.now()), acknowledged: false };
    const { insertedId } = await mongo.collection('alerts').insertOne(doc);
    emitTo('admin', 'alert', { ...doc, _id: insertedId });
    if (a.type !== 'ARRIVED') emitTo(`ride:${a.rideId}`, 'alert', doc);
    log.warn({ type: a.type, rideId: a.rideId }, 'ALERT');
  },
};
