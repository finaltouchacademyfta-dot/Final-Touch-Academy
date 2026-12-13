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
  // A long-running Node server retries every minute; on Netlify a scheduled function does it (netlify/functions/retry-notifications.mjs).
  if (loopStarted || store.driver !== 'sqlite' || process.env.DISABLE_RETRY_LOOP === 'true') return;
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

  let store;
  try { store = await openStore(cfg.dataDir); } catch (e) {
    console.error('[fta] storage unavailable', e?.message ?? e);
    return { status: 503, body: { ok: false, error: 'storage_unavailable' } };
  }

  // On Netlify the limit is kept in the store, so it holds across every server instance.
  const addressKey = hashAddress(cfg.formSecret, address);
  let limited = { ok: true };
  try { limited = store.rateHit ? await store.rateHit(addressKey, cfg.rateLimit) : rateLimit(addressKey, cfg.rateLimit); }
  catch (e) { console.error('[fta] rate limit unavailable', e?.message ?? e); }
  if (!limited.ok) return { status: 429, body: { ok: false, error: 'rate_limited', retryAfter: limited.retryAfter } };

  let result;
  try {
    result = await store.create(value, { idempotencyKey: key, consentText: CONSENT_TEXT, notificationStatus: initialNotificationStatus(cfg), syncStatus: initialSyncStatus(cfg) });
  } catch (e) {
    console.error('[fta] could not save enquiry', e?.message ?? e);
    return { status: 503, body: { ok: false, error: 'storage_unavailable' } };
  }
  const { enquiry, duplicate } = result;
  startRetryLoop(store, cfg);

  let notification = enquiry.notification_status;
  if (!duplicate) {
    try { notification = await notify(store, cfg, enquiry.ref); } catch (e) { console.error('[fta] notify', e); notification = 'failed'; }
    const syncing = sync(store, cfg, enquiry.ref).catch((e) => console.error('[fta] sync', e));
    // A serverless function may stop once it answers, so there the delivery finishes first.
    if (store.driver !== 'sqlite') await syncing;
  }
  return { status: duplicate ? 200 : 201, body: { ok: true, ref: enquiry.ref, duplicate, notification } };
}
