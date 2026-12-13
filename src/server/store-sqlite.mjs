/**
 * Lead store for Node hosting (SQLite via node:sqlite, Node 22.13+).
 * One file in DATA_DIR, readable only by the server user. Every change is
 * written to enquiry_events so the Command Center can audit history.
 * Methods are async so they match the Netlify Blobs store.
 */
import { mkdirSync, chmodSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DEDUPE_WINDOW_MS, makeRef, dedupeHash, J, UPDATABLE } from './store-common.mjs';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS enquiries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ref TEXT NOT NULL UNIQUE,
  idempotency_key TEXT NOT NULL UNIQUE,
  dedupe_hash TEXT NOT NULL,
  intent TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  source_page TEXT,
  role TEXT, contact_name TEXT, student_name TEXT,
  programme TEXT, programme_label TEXT, level TEXT, level_label TEXT,
  subjects TEXT, other_subjects TEXT, exam_session TEXT,
  country TEXT, time_zone TEXT, preferred_days TEXT, preferred_times TEXT,
  whatsapp TEXT, email TEXT, topic TEXT, challenges TEXT, mentor_preferences TEXT, message TEXT,
  consent_at TEXT, consent_text TEXT,
  status TEXT NOT NULL DEFAULT 'new_enquiry',
  assigned_to TEXT, next_follow_up TEXT,
  notification_status TEXT NOT NULL DEFAULT 'pending',
  notification_attempts INTEGER NOT NULL DEFAULT 0,
  notification_next_at TEXT, notification_last_error TEXT,
  sync_status TEXT NOT NULL DEFAULT 'not_configured',
  sync_attempts INTEGER NOT NULL DEFAULT 0, sync_next_at TEXT, sync_last_error TEXT
);
CREATE INDEX IF NOT EXISTS enquiries_dedupe ON enquiries (dedupe_hash, created_at);
CREATE INDEX IF NOT EXISTS enquiries_status ON enquiries (status, created_at);
CREATE TABLE IF NOT EXISTS enquiry_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ref TEXT NOT NULL, at TEXT NOT NULL, type TEXT NOT NULL, detail TEXT
);
CREATE INDEX IF NOT EXISTS events_ref ON enquiry_events (ref, at);
`;

export async function openSqliteStore(dataDir) {
  const { DatabaseSync } = await import('node:sqlite');
  const dir = resolve(dataDir);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = join(dir, 'enquiries.sqlite');
  const db = new DatabaseSync(file);
  try { chmodSync(file, 0o600); } catch { /* best effort on non-POSIX systems */ }
  db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON;');
  db.exec(SCHEMA);
  return createStore(db);
}

function createStore(db) {
  const q = {
    byKey: db.prepare('SELECT * FROM enquiries WHERE idempotency_key = ?'),
    byRef: db.prepare('SELECT * FROM enquiries WHERE ref = ?'),
    recentDupe: db.prepare('SELECT * FROM enquiries WHERE dedupe_hash = ? AND created_at >= ? ORDER BY id DESC LIMIT 1'),
    insert: db.prepare(`INSERT INTO enquiries (ref, idempotency_key, dedupe_hash, intent, created_at, updated_at, source_page, role, contact_name, student_name,
      programme, programme_label, level, level_label, subjects, other_subjects, exam_session, country, time_zone, preferred_days, preferred_times,
      whatsapp, email, topic, challenges, mentor_preferences, message, consent_at, consent_text, notification_status, sync_status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
    event: db.prepare('INSERT INTO enquiry_events (ref, at, type, detail) VALUES (?, ?, ?, ?)'),
    events: db.prepare('SELECT at, type, detail FROM enquiry_events WHERE ref = ? ORDER BY id'),
  };
  const event = (ref, type, detail = {}) => { q.event.run(ref, new Date().toISOString(), type, JSON.stringify(detail)); };

  return {
    driver: 'sqlite',
    db,
    close() { db.close(); },
    /**
     * Store a validated enquiry once. Returns { enquiry, duplicate }.
     * Same idempotency key, or the same person and request within 15 minutes, returns the existing record.
     */
    async create(v, { idempotencyKey, consentText, notificationStatus, syncStatus }, now = Date.now()) {
      db.exec('BEGIN IMMEDIATE');
      try {
        const same = q.byKey.get(idempotencyKey);
        if (same) { db.exec('COMMIT'); return { enquiry: same, duplicate: true }; }
        const hash = dedupeHash(v);
        const dupe = q.recentDupe.get(hash, new Date(now - DEDUPE_WINDOW_MS).toISOString());
        if (dupe) { event(dupe.ref, 'duplicate_submission', { sourcePage: v.sourcePage }); db.exec('COMMIT'); return { enquiry: dupe, duplicate: true }; }
        const at = new Date(now).toISOString();
        let ref = makeRef(now);
        while (q.byRef.get(ref)) ref = makeRef(now);
        q.insert.run(ref, idempotencyKey, hash, v.intent, at, at, v.sourcePage, v.role, v.contactName, v.studentName,
          v.programme, v.programmeLabel, v.level, v.levelLabel, J(v.subjects), v.otherSubjects, v.examSession, v.country, v.timeZone, J(v.days), J(v.times),
          v.whatsapp, v.email, v.topic, v.challenges, v.mentorPreferences, v.message, v.consent ? at : null, consentText, notificationStatus, syncStatus);
        event(ref, 'created', { sourcePage: v.sourcePage, intent: v.intent });
        db.exec('COMMIT');
        return { enquiry: q.byRef.get(ref), duplicate: false };
      } catch (e) { db.exec('ROLLBACK'); throw e; }
    },
    async get(ref) { return q.byRef.get(ref) ?? null; },
    async events(ref) { return q.events.all(ref).map((e) => ({ ...e, detail: JSON.parse(e.detail || '{}') })); },
    async event(ref, type, detail) { event(ref, type, detail); },
    async list({ status, since, limit = 50, offset = 0 } = {}) {
      const where = []; const args = [];
      if (status) { where.push('status = ?'); args.push(status); }
      if (since) { where.push('created_at >= ?'); args.push(since); }
      const sql = `SELECT * FROM enquiries ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY id DESC LIMIT ? OFFSET ?`;
      return db.prepare(sql).all(...args, Math.min(Math.max(limit, 1), 200), Math.max(offset, 0));
    },
    async update(ref, patch, actor = 'api') {
      const sets = []; const args = [];
      for (const [k, col] of Object.entries(UPDATABLE)) if (k in patch) { sets.push(`${col} = ?`); args.push(patch[k] ?? null); }
      if (!sets.length && !patch.note) return q.byRef.get(ref) ?? null;
      if (sets.length) db.prepare(`UPDATE enquiries SET ${sets.join(', ')}, updated_at = ? WHERE ref = ?`).run(...args, new Date().toISOString(), ref);
      event(ref, 'updated', { ...patch, actor });
      return q.byRef.get(ref) ?? null;
    },
    async setDelivery(ref, kind, { status, attemptsDelta = 0, nextAt = null, error = null }) {
      const p = kind === 'sync' ? 'sync' : 'notification';
      db.prepare(`UPDATE enquiries SET ${p}_status = ?, ${p}_attempts = ${p}_attempts + ?, ${p}_next_at = ?, ${p}_last_error = ?, updated_at = ? WHERE ref = ?`)
        .run(status, attemptsDelta, nextAt, error, new Date().toISOString(), ref);
    },
    async due(kind, now = Date.now(), maxAttempts = 6) {
      const p = kind === 'sync' ? 'sync' : 'notification';
      return db.prepare(`SELECT * FROM enquiries WHERE ${p}_status IN ('pending', 'failed') AND ${p}_attempts < ? AND (${p}_next_at IS NULL OR ${p}_next_at <= ?) ORDER BY id LIMIT 25`)
        .all(maxAttempts, new Date(now).toISOString());
    },
  };
}
