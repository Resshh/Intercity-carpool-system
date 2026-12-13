// Seat booking and fair-fare recompute, shared by REST routes and the AI agent.
import { tx } from './db.js';
import { splitFares } from './fare.js';
import { activeBookings } from './rides-store.js';
import { HttpError } from './http.js';
import { m } from './metrics.js';

const fareInput = (ride) => ({ distanceKm: ride.distance_km, fuelCostPerKm: ride.fuel_cost_per_km, tollTotal: ride.toll_total });
const asSplit = (b) => ({ pickupKm: b.pickup_km, dropKm: b.drop_km, seats: b.seats });

/** Recompute every passenger's fair share after the car's occupancy changed. Held escrow follows the fare. */
export async function recomputeFares(c, ride) {
  const bookings = await activeBookings(ride.id, c);
  const fares = splitFares(fareInput(ride), bookings.map(asSplit));
  for (const [i, b] of bookings.entries()) {
    const total = fares[i] + Number(b.detour_fee);
    await c.query('UPDATE bookings SET fare = $2 WHERE id = $1', [b.id, total]);
    await c.query(`UPDATE escrow_payments SET amount = $2, updated_at = now() WHERE booking_id = $1 AND status = 'held'`, [b.id, total]);
  }
}

/** Find a stop on the ride by name (case-insensitive). */
export const stopOf = (ride, name) => ride.stops.find((s) => s.name.toLowerCase() === String(name).toLowerCase());

const BAG = ['none', 'small', 'medium', 'large'];

/** Every rule a booking must pass; also run before taking a payment. Returns the pickup and drop stops. */
export function checkBooking(ride, user, { pickup, drop, seats = 1, luggage = 'small' }) {
  if (!ride) throw new HttpError(404, 'Ride not found');
  if (ride.status !== 'scheduled' || new Date(ride.depart_at) <= new Date()) throw new HttpError(409, 'This ride is no longer open for booking');
  if (ride.driver_id === user.id) throw new HttpError(403, "You can't book your own ride");
  if (ride.seats_left < seats) throw new HttpError(409, `Only ${ride.seats_left} seat(s) left`);
  if (BAG.indexOf(luggage) > BAG.indexOf(ride.luggage_capacity)) throw new HttpError(400, `This car only has room for ${ride.luggage_capacity} bags`);
  const p = stopOf(ride, pickup), d = stopOf(ride, drop);
  if (!p || !d || p.km >= d.km) throw new HttpError(400, 'Pickup and drop must be stops on this ride, in order');
  return { p, d };
}

/** Check a booking and price it as if it were made now (the most this passenger can pay). */
export async function quoteBooking(ride, user, b) {
  const { p, d } = checkBooking(ride, user, b);
  const existing = await activeBookings(ride.id);
  const fare = splitFares(fareInput(ride), [...existing.map(asSplit), { pickupKm: p.km, dropKm: d.km, seats: b.seats || 1 }]).at(-1);
  return { p, d, fare };
}

/** Book seats: row-locks the ride so two people can't take the last seat.
 *  payment = { id, amount } from Razorpay; its id is UNIQUE, so one payment can never book twice. */
export async function bookSeat(user, rideId, { pickup, drop, seats = 1, luggage = 'small', detourFee = 0, payment = null }) {
  return tx(async (c) => {
    const ride = (await c.query('SELECT * FROM rides WHERE id = $1 FOR UPDATE', [rideId])).rows[0];
    const { p, d } = checkBooking(ride, user, { pickup, drop, seats, luggage });
    const b = (
      await c.query(
        `INSERT INTO bookings (ride_id, passenger_id, pickup_stop, drop_stop, pickup_km, drop_km, seats, luggage, fare, detour_fee)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,0,$9) RETURNING *`,
        [ride.id, user.id, p.name, d.name, p.km, d.km, seats, luggage, detourFee],
      )
    ).rows[0];
    await c.query(`INSERT INTO escrow_payments (booking_id, amount, razorpay_payment_id, paid_amount) VALUES ($1, 0, $2, $3)`, [b.id, payment?.id ?? null, payment?.amount ?? null]);
    await c.query('UPDATE rides SET seats_left = seats_left - $2 WHERE id = $1', [ride.id, seats]);
    await recomputeFares(c, ride);
    m.bookings.inc(seats);
    return (await c.query('SELECT * FROM bookings WHERE id = $1', [b.id])).rows[0];
  });
}
