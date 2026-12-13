// Payment safety: Razorpay signature checks, who may verify an order, booking rules checked before charging,
// refund amounts, and that the fare charged up front is never less than what the rider finally owes.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';

// Dummy config: nothing below talks to a real database, Redis or Razorpay.
Object.assign(process.env, {
  DATABASE_URL: 'postgres://test@127.0.0.1:1/test', MONGO_URL: 'mongodb://127.0.0.1:1/test', REDIS_URL: 'redis://127.0.0.1:1',
  KAFKA_BROKERS: '127.0.0.1:1', JWT_SECRET: 'test-secret', ENCRYPTION_KEY: 'x'.repeat(64),
  RAZORPAY_KEY_ID: 'rzp_test_dummy', RAZORPAY_KEY_SECRET: 'test-razorpay-secret',
});
const { validSignature, refundOwed } = await import('./razorpay.js');
const { checkBooking } = await import('./booking-ops.js');
const { splitFares, quoteFare } = await import('./fare.js');
const payments = (await import('./routes/payments.js')).default;
const { redis, closeStores } = await import('./db.js');
const express = (await import('express')).default;

const sign = (orderId, paymentId) => createHmac('sha256', 'test-razorpay-secret').update(`${orderId}|${paymentId}`).digest('hex');

// ---- signature ----
test('accepts the signature Razorpay sends for this order and payment', () => {
  assert.equal(validSignature('order_1', 'pay_1', sign('order_1', 'pay_1')), true);
});

test('rejects a signature for a different payment, a tampered one, or junk', () => {
  assert.equal(validSignature('order_1', 'pay_2', sign('order_1', 'pay_1')), false);
  assert.equal(validSignature('order_1', 'pay_1', sign('order_1', 'pay_1').replace(/.$/, (c) => (c === 'a' ? 'b' : 'a'))), false);
  assert.equal(validSignature('order_1', 'pay_1', 'abc'), false);
});

// ---- booking rules (run before a payment is taken) ----
const ride = {
  id: 1, driver_id: 9, status: 'scheduled', seats_left: 2, luggage_capacity: 'medium', depart_at: new Date(Date.now() + 3600e3).toISOString(),
  stops: [{ name: 'Adoor', km: 0 }, { name: 'Omalloor', km: 10 }, { name: 'Pathanamthitta', km: 16 }],
};
const rider = { id: 5 };
const ok = { pickup: 'Adoor', drop: 'Pathanamthitta', seats: 1, luggage: 'small' };
const fails = (r, user, b, status) => assert.throws(() => checkBooking(r, user, b), (e) => e.status === status);

test('a valid booking passes and returns its stops', () => {
  const { p, d } = checkBooking(ride, rider, ok);
  assert.deepEqual([p.name, d.name], ['Adoor', 'Pathanamthitta']);
});

test('refuses departed, cancelled, own, full, oversized-luggage and backwards bookings', () => {
  fails({ ...ride, depart_at: new Date(Date.now() - 60e3).toISOString() }, rider, ok, 409);
  fails({ ...ride, status: 'cancelled' }, rider, ok, 409);
  fails(ride, { id: 9 }, ok, 403);
  fails(ride, rider, { ...ok, seats: 3 }, 409);
  fails(ride, rider, { ...ok, luggage: 'large' }, 400);
  fails(ride, rider, { ...ok, pickup: 'Pathanamthitta', drop: 'Adoor' }, 400);
  fails(ride, rider, { ...ok, pickup: 'Kochi' }, 400);
  fails(null, rider, ok, 404);
});

// ---- refunds ----
test('refund owed: all of it when cancelled, the fare difference when released, never twice', () => {
  assert.equal(refundOwed({ status: 'refunded', paid_amount: 252, amount: 189, refunded_amount: 0 }), 252);
  assert.equal(refundOwed({ status: 'released', paid_amount: 252, amount: 189, refunded_amount: 0 }), 63);
  assert.equal(refundOwed({ status: 'released', paid_amount: 252, amount: 189, refunded_amount: 63 }), 0);
  assert.equal(refundOwed({ status: 'held', paid_amount: 252, amount: 189, refunded_amount: 0 }), 0);
});

test('the fare charged up front is never below the final share when others join later', () => {
  const r = { distanceKm: 100, fuelCostPerKm: 7, tollTotal: 100 };
  const me = { pickupKm: 0, dropKm: 100, seats: 1 };
  const charged = quoteFare(r, [], me);
  for (const later of [[{ pickupKm: 0, dropKm: 100, seats: 1 }], [{ pickupKm: 50, dropKm: 100, seats: 2 }], [{ pickupKm: 20, dropKm: 60, seats: 1 }, { pickupKm: 40, dropKm: 90, seats: 1 }]]) {
    const final = splitFares(r, [me, ...later])[0];
    assert.ok(final <= charged, `final ${final} should not exceed charged ${charged}`);
  }
});

// ---- /payments/verify, against a fake Razorpay ----
const app = express();
app.use(express.json());
app.use((req, _res, next) => ((req.user = { id: 5, name: 'Test Rider' }), next()));
app.use(payments);
app.use((err, _req, res, _next) => res.status(err.status || 500).json({ error: err.message }));

let server, base;
const realFetch = globalThis.fetch;
let razorpay = {}; // path -> JSON the fake Razorpay returns
before(async () => {
  globalThis.fetch = (url, opts) => {
    if (!String(url).startsWith('https://api.razorpay.com')) return realFetch(url, opts);
    const body = razorpay[new URL(url).pathname.replace('/v1', '')];
    return Promise.resolve(new Response(JSON.stringify(body ?? { error: { description: 'not found' } }), { status: body ? 200 : 404 }));
  };
  await new Promise((r) => (server = app.listen(0, () => ((base = `http://127.0.0.1:${server.address().port}`), r()))));
});
after(async () => {
  globalThis.fetch = realFetch;
  server.close();
  redis.disconnect();
  await closeStores();
});

const verify = (body) => fetch(`${base}/payments/verify`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then(async (r) => ({ status: r.status, body: await r.json() }));

test('verify refuses a forged signature before calling Razorpay', async () => {
  razorpay = {};
  const r = await verify({ orderId: 'order_1', paymentId: 'pay_1', signature: 'forged' });
  assert.equal(r.status, 400);
});

test("verify refuses someone else's order even with a valid signature", async () => {
  razorpay = { '/orders/order_1': { id: 'order_1', amount: 25200, notes: { userId: '6' } } };
  const r = await verify({ orderId: 'order_1', paymentId: 'pay_1', signature: sign('order_1', 'pay_1') });
  assert.equal(r.status, 403);
});
