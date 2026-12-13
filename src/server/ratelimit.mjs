/** Small in-memory sliding-window rate limiter keyed by a hashed client address. */
import { createHash } from 'node:crypto';

const hits = new Map();

export function hashAddress(salt, address) {
  return createHash('sha256').update(`${salt}:${address || 'unknown'}`).digest('hex').slice(0, 32);
}

export function rateLimit(key, { max, windowMs }, now = Date.now()) {
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= max) {
    hits.set(key, recent);
    return { ok: false, retryAfter: Math.ceil((windowMs - (now - recent[0])) / 1000) };
  }
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 5000) for (const [k, v] of hits) if (!v.some((t) => now - t < windowMs)) hits.delete(k);
  return { ok: true };
}

export function resetRateLimits() { hits.clear(); }
