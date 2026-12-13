/**
 * Enquiry submission service shared by the JSON API (/api/enquiry) and the
 * no-JavaScript form posts on the booking pages.
 */
import { getConfig } from './config.mjs';
import { verifyFormToken, createFormToken } from './tokens.mjs';
import { rateLimit, hashAddress } from './ratelimit.mjs';
import { validateEnquiry, CONSENT_TEXT } from './validate.mjs';
import { openStore } from './store.mjs';
import { notify, sync, processDue, initialNotificationStatus, initialSyncStatus } from './notify.mjs';

let loopStarted = false;
function startRetryLoop(store, cfg) {
  if (loopStarted || process.env.DISABLE_RETRY_LOOP === 'true') return;
  loopStarted = true;
  const t = setInterval(() => { processDue(store, cfg).catch((e) => console.error('[fta] retry loop', e)); }, 60_000);
  t.unref?.();
}

export function newFormToken() { return createFormToken(getConfig().formSecret); }

export function clientAddress(request, fallback, trustProxy) {
  if (trustProxy) {
    const fwd = request.headers.get('x-forwarded-for');
    if (fwd) return fwd.split(',')[0].trim();
  }
  return fallback || 'unknown';
}

/**
 * @returns {Promise<{ status: number, body: object }>}
 * status 201 created | 200 duplicate | 400 rejected | 409 stale form | 422 invalid | 429 limited | 503 storage unavailable
 */
export async function submitEnquiry(raw, { address, ctx }) {
  const cfg = getConfig();

  // Spam protection: a hidden field people never see, and a signed timestamp.
  if (typeof raw.website === 'string' && raw.website.trim() !== '') return { status: 400, body: { ok: false, error: 'rejected' } };
  const token = verifyFormToken(cfg.formSecret, raw.formToken);
  if (!token.ok) return { status: 409, body: { ok: false, error: 'stale_form', formToken: newFormToken() } };
  if (token.age < cfg.minFillMs) return { status: 400, body: { ok: false, error: 'too_fast' } };

  const key = typeof raw.idempotencyKey === 'string' && /^[A-Za-z0-9-]{16,64}$/.test(raw.idempotencyKey) ? raw.idempotencyKey : null;
  if (!key) return { status: 400, body: { ok: false, error: 'rejected' } };

  // Validation errors are not counted towards the limit, so correcting a form never locks a family out.
  const { ok, value, errors } = validateEnquiry(raw, ctx);
  if (!ok) return { status: 422, body: { ok: false, error: 'invalid', errors } };

  const limited = rateLimit(hashAddress(cfg.formSecret, address), cfg.rateLimit);
  if (!limited.ok) return { status: 429, body: { ok: false, error: 'rate_limited', retryAfter: limited.retryAfter } };

  let store;
  try { store = await openStore(cfg.dataDir); } catch (e) {
    console.error('[fta] storage unavailable', e?.message ?? e);
    return { status: 503, body: { ok: false, error: 'storage_unavailable' } };
  }

  let result;
  try {
    result = store.create(value, { idempotencyKey: key, consentText: CONSENT_TEXT, notificationStatus: initialNotificationStatus(cfg), syncStatus: initialSyncStatus(cfg) });
  } catch (e) {
    console.error('[fta] could not save enquiry', e?.message ?? e);
    return { status: 503, body: { ok: false, error: 'storage_unavailable' } };
  }
  const { enquiry, duplicate } = result;
  startRetryLoop(store, cfg);

  let notification = enquiry.notification_status;
  if (!duplicate) {
    try { notification = await notify(store, cfg, enquiry.ref); } catch (e) { console.error('[fta] notify', e); notification = 'failed'; }
    sync(store, cfg, enquiry.ref).catch((e) => console.error('[fta] sync', e));
  }
  return { status: duplicate ? 200 : 201, body: { ok: true, ref: enquiry.ref, duplicate, notification } };
}
