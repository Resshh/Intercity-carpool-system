// One-off: fetch real routes from OSRM for the seeded city pairs and save them,
// so the demo still works if the public OSRM server is slow or down.
import { writeFileSync } from 'node:fs';
import { osrmRoute, findTown } from '../src/routing.js';

const pairs = [
  ['Thiruvananthapuram', 'Pathanamthitta'],
  ['Thiruvananthapuram', 'Adoor'],
  ['Adoor', 'Pathanamthitta'],
  ['Thiruvananthapuram', 'Kochi'],
  ['Kochi', 'Kozhikode'],
  ['Kochi', 'Bengaluru'],
  ['Thiruvananthapuram', 'Chennai'],
];

const out = {};
for (const [a, b] of pairs) {
  const A = findTown(a), B = findTown(b);
  out[`${a}|${b}`] = await osrmRoute([[A.lat, A.lng], [B.lat, B.lng]], true);
  console.log(`${a} -> ${b}: ${out[`${a}|${b}`].map((r) => `${r.distanceKm} km`).join(', ')}`);
  await new Promise((r) => setTimeout(r, 1200)); // be polite to the public demo server
}
writeFileSync(new URL('../data/fallback-routes.json', import.meta.url), JSON.stringify(out));
process.exit(0);
