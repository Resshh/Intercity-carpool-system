import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import pinoHttp from 'pino-http';
import { randomUUID, timingSafeEqual } from 'node:crypto';
import { cfg } from './config.js';
import { log } from './logger.js';
import { registry, m } from './metrics.js';
import { pool, mongo, redis } from './db.js';
import { requireAuth, requireAdmin, verifyShareToken } from './auth.js';
import { loadUser } from './rides-store.js';
import { emitTo } from './realtime.js';
import { HttpError } from './http.js';
import { towns } from './routing.js';
import authRoutes from './routes/auth.js';
import rideRoutes, { liveData, publicRides } from './routes/rides.js';
import bookingRoutes from './routes/bookings.js';
import paymentRoutes from './routes/payments.js';
import meRoutes from './routes/me.js';
import adminRoutes from './routes/admin.js';
import aiRoutes from './routes/ai.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(cors({ origin: cfg.corsOrigins.length ? cfg.corsOrigins : true, exposedHeaders: ['X-Cache', 'X-Search-Ms'] }));
  app.use(express.json({ limit: '100kb' }));
  app.use(pinoHttp({ logger: log, genReqId: (req) => req.get('x-request-id') || randomUUID(), autoLogging: { ignore: (req) => req.url === '/metrics' } }));

  // Metrics per route template (not raw URL) to keep label cardinality low.
  app.use((req, res, next) => {
    const end = m.http.startTimer();
    res.on('finish', () => end({ method: req.method, route: req.route?.path ? `${req.baseUrl}${req.route.path}` : 'unmatched', status: res.statusCode }));
    next();
  });

  // ---- Public ----
  app.get('/health', async (_req, res) => {
    const check = async (fn) => fn().then(() => 'up', () => 'down');
    const status = {
      postgres: await check(() => pool.query('SELECT 1')),
      mongo: await check(() => mongo.command({ ping: 1 })),
      redis: await check(() => redis.ping()),
    };
    res.status(Object.values(status).every((s) => s === 'up') ? 200 : 503).json(status);
  });
  app.get('/metrics', async (_req, res) => res.type(registry.contentType).send(await registry.metrics()));
  app.use('/auth', authRoutes);

  // Family share link: read-only live trip, validated by a signed share token.
  app.get('/track/:id', async (req, res) => {
    if (!verifyShareToken(String(req.query.token || ''), req.params.id)) throw new HttpError(401, 'This tracking link is invalid or expired');
    res.json(await liveData(Number(req.params.id), false));
  });

  // Grafana alert webhook -> admin control room (shared secret).
  app.post('/hooks/grafana', (req, res) => {
    const got = Buffer.from(req.get('authorization')?.replace(/^Bearer /, '') || '');
    const want = Buffer.from(cfg.alertWebhookSecret);
    if (!want.length || got.length !== want.length || !timingSafeEqual(got, want)) throw new HttpError(401, 'Bad webhook secret');
    for (const a of req.body?.alerts || [])
      emitTo('admin', 'grafana-alert', { status: a.status, name: a.labels?.alertname, summary: a.annotations?.summary, startsAt: a.startsAt });
    log.warn({ alerts: req.body?.alerts?.map((a) => a.labels?.alertname) }, 'Grafana alert received');
    res.json({ ok: true });
  });

  // Public: town names for the search box on the logged-out home page.
  app.get('/towns', (_req, res) => res.json(towns.map((t) => t.name).sort()));
  app.use(publicRides);

  // ---- Everything below requires login ----
  app.use(requireAuth(loadUser));
  app.use('/admin', requireAdmin, adminRoutes);
  app.use('/ai', aiRoutes);
  app.use(rideRoutes);
  app.use(bookingRoutes);
  app.use(paymentRoutes);
  app.use(meRoutes);

  app.use((_req, _res, next) => next(new HttpError(404, 'Not found')));
  app.use((err, req, res, _next) => {
    const status = err.status || err.statusCode || 500;
    if (status >= 500) req.log.error({ err }, 'request failed');
    // Our own HttpErrors carry safe, user-facing messages (e.g. "AI is busy"); anything else stays generic.
    res.status(status).json({ error: status >= 500 && !(err instanceof HttpError) ? 'Something went wrong' : err.message });
  });
  return app;
}
