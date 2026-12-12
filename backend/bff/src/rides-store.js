// Shared ride/user loaders used by routes, guards, sockets and event handlers.
import { one, pool } from './db.js';

export const loadUser = (id) =>
  one(
    `SELECT u.*, d.status AS driver_status FROM users u LEFT JOIN driver_profiles d ON d.user_id = u.id WHERE u.id = $1`,
    [id],
  );

export const loadRide = (id) => one('SELECT * FROM rides WHERE id = $1', [id]);
export const loadBooking = (id) => one('SELECT * FROM bookings WHERE id = $1', [id]);

/** Bookings still counted for fare split. db = pool or a transaction client. */
export const activeBookings = async (rideId, db = pool) =>
  (await db.query(`SELECT * FROM bookings WHERE ride_id = $1 AND status <> 'cancelled' ORDER BY id`, [rideId])).rows;

/** Driver, any passenger with a booking, or an admin can view a ride's live data. */
export async function canViewRide(user, rideId) {
  if (user.is_admin) return true;
  const r = await one(
    `SELECT 1 FROM rides r WHERE r.id = $1 AND (r.driver_id = $2 OR EXISTS
       (SELECT 1 FROM bookings b WHERE b.ride_id = r.id AND b.passenger_id = $2 AND b.status <> 'cancelled'))`,
    [rideId, user.id],
  );
  return Boolean(r);
}

// Ride geometry cache for GPS checks (polyline never changes except via accepted detours).
const geo = new Map();
export async function rideGeometry(rideId) {
  if (!geo.has(rideId)) {
    const r = await one('SELECT route_polyline, stops, driver_id FROM rides WHERE id = $1', [rideId]);
    if (!r) return null;
    geo.set(rideId, { polyline: r.route_polyline, stops: r.stops, driverId: r.driver_id });
  }
  return geo.get(rideId);
}
export const forgetGeometry = (rideId) => geo.delete(rideId);
