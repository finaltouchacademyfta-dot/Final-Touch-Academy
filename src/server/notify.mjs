/**
 * Staff notification and Command Center delivery.
 *
 * WhatsApp: WhatsApp Business Platform (Cloud API) template message to the
 * staff numbers that have opted in. Business-initiated messages outside a
 * 24-hour customer service window must use an approved template, so a
 * template is required here (see docs/WHATSAPP-TEMPLATE.md).
 * Email (fallback): Resend's HTTP API.
 * Command Center: optional signed webhook.
 *
 * Statuses: not_configured | pending | sent | fallback_sent | failed (will retry) | gave_up
 */
import { createHmac } from 'node:crypto';
import { toRecord } from './store.mjs';
import { summarise } from './validate.mjs';

const TIMEOUT_MS = 8000;

const transient = (status) => status === 0 || status === 408 || status === 429 || status >= 500;
const clean = (s, n = 180) => (String(s ?? '').replace(/\s+/g, ' ').trim() || 'Not specified').slice(0, n);
const nextAt = (cfg, attempts) => { const b = cfg.backoffMinutes.length ? cfg.backoffMinutes : [1]; return new Date(Date.now() + b[Math.min(attempts, b.length - 1)] * 60_000).toISOString(); };

async function post(url, body, headers) {
  try {
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body, signal: AbortSignal.timeout(TIMEOUT_MS) });
    const text = await res.text();
    return { ok: res.ok, status: res.status, text: text.slice(0, 500) };
  } catch (e) {
    return { ok: false, status: 0, text: String(e?.name === 'TimeoutError' ? 'timeout' : e?.message ?? e).slice(0, 200) };
  }
}

/** Template parameters, in order: {{1}} ref … {{7}} country and time zone. */
export function templateParams(r) {
  const rec = toRecord(r);
  return [
    rec.ref,
    rec.intent === 'consultation' ? 'Consultation request' : 'Demo class request',
    [rec.programme.label, rec.level.label].filter(Boolean).join(', '),
    [...rec.subjects, rec.otherSubjects].filter(Boolean).join(', '),
    rec.contact.name,
    rec.contact.whatsapp,
    `${rec.location.country}, ${rec.location.timeZone}`,
  ].map((x) => clean(x));
}

async function sendWhatsApp(cfg, r) {
  const wa = cfg.whatsapp;
  const url = `${wa.apiBase}/${wa.graphVersion}/${wa.phoneNumberId}/messages`;
  const parameters = templateParams(r).map((text) => ({ type: 'text', text }));
  const results = [];
  for (const to of wa.recipients) {
    const body = JSON.stringify({ messaging_product: 'whatsapp', recipient_type: 'individual', to: to.replace(/\D/g, ''), type: 'template',
      template: { name: wa.template, language: { code: wa.templateLang }, components: [{ type: 'body', parameters }] } });
    results.push({ to: to.replace(/\d(?=\d{3})/g, '•'), ...(await post(url, body, { Authorization: `Bearer ${wa.token}` })) });
  }
  return { ok: results.some((x) => x.ok), transient: results.every((x) => x.ok || transient(x.status)), results };
}

function emailText(r, cfg) {
  const rec = toRecord(r);
  const lines = [
    `New ${rec.intent === 'consultation' ? 'consultation' : 'demo class'} enquiry ${rec.ref}`,
    `Received: ${rec.createdAt} (UTC)`,
    '',
    summarise({ ...rec, programmeLabel: rec.programme.label, levelLabel: rec.level.label, contactName: rec.contact.name, role: rec.contact.role, studentName: rec.student.name, country: rec.location.country, timeZone: rec.location.timeZone, days: rec.schedule.days, times: rec.schedule.times }, rec.ref)
      .split('\n').slice(1).join('\n'),
    `WhatsApp: ${rec.contact.whatsapp}`,
    rec.contact.email ? `Email: ${rec.contact.email}` : '',
    rec.challenges ? `\nLearning challenges:\n${rec.challenges}` : '',
    rec.mentorPreferences ? `\nMentor preferences:\n${rec.mentorPreferences}` : '',
    rec.message ? `\nMessage:\n${rec.message}` : '',
    `\nSource page: ${rec.sourcePage}`,
    `Consent: given ${rec.consent.at}`,
    cfg.staffDashboardUrl ? `\nOpen in dashboard: ${cfg.staffDashboardUrl}` : '',
  ];
  return lines.filter((l) => l !== '').join('\n');
}

