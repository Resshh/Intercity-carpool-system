// Anti-corruption layer for the legacy on-prem Transport Authority (Java/SOAP).
// Async (triggered by CDC), with timeout, retry + backoff and a circuit breaker so a slow
// or down legacy system never breaks RideSync.
import { cfg } from './config.js';
import { one } from './db.js';
import { decrypt } from './crypto.js';
import { log } from './logger.js';

const breaker = { failures: 0, openUntil: 0 };
const OPEN_AFTER = 3, OPEN_MS = 30_000;

const xmlEsc = (s) => String(s).replace(/[<>&'"]/g, (c) => `&#${c.charCodeAt(0)};`);

async function callSoap({ licenseNo, dob, vehicleNo }) {
  if (Date.now() < breaker.openUntil) throw new Error('circuit open');
  const body = `<?xml version="1.0"?><soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:ta="http://transport.gov.example/authority"><soapenv:Body><ta:VerifyDriver><ta:licenseNo>${xmlEsc(licenseNo)}</ta:licenseNo><ta:dob>${xmlEsc(dob)}</ta:dob><ta:vehicleNo>${xmlEsc(vehicleNo)}</ta:vehicleNo></ta:VerifyDriver></soapenv:Body></soapenv:Envelope>`;
  try {
    const res = await fetch(cfg.soapUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/xml; charset=utf-8', SOAPAction: 'VerifyDriver' },
      body,
      signal: AbortSignal.timeout(3000),
    });
    const xml = await res.text();
    if (!res.ok) throw new Error(`SOAP ${res.status}`);
    breaker.failures = 0;
    return {
      valid: /<(?:\w+:)?valid>true</.test(xml),
      reason: xml.match(/<(?:\w+:)?reason>([^<]*)</)?.[1] || '',
    };
  } catch (e) {
    if (++breaker.failures >= OPEN_AFTER) {
      breaker.openUntil = Date.now() + OPEN_MS;
      log.error('legacy SOAP circuit OPEN for 30s');
    }
    throw e;
  }
}

async function withRetry(fn, attempts = 3) {
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (e) {
      if (i >= attempts || e.message === 'circuit open') throw e;
      await new Promise((r) => setTimeout(r, 500 * 2 ** i));
    }
  }
}

/** Verify a pending driver profile against the legacy system and store the result. */
export async function verifyDriver(userId) {
  const p = await one('SELECT * FROM driver_profiles WHERE user_id = $1', [userId]);
  if (!p || p.status !== 'pending') return;
  try {
    const r = await withRetry(() =>
      callSoap({ licenseNo: decrypt(p.license_no_enc), dob: p.dob?.toISOString().slice(0, 10) || '', vehicleNo: decrypt(p.vehicle_no_enc) }),
    );
    await one(`UPDATE driver_profiles SET status = $2, reject_reason = $3, updated_at = now() WHERE user_id = $1 AND status = 'pending'`, [
      userId,
      r.valid ? 'verified' : 'rejected',
      r.valid ? null : r.reason,
    ]);
    log.info({ userId, valid: r.valid }, 'legacy verification done');
  } catch (e) {
    log.warn({ userId, err: e.message }, 'legacy verification failed, retrying in 30s');
    setTimeout(() => verifyDriver(userId).catch(() => {}), 30_000);
  }
}
