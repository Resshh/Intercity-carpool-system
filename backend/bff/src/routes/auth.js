import { Router } from 'express';
import { z } from 'zod';
import { rateLimit } from 'express-rate-limit';
import { one, q } from '../db.js';
import { signToken } from '../auth.js';
import { parse, HttpError } from '../http.js';
import { cfg } from '../config.js';

const r = Router();
const limiter = rateLimit({ windowMs: 60_000, limit: 20, standardHeaders: true, legacyHeaders: false });
const phone = z.string().trim().regex(/^\+?\d{10,13}$/, 'enter a 10-digit phone number');
const MOCK_OTP = '123456'; // ponytail: mock OTP; plug an SMS provider (e.g. MSG91/Twilio) for production

r.post('/request-otp', limiter, (req, res) => {
  parse(z.object({ phone }), req.body);
  res.json({ sent: true, ...(cfg.dev && { hint: `Demo OTP is ${MOCK_OTP}` }) });
});

r.post('/verify-otp', limiter, async (req, res) => {
  const b = parse(z.object({ phone, otp: z.string(), name: z.string().trim().min(2).max(60).optional() }), req.body);
  if (b.otp !== MOCK_OTP) throw new HttpError(401, 'Wrong OTP');
  let user = await one('SELECT * FROM users WHERE phone = $1', [b.phone]);
  if (!user) {
    if (!b.name) throw new HttpError(400, 'New here? Enter your name to sign up.');
    user = await one('INSERT INTO users (name, phone) VALUES ($1, $2) RETURNING *', [b.name, b.phone]);
  }
  if (user.is_blocked) throw new HttpError(403, 'Account blocked');
  res.json({ token: signToken(user), user: { id: user.id, name: user.name, is_admin: user.is_admin } });
});

// Quick-login buttons on the demo login screen. Disabled in production.
r.get('/demo-users', async (_req, res) => {
  if (!cfg.dev) throw new HttpError(404, 'Not found');
  res.json(
    await q(`SELECT u.id, u.name, u.phone, u.is_admin, d.status AS driver_status
             FROM users u LEFT JOIN driver_profiles d ON d.user_id = u.id ORDER BY u.id LIMIT 10`),
  );
});

export default r;
