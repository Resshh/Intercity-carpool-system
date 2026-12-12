import { Router } from 'express';
import { z } from 'zod';
import { rateLimit } from 'express-rate-limit';
import { one } from '../db.js';
import { signToken, hashPassword, verifyPassword } from '../auth.js';
import { parse, HttpError } from '../http.js';

const r = Router();
const limiter = rateLimit({ windowMs: 60_000, limit: 20, standardHeaders: true, legacyHeaders: false });
const email = z.string().trim().toLowerCase().pipe(z.email('enter a valid email'));
const password = z.string().min(8, 'password must be at least 8 characters').max(128);

const session = (user) => ({ token: signToken(user), user: { id: user.id, name: user.name, is_admin: user.is_admin } });

r.post('/signup', limiter, async (req, res) => {
  const b = parse(z.object({ name: z.string().trim().min(2).max(60), email, password }), req.body);
  const user = await one(
    'INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3) ON CONFLICT (email) DO NOTHING RETURNING *',
    [b.name, b.email, hashPassword(b.password)],
  );
  if (!user) throw new HttpError(409, 'An account with this email already exists. Log in instead.');
  res.status(201).json(session(user));
});

r.post('/login', limiter, async (req, res) => {
  const b = parse(z.object({ email, password: z.string().max(128) }), req.body);
  const user = await one('SELECT * FROM users WHERE email = $1', [b.email]);
  if (!user || !verifyPassword(b.password, user.password_hash)) throw new HttpError(401, 'Wrong email or password');
  if (user.is_blocked) throw new HttpError(403, 'Account blocked');
  res.json(session(user));
});

export default r;
