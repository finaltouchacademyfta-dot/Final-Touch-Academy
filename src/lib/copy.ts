/**
 * Editable wording. Every visible sentence on the site goes through t(key, text):
 * the text written in the component is the default, and src/content/copy.json
 * (written by the Owner Portal) can replace it by key without touching code.
 * `npm run catalog` lists every key with its default for the editor.
 */
import overrides from '../content/copy.json';

const o = overrides as Record<string, unknown>;

export function t(key: string, fallback: string, vars?: Record<string, string>): string {
  const v = o[key];
  const text = typeof v === 'string' && v.trim() !== '' ? v : fallback;
  // {name}-style placeholders let an edited sentence keep live values such as the founder's name.
  return vars ? text.replace(/\{(\w+)\}/g, (all, k) => (k in vars ? vars[k] : all)) : text;
}
