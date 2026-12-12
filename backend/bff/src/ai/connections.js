// Connecting rides (deterministic, not AI): ride A takes you from `from` to a transfer town S,
// ride B leaves S for `to` 15-120 min after A arrives. Ranked by arrival time, then total fare.
import { q } from '../db.js';
import { listOpenRides } from '../search.js';
import { quoteFare } from '../fare.js';
import { etaAt } from '../http.js';

const MIN_WAIT = 15, MAX_WAIT = 120;
const lc = (s) => s.toLowerCase();
const stop = (r, name) => r.stops.find((s) => lc(s.name) === lc(name));

export async function findConnections({ from, to, date, seats = 1 }) {
  const rides = await listOpenRides(date, seats);
  const ids = rides.map((r) => r.id);
  const booked = ids.length ? await q(`SELECT ride_id, pickup_km, drop_km, seats FROM bookings WHERE ride_id = ANY($1) AND status <> 'cancelled'`, [ids]) : [];
  const fare = (r, a, b) =>
    quoteFare(
      { distanceKm: r.distance_km, fuelCostPerKm: r.fuel_cost_per_km, tollTotal: r.toll_total },
      booked.filter((x) => x.ride_id === r.id).map((x) => ({ pickupKm: x.pickup_km, dropKm: x.drop_km, seats: x.seats })),
      { pickupKm: a.km, dropKm: b.km, seats },
    ) * seats;

  const options = [];
  for (const A of rides) {
    const p = stop(A, from);
    if (!p || stop(A, to)) continue; // direct rides are handled by normal search
    for (const S of A.stops.filter((s) => s.km > p.km)) {
      const arriveS = new Date(etaAt(A, S.km));
      for (const B of rides) {
        if (B.id === A.id) continue;
        const bS = stop(B, S.name), bTo = stop(B, to);
        if (!bS || !bTo || bS.km >= bTo.km) continue;
        const leaveS = new Date(etaAt(B, bS.km));
        const wait = (leaveS - arriveS) / 60000;
        if (wait < MIN_WAIT || wait > MAX_WAIT) continue;
        options.push({
          transferAt: S.name,
          waitMinutes: Math.round(wait),
          arriveAt: etaAt(B, bTo.km),
          totalFare: Math.round(fare(A, p, S) + fare(B, bS, bTo)),
          legs: [
            { rideId: A.id, driver: A.driver_name.split(' ')[0], vehicle: A.vehicle_model, from: p.name, to: S.name, departs: etaAt(A, p.km), arrives: arriveS.toISOString(), fare: Math.round(fare(A, p, S)) },
            { rideId: B.id, driver: B.driver_name.split(' ')[0], vehicle: B.vehicle_model, from: bS.name, to: bTo.name, departs: leaveS.toISOString(), arrives: etaAt(B, bTo.km), fare: Math.round(fare(B, bS, bTo)) },
          ],
        });
      }
    }
  }
  // One best option per (rideA, rideB) pair: the transfer with the shortest wait.
  const best = new Map();
  for (const o of options) {
    const k = `${o.legs[0].rideId}-${o.legs[1].rideId}`;
    if (!best.has(k) || o.waitMinutes < best.get(k).waitMinutes) best.set(k, o);
  }
  return [...best.values()].sort((a, b) => new Date(a.arriveAt) - new Date(b.arriveAt) || a.totalFare - b.totalFare).slice(0, 3);
}
