// Razorpay (test mode) over its REST API: orders, signature check, capture, refunds. No SDK needed.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { cfg } from './config.js';
import { q } from './db.js';
import { HttpError } from './http.js';
import { log } from './logger.js';
import { notify } from './realtime.js';

export const razorpayEnabled = () => Boolean(cfg.razorpayKeyId && cfg.razorpayKeySecret);

async function rzp(method, path, body) {
  if (!razorpayEnabled()) throw new HttpError(503, 'Payments are not configured');
  const res = await fetch(`https://api.razorpay.com/v1${path}`, {
    method,
    headers: {
      authorization: `Basic ${Buffer.from(`${cfg.razorpayKeyId}:${cfg.razorpayKeySecret}`).toString('base64')}`,
      'content-type': 'application/json',
    },
    body: body && JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    log.warn({ path, status: res.status, error: data.error?.description }, 'razorpay call failed');
    throw new HttpError(502, 'The payment service is unavailable, please try again');
  }
  return data;
}

/** Amounts are in rupees here and paise at Razorpay. notes are stored on the order and read back on verify. */
export const createOrder = (rupees, receipt, notes) => rzp('POST', '/orders', { amount: Math.round(rupees * 100), currency: 'INR', receipt, notes });
export const getOrder = (id) => rzp('GET', `/orders/${encodeURIComponent(id)}`);

/** Checkout's handler signature: HMAC-SHA256(order_id|payment_id) with the key secret. */
export function validSignature(orderId, paymentId, signature) {
  const want = Buffer.from(createHmac('sha256', cfg.razorpayKeySecret).update(`${orderId}|${paymentId}`).digest('hex'));
  const got = Buffer.from(String(signature));
  return got.length === want.length && timingSafeEqual(got, want);
}

/** Make sure the payment belongs to the order and is captured (accounts set to manual capture leave it 'authorized'). */
export async function capture(paymentId, order) {
  const p = await rzp('GET', `/payments/${encodeURIComponent(paymentId)}`);
  if (p.order_id !== order.id || p.amount !== order.amount) throw new HttpError(400, 'Payment does not match this order');
  if (p.status === 'authorized') await rzp('POST', `/payments/${encodeURIComponent(paymentId)}/capture`, { amount: p.amount, currency: p.currency });
  else if (p.status !== 'captured') throw new HttpError(402, 'Payment was not completed');
}

export const refund = (paymentId, rupees) => rzp('POST', `/payments/${encodeURIComponent(paymentId)}/refund`, { amount: Math.round(rupees * 100) });

/** Rupees still owed back on one escrow row: everything if refunded, paid minus final fare if released, minus refunds already made. */
export function refundOwed(e) {
  const due = e.status === 'refunded' ? e.paid_amount : e.status === 'released' ? e.paid_amount - e.amount : 0;
  return Math.max(0, Math.round((due - e.refunded_amount) * 100) / 100);
}

/**
 * Give back what a paid booking is owed once its escrow leaves 'held':
 * cancelled -> everything paid; released -> paid minus the final fare (fares drop as more people share the car).
 * Runs after the DB change commits; a failed refund is logged and retried the next time this runs for that booking.
 * ponytail: no background retry job; add one if refunds fail in practice.
 */
export async function settleRefunds(bookingIds) {
  const rows = await q(
    `SELECT e.id, e.status, e.amount, e.paid_amount, e.refunded_amount, e.razorpay_payment_id, b.passenger_id, b.pickup_stop, b.drop_stop
     FROM escrow_payments e JOIN bookings b ON b.id = e.booking_id
     WHERE e.booking_id = ANY($1) AND e.razorpay_payment_id IS NOT NULL AND e.status <> 'held'`,
    [bookingIds],
  );
  for (const e of rows) {
    const owed = refundOwed(e);
    if (owed < 1) continue;
    try {
      await refund(e.razorpay_payment_id, owed);
      await q('UPDATE escrow_payments SET refunded_amount = refunded_amount + $2 WHERE id = $1', [e.id, owed]);
      const trip = `${e.pickup_stop} → ${e.drop_stop}`;
      if (e.status === 'refunded') await notify(e.passenger_id, 'payment', `Refund of ₹${owed} issued`, `${trip}. It reaches your account in 5–7 working days.`);
      else await notify(e.passenger_id, 'payment', `₹${owed} refunded to you`, `More people shared your ride ${trip}, so your share went down.`);
    } catch (err) {
      log.error({ escrowId: e.id, owed, err: err.message }, 'refund failed');
    }
  }
}
