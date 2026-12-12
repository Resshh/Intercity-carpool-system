import { redis } from './db.js';
import { m } from './metrics.js';
import { log } from './logger.js';

/**
 * Read-through Redis cache. Returns { value, hit }.
 * Search results use a version key: bumping `search:ver` (done by the CDC consumer
 * on every ride change) makes all cached searches stale at once.
 */
export async function cached(cache, key, ttlSec, load) {
  const raw = await redis.get(key).catch(() => null);
  if (raw) {
    m.cacheHits.inc({ cache });
    log.debug({ cache, key }, 'cache hit');
    return { value: JSON.parse(raw), hit: true };
  }
  m.cacheMisses.inc({ cache });
  const value = await load();
  if (value !== undefined && value !== null) await redis.set(key, JSON.stringify(value), 'EX', ttlSec).catch(() => {});
  return { value, hit: false };
}

export const searchVersion = async () => (await redis.get('search:ver').catch(() => null)) || '0';
export const bumpSearchVersion = () => redis.incr('search:ver').catch(() => {});
