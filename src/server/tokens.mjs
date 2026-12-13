/** Signed form tokens: prove the form was served by us and measure fill time. */
import { createHmac, timingSafeEqual } from 'node:crypto';

const MAX_AGE_MS = 48 * 60 * 60 * 1000;
const sign = (secret, ts) => createHmac('sha256', secret).update(`form:${ts}`).digest('base64url');

export function createFormToken(secret, now = Date.now()) {
  return `${now}.${sign(secret, now)}`;
}

export function verifyFormToken(secret, token, now = Date.now()) {
  if (typeof token !== 'string' || !/^\d{10,16}\.[A-Za-z0-9_-]{20,}$/.test(token)) return { ok: false, reason: 'missing' };
  const [tsRaw, mac] = token.split('.');
  const ts = Number(tsRaw);
  const expected = Buffer.from(sign(secret, ts));
  const given = Buffer.from(mac);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return { ok: false, reason: 'invalid' };
  const age = now - ts;
  if (age < 0 || age > MAX_AGE_MS) return { ok: false, reason: 'expired' };
  return { ok: true, age };
}
