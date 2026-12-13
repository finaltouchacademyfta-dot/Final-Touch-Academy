/** Bearer-token check for the Command Center endpoints. */
import { timingSafeEqual, createHash } from 'node:crypto';
import { getConfig } from './config.mjs';

export function authorise(request) {
  const { apiToken } = getConfig();
  if (!apiToken) return { ok: false, status: 404 };
  const header = request.headers.get('authorization') ?? '';
  const given = header.startsWith('Bearer ') ? header.slice(7) : '';
  const a = createHash('sha256').update(given).digest();
  const b = createHash('sha256').update(apiToken).digest();
  return timingSafeEqual(a, b) && given ? { ok: true } : { ok: false, status: 401 };
}
