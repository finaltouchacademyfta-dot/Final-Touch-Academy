/**
 * Pieces shared by both enquiry stores (SQLite for Node hosting, Netlify Blobs
 * for Netlify). Both keep a record in the same row shape (snake_case columns),
 * so toRecord() and the Command Center contract are identical on either host.
 */
import { randomInt, createHash } from 'node:crypto';

export const STAGES = ['new_enquiry', 'contacted', 'demo_scheduled', 'demo_completed', 'awaiting_decision', 'enrolled', 'closed'];
export const STAGE_LABELS = { new_enquiry: 'New Enquiry', contacted: 'Contacted', demo_scheduled: 'Demo Scheduled', demo_completed: 'Demo Completed', awaiting_decision: 'Awaiting Decision', enrolled: 'Enrolled', closed: 'Closed' };
export const DEDUPE_WINDOW_MS = 15 * 60 * 1000;
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function makeRef(now) {
  const d = new Date(now);
  const ymd = `${String(d.getUTCFullYear()).slice(2)}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`;
  let tail = '';
  for (let i = 0; i < 5; i++) tail += ALPHABET[randomInt(ALPHABET.length)];
  return `FTA-${ymd}-${tail}`;
}

export function dedupeHash(v) {
  const basis = [v.intent, v.whatsapp, v.programme, v.level, [...(v.subjects ?? [])].sort().join('|'), (v.studentName ?? '').toLowerCase()].join('\u0001');
  return createHash('sha256').update(basis).digest('hex');
}

export const J = (x) => JSON.stringify(x ?? []);
export const P = (x) => { try { return JSON.parse(x ?? '[]'); } catch { return []; } };

/** A new record in the stored row shape. */
export function newRow(ref, idempotencyKey, hash, v, { consentText, notificationStatus, syncStatus }, at) {
  return {
    ref, idempotency_key: idempotencyKey, dedupe_hash: hash, intent: v.intent, created_at: at, updated_at: at, source_page: v.sourcePage ?? null,
    role: v.role ?? null, contact_name: v.contactName ?? null, student_name: v.studentName ?? null,
    programme: v.programme ?? null, programme_label: v.programmeLabel ?? null, level: v.level ?? null, level_label: v.levelLabel ?? null,
    subjects: J(v.subjects), other_subjects: v.otherSubjects ?? null, exam_session: v.examSession ?? null,
    country: v.country ?? null, time_zone: v.timeZone ?? null, preferred_days: J(v.days), preferred_times: J(v.times),
    whatsapp: v.whatsapp ?? null, email: v.email ?? null, topic: v.topic ?? null, challenges: v.challenges ?? null,
    mentor_preferences: v.mentorPreferences ?? null, message: v.message ?? null,
    consent_at: v.consent ? at : null, consent_text: consentText ?? null,
    status: 'new_enquiry', assigned_to: null, next_follow_up: null,
    notification_status: notificationStatus, notification_attempts: 0, notification_next_at: null, notification_last_error: null,
    sync_status: syncStatus, sync_attempts: 0, sync_next_at: null, sync_last_error: null,
  };
}

/** Public shape used by the Command Center contract (see docs/ENQUIRY-API.md). */
export function toRecord(r) {
  if (!r) return null;
  return {
    ref: r.ref, intent: r.intent, createdAt: r.created_at, updatedAt: r.updated_at, sourcePage: r.source_page,
    programme: { value: r.programme, label: r.programme_label }, level: { value: r.level, label: r.level_label },
    subjects: P(r.subjects), otherSubjects: r.other_subjects, examSession: r.exam_session,
    contact: { role: r.role, name: r.contact_name, whatsapp: r.whatsapp, email: r.email || null },
    student: { name: r.student_name },
    location: { country: r.country, timeZone: r.time_zone },
    schedule: { days: P(r.preferred_days), times: P(r.preferred_times) },
    topic: r.topic || null, challenges: r.challenges || null, mentorPreferences: r.mentor_preferences || null, message: r.message || null,
    consent: { given: !!r.consent_at, at: r.consent_at, text: r.consent_text },
    status: r.status, statusLabel: STAGE_LABELS[r.status] ?? r.status,
    assignedTo: r.assigned_to || null, nextFollowUp: r.next_follow_up || null,
    notification: { status: r.notification_status, attempts: r.notification_attempts, lastError: r.notification_last_error || null },
    sync: { status: r.sync_status, attempts: r.sync_attempts },
  };
}

/** Fields the Command Center may change, and their stored column names. */
export const UPDATABLE = { status: 'status', assignedTo: 'assigned_to', nextFollowUp: 'next_follow_up' };