async function sendEmail(cfg, r) {
  const e = cfg.email;
  const body = JSON.stringify({ from: e.from, to: e.to, subject: `New FTA enquiry ${r.ref}`, text: emailText(r, cfg) });
  const res = await post(`${e.apiBase}/emails`, body, { Authorization: `Bearer ${e.apiKey}`, 'Idempotency-Key': `fta-${r.ref}` });
  return { ...res, transient: !res.ok && transient(res.status) };
}

export function initialNotificationStatus(cfg) {
  return cfg.whatsapp.configured || cfg.email.configured ? 'pending' : 'not_configured';
}
export function initialSyncStatus(cfg) { return cfg.commandCenter.url ? 'pending' : 'not_configured'; }

/** One notification attempt for a stored enquiry. Safe to call again: a sent notification is never repeated. */
export async function notify(store, cfg, ref) {
  const r = await store.get(ref);
  if (!r || !['pending', 'failed'].includes(r.notification_status)) return r?.notification_status ?? 'missing';
  let retryable = false; let lastError = null;

  if (cfg.whatsapp.configured) {
    const wa = await sendWhatsApp(cfg, r);
    await store.event(ref, wa.ok ? 'notification_sent' : 'notification_failed', { channel: 'whatsapp', results: wa.results.map(({ to, status, ok, text }) => ({ to, status, ok, error: ok ? undefined : text })) });
    if (wa.ok) { await store.setDelivery(ref, 'notification', { status: 'sent', attemptsDelta: 1 }); return 'sent'; }
    retryable = wa.transient; lastError = `whatsapp: ${wa.results.map((x) => x.status).join(',')}`;
  }
  if (cfg.email.configured) {
    const em = await sendEmail(cfg, r);
    await store.event(ref, em.ok ? 'notification_sent' : 'notification_failed', { channel: 'email', status: em.status, error: em.ok ? undefined : em.text });
    if (em.ok) { await store.setDelivery(ref, 'notification', { status: cfg.whatsapp.configured ? 'fallback_sent' : 'sent', attemptsDelta: 1 }); return cfg.whatsapp.configured ? 'fallback_sent' : 'sent'; }
    retryable = retryable || em.transient;
    lastError = [lastError, `email: ${em.status}`].filter(Boolean).join('; ');
  }
  if (!cfg.whatsapp.configured && !cfg.email.configured) { await store.setDelivery(ref, 'notification', { status: 'not_configured' }); return 'not_configured'; }

  const attempts = r.notification_attempts + 1;
  const giveUp = !retryable || attempts >= cfg.maxAttempts;
  await store.setDelivery(ref, 'notification', { status: giveUp ? 'gave_up' : 'failed', attemptsDelta: 1, nextAt: giveUp ? null : nextAt(cfg, attempts - 1), error: lastError });
  return giveUp ? 'gave_up' : 'failed';
}

/** Deliver the enquiry to the Command Center webhook, if one is configured. */
export async function sync(store, cfg, ref) {
  const r = await store.get(ref);
  const cc = cfg.commandCenter;
  if (!r || !cc.url || !['pending', 'failed'].includes(r.sync_status)) return r?.sync_status ?? 'missing';
  const body = JSON.stringify({ event: 'enquiry.created', sentAt: new Date().toISOString(), enquiry: toRecord(r) });
  const headers = { 'X-FTA-Event': 'enquiry.created', 'Idempotency-Key': r.ref };
  if (cc.secret) headers['X-FTA-Signature'] = `sha256=${createHmac('sha256', cc.secret).update(body).digest('hex')}`;
  const res = await post(cc.url, body, headers);
  await store.event(ref, res.ok ? 'sync_sent' : 'sync_failed', { status: res.status, error: res.ok ? undefined : res.text });
  if (res.ok) { await store.setDelivery(ref, 'sync', { status: 'sent', attemptsDelta: 1 }); return 'sent'; }
  const attempts = r.sync_attempts + 1;
  const giveUp = !transient(res.status) || attempts >= cfg.maxAttempts;
  await store.setDelivery(ref, 'sync', { status: giveUp ? 'gave_up' : 'failed', attemptsDelta: 1, nextAt: giveUp ? null : nextAt(cfg, attempts - 1), error: `${res.status} ${res.text}`.slice(0, 300) });
  return giveUp ? 'gave_up' : 'failed';
}

/** Process everything that is due. Used by the in-process timer and by `npm run notifications:retry`. */
export async function processDue(store, cfg) {
  const out = { notifications: 0, syncs: 0 };
  for (const r of await store.due('notification', Date.now(), cfg.maxAttempts)) { await notify(store, cfg, r.ref); out.notifications++; }
  for (const r of await store.due('sync', Date.now(), cfg.maxAttempts)) { await sync(store, cfg, r.ref); out.syncs++; }
  return out;
}
