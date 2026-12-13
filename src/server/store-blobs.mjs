/**
 * Lead store for Netlify (Netlify Blobs, strongly consistent reads).
 * Same behaviour as the SQLite store: one record per enquiry, an event
 * history, idempotent submissions, the 15-minute duplicate rule, retry queues
 * and a per-address rate limit. Writes that must not collide use Blobs'
 * atomic "only if new" and "only if unchanged" writes.
 *
 * Keys in the "fta-enquiries" store:
 *   e/<ref>                 the enquiry (same row shape as SQLite)
 *   v/<ref>                 its event history
 *   k/<idempotency key>     -> { ref }
 *   d/<dedupe hash>         -> { ref, at }
 *   q/notification/<ref>    present while a staff notification is due
 *   q/sync/<ref>            present while a Command Center delivery is due
 *   r/<hashed address>      recent submission times, for the rate limit
 *
 * Inside Netlify the store is found automatically. Scripts run elsewhere can
 * reach it with NETLIFY_SITE_ID and NETLIFY_AUTH_TOKEN.
 */
import { getStore } from '@netlify/blobs';
import { DEDUPE_WINDOW_MS, makeRef, dedupeHash, newRow, UPDATABLE } from './store-common.mjs';

const NAME = 'fta-enquiries';
const ACTIVE = ['pending', 'failed'];

function blobs() {
  const fromEnvironment = !!(globalThis.netlifyBlobsContext || process.env.NETLIFY_BLOBS_CONTEXT);
  if (!fromEnvironment && process.env.NETLIFY_SITE_ID && process.env.NETLIFY_AUTH_TOKEN) {
    return getStore({ name: NAME, siteID: process.env.NETLIFY_SITE_ID, token: process.env.NETLIFY_AUTH_TOKEN });
  }
  return getStore({ name: NAME, consistency: 'strong' });
}

/** Read, change and write one key, retrying if another request changed it meanwhile. */
async function mutate(s, key, change, tries = 6) {
  for (let i = 0; i < tries; i++) {
    const cur = await s.getWithMetadata(key, { type: 'json' });
    const next = change(cur ? cur.data : null);
    if (next === undefined) return cur ? cur.data : null;
    const res = cur ? await s.setJSON(key, next, { onlyIfMatch: cur.etag }) : await s.setJSON(key, next, { onlyIfNew: true });
    if (res.modified) return next;
  }
  throw new Error(`Too many simultaneous changes to ${key}`);
}

const addEvent = (s, ref, type, detail = {}) =>
  mutate(s, `v/${ref}`, (list) => [...(list ?? []), { at: new Date().toISOString(), type, detail }]);

