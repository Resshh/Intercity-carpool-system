// Socket.io: authenticated real-time push. Rooms: user:<id>, ride:<id>, admin.
import { Server } from 'socket.io';
import { userIdFromToken, verifyShareToken } from './auth.js';
import { mongo } from './db.js';
import { log } from './logger.js';

export let io;

export function initRealtime(httpServer, { corsOrigins, loadUser, canViewRide }) {
  io = new Server(httpServer, { cors: { origin: corsOrigins.length ? corsOrigins : true } });

  io.use(async (socket, next) => {
    const { token, shareToken, rideId } = socket.handshake.auth || {};
    if (shareToken && verifyShareToken(shareToken, rideId)) {
      socket.data.trackOnly = Number(rideId); // family member: read-only, one ride
      return next();
    }
    const id = token && userIdFromToken(token);
    const user = id && (await loadUser(id));
    if (!user || user.is_blocked) return next(new Error('unauthorized'));
    socket.data.user = user;
    next();
  });

  io.on('connection', (socket) => {
    const { user, trackOnly } = socket.data;
    if (trackOnly) return socket.join(`ride:${trackOnly}`);
    socket.join(`user:${user.id}`);
    if (user.is_admin) socket.join('admin');
    socket.on('ride:join', async (rideId, ack) => {
      const allowed = await canViewRide(user, Number(rideId));
      if (allowed) socket.join(`ride:${Number(rideId)}`);
      ack?.({ ok: allowed });
    });
    socket.on('ride:leave', (rideId) => socket.leave(`ride:${Number(rideId)}`));
  });
}

export const emitTo = (room, event, payload) => io?.to(room).emit(event, payload);

/** Save to the user's inbox (Mongo) and push it live. */
export async function notify(userId, type, title, body, data = {}) {
  const doc = { userId, type, title, body, data, ts: new Date(), read: false };
  await mongo.collection('notifications').insertOne(doc);
  emitTo(`user:${userId}`, 'notification', doc);
  log.info({ userId, type }, `notify: ${title}`);
}
