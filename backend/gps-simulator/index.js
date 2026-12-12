// Usage: npm run sim -- --ride 8 [--email arun@ridesync.demo] [--offroute] [--km 1.5] [--every 2000]
// Logs in as the driver, starts the ride, then posts a GPS point every 2 s along the planned route.
// --offroute bends the car ~4 km away from the route for a while (triggers the deviation alert).
import { parseArgs } from 'node:util';

const { values: a } = parseArgs({
  options: {
    ride: { type: 'string' },
    email: { type: 'string', default: 'arun@ridesync.demo' },
    password: { type: 'string', default: process.env.DEMO_PASSWORD },
    api: { type: 'string', default: process.env.API_URL || 'http://localhost:4000' },
    offroute: { type: 'boolean', default: false },
    km: { type: 'string', default: '1.5' }, // km travelled per tick (sped up for demos)
    every: { type: 'string', default: '2000' },
  },
});
if (!a.ride) throw new Error('Pass --ride <id>');

const call = async (path, opts = {}, token) => {
  const res = await fetch(a.api + path, {
    ...opts,
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: opts.body && JSON.stringify(opts.body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${path}: ${res.status} ${data.error || ''}`);
  return data;
};

if (!a.password) throw new Error('Set DEMO_PASSWORD in .env or pass --password');
const { token } = await call('/auth/login', { method: 'POST', body: { email: a.email, password: a.password } });
const live = await call(`/rides/${a.ride}/live`, {}, token);
if (live.status === 'scheduled') await call(`/rides/${a.ride}/start`, { method: 'POST' }, token);
console.log(`Driving ride #${a.ride}: ${live.origin} -> ${live.destination} (${live.polyline.length} route points)`);

const hav = ([la1, lo1], [la2, lo2]) => {
  const r = (d) => (d * Math.PI) / 180;
  const h = Math.sin(r(la2 - la1) / 2) ** 2 + Math.cos(r(la1)) * Math.cos(r(la2)) * Math.sin(r(lo2 - lo1) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
};

// Resample the route to one point per tick.
const step = Number(a.km);
const pts = [live.polyline[0]];
let acc = 0;
for (let i = 1; i < live.polyline.length; i++) {
  acc += hav(live.polyline[i - 1], live.polyline[i]);
  if (acc >= step) {
    pts.push(live.polyline[i]);
    acc = 0;
  }
}
pts.push(live.polyline.at(-1));

const detourFrom = Math.floor(pts.length * 0.3), detourTo = detourFrom + 8;
for (const [i, [lat, lng]] of pts.entries()) {
  const off = a.offroute && i >= detourFrom && i < detourTo ? 0.04 * Math.sin((Math.PI * (i - detourFrom + 1)) / 9) : 0; // up to ~4 km east
  const p = { lat: lat + off * 0.3, lng: lng + off, speed: 55 + Math.round(Math.random() * 20) };
  await call(`/rides/${a.ride}/gps`, { method: 'POST', body: p }, token);
  process.stdout.write(`\r${i + 1}/${pts.length} ${p.lat.toFixed(4)},${p.lng.toFixed(4)}${off ? '  <- OFF ROUTE' : '              '}`);
  await new Promise((r) => setTimeout(r, Number(a.every)));
}
console.log('\nArrived. Passengers can now tap "Arrived safely".');
