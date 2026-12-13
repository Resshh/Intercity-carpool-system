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
import { etaAt } from './http.js';

/** "Mon, 14 Dec, 11:00" in India time, for notification text. */
export const when = (iso) =>
  new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false });

const once = (key, ttlSec = 86400) => redis.set(`once:${key}`, '1', 'EX', ttlSec, 'NX').then((r) => r === 'OK');
const passengersOf = (rideId) =>
  q(`SELECT DISTINCT passenger_id FROM bookings WHERE ride_id = $1 AND status <> 'cancelled'`, [rideId]).then((r) => r.map((x) => x.passenger_id));

const DEVIATION_KM = 2;
const NEAR_PICKUP_KM = 10;

/** Run every minute from server.js (not a Kafka topic): remind passengers about an hour before pickup. */
export async function remindUpcoming() {
  const due = await q(
    `SELECT b.id, b.passenger_id, b.pickup_stop, b.drop_stop, b.pickup_km, r.id AS ride_id, r.depart_at, r.duration_min, r.distance_km
     FROM bookings b JOIN rides r ON r.id = b.ride_id
     WHERE b.status = 'booked' AND r.status = 'scheduled' AND r.depart_at BETWEEN now() - interval '6 hours' AND now() + interval '1 hour'`,
  );
  for (const b of due) {
    const pickupAt = etaAt(b, b.pickup_km);
    const min = Math.round((new Date(pickupAt) - Date.now()) / 60000);
    if (min > 0 && min <= 60 && (await once(`remind:${b.id}`, 6 * 3600)))
      await notify(b.passenger_id, 'trip', `Your ride leaves ${b.pickup_stop} in ${min} min`, `Be at ${b.pickup_stop} by ${when(pickupAt)}. ${b.pickup_stop} → ${b.drop_stop}.`, { rideId: b.ride_id });
  }
}

export const handlers = {
  // CDC: a booking row was inserted/updated in Postgres.
  // Tells the driver and the passenger. Money values are re-read from Postgres (CDC encodes NUMERIC oddly).
  async [T.cdcBookings](b) {
    const ride = await one('SELECT * FROM rides WHERE id = $1', [b.ride_id]);
    const p = await one('SELECT name FROM users WHERE id = $1', [b.passenger_id]);
    const pay = await one('SELECT b.fare, e.paid_amount FROM bookings b LEFT JOIN escrow_payments e ON e.booking_id = b.id WHERE b.id = $1', [b.id]);
    const trip = `${b.pickup_stop} → ${b.drop_stop}`;
    if (b.__op === 'c') {
      await notify(ride.driver_id, 'booking', 'New booking', `${p.name} booked ${b.seats} seat(s): ${trip}`, { rideId: ride.id, bookingId: b.id });
      const money = pay?.paid_amount != null ? `₹${pay.paid_amount} paid.` : `Fare ₹${pay?.fare}.`;
      await notify(b.passenger_id, 'booking', 'Seat booked', `${trip}, pickup ${when(etaAt(ride, b.pickup_km))}. ${b.seats} seat(s). ${money}`, { rideId: ride.id, bookingId: b.id });
    } else if (b.status === 'cancelled' && (await once(`cancel:${b.id}`))) {
      const refund = pay?.paid_amount != null ? ` Your ₹${pay.paid_amount} is being refunded.` : '';
      if (ride.status === 'cancelled') {
        // The driver cancelled the whole ride: every passenger hears about it.
        await notify(b.passenger_id, 'booking', 'Your ride was cancelled by the driver', `${trip} on ${when(ride.depart_at)}.${refund} Search again for another ride.`, { bookingId: b.id });
      } else {
        await notify(ride.driver_id, 'booking', 'Booking cancelled', `${p.name} cancelled ${trip}`, { rideId: ride.id });
        await notify(b.passenger_id, 'booking', 'Booking cancelled', `${trip} on ${when(ride.depart_at)}.${refund}`, { bookingId: b.id });
      }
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
