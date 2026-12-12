// Place name -> coordinates. Known towns first, then OpenStreetMap Nominatim (cached, 1 req/s policy).
import { cfg } from '../config.js';
import { cached } from '../cache.js';
import { findTown } from '../routing.js';

let last = 0;
async function nominatim(path) {
  const wait = last + 1100 - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  last = Date.now();
  const res = await fetch(`${cfg.nominatimUrl}${path}`, { headers: { 'User-Agent': 'RideSync-hackathon' }, signal: AbortSignal.timeout(6000) });
  if (!res.ok) throw new Error(`Nominatim ${res.status}`);
  return res.json();
}

export async function geocode(place) {
  const t = findTown(place);
  if (t) return { label: t.name, lat: t.lat, lng: t.lng };
  const { value } = await cached('geocode', `geo:${place.toLowerCase()}`, 7 * 86400, async () => {
    const [hit] = await nominatim(`/search?format=json&limit=1&countrycodes=in&q=${encodeURIComponent(place)}`);
    return hit ? { label: hit.display_name.split(',').slice(0, 2).join(',').trim(), lat: Number(hit.lat), lng: Number(hit.lon) } : null;
  });
  return value;
}

/** Town/village name near a point, or null. */
export async function reverseGeocode(lat, lng) {
  const { value } = await cached('geocode', `rev:${lat.toFixed(2)},${lng.toFixed(2)}`, 30 * 86400, async () => {
    const r = await nominatim(`/reverse?format=json&zoom=12&lat=${lat}&lon=${lng}`);
    const a = r.address || {};
    return { name: a.town || a.city || a.village || a.suburb || a.county || null };
  });
  return value.name;
}
