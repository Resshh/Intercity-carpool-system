import { z } from 'zod';

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/** Validate input with zod; throws 400 with a readable message. */
export function parse(schema, data) {
  const r = schema.safeParse(data);
  if (!r.success) throw new HttpError(400, r.error.issues.map((i) => `${i.path.join('.') || 'input'}: ${i.message}`).join('; '));
  return r.data;
}

export const id = z.coerce.number().int().positive();
export const townName = z.string().trim().min(2).max(60);

/** Estimated time the car reaches a km mark. */
export const etaAt = (ride, km) =>
  new Date(new Date(ride.depart_at).getTime() + (ride.duration_min * 60_000 * km) / Math.max(ride.distance_km, 1)).toISOString();
