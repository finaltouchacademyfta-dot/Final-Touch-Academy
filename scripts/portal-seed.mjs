/**
 * Writes portal-seed.json: the starting point for the Website page in the
 * Owner Portal (my.finaltouch.academy/website/). It holds every editable file
 * of the site with its current content, and the list of wording keys with
 * their default text, grouped by page and component.
 *
 *   npm run portal-seed    then copy portal-seed.json to the Command Centre
 *                          repository as server/website-seed.json
 *
 * Run it again whenever the site's code adds wording keys or content files.
 */
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';

const root = fileURLToPath(new URL('..', import.meta.url));
const src = join(root, 'src');
const walk = (dir) => readdirSync(dir).flatMap((n) => { const p = join(dir, n); return statSync(p).isDirectory() ? walk(p) : [p]; });

// Wording keys: t("key", "default") with a literal default.
const lit = String.raw`("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')`;
const callRe = new RegExp(String.raw`\bt\(\s*` + lit + String.raw`\s*,\s*` + lit, 'g');
const unquote = (q) => (q[0] === '"' ? JSON.parse(q) : JSON.parse('"' + q.slice(1, -1).replace(/\\'/g, "'").replace(/"/g, '\\"') + '"'));
const groups = new Map(); const seen = new Set();
for (const file of walk(src).filter((f) => /\.(astro|ts)$/.test(f)).sort()) {
  for (const m of readFileSync(file, 'utf8').matchAll(callRe)) {
    const key = unquote(m[1]); if (seen.has(key)) continue; seen.add(key);
    const id = relative(src, file).replace(/\.(astro|ts)$/, '');
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push([key, unquote(m[2])]);
  }
}

const LABELS = {
  copy: 'সব লেখা', theme: 'রং, লেখার আকার ও মোশন', home: 'হোমপেজের সেকশন', pricing: 'দাম ও মুদ্রা', site: 'যোগাযোগ ও সাধারণ তথ্য',
  leadership: 'প্রতিষ্ঠাতা', programmes: 'প্রোগ্রাম', subjects: 'বিষয়', qualifications: 'ইংলিশ মিডিয়ামের লেভেল', national: 'বাংলা মিডিয়াম ও ইংলিশ ভার্সন',
  faqs: 'প্রশ্নোত্তর (FAQ)', approach: 'পদ্ধতি, ধাপ ও সুবিধা', mentors: 'মেন্টর প্রোফাইল', testimonials: 'অভিভাবকদের মতামত',
  'founder-message': 'প্রতিষ্ঠাতার বার্তা', policies: 'ক্লাস ও পেমেন্ট নীতি', 'privacy-policy': 'প্রাইভেসি পলিসি', terms: 'শর্তাবলি',
};
const ORDER = ['copy', 'theme', 'home', 'pricing', 'site', 'leadership', 'founder-message', 'programmes', 'subjects', 'qualifications', 'national', 'faqs', 'approach', 'mentors', 'testimonials', 'policies', 'privacy-policy', 'terms'];

const docs = [{ id: 'copy', path: 'src/content/copy.json', kind: 'copy', content: JSON.parse(readFileSync(join(src, 'content/copy.json'), 'utf8')) }];
for (const f of readdirSync(join(src, 'content/data')).filter((x) => x.endsWith('.yaml')).sort()) {
  const id = basename(f, '.yaml');
  docs.push({ id, path: `src/content/data/${f}`, kind: id === 'theme' ? 'theme' : id === 'home' ? 'home' : 'data', content: YAML.parse(readFileSync(join(src, 'content/data', f), 'utf8')) });
}
for (const f of readdirSync(join(src, 'content/pages')).filter((x) => x.endsWith('.md')).sort()) {
  docs.push({ id: basename(f, '.md'), path: `src/content/pages/${f}`, kind: 'page', content: readFileSync(join(src, 'content/pages', f), 'utf8') });
}
for (const d of docs) d.label = LABELS[d.id] ?? d.id;
docs.sort((a, b) => (ORDER.indexOf(a.id) + 1 || 99) - (ORDER.indexOf(b.id) + 1 || 99));

const seed = { version: 1, generated: new Date().toISOString(), site: 'https://finaltouch.academy', copyGroups: [...groups].map(([id, keys]) => ({ id, keys })), docs };
writeFileSync(join(root, 'portal-seed.json'), JSON.stringify(seed));
console.log(`portal-seed.json: ${docs.length} documents, ${seen.size} wording keys in ${groups.size} groups.`);
