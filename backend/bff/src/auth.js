// JWT auth + route guards. Middlewares take loader functions so they can be tested without a database.
import jwt from 'jsonwebtoken';
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

/** scrypt with a random salt, stored as "salt:hash" (hex). */
export function hashPassword(password) {
  const salt = randomBytes(16);
  return `${salt.toString('hex')}:${scryptSync(password, salt, 64).toString('hex')}`;
}

export function verifyPassword(password, stored) {
  const [salt, hash] = String(stored || '').split(':');
  if (!salt || !hash) return false;
  const want = Buffer.from(hash, 'hex');
  return timingSafeEqual(scryptSync(password, Buffer.from(salt, 'hex'), want.length), want);
}
const secret = () => process.env.JWT_SECRET; // read directly so guards are testable without the full config

export const signToken = (user) => jwt.sign({ sub: user.id, adm: user.is_admin }, secret(), { expiresIn: '12h' });
export const signShareToken = (rideId) => jwt.sign({ ride: rideId, scope: 'track' }, secret(), { expiresIn: '24h' });

export function verifyShareToken(token, rideId) {
  try {
    const p = jwt.verify(token, secret());
    return p.scope === 'track' && Number(p.ride) === Number(rideId);
  } catch {
    return false;
  }
}

/** Decode a bearer JWT. Returns the user id or null. */
export function userIdFromToken(token) {
  try {
    const p = jwt.verify(token, secret());
    return p.scope ? null : p.sub; // share tokens are not login tokens
  } catch {
    return null;
  }
}

const fail = (res, status, error) => res.status(status).json({ error });

/** @param {(id:number)=>Promise<object|undefined>} loadUser returns user incl. is_admin, is_blocked, driver_status */
export const requireAuth = (loadUser) => async (req, res, next) => {
  const token = req.get('authorization')?.replace(/^Bearer /, '');
  const id = token && userIdFromToken(token);
  if (!id) return fail(res, 401, 'Login required');
  const user = await loadUser(id);
  if (!user) return fail(res, 401, 'Login required');
  if (user.is_blocked) return fail(res, 403, 'Account blocked');
  req.user = user;
  next();
};

export const requireAdmin = (req, res, next) => (req.user?.is_admin ? next() : fail(res, 403, 'Admins only'));

export const requireVerifiedDriver = (req, res, next) =>
  req.user?.driver_status === 'verified' ? next() : fail(res, 403, 'Verify your driving license and vehicle first');

/** Loads req.ride and allows only its driver. */
export const requireRideDriver = (loadRide) => async (req, res, next) => {
  const ride = await loadRide(Number(req.params.id));
  if (!ride) return fail(res, 404, 'Ride not found');
  if (ride.driver_id !== req.user.id) return fail(res, 403, 'Only this ride\'s driver can do that');
  req.ride = ride;
  next();
};

/** Loads req.booking and allows only its passenger. */
export const requireBookingPassenger = (loadBooking) => async (req, res, next) => {
  const booking = await loadBooking(Number(req.params.id));
  if (!booking) return fail(res, 404, 'Booking not found');
  if (booking.passenger_id !== req.user.id) return fail(res, 403, 'Only this booking\'s passenger can do that');
  req.booking = booking;
  next();
};
