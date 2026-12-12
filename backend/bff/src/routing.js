// Highway routing: OSRM (free, OpenStreetMap) with Redis caching and a local fallback file.
import { readFileSync } from 'node:fs';
import { cfg } from './config.js';
import { cached } from './cache.js';
import { log } from './logger.js';
import { projectOnPolyline, haversineKm, polylineLengthKm } from './geo.js';

const load = (f) => JSON.parse(readFileSync(new URL(`../data/${f}`, import.meta.url)));
export const towns = load('towns.json');
let fallback = {};
try {
  fallback = load('fallback-routes.json');
} catch {
  log.warn('data/fallback-routes.json missing — run npm run routes:fetch');
}

export const findTown = (name) => towns.find((t) => t.name.toLowerCase() === String(name).trim().toLowerCase());

const STOP_RADIUS_KM = 3;

/** Known towns within 3 km of the route, in route order, with km from start. Origin/destination always included. */
export function candidateStops(polyline, originName, destName, totalKm) {
  const scale = totalKm / polylineLengthKm(polyline); // align geometry length with OSRM road distance
  const stops = towns
    .map((t) => ({ ...t, ...projectOnPolyline([t.lat, t.lng], polyline) }))
    .filter((t) => t.distKm <= STOP_RADIUS_KM && t.name !== originName && t.name !== destName)
    .map((t) => ({ name: t.name, lat: t.lat, lng: t.lng, km: Math.round(t.kmAlong * scale * 10) / 10 }));
  const o = findTown(originName), d = findTown(destName);
  return [
    { name: o.name, lat: o.lat, lng: o.lng, km: 0 },
    ...stops.filter((s) => s.km > 1 && s.km < totalKm - 1).sort((a, b) => a.km - b.km),
    { name: d.name, lat: d.lat, lng: d.lng, km: Math.round(totalKm * 10) / 10 },
  ];
}

/** Keep a point at least every 0.3 km: detailed enough for maps and 2 km deviation checks, small enough to store. */
function thin(poly) {
  const out = [poly[0]];
  for (let i = 1; i < poly.length - 1; i++) if (haversineKm(out.at(-1), poly[i]) >= 0.3) out.push(poly[i]);
  out.push(poly.at(-1));
  return out;
}

/** Call OSRM. waypoints = [[lat,lng], ...]. Returns routes as {polyline:[[lat,lng]], distanceKm, durationMin}. */
export async function osrmRoute(waypoints, alternatives = false) {
  const coords = waypoints.map(([lat, lng]) => `${lng},${lat}`).join(';');
  const url = `${cfg.osrmUrl}/route/v1/driving/${coords}?overview=full&geometries=geojson${alternatives ? '&alternatives=3' : ''}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(8000), headers: { 'User-Agent': 'RideSync-hackathon' } });
  if (!res.ok) throw new Error(`OSRM ${res.status}`);
  const data = await res.json();
  if (data.code !== 'Ok') throw new Error(`OSRM ${data.code}`);
  return data.routes.map((r) => ({
    polyline: thin(r.geometry.coordinates.map(([lng, lat]) => [Math.round(lat * 1e5) / 1e5, Math.round(lng * 1e5) / 1e5])),
    distanceKm: Math.round(r.distance / 100) / 10,
    durationMin: Math.round(r.duration / 60),
  }));
}

/** Label each alternative by a town only it passes through ("via Kottarakkara"). */
function labelRoutes(routes) {
  const sets = routes.map((r) => r.stops.slice(1, -1).map((s) => s.name));
  return routes.map((r, i) => {
    const unique = sets[i].filter((n) => !sets.some((other, j) => j !== i && other.includes(n)));
    const pick = unique.length ? unique : sets[i];
    return { ...r, label: pick.length ? `via ${pick[Math.floor(pick.length / 2)]}` : 'Direct' };
  });
}

/** Route options between two known towns. Cached 24h. */
export async function routeOptions(fromName, toName) {
  const from = findTown(fromName), to = findTown(toName);
  if (!from || !to) throw Object.assign(new Error('Unknown town'), { status: 400 });
  const { value, hit } = await cached('routes', `route:${from.name}|${to.name}`, 86400, async () => {
    let routes;
    try {
      routes = await osrmRoute([[from.lat, from.lng], [to.lat, to.lng]], true);
    } catch (e) {
      log.warn({ err: e.message }, 'OSRM unavailable, using fallback routes');
      routes = fallback[`${from.name}|${to.name}`];
      if (!routes) throw Object.assign(new Error('Routing service unavailable for this pair'), { status: 503 });
    }
    return labelRoutes(
      routes.slice(0, 3).map((r, index) => ({ index, ...r, stops: candidateStops(r.polyline, from.name, to.name, r.distanceKm) })),
    );
  });
  return { routes: value, cacheHit: hit };
}

/** Rough driving km for a point off the route (used when OSRM is down). */
export const detourEstimateKm = (offRouteKm) => 2 * offRouteKm * 1.3;
export { haversineKm };
