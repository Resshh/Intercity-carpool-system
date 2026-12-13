import pg from 'pg';
import { MongoClient } from 'mongodb';
import { Redis } from 'ioredis';
import { cfg } from './config.js';

pg.types.setTypeParser(1700, parseFloat); // NUMERIC -> number

export const pool = new pg.Pool({ connectionString: cfg.databaseUrl, max: 10 });
export const q = async (text, params) => (await pool.query(text, params)).rows;
export const one = async (text, params) => (await pool.query(text, params)).rows[0];

/** Run fn inside a transaction with a dedicated client. */
export async function tx(fn) {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const out = await fn(c);
    await c.query('COMMIT');
    return out;
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
  }
}

const mongoClient = new MongoClient(cfg.mongoUrl);
export const mongo = mongoClient.db();

// lazyConnect: connects on the first command, so importing this module (e.g. in tests) opens no sockets.
export const redis = new Redis(cfg.redisUrl, { maxRetriesPerRequest: 2, lazyConnect: true });

export async function initStores() {
  await mongoClient.connect();
  await Promise.all([
    mongo.collection('gps_logs').createIndex({ rideId: 1, ts: -1 }),
    mongo.collection('reviews').createIndex({ toUserId: 1 }),
    mongo.collection('alerts').createIndex({ ts: -1 }),
    mongo.collection('notifications').createIndex({ userId: 1, ts: -1 }),
    mongo.collection('ai_conversations').createIndex({ userId: 1 }),
  ]);
}

export const closeStores = () => Promise.allSettled([pool.end(), mongoClient.close(), redis.quit()]);
