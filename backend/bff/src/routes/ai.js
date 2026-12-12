import { Router } from 'express';
import { z } from 'zod';
import { rateLimit } from 'express-rate-limit';
import { parse, id, townName } from '../http.js';
import { requireVerifiedDriver } from '../auth.js';
import { chat } from '../ai/agent.js';
import { suggestStops } from '../ai/stops.js';
import { getDetour, driverDecision, passengerVote } from '../ai/detour.js';
import { aiEnabled } from '../ai/gemini.js';

const r = Router(); // mounted at /ai behind requireAuth
const limiter = rateLimit({ windowMs: 60_000, limit: 15, keyGenerator: (req) => String(req.user.id), standardHeaders: true, legacyHeaders: false });

r.get('/status', (_req, res) => res.json({ enabled: aiEnabled() }));

r.post('/chat', limiter, async (req, res) => {
  const b = parse(z.object({ conversationId: z.string().max(40).optional(), message: z.string().trim().min(1).max(1000) }), req.body);
  res.json(await chat(req.user, b));
});

r.post('/suggest-stops', limiter, requireVerifiedDriver, async (req, res) => {
  const b = parse(z.object({ from: townName, to: townName, routeIndex: z.number().int().min(0).max(2) }), req.body);
  res.json(await suggestStops(b.from, b.to, b.routeIndex));
});

const decision = z.object({ decision: z.enum(['accepted', 'rejected']) });
r.get('/detours/:id', async (req, res) => res.json(await getDetour(req.user, parse(id, req.params.id))));
r.post('/detours/:id/driver-decision', async (req, res) => res.json(await driverDecision(req.user, parse(id, req.params.id), parse(decision, req.body).decision)));
r.post('/detours/:id/vote', async (req, res) => res.json(await passengerVote(req.user, parse(id, req.params.id), parse(decision, req.body).decision)));

export default r;
