import http from 'node:http';
import { cfg } from './config.js';
import { log } from './logger.js';
import { initStores, closeStores, q } from './db.js';
import { createApp } from './app.js';
import { initRealtime } from './realtime.js';
import { startKafka } from './kafka.js';
import { handlers, remindUpcoming } from './events.js';
import { loadUser, canViewRide } from './rides-store.js';
import { m } from './metrics.js';

await initStores();
const server = http.createServer(createApp());
initRealtime(server, { corsOrigins: cfg.corsOrigins, loadUser, canViewRide });

// Event bus: retry in the background so the API still starts if Redpanda is slow to boot.
const connectKafka = () =>
  startKafka(handlers).catch((e) => {
    log.error({ err: e.message }, 'Kafka not ready, retrying in 5s');
    setTimeout(connectKafka, 5000);
  });
connectKafka();

// Active-trips gauge for Grafana.
setInterval(async () => {
  const [r] = await q(`SELECT count(*)::int AS n FROM rides WHERE status = 'active'`).catch(() => [{ n: 0 }]);
  m.activeTrips.set(r.n);
}, 5000).unref();

// Trip reminders about an hour before each passenger's pickup (deduplicated in Redis).
setInterval(() => remindUpcoming().catch((e) => log.warn({ err: e.message }, 'reminders failed')), 60_000).unref();

server.listen(cfg.port, '0.0.0.0', () => log.info(`RideSync BFF on http://localhost:${cfg.port}`));

for (const sig of ['SIGINT', 'SIGTERM'])
  process.on(sig, () => {
    server.close();
    closeStores().then(() => process.exit(0));
  });
