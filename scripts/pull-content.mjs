/**
 * Pulls the website content published in the Owner Portal
 * (my.finaltouch.academy/website/) into src/content/ before a build, so the
 * built site shows exactly what the Owner or an Admin published.
 *
 * Runs only when both variables are set (in Netlify's settings for this site,
 * never in browser code):
 *   SITE_CONTENT_URL   https://my.finaltouch.academy/api/website-content
 *   SITE_CONTENT_KEY   the shared key; the same value is WEBSITE_CONTENT_TOKEN
 *                      in the Owner Portal's Netlify settings
 *   SITE_CONTENT_MODE  "published" (default) or "draft" (a staging copy that
 *                      shows unpublished edits)
 *
 * Without them it does nothing and the build uses the files in the repository.
 * If they are set but the content cannot be read, the build stops, so the live
 * site keeps its last good version instead of going out of date silently.
 * Every document is checked again by the site's content schemas during the
 * build; an invalid document also stops the build.
 *
 * Photos uploaded in the portal are referenced as /images/uploads/<file>; the
 * portal sends a short-lived link for each, and each referenced photo is
 * downloaded into public/images/uploads/. A missing photo stops the build.
 */
import { writeFileSync, readdirSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';

const root = fileURLToPath(new URL('..', import.meta.url));
const url = process.env.SITE_CONTENT_URL?.trim();
const key = process.env.SITE_CONTENT_KEY?.trim();
if (!url || !key) {
  console.log('pull-content: SITE_CONTENT_URL / SITE_CONTENT_KEY not set, using the content in the repository.');
  process.exit(0);
}
const draft = process.env.SITE_CONTENT_MODE === 'draft';
const stop = (msg) => { console.error(`pull-content: ${msg} Build stopped; the live site keeps its last version.`); process.exit(1); };

// Only these files can be written, whatever the portal sends.
const list = (dir, ext) => readdirSync(join(root, dir)).filter((f) => f.endsWith(ext)).map((f) => `${dir}/${f}`);
const allowed = new Set(['src/content/copy.json', ...list('src/content/data', '.yaml'), ...list('src/content/pages', '.md')]);

const res = await fetch(`${url}${url.includes('?') ? '&' : '?'}mode=${draft ? 'draft' : 'published'}`, {
  headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' },
  signal: AbortSignal.timeout(20000),
}).catch((e) => ({ ok: false, status: 0, statusText: e.message }));
if (!res.ok) stop(`could not read the content from the Owner Portal (${res.status} ${res.statusText}).`);
const body = await res.json().catch(() => null);
if (!body || !Array.isArray(body.docs)) stop('the Owner Portal sent an unexpected answer.');
const media = body.media && typeof body.media === 'object' ? body.media : {};

let written = 0; const used = [];
for (const doc of body.docs) {
  if (!allowed.has(doc.path)) { console.warn(`pull-content: skipped unknown path ${JSON.stringify(doc.path)}`); continue; }
  const text = doc.path.endsWith('.md');
  if (text ? typeof doc.content !== 'string' : (doc.content === null || typeof doc.content !== 'object')) { console.warn(`pull-content: skipped ${doc.path} (wrong kind of content)`); continue; }
  const out = text ? doc.content
    : doc.path.endsWith('.json') ? JSON.stringify(doc.content, null, 2) + '\n'
      : `# ${draft ? 'Draft preview' : 'Published'} from the Owner Portal (version ${doc.version ?? '?'}). Edit it there; changes here are replaced on the next build.\n` + YAML.stringify(doc.content, { lineWidth: 0 });
  writeFileSync(join(root, doc.path), out);
  used.push(doc.content);
  written++;
}

// Photos referenced by the documents that were written.
const PHOTO = /^\/images\/uploads\/([a-z0-9][a-z0-9._-]{0,120}\.(?:jpe?g|png|webp|avif))$/i;
const photos = new Set();
const collect = (x) => {
  if (typeof x === 'string') { const m = x.match(PHOTO); if (m) photos.add(m[1]); }
  else if (x && typeof x === 'object') Object.values(x).forEach(collect);
};
used.forEach(collect);
if (photos.size) mkdirSync(join(root, 'public/images/uploads'), { recursive: true });
for (const file of photos) {
  const link = media[file];
  if (typeof link !== 'string' || !/^https?:\/\//.test(link)) stop(`photo ${file} is used, but the Owner Portal sent no link for it.`);
  const r = await fetch(link, { signal: AbortSignal.timeout(30000) }).catch((e) => ({ ok: false, status: 0, statusText: e.message }));
  const type = r.ok ? r.headers.get('content-type') ?? '' : '';
  const bytes = r.ok ? Buffer.from(await r.arrayBuffer()) : null;
  if (!r.ok || !type.startsWith('image/') || !bytes.length || bytes.length > 10 * 1024 * 1024) stop(`photo ${file} could not be downloaded (${r.status} ${type || r.statusText || ''}).`);
  writeFileSync(join(root, 'public/images/uploads', file), bytes);
}
console.log(`pull-content: ${written} ${draft ? 'draft' : 'published'} document(s) written${photos.size ? `, ${photos.size} photo(s) downloaded` : ''}.`);
