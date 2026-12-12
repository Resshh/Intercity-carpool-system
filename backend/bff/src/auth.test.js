import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

process.env.JWT_SECRET ||= 'test-secret';
const { signToken, hashPassword, verifyPassword, requireAuth, requireAdmin, requireVerifiedDriver, requireRideDriver } = await import('./auth.js');
const express = (await import('express')).default;

const users = {
  1: { id: 1, is_admin: true, driver_status: null },
  2: { id: 2, is_admin: false, driver_status: null }, // passenger, not a driver
  3: { id: 3, is_admin: false, driver_status: 'verified' },
  4: { id: 4, is_admin: false, is_blocked: true },
};
const rides = { 10: { id: 10, driver_id: 3 } };

const app = express();
const auth = requireAuth(async (id) => users[id]);
const ok = (_req, res) => res.json({ ok: true });
app.get('/me', auth, ok);
app.get('/admin/users', auth, requireAdmin, ok);
app.post('/rides', auth, requireVerifiedDriver, ok);
app.post('/rides/:id/start', auth, requireRideDriver(async (id) => rides[id]), ok);

let server, base;
before(() => new Promise((r) => (server = app.listen(0, () => ((base = `http://127.0.0.1:${server.address().port}`), r())))));
after(() => server.close());

const call = (method, path, userId) =>
  fetch(base + path, { method, headers: userId ? { authorization: `Bearer ${signToken(users[userId])}` } : {} }).then((r) => r.status);

test('password hash verifies only the right password', () => {
  const h = hashPassword('correct horse');
  assert.ok(verifyPassword('correct horse', h));
  assert.ok(!verifyPassword('wrong horse', h));
  assert.ok(!verifyPassword('x', null));
  assert.notEqual(h, hashPassword('correct horse')); // salted
});
test('no token -> 401', async () => assert.equal(await call('GET', '/me'), 401));
test('bad token -> 401', async () => {
  const s = await fetch(base + '/me', { headers: { authorization: 'Bearer nope' } }).then((r) => r.status);
  assert.equal(s, 401);
});
test('valid token -> 200', async () => assert.equal(await call('GET', '/me', 2), 200));
test('blocked user -> 403', async () => assert.equal(await call('GET', '/me', 4), 403));
test('passenger on admin route -> 403', async () => assert.equal(await call('GET', '/admin/users', 2), 403));
test('admin on admin route -> 200', async () => assert.equal(await call('GET', '/admin/users', 1), 200));
test('unverified user posting a ride -> 403', async () => assert.equal(await call('POST', '/rides', 2), 403));
test('verified driver posting a ride -> 200', async () => assert.equal(await call('POST', '/rides', 3), 200));
test('non-owner starting a ride -> 403', async () => assert.equal(await call('POST', '/rides/10/start', 2), 403));
test('owner starting a ride -> 200', async () => assert.equal(await call('POST', '/rides/10/start', 3), 200));
