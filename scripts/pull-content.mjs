/**
 * Pulls the website content published in the Owner Portal into src/content/
 * before a build, so the built site shows exactly what the owner published.
 *
 * Runs only when both variables are set (in the hosting provider's build
 * settings, never in browser code):
 *   SITE_CONTENT_URL   the Supabase project URL used by the Owner Portal
 *   SITE_CONTENT_KEY   a server-side key allowed to read website documents
 *   SITE_CONTENT_MODE  "published" (default, the live site) or "draft" (the
 *                      staging preview: unpublished edits, falling back to the
 *                      published version where a document has no draft)
 *
 * Without them it does nothing and the build uses the files in the repository.
 * If they are set but the documents cannot be read, the build stops, so the
 * live site keeps its last good version instead of going out of date silently.
 * Every document is checked again by the site's content schemas during the
 * build; an invalid document also stops the build.
 */
import { writeFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';

const root = fileURLToPath(new URL('..', import.meta.url));
const url = process.env.SITE_CONTENT_URL?.replace(/\/+$/, '');
const key = process.env.SITE_CONTENT_KEY;
if (!url || !key) {
  console.log('pull-content: SITE_CONTENT_URL / SITE_CONTENT_KEY not set, using the content in the repository.');
  process.exit(0);
}

// Only these files can be written, whatever the database returns.
const dataFiles = readdirSync(join(root, 'src/content/data')).filter((f) => f.endsWith('.yaml'));
const allowed = new Set(['src/content/copy.json', ...dataFiles.map((f) => `src/content/data/${f}`)]);

const draft = process.env.SITE_CONTENT_MODE === 'draft';
const query = draft
  ? 'select=path,draft,published,version&or=(draft.not.is.null,published.not.is.null)'
  : 'select=path,published,version&published=not.is.null';
const res = await fetch(`${url}/rest/v1/website_documents?${query}`, {
  headers: { apikey: key, Authorization: `Bearer ${key}`, Accept: 'application/json' },
  signal: AbortSignal.timeout(20000),
}).catch((e) => ({ ok: false, status: 0, statusText: e.message }));
if (!res.ok) {
  console.error(`pull-content: could not read published documents (${res.status} ${res.statusText}). Build stopped; the live site keeps its last version.`);
  process.exit(1);
}
const rows = await res.json();
if (!Array.isArray(rows)) { console.error('pull-content: unexpected response'); process.exit(1); }

let written = 0;
for (const row of rows) {
  if (!allowed.has(row.path)) { console.warn(`pull-content: skipped unknown path ${JSON.stringify(row.path)}`); continue; }
  const doc = draft ? (row.draft ?? row.published) : row.published;
  if (doc === null || typeof doc !== 'object') { console.warn(`pull-content: skipped ${row.path} (not an object or list)`); continue; }
  const out = row.path.endsWith('.json')
    ? JSON.stringify(doc, null, 2) + '\n'
    : `# ${draft ? 'Draft preview' : 'Published'} from the Owner Portal (version ${row.version ?? '?'}). Edit it there; changes here are replaced on the next build.\n` + YAML.stringify(doc, { lineWidth: 0 });
  writeFileSync(join(root, row.path), out);
  written++;
}
console.log(`pull-content: ${written} ${draft ? 'draft' : 'published'} document(s) written.`);
