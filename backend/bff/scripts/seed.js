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

const users = [['Meera Nair', true], ['Arun Kumar'], ['Priya Menon'], ['Rahul Varghese'], ['Fathima Rasheed'], ['Anu Thomas'], ['Joseph Mathew'], ['Divya Pillai']];
const emailOf = (name) => `${name.split(' ')[0].toLowerCase()}@ridesync.demo`;
const pwHash = hashPassword(DEMO_PASSWORD); // ponytail: one shared demo password, one hash
const U = {};
for (const [name, admin] of users)
  U[name.split(' ')[0]] = await one('INSERT INTO users (name, email, password_hash, is_admin) VALUES ($1,$2,$3,$4) RETURNING *', [name, emailOf(name), pwHash, Boolean(admin)]);

const drivers = [
  ['Arun', 'KL07 2015 0012344', 'KL 01 AB 1234', 'Maruti Swift Dzire', 4, 'medium', false],
  ['Priya', 'KL03 2018 0045672', 'KL 03 C 4521', 'Hyundai Creta', 4, 'large', false],
  ['Rahul', 'KL07 2012 0098768', 'KL 07 BZ 9087', 'Toyota Innova', 6, 'large', false],
  ['Fathima', 'KL11 2019 0034560', 'KL 11 AK 7788', 'Honda City', 4, 'medium', true],
];
for (const [n, lic, veh, model, seats, lug, auto] of drivers)
  await pool.query(
    `INSERT INTO driver_profiles (user_id, license_no_enc, license_last4, dob, vehicle_no_enc, vehicle_last4, vehicle_model, seats_total,
       luggage_capacity, status, auto_accept_detours) VALUES ($1,$2,$3,'1990-05-14',$4,$5,$6,$7,$8,'verified',$9)`,
    [U[n].id, encrypt(lic), last4(lic), encrypt(veh), last4(veh), model, seats, lug, auto],
  );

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

// Connecting-rides demo: Arun TVM -> Adoor (arrives ~10:30), Priya Adoor -> Pathanamthitta at 11:00. Direct ride only at 15:00.
const tvmAdoor = await ride('Arun', 'Thiruvananthapuram', 'Adoor', 0, at(1, '09:00'));
await ride('Priya', 'Adoor', 'Pathanamthitta', 0, at(1, '11:00'));
await ride('Rahul', 'Thiruvananthapuram', 'Pathanamthitta', 0, at(1, '15:00'), { seats: 5 });
const tvmKochi = await ride('Fathima', 'Thiruvananthapuram', 'Kochi', 1, at(1, '07:00'), { toll: 120 });
await ride('Rahul', 'Kochi', 'Kozhikode', 0, at(2, '06:30'), { seats: 5, toll: 85 });
await ride('Arun', 'Kochi', 'Bengaluru', 0, at(3, '05:30'), { toll: 640 });
await ride('Priya', 'Thiruvananthapuram', 'Chennai', 0, at(3, '04:00'), { toll: 910 });
// Live-trip demo ride (today, starts in 30 min).
const live = await ride('Arun', 'Thiruvananthapuram', 'Pathanamthitta', 0, new Date(Date.now() + 30 * 60e3).toISOString(), {
  keepStops: ['Kilimanoor', 'Kottarakkara', 'Adoor'],
});

await bookSeat(U.Anu, tvmAdoor.id, { pickup: 'Thiruvananthapuram', drop: 'Kottarakkara' });
await bookSeat(U.Joseph, tvmKochi.id, { pickup: 'Kollam', drop: 'Alappuzha', luggage: 'medium' });
await bookSeat(U.Anu, live.id, { pickup: 'Kilimanoor', drop: 'Adoor' });
await bookSeat(U.Divya, live.id, { pickup: 'Thiruvananthapuram', drop: 'Pathanamthitta' });
// Seeded bookings count as already paid so the demo shows "Paid". No Razorpay payment id: refunds for these
// are never sent to Razorpay (settleRefunds skips rows without one).
await pool.query('UPDATE escrow_payments SET paid_amount = amount WHERE paid_amount IS NULL');

const reviews = [
  ['Arun', 'Anu', 5, 'Punctual and drove very safely on MC Road.'],
  ['Arun', 'Joseph', 4, 'Smooth ride, AC worked well.'],
  ['Priya', 'Divya', 5, 'Lots of luggage space, very friendly.'],
  ['Rahul', 'Anu', 4, 'Comfortable Innova, slight delay at pickup.'],
  ['Fathima', 'Joseph', 5, 'Great conversation, on time.'],
];
await mongo.collection('reviews').insertMany(
  reviews.map(([to, from, rating, text], i) => ({ toUserId: U[to].id, fromUserId: U[from].id, rating, text, createdAt: new Date(Date.now() - (i + 1) * 86400e3) })),
);

console.log(`Seeded ${users.length} users, 4 verified drivers, rides and bookings. Live-trip demo ride id: ${live.id}`);
console.log('Log in as <firstname>@ridesync.demo with DEMO_PASSWORD from .env (meera@ridesync.demo = admin).');
await closeStores();
process.exit(0);
