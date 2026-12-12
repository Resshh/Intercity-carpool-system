import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitFares, quoteFare } from './fare.js';

const ride = { distanceKm: 100, fuelCostPerKm: 7, tollTotal: 100 }; // 100 km x (7 + 1) = Rs 800 total

test('single rider for the whole route shares cost with the driver', () => {
  assert.deepEqual(splitFares(ride, [{ pickupKm: 0, dropKm: 100, seats: 1 }]), [400]);
});

test('two riders overlapping split the shared segment three ways', () => {
  // A: 0-100, B: 50-100. 0-50: driver + A -> A pays 200. 50-100: driver + A + B -> 400/3 each.
  const [a, b] = splitFares(ride, [
    { pickupKm: 0, dropKm: 100, seats: 1 },
    { pickupKm: 50, dropKm: 100, seats: 1 },
  ]);
  assert.equal(a, 333.33);
  assert.equal(b, 133.33);
});

test('rider on a partial segment pays only for the km they travel', () => {
  // 20-60 alone with driver: 40 km x 8 / 2 = 160
  assert.deepEqual(splitFares(ride, [{ pickupKm: 20, dropKm: 60, seats: 1 }]), [160]);
});

test('two seats in one booking count as two occupants', () => {
  // 0-100 with 2 seats: 800 / 3 occupants x 2 seats
  assert.deepEqual(splitFares(ride, [{ pickupKm: 0, dropKm: 100, seats: 2 }]), [533.33]);
});

test('quoteFare returns the fare for the new booking only', () => {
  assert.equal(quoteFare(ride, [{ pickupKm: 0, dropKm: 100, seats: 1 }], { pickupKm: 0, dropKm: 100, seats: 1 }), 266.67);
});
