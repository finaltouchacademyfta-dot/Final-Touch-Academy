#!/usr/bin/env node
/**
 * Export enquiries as CSV for staff who do not yet use the Command Center.
 * Output contains personal data: store it securely and delete it when done.
 *
 *   node --env-file=.env scripts/export-enquiries.mjs > enquiries.csv
 *   node --env-file=.env scripts/export-enquiries.mjs --status new_enquiry --since 2026-12-01
 */
import { getConfig } from '../src/server/config.mjs';
import { openStore, closeStore, toRecord, STAGES } from '../src/server/store.mjs';

const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : undefined; };
const status = opt('status');
if (status && !STAGES.includes(status)) { console.error(`Unknown status. Use one of: ${STAGES.join(', ')}`); process.exit(1); }
const since = opt('since') ? new Date(opt('since')).toISOString() : undefined;

const store = await openStore(getConfig().dataDir);
const rows = [];
for (let offset = 0; ; offset += 200) {
  const page = await store.list({ status, since, limit: 200, offset });
  rows.push(...page);
  if (page.length < 200) break;
}
const cols = ['ref', 'createdAt', 'intent', 'statusLabel', 'programme', 'level', 'subjects', 'examSession', 'role', 'contactName', 'studentName', 'whatsapp', 'email', 'country', 'timeZone', 'days', 'times', 'topic', 'challenges', 'mentorPreferences', 'message', 'assignedTo', 'nextFollowUp', 'notification', 'sourcePage', 'consentAt'];
const esc = (v) => { const s = Array.isArray(v) ? v.join('; ') : v == null ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
console.log(cols.join(','));
for (const r of rows.map(toRecord)) {
  const flat = { ...r, programme: r.programme.label, level: r.level.label, subjects: [...r.subjects, r.otherSubjects].filter(Boolean), role: r.contact.role, contactName: r.contact.name,
    studentName: r.student.name, whatsapp: r.contact.whatsapp, email: r.contact.email, country: r.location.country, timeZone: r.location.timeZone, days: r.schedule.days,
    times: r.schedule.times, notification: r.notification.status, consentAt: r.consent.at };
  console.log(cols.map((c) => esc(flat[c])).join(','));
}
closeStore();
