import { Router } from 'express';
import { z } from 'zod';
import { one, q, mongo } from '../db.js';
import { encrypt, last4, mask } from '../crypto.js';
import { parse } from '../http.js';
import { driverRatings } from '../search.js';

const r = Router();

r.get('/me', async (req, res) => {
  const d = await one('SELECT * FROM driver_profiles WHERE user_id = $1', [req.user.id]);
  res.json({
    id: req.user.id, name: req.user.name, email: req.user.email, isAdmin: req.user.is_admin,
    driver: d && {
      status: d.status, rejectReason: d.reject_reason, license: mask(d.license_last4), vehicle: mask(d.vehicle_last4),
      vehicleModel: d.vehicle_model, seatsTotal: d.seats_total, luggageCapacity: d.luggage_capacity,
      preferences: { maxDetourMinutes: d.max_detour_minutes, minRatePerKm: d.min_rate_per_km, autoAcceptDetours: d.auto_accept_detours },
    },
    ...(await driverRatings([req.user.id]))[req.user.id],
  });
});

r.get('/me/bookings', async (req, res) => {
  res.json(
    await q(
      `SELECT b.*, r.origin_name, r.dest_name, r.depart_at, r.status AS ride_status, u.name AS driver_name, e.status AS payment_status,
              e.paid_amount, e.refunded_amount, r.distance_km, r.fuel_cost_per_km, r.toll_total
       FROM bookings b JOIN rides r ON r.id = b.ride_id JOIN users u ON u.id = r.driver_id
       LEFT JOIN escrow_payments e ON e.booking_id = b.id
       WHERE b.passenger_id = $1 ORDER BY r.depart_at DESC`,
      [req.user.id],
    ),
  );
});

r.get('/me/rides', async (req, res) => {
  res.json(
    await q(
      `SELECT r.id, r.origin_name, r.dest_name, r.depart_at, r.status, r.seats_total, r.seats_left, r.distance_km,
              COALESCE(json_agg(json_build_object('id', b.id, 'name', u.name, 'pickup', b.pickup_stop, 'drop', b.drop_stop,
                'seats', b.seats, 'fare', b.fare, 'status', b.status)) FILTER (WHERE b.id IS NOT NULL), '[]') AS passengers
       FROM rides r LEFT JOIN bookings b ON b.ride_id = r.id AND b.status <> 'cancelled' LEFT JOIN users u ON u.id = b.passenger_id
       WHERE r.driver_id = $1 GROUP BY r.id ORDER BY r.depart_at DESC`,
      [req.user.id],
    ),
  );
});

r.get('/me/wallet', async (req, res) => {
  const rows = await q(
    `SELECT e.id, e.amount, e.status, e.updated_at, b.pickup_stop, b.drop_stop, u.name AS passenger, r.id AS ride_id
     FROM escrow_payments e JOIN bookings b ON b.id = e.booking_id JOIN rides r ON r.id = b.ride_id JOIN users u ON u.id = b.passenger_id
     WHERE r.driver_id = $1 AND e.status IN ('held','released') ORDER BY e.updated_at DESC`,
    [req.user.id],
  );
  const sum = (s) => Math.round(rows.filter((x) => x.status === s).reduce((n, x) => n + x.amount, 0) * 100) / 100;
  res.json({ released: sum('released'), held: sum('held'), transactions: rows });
});

r.get('/me/notifications', async (req, res) => {
  res.json(await mongo.collection('notifications').find({ userId: req.user.id }).sort({ ts: -1 }).limit(50).toArray());
});

r.post('/me/notifications/read', async (req, res) => {
  await mongo.collection('notifications').updateMany({ userId: req.user.id, read: false }, { $set: { read: true } });
  res.json({ ok: true });
});

// Driver verification request. Saved as pending; Debezium CDC picks it up and the
// verification adapter checks it against the legacy transport authority (async).
const verification = z.object({
  licenseNo: z.string().trim().regex(/^[A-Z]{2}[-\s]?\d{2}[-\s]?\d{4}[-\s]?\d{4,7}$/i, 'format like KL07 2015 0012345'),
  dob: z.iso.date(),
  vehicleNo: z.string().trim().regex(/^[A-Z]{2}[-\s]?\d{1,2}[-\s]?[A-Z]{0,3}[-\s]?\d{1,4}$/i, 'format like KL 01 AB 1234'),
  vehicleModel: z.string().trim().min(2).max(60),
  seatsTotal: z.number().int().min(1).max(7),
  luggageCapacity: z.enum(['small', 'medium', 'large']),
});

r.post('/drivers/verification', async (req, res) => {
  const v = parse(verification, req.body);
  await one(
    `INSERT INTO driver_profiles (user_id, license_no_enc, license_last4, dob, vehicle_no_enc, vehicle_last4, vehicle_model, seats_total, luggage_capacity, status)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'pending')
     ON CONFLICT (user_id) DO UPDATE SET license_no_enc = EXCLUDED.license_no_enc, license_last4 = EXCLUDED.license_last4, dob = EXCLUDED.dob,
       vehicle_no_enc = EXCLUDED.vehicle_no_enc, vehicle_last4 = EXCLUDED.vehicle_last4, vehicle_model = EXCLUDED.vehicle_model,
       seats_total = EXCLUDED.seats_total, luggage_capacity = EXCLUDED.luggage_capacity, status = 'pending', reject_reason = NULL, updated_at = now()`,
    [req.user.id, encrypt(v.licenseNo), last4(v.licenseNo), v.dob, encrypt(v.vehicleNo), last4(v.vehicleNo), v.vehicleModel, v.seatsTotal, v.luggageCapacity],
  );
  res.status(202).json({ status: 'pending', message: 'Checking with the transport authority. We will notify you shortly.' });
});

r.patch('/drivers/preferences', async (req, res) => {
  const p = parse(
    z.object({ maxDetourMinutes: z.number().int().min(0).max(60), minRatePerKm: z.number().min(0).max(50), autoAcceptDetours: z.boolean() }),
    req.body,
  );
  const row = await one(
    `UPDATE driver_profiles SET max_detour_minutes = $2, min_rate_per_km = $3, auto_accept_detours = $4 WHERE user_id = $1 RETURNING user_id`,
    [req.user.id, p.maxDetourMinutes, p.minRatePerKm, p.autoAcceptDetours],
  );
  res.json({ ok: Boolean(row) });
});

export default r;
