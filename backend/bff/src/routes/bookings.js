import { Router } from 'express';
import { z } from 'zod';
import { mongo, tx, one } from '../db.js';
import { requireBookingPassenger } from '../auth.js';
import { parse, HttpError } from '../http.js';
import { loadBooking } from '../rides-store.js';
import { recomputeFares } from '../booking-ops.js';
import { produce, T } from '../kafka.js';
import { m } from '../metrics.js';
import { settleRefunds } from '../razorpay.js';

const r = Router();
const asPassenger = requireBookingPassenger(loadBooking);

r.post('/bookings/:id/sos', asPassenger, async (req, res) => {
  const b = parse(z.object({ lat: z.number().optional(), lng: z.number().optional(), note: z.string().max(200).optional() }), req.body || {});
  m.sos.inc();
  await produce(T.alerts, req.booking.ride_id, {
    type: 'SOS', rideId: req.booking.ride_id, bookingId: req.booking.id, userId: req.user.id, userName: req.user.name, ...b, ts: new Date().toISOString(),
  });
  res.status(202).json({ ok: true, message: 'SOS sent. Our safety team has been alerted.' });
});

// Passenger confirms safe arrival -> booking dropped -> escrow released to the driver (CDC pushes the wallet update).
r.post('/bookings/:id/arrived', asPassenger, async (req, res) => {
  if (!['booked', 'picked_up'].includes(req.booking.status)) throw new HttpError(409, `Booking is ${req.booking.status}`);
  await tx(async (c) => {
    await c.query(`UPDATE bookings SET status = 'dropped' WHERE id = $1`, [req.booking.id]);
    await c.query(`UPDATE escrow_payments SET status = 'released', updated_at = now() WHERE booking_id = $1 AND status = 'held'`, [req.booking.id]);
  });
  await settleRefunds([req.booking.id]); // fare dropped since paying (others joined)? refund the difference
  await produce(T.alerts, req.booking.ride_id, {
    type: 'ARRIVED', rideId: req.booking.ride_id, userId: req.user.id, userName: req.user.name, stop: req.booking.drop_stop, ts: new Date().toISOString(),
  });
  res.json({ ok: true, status: 'dropped' });
});

r.post('/bookings/:id/cancel', asPassenger, async (req, res) => {
  if (req.booking.status !== 'booked') throw new HttpError(409, 'Only upcoming bookings can be cancelled');
  await tx(async (c) => {
    const ride = (await c.query('SELECT * FROM rides WHERE id = $1 FOR UPDATE', [req.booking.ride_id])).rows[0];
    await c.query(`UPDATE bookings SET status = 'cancelled' WHERE id = $1`, [req.booking.id]);
    await c.query(`UPDATE escrow_payments SET status = 'refunded', updated_at = now() WHERE booking_id = $1`, [req.booking.id]);
    await c.query('UPDATE rides SET seats_left = seats_left + $2 WHERE id = $1', [ride.id, req.booking.seats]);
    await recomputeFares(c, ride); // remaining passengers now share the cost differently
  });
  await settleRefunds([req.booking.id]);
  res.json({ ok: true, status: 'cancelled', refunded: true });
});

r.post('/bookings/:id/review', asPassenger, async (req, res) => {
  const b = parse(z.object({ rating: z.number().int().min(1).max(5), text: z.string().trim().max(500).default('') }), req.body);
  if (req.booking.status !== 'dropped') throw new HttpError(409, 'You can review after the trip');
  const ride = await one('SELECT driver_id FROM rides WHERE id = $1', [req.booking.ride_id]);
  await mongo.collection('reviews').updateOne(
    { bookingId: req.booking.id },
    { $set: { rideId: req.booking.ride_id, fromUserId: req.user.id, toUserId: ride.driver_id, rating: b.rating, text: b.text, createdAt: new Date() } },
    { upsert: true },
  );
  res.status(201).json({ ok: true });
});

export default r;
