// Razorpay checkout for seat bookings: create an order for the quoted fare, then verify the payment and book.
import { Router } from 'express';
import { z } from 'zod';
import { one } from '../db.js';
import { parse, townName, HttpError } from '../http.js';
import { bookSeat, quoteBooking } from '../booking-ops.js';
import { loadRide } from '../rides-store.js';
import { cfg } from '../config.js';
import { log } from '../logger.js';
import { createOrder, getOrder, validSignature, capture, refund } from '../razorpay.js';

const r = Router();

const bookingBody = z.object({
  rideId: z.number().int().positive(),
  pickup: townName,
  drop: townName,
  seats: z.number().int().min(1).max(6).default(1),
  luggage: z.enum(['none', 'small', 'medium', 'large']).default('small'),
});

// Charges the fare quoted now: the most this passenger can pay. Fares only drop as others join; the difference is refunded on arrival.
r.post('/payments/order', async (req, res) => {
  const b = parse(bookingBody, req.body);
  const ride = await loadRide(b.rideId);
  const { p, d, fare } = await quoteBooking(ride, req.user, b);
  // The booking details live on the order at Razorpay, so verify never trusts the client for them.
  const order = await createOrder(fare, `ride${ride.id}-u${req.user.id}-${Date.now()}`, {
    userId: String(req.user.id), rideId: String(ride.id), pickup: p.name, drop: d.name, seats: String(b.seats), luggage: b.luggage,
  });
  res.status(201).json({ orderId: order.id, amount: order.amount, currency: order.currency, keyId: cfg.razorpayKeyId, name: req.user.name, email: req.user.email });
});

r.post('/payments/verify', async (req, res) => {
  const b = parse(z.object({ orderId: z.string().min(1).max(64), paymentId: z.string().min(1).max(64), signature: z.string().min(1).max(256) }), req.body);
  if (!validSignature(b.orderId, b.paymentId, b.signature)) throw new HttpError(400, 'Payment could not be verified');
  const already = () => one('SELECT b.* FROM bookings b JOIN escrow_payments e ON e.booking_id = b.id WHERE e.razorpay_payment_id = $1', [b.paymentId]);
  const done = await already();
  if (done) return res.json(done); // retried verify: same booking, no second charge or seat

  const order = await getOrder(b.orderId);
  if (order.notes?.userId !== String(req.user.id)) throw new HttpError(403, 'This payment belongs to another account');
  await capture(b.paymentId, order);
  const paid = order.amount / 100;
  const n = order.notes;
  try {
    const booking = await bookSeat(req.user, Number(n.rideId), {
      pickup: n.pickup, drop: n.drop, seats: Number(n.seats), luggage: n.luggage, payment: { id: b.paymentId, amount: paid },
    });
    res.status(201).json(booking);
  } catch (e) {
    if (e.code === '23505') return res.json(await already()); // a parallel verify booked it first
    // Paid but the seat is gone (or the ride changed): give the money back.
    await refund(b.paymentId, paid).catch((err) => log.error({ paymentId: b.paymentId, err: err.message }, 'refund after failed booking failed'));
    throw new HttpError(e.status || 409, `${e.message}. Your payment of ₹${paid} has been refunded.`);
  }
});

export default r;
