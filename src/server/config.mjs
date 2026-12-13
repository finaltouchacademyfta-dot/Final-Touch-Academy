/**
 * Server configuration, read from environment variables at runtime.
 * Secrets never leave the server: nothing in this file is imported by
 * browser code.
 */
import { randomBytes } from 'node:crypto';

const env = (k, d = '') => (process.env[k] ?? d).trim();
const list = (k) => env(k).split(',').map((s) => s.trim()).filter(Boolean);
const num = (k, d) => { const n = Number(env(k)); return Number.isFinite(n) && n > 0 ? n : d; };

let generatedSecret = '';
function formSecret() {
  const s = env('FORM_SECRET');
  if (s) return s;
  if (!generatedSecret) {
    generatedSecret = randomBytes(32).toString('hex');
    console.warn('[fta] FORM_SECRET is not set. A temporary secret is in use; open forms will need a refresh after a restart.');
  }
  return generatedSecret;
}

export function getConfig() {
  const wa = {
    token: env('WHATSAPP_ACCESS_TOKEN'),
    phoneNumberId: env('WHATSAPP_PHONE_NUMBER_ID'),
    graphVersion: env('WHATSAPP_GRAPH_VERSION'),
    template: env('WHATSAPP_TEMPLATE_NAME'),
    templateLang: env('WHATSAPP_TEMPLATE_LANG', 'en'),
    recipients: list('WHATSAPP_STAFF_NUMBERS'),
    apiBase: env('WHATSAPP_API_BASE', 'https://graph.facebook.com').replace(/\/$/, ''),
  };
  const email = {
    apiKey: env('RESEND_API_KEY'),
    from: env('EMAIL_FROM'),
    to: list('STAFF_EMAILS'),
    apiBase: env('EMAIL_API_BASE', 'https://api.resend.com').replace(/\/$/, ''),
  };
  return {
    siteUrl: env('SITE_URL', 'https://finaltouch.academy'),
    dataDir: env('DATA_DIR', './data'),
    formSecret: formSecret(),
    trustProxy: env('TRUST_PROXY') === 'true',
    rateLimit: { max: num('RATE_LIMIT_MAX', 5), windowMs: num('RATE_LIMIT_WINDOW_MIN', 10) * 60_000 },
    minFillMs: num('FORM_MIN_FILL_SECONDS', 3) * 1000,
    maxAttempts: num('NOTIFY_MAX_ATTEMPTS', 6),
    backoffMinutes: env('NOTIFY_BACKOFF_MINUTES') ? list('NOTIFY_BACKOFF_MINUTES').map(Number).filter((n) => Number.isFinite(n) && n >= 0) : [1, 5, 15, 60, 180, 360],
    whatsapp: { ...wa, configured: !!(wa.token && wa.phoneNumberId && wa.graphVersion && wa.template && wa.recipients.length) },
    email: { ...email, configured: !!(email.apiKey && email.from && email.to.length) },
    commandCenter: { url: env('COMMAND_CENTER_WEBHOOK_URL'), secret: env('COMMAND_CENTER_WEBHOOK_SECRET') },
    apiToken: env('ENQUIRY_API_TOKEN'),
    staffDashboardUrl: env('STAFF_DASHBOARD_URL'),
  };
}
