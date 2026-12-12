import client from 'prom-client';

export const registry = new client.Registry();
client.collectDefaultMetrics({ register: registry, prefix: 'ridesync_' });

const counter = (name, help, labelNames = []) => new client.Counter({ name, help, labelNames, registers: [registry] });

export const m = {
  http: new client.Histogram({
    name: 'ridesync_http_request_duration_seconds',
    help: 'BFF request duration',
    labelNames: ['method', 'route', 'status'],
    buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
    registers: [registry],
  }),
  bookings: counter('ridesync_bookings_total', 'Seats booked'),
  cacheHits: counter('ridesync_cache_hits_total', 'Cache hits', ['cache']),
  cacheMisses: counter('ridesync_cache_misses_total', 'Cache misses', ['cache']),
  deviations: counter('ridesync_route_deviation_total', 'GPS points more than 2 km off the planned route'),
  sos: counter('ridesync_sos_total', 'SOS button presses'),
  kafka: counter('ridesync_kafka_events_consumed_total', 'Kafka events consumed', ['topic']),
  aiTools: counter('ridesync_ai_tool_calls_total', 'AI agent tool calls', ['tool']),
  activeTrips: new client.Gauge({ name: 'ridesync_active_trips', help: 'Trips currently in progress', registers: [registry] }),
};
