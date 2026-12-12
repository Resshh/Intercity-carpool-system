import { Router } from 'express';
import { ObjectId } from 'mongodb';
import { q, one, mongo } from '../db.js';
import { parse, id, HttpError } from '../http.js';

const r = Router(); // mounted behind requireAuth + requireAdmin

r.get('/alerts', async (_req, res) => {
  res.json(await mongo.collection('alerts').find({ type: { $ne: 'ARRIVED' } }).sort({ ts: -1 }).limit(100).toArray());
});

r.post('/alerts/:alertId/ack', async (req, res) => {
  if (!ObjectId.isValid(req.params.alertId)) throw new HttpError(400, 'Bad alert id');
  await mongo.collection('alerts').updateOne({ _id: new ObjectId(req.params.alertId) }, { $set: { acknowledged: true, ackBy: req.user.id, ackAt: new Date() } });
  res.json({ ok: true });
});

r.get('/users', async (_req, res) => {
  res.json(
    await q(
      `SELECT u.id, u.name, u.email, u.is_admin, u.is_blocked, u.created_at, d.status AS driver_status, d.vehicle_model,
              (SELECT count(*) FROM rides WHERE driver_id = u.id)::int AS rides_offered,
              (SELECT count(*) FROM bookings WHERE passenger_id = u.id)::int AS bookings_made
       FROM users u LEFT JOIN driver_profiles d ON d.user_id = u.id ORDER BY u.id`,
    ),
  );
});

const userAction = (sql) => async (req, res) => {
  const userId = parse(id, req.params.id);
  if (userId === req.user.id) throw new HttpError(400, "You can't change your own account here");
  const row = await one(sql, [userId]);
  if (!row) throw new HttpError(404, 'User or driver profile not found');
  res.json({ ok: true });
};

r.post('/users/:id/block', userAction('UPDATE users SET is_blocked = TRUE WHERE id = $1 RETURNING id'));
r.post('/users/:id/unblock', userAction('UPDATE users SET is_blocked = FALSE WHERE id = $1 RETURNING id'));
r.post(
  '/users/:id/unverify',
  userAction(`UPDATE driver_profiles SET status = 'rejected', reject_reason = 'Unverified by RideSync safety team', updated_at = now() WHERE user_id = $1 RETURNING user_id`),
);

export default r;