export function openBlobsStore() {
  return {
    driver: 'blobs',
    close() {},

    async create(v, { idempotencyKey, consentText, notificationStatus, syncStatus }, now = Date.now()) {
      const s = blobs();
      const same = await s.get(`k/${idempotencyKey}`, { type: 'json' });
      if (same?.ref) {
        const row = await s.get(`e/${same.ref}`, { type: 'json' });
        if (row) return { enquiry: row, duplicate: true };
      }
      const hash = dedupeHash(v);
      const recent = await s.get(`d/${hash}`, { type: 'json' });
      if (recent && Date.parse(recent.at) >= now - DEDUPE_WINDOW_MS) {
        const row = await s.get(`e/${recent.ref}`, { type: 'json' });
        if (row) { await addEvent(s, row.ref, 'duplicate_submission', { sourcePage: v.sourcePage }); return { enquiry: row, duplicate: true }; }
      }
      const at = new Date(now).toISOString();
      let row = null;
      for (let i = 0; i < 8 && !row; i++) {
        const candidate = newRow(makeRef(now), idempotencyKey, hash, v, { consentText, notificationStatus, syncStatus }, at);
        if ((await s.setJSON(`e/${candidate.ref}`, candidate, { onlyIfNew: true })).modified) row = candidate;
      }
      if (!row) throw new Error('Could not allocate an enquiry reference');
      // Two copies of the same submission arriving together: the first to claim the key wins.
      const claim = await s.setJSON(`k/${idempotencyKey}`, { ref: row.ref }, { onlyIfNew: true });
      if (!claim.modified) {
        const winner = await s.get(`k/${idempotencyKey}`, { type: 'json' });
        const winnerRow = winner?.ref && winner.ref !== row.ref ? await s.get(`e/${winner.ref}`, { type: 'json' }) : null;
        if (winnerRow) { await s.delete(`e/${row.ref}`); return { enquiry: winnerRow, duplicate: true }; }
      }
      await s.setJSON(`d/${hash}`, { ref: row.ref, at });
      await s.setJSON(`v/${row.ref}`, [{ at, type: 'created', detail: { sourcePage: v.sourcePage, intent: v.intent } }]);
      for (const kind of ['notification', 'sync']) if (ACTIVE.includes(row[`${kind}_status`])) await s.setJSON(`q/${kind}/${row.ref}`, { at });
      return { enquiry: row, duplicate: false };
    },

    async get(ref) { return (await blobs().get(`e/${ref}`, { type: 'json' })) ?? null; },
    async events(ref) { return (await blobs().get(`v/${ref}`, { type: 'json' })) ?? []; },
    async event(ref, type, detail) { await addEvent(blobs(), ref, type, detail); },

    /** Newest first. References begin with the UTC date (FTA-YYMMDD-…), so days are read newest first and only as far as needed. */
    async list({ status, since, limit = 50, offset = 0 } = {}) {
      const s = blobs();
      const max = Math.min(Math.max(limit, 1), 200);
      let skip = Math.max(offset, 0);
      const { blobs: items } = await s.list({ prefix: 'e/' });
      const byDay = new Map();
      for (const { key } of items) {
        const ref = key.slice(2); const day = ref.slice(4, 10);
        if (!byDay.has(day)) byDay.set(day, []);
        byDay.get(day).push(ref);
      }
      const sinceDay = since ? `${since.slice(2, 4)}${since.slice(5, 7)}${since.slice(8, 10)}` : null;
      const out = [];
      for (const day of [...byDay.keys()].sort().reverse()) {
        if (sinceDay && day < sinceDay) break;
        const rows = (await Promise.all(byDay.get(day).map((ref) => s.get(`e/${ref}`, { type: 'json' })))).filter(Boolean);
        rows.sort((a, b) => b.created_at.localeCompare(a.created_at));
        for (const row of rows) {
          if ((status && row.status !== status) || (since && row.created_at < since)) continue;
          if (skip > 0) { skip--; continue; }
          out.push(row);
          if (out.length >= max) return out;
        }
      }
      return out;
    },

    async update(ref, patch, actor = 'api') {
      const s = blobs();
      const sets = Object.entries(UPDATABLE).filter(([k]) => k in patch);
      if (!sets.length && !patch.note) return this.get(ref);
      if (sets.length) {
        await mutate(s, `e/${ref}`, (cur) => (cur ? { ...cur, ...Object.fromEntries(sets.map(([k, col]) => [col, patch[k] ?? null])), updated_at: new Date().toISOString() } : undefined));
      }
      await addEvent(s, ref, 'updated', { ...patch, actor });
      return this.get(ref);
    },

    async setDelivery(ref, kind, { status, attemptsDelta = 0, nextAt = null, error = null }) {
      const s = blobs(); const p = kind === 'sync' ? 'sync' : 'notification';
      await mutate(s, `e/${ref}`, (cur) => (cur ? {
        ...cur, [`${p}_status`]: status, [`${p}_attempts`]: (cur[`${p}_attempts`] ?? 0) + attemptsDelta,
        [`${p}_next_at`]: nextAt, [`${p}_last_error`]: error, updated_at: new Date().toISOString(),
      } : undefined));
      if (ACTIVE.includes(status)) await s.setJSON(`q/${p}/${ref}`, { at: new Date().toISOString() });
      else await s.delete(`q/${p}/${ref}`);
    },

    async due(kind, now = Date.now(), maxAttempts = 6) {
      const s = blobs(); const p = kind === 'sync' ? 'sync' : 'notification';
      const { blobs: items } = await s.list({ prefix: `q/${p}/` });
      const rows = (await Promise.all(items.map(({ key }) => s.get(`e/${key.slice(p.length + 3)}`, { type: 'json' })))).filter(Boolean);
      const at = new Date(now).toISOString();
      return rows
        .filter((r) => ACTIVE.includes(r[`${p}_status`]) && r[`${p}_attempts`] < maxAttempts && (!r[`${p}_next_at`] || r[`${p}_next_at`] <= at))
        .sort((a, b) => a.created_at.localeCompare(b.created_at))
        .slice(0, 25);
    },

    /** Sliding-window limit shared by every server instance. */
    async rateHit(key, { max, windowMs }, now = Date.now()) {
      let result = { ok: true };
      await mutate(blobs(), `r/${key}`, (cur) => {
        const hits = (cur?.hits ?? []).filter((t) => now - t < windowMs);
        if (hits.length >= max) { result = { ok: false, retryAfter: Math.ceil((windowMs - (now - hits[0])) / 1000) }; return { hits }; }
        result = { ok: true };
        return { hits: [...hits, now] };
      });
      return result;
    },
  };
}
