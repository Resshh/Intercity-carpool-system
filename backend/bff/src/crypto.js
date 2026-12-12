// AES-256-GCM for license / vehicle numbers at rest. API only ever returns masked values.
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { cfg } from './config.js';

const key = Buffer.from(cfg.encryptionKey, 'hex');
if (key.length !== 32) throw new Error('ENCRYPTION_KEY must be 64 hex chars (32 bytes)');

export function encrypt(text) {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key, iv);
  const ct = Buffer.concat([c.update(String(text), 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), ct].map((b) => b.toString('base64')).join('.');
}

export function decrypt(blob) {
  const [iv, tag, ct] = blob.split('.').map((s) => Buffer.from(s, 'base64'));
  const d = createDecipheriv('aes-256-gcm', key, iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(ct), d.final()]).toString('utf8');
}

export const last4 = (s) => String(s).replace(/\s/g, '').slice(-4);
export const mask = (l4) => `••••${l4}`;
