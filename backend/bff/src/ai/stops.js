// AI intermediate-stop suggester. Candidates come from real data only (known towns on the route
// + OpenStreetMap places sampled along it); Gemini only chooses among them and explains why.
import { routeOptions } from '../routing.js';
import { haversineKm, polylineLengthKm } from '../geo.js';
import { redis } from '../db.js';
import { generate, aiEnabled } from './gemini.js';
import { reverseGeocode } from './geocode.js';
import { log } from '../logger.js';
import { m } from '../metrics.js';

const SAMPLE_EVERY_KM = 15, MAX_SAMPLES = 8;

async function sampledPlaces(route, known) {
  const scale = route.distanceKm / polylineLengthKm(route.polyline);
  const step = Math.max(SAMPLE_EVERY_KM, route.distanceKm / MAX_SAMPLES);
  const out = [];
  let acc = 0, km = 0;
  for (let i = 1; i < route.polyline.length - 1; i++) {
    const b = route.polyline[i];
    const d = haversineKm(route.polyline[i - 1], b);
    acc += d;
    km += d;
    if (acc < step) continue;
    acc = 0;
    try {
      const name = await reverseGeocode(b[0], b[1]);
      if (name && !known.has(name.toLowerCase())) {
        known.add(name.toLowerCase());
        out.push({ name, lat: b[0], lng: b[1], km: Math.round(km * scale * 10) / 10, source: 'openstreetmap' });
      }
    } catch (e) {
      log.warn({ err: e.message }, 'reverse geocode failed; using known towns only');
      break;
    }
  }
  return out;
}

export const candidatesKey = (from, to, idx) => `stops:${from}|${to}|${idx}`.toLowerCase();

/** Stops POST /rides will accept for this route: known towns + any places offered by the suggester. */
export async function allowedStops(from, to, idx, route) {
  const extra = JSON.parse((await redis.get(candidatesKey(from, to, idx))) || '[]');
  return [...route.stops, ...extra.filter((e) => !route.stops.some((s) => s.name === e.name))];
}

export async function suggestStops(from, to, routeIndex) {
  const { routes } = await routeOptions(from, to);
  const route = routes[routeIndex];
  if (!route) throw Object.assign(new Error('Pick one of the suggested routes'), { status: 400 });
  const ends = [route.stops[0], route.stops.at(-1)];
  const towns = route.stops.slice(1, -1).map((s) => ({ ...s, source: 'known-town' }));
  const places = await sampledPlaces(route, new Set(route.stops.map((s) => s.name.toLowerCase())));
  const candidates = [...towns, ...places].sort((a, b) => a.km - b.km);
  await redis.set(candidatesKey(from, to, routeIndex), JSON.stringify(places), 'EX', 86400);

  const fallback = () => ({ ai: false, stops: [...ends.slice(0, 1), ...towns.map((t) => ({ ...t, reason: 'Town on this route' })), ends[1]] });
  if (!aiEnabled() || candidates.length < 2) return { ...fallback(), candidates };

  try {
    m.aiTools.inc({ tool: 'suggest_stops' });
    const res = await generate({
      system:
        'You plan pickup/drop stops for an intercity carpool in India. Choose ONLY from the candidate list, by exact name. ' +
        'Prefer well-known towns, bus stands and highway junctions where a car can stop safely; spread stops along the route ' +
        '(not two within ~8 km); pick 4 to 7. Give a short, specific reason (max 12 words) for each.',
      contents: [{ role: 'user', parts: [{ text: `Route: ${from} -> ${to} (${route.distanceKm} km, ${route.label}).\nCandidates (km from start):\n${candidates.map((c) => `- ${c.name} (${c.km} km)`).join('\n')}` }] }],
      jsonSchema: {
        type: 'object',
        properties: { stops: { type: 'array', items: { type: 'object', properties: { name: { type: 'string' }, reason: { type: 'string' } }, required: ['name', 'reason'] } } },
        required: ['stops'],
      },
    });
    const picked = JSON.parse(res.text).stops;
    // Validate: names must exist in candidates (no invented places), keep route order, no duplicates.
    const byName = new Map(candidates.map((c) => [c.name.toLowerCase(), c]));
    const stops = [...new Map(picked.filter((p) => byName.has(p.name.toLowerCase())).map((p) => [p.name.toLowerCase(), { ...byName.get(p.name.toLowerCase()), reason: p.reason }])).values()].sort(
      (a, b) => a.km - b.km,
    );
    if (!stops.length) return { ...fallback(), candidates };
    return { ai: true, stops: [{ ...ends[0], reason: 'Start' }, ...stops, { ...ends[1], reason: 'Destination' }], candidates };
  } catch (e) {
    if (e.status === 503) throw e;
    log.warn({ err: e.message }, 'AI stop suggestion failed, using fallback');
    return { ...fallback(), candidates };
  }
}

