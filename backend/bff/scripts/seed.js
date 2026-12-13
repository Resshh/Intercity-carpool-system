// Demo data: users, verified drivers, Kerala + interstate rides (real OSRM routes), bookings, reviews.
// Safe to re-run: wipes and recreates everything.
import { pool, mongo, redis, initStores, closeStores, one } from '../src/db.js';
import { encrypt, last4 } from '../src/crypto.js';
import { routeOptions } from '../src/routing.js';
import { bookSeat } from '../src/booking-ops.js';
import { defaultFuelCostPerKm } from '../src/fare.js';
import { hashPassword } from '../src/auth.js';

const DEMO_PASSWORD = process.env.DEMO_PASSWORD;
if (!DEMO_PASSWORD || DEMO_PASSWORD.length < 8) throw new Error('Set DEMO_PASSWORD (8+ chars) in .env before seeding');

await initStores();
await pool.query('TRUNCATE detour_requests, escrow_payments, bookings, rides, driver_profiles, users RESTART IDENTITY CASCADE');
for (const c of ['gps_logs', 'reviews', 'alerts', 'notifications', 'ai_conversations']) await mongo.collection(c).deleteMany({});
await redis.flushdb();

// One admin, one verified driver, two passengers (Joseph becomes a driver in the verification demo).
const users = [['Meera Nair', true], ['Arun Kumar'], ['Anu Thomas'], ['Joseph Mathew']];
const emailOf = (name) => `${name.split(' ')[0].toLowerCase()}@ridesync.demo`;
const pwHash = hashPassword(DEMO_PASSWORD); // ponytail: one shared demo password, one hash
const U = {};
for (const [name, admin] of users)
  U[name.split(' ')[0]] = await one('INSERT INTO users (name, email, password_hash, is_admin) VALUES ($1,$2,$3,$4) RETURNING *', [name, emailOf(name), pwHash, Boolean(admin)]);

const drivers = [
  ['Arun', 'KL07 2015 0012344', 'KL 01 AB 1234', 'Maruti Swift Dzire', 4, 'medium', false],
];
for (const [n, lic, veh, model, seats, lug, auto] of drivers)
  await pool.query(
    `INSERT INTO driver_profiles (user_id, license_no_enc, license_last4, dob, vehicle_no_enc, vehicle_last4, vehicle_model, seats_total,
       luggage_capacity, status, auto_accept_detours) VALUES ($1,$2,$3,'1990-05-14',$4,$5,$6,$7,$8,'verified',$9)`,
    [U[n].id, encrypt(lic), last4(lic), encrypt(veh), last4(veh), model, seats, lug, auto],
  );

// Arun's detour rules: real detours off the highway and back take 25+ minutes, so allow up to 30.
await pool.query("UPDATE driver_profiles SET max_detour_minutes = 30 WHERE user_id = $1", [U.Arun.id]);

// Dates in India time, relative to today so the demo always has upcoming rides.
const istDate = (plusDays) => new Date(Date.now() + 5.5 * 3600e3 + plusDays * 86400e3).toISOString().slice(0, 10);
const at = (plusDays, hhmm) => `${istDate(plusDays)}T${hhmm}:00+05:30`;

async function ride(driver, from, to, routeIndex, depart, { seats = 3, toll = 0, keepStops } = {}) {
  const { routes } = await routeOptions(from, to);
  const r = routes[Math.min(routeIndex, routes.length - 1)];
  const stops = keepStops ? r.stops.filter((s, i) => i === 0 || i === r.stops.length - 1 || keepStops.includes(s.name)) : r.stops;
  return one(
    `INSERT INTO rides (driver_id, origin_name, dest_name, route_polyline, stops, distance_km, duration_min, depart_at, seats_total, seats_left,
       luggage_capacity, fuel_cost_per_km, toll_total) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$9,'medium',$10,$11) RETURNING *`,
    [U[driver].id, from, to, JSON.stringify(r.polyline), JSON.stringify(stops), r.distanceKm, r.durationMin, depart, seats, defaultFuelCostPerKm(), toll],
  );
}

// All rides are Arun's, spread out so they never overlap.
// Connecting-rides demo: TVM -> Adoor (arrives ~10:30), then Adoor -> Pathanamthitta at 11:00. Direct ride only at 15:00.
const tvmAdoor = await ride('Arun', 'Thiruvananthapuram', 'Adoor', 0, at(1, '09:00'));
await ride('Arun', 'Adoor', 'Pathanamthitta', 0, at(1, '11:00'));
await ride('Arun', 'Thiruvananthapuram', 'Pathanamthitta', 0, at(1, '15:00'));
const tvmKochi = await ride('Arun', 'Thiruvananthapuram', 'Kochi', 1, at(2, '07:00'), { toll: 120 });
// Live-trip demo ride (today, starts in 30 min).
const live = await ride('Arun', 'Thiruvananthapuram', 'Pathanamthitta', 0, new Date(Date.now() + 30 * 60e3).toISOString(), {
  keepStops: ['Kilimanoor', 'Kottarakkara', 'Adoor'],
});

await bookSeat(U.Anu, tvmAdoor.id, { pickup: 'Thiruvananthapuram', drop: 'Kottarakkara' });
await bookSeat(U.Joseph, tvmKochi.id, { pickup: 'Kollam', drop: 'Alappuzha', luggage: 'medium' });
await bookSeat(U.Anu, live.id, { pickup: 'Kilimanoor', drop: 'Adoor' });
await bookSeat(U.Joseph, live.id, { pickup: 'Thiruvananthapuram', drop: 'Pathanamthitta' });
// Seeded bookings count as already paid so the demo shows "Paid". No Razorpay payment id: refunds for these
// are never sent to Razorpay (settleRefunds skips rows without one).
await pool.query('UPDATE escrow_payments SET paid_amount = amount WHERE paid_amount IS NULL');

const reviews = [
  ['Arun', 'Anu', 5, 'Punctual and drove very safely on MC Road.'],
  ['Arun', 'Joseph', 4, 'Smooth ride, AC worked well.'],
  ['Arun', 'Anu', 5, 'Great conversation, on time.'],
];
await mongo.collection('reviews').insertMany(
  reviews.map(([to, from, rating, text], i) => ({ toUserId: U[to].id, fromUserId: U[from].id, rating, text, createdAt: new Date(Date.now() - (i + 1) * 86400e3) })),
);

console.log(`Seeded ${users.length} users (1 admin, 1 verified driver, 2 passengers), rides and bookings. Live-trip demo ride id: ${live.id}`);
console.log('Log in as <firstname>@ridesync.demo with DEMO_PASSWORD from .env (meera@ridesync.demo = admin).');
await closeStores();
process.exit(0);
