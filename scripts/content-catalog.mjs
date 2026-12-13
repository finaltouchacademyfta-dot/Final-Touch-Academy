/**
 * Writes content-catalog.json: a map of everything on the website that the
 * Owner Portal can edit, with its current value.
 *
 *   copy    every sentence, heading, label and button, as key + default text,
 *           grouped by the component or page it appears in
 *   theme   colours, text sizes, corners, page width and motion switches
 *   home    the homepage sections, in order, with their on/off switches
 *   data    the structured documents (programmes, subjects, fees, FAQs,
 *           mentors, contact numbers, founder, policies...)
 *
 * Run: npm run catalog   (output: content-catalog.json in the project root)
 * The file holds no secrets, but it does include unpublished drafts, so it is
 * not served on the public site.
 */
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';

const root = fileURLToPath(new URL('..', import.meta.url));
const src = join(root, 'src');
const walk = (dir) => readdirSync(dir).flatMap((n) => {
  const p = join(dir, n);
  return statSync(p).isDirectory() ? walk(p) : [p];
});

/* ---------- copy keys: t("key", "default") with a literal default ---------- */
const lit = String.raw`("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')`;
const callRe = new RegExp(String.raw`\bt\(\s*` + lit + String.raw`\s*,\s*` + lit, 'g');
const unquote = (q) => (q[0] === '"' ? JSON.parse(q) : JSON.parse('"' + q.slice(1, -1).replace(/\\'/g, "'").replace(/"/g, '\\"') + '"'));
const overrides = JSON.parse(readFileSync(join(src, 'content/copy.json'), 'utf8'));
const groups = new Map();
const seen = new Map();
for (const file of walk(src).filter((f) => /\.(astro|ts)$/.test(f))) {
  const text = readFileSync(file, 'utf8');
  for (const m of text.matchAll(callRe)) {
    const key = unquote(m[1]);
    const def = unquote(m[2]);
    const rel = relative(root, file);
    if (seen.has(key) && seen.get(key) !== def) throw new Error(`Copy key "${key}" has two different defaults (${rel})`);
    seen.set(key, def);
    const group = rel.replace(/^src\//, '').replace(/\.(astro|ts)$/, '');
    if (!groups.has(group)) groups.set(group, { id: group, file: rel, keys: [] });
    const g = groups.get(group);
    if (!g.keys.some((k) => k.key === key)) {
      g.keys.push({ key, default: def, value: typeof overrides[key] === 'string' ? overrides[key] : null, placeholders: [...def.matchAll(/\{(\w+)\}/g)].map((x) => x[1]) });
    }
  }
}
const unknown = Object.keys(overrides).filter((k) => !seen.has(k));

/* ---------- data documents ---------- */
const dataDir = join(src, 'content/data');
const docs = readdirSync(dataDir).filter((f) => f.endsWith('.yaml')).sort().map((f) => ({
  file: relative(root, join(dataDir, f)),
  collection: basename(f, '.yaml'),
  content: YAML.parse(readFileSync(join(dataDir, f), 'utf8')),
}));
const pick = (name) => docs.find((d) => d.collection === name)?.content?.[0];

const catalog = {
  version: 1,
  generated: new Date().toISOString(),
  site: 'finaltouch.academy',
  howToPublish: 'Edit values in the Owner Portal, save as draft, preview, then publish. Publishing triggers a rebuild (see docs/ADMIN-PANEL-PLAN.md).',
  copy: { file: 'src/content/copy.json', count: seen.size, unknownOverrides: unknown, groups: [...groups.values()].sort((a, b) => a.id.localeCompare(b.id)) },
  theme: { file: 'src/content/data/theme.yaml', values: pick('theme') },
  home: { file: 'src/content/data/home.yaml', sections: pick('home')?.sections ?? [] },
  data: docs.filter((d) => !['theme', 'home'].includes(d.collection)),
};
writeFileSync(join(root, 'content-catalog.json'), JSON.stringify(catalog, null, 2) + '\n');
console.log(`content-catalog.json: ${seen.size} copy keys in ${groups.size} groups, ${catalog.data.length} data documents, theme and ${catalog.home.sections.length} homepage sections.`);
if (unknown.length) console.warn(`copy.json has ${unknown.length} key(s) no longer used: ${unknown.join(', ')}`);
