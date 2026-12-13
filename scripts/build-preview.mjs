#!/usr/bin/env node
/**
 * Builds a single-file, offline preview of the website (preview/fta-website-preview.html)
 * for review and sharing. It is NOT the production site: there is no server,
 * so the forms show an honest "not connected" message and offer WhatsApp.
 *
 * Usage (with the production server running, e.g. `npm run start`):
 *   node scripts/build-preview.mjs [http://127.0.0.1:4321]
 */
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';

const BASE = (process.argv[2] ?? 'http://127.0.0.1:4321').replace(/\/$/, '');
const ROOT = new URL('..', import.meta.url).pathname;
const CLIENT = join(ROOT, 'dist/client');
const SITE = 'https://finaltouch.academy';

const get = async (path) => {
  const res = await fetch(BASE + path);
  if (!res.ok) throw new Error(`${path} returned ${res.status}`);
  return res.text();
};

// 1. Page list from the sitemap, plus the not-found page.
const index = await get('/sitemap-index.xml');
const maps = [...index.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].replace(SITE, ''));
const paths = [];
for (const m of maps) paths.push(...[...(await get(m)).matchAll(/<loc>([^<]+)<\/loc>/g)].map((x) => x[1].replace(SITE, '')));

const routeOf = (path) => { const clean = path.replace(/^\/|\/$/g, ''); return clean ? clean.replace(/\//g, '-') : 'home'; };
function toHash(href, current) {
  if (/^(https?:|mailto:|tel:|data:)/i.test(href)) return null;
  let path = href; let anchor = ''; let query = '';
  const hi = path.indexOf('#'); if (hi >= 0) { anchor = path.slice(hi + 1); path = path.slice(0, hi); }
  const qi = path.indexOf('?'); if (qi >= 0) { query = path.slice(qi); path = path.slice(0, qi); }
  if (path && !path.startsWith('/')) return null;
  const route = path ? routeOf(path) : current;
  return `#${route}${anchor ? `--${anchor}` : ''}${query}`;
}

// 2. Shared CSS (every stylesheet once; Astro scopes component styles, so they never clash) with fonts inlined.
const cssFiles = new Set();
const inlineCss = new Set(); // small stylesheets Astro inlines as <style> in the head
const pages = {};
const scripts = new Map();
const shellModules = new Set(); // scripts shared by every page, run once by the shell
for (const path of [...paths, '/404.html']) {
  const html = await get(path);
  const route = path === '/404.html' ? 'not-found' : routeOf(path);
  for (const m of html.matchAll(/<link rel="stylesheet" href="(\/_astro\/[^"]+\.css)">/g)) cssFiles.add(m[1]);
  const head = html.slice(0, html.indexOf('<body'));
  for (const m of head.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)) inlineCss.add(m[1]);
  const title = (html.match(/<title>([^<]*)<\/title>/) ?? [, 'Final Touch Academy'])[1];
  let body = html.slice(html.indexOf('<body'), html.lastIndexOf('</body>'));
  body = body.replace(/^<body[^>]*>/, '');
  // Keep anything a page renders after </html> (browsers move it into <body>).
  const trailing = html.slice(html.lastIndexOf('</html>') + 7).trim();
  if (trailing) body += trailing;
  // External scripts become inline modules. Shared chunks they import for side
  // effects are inlined once per page, before the script that needs them.
  const included = new Set();
  const inlineModule = async (src) => {
    if (included.has(src)) return '';
    included.add(src);
    if (!scripts.has(src)) scripts.set(src, await readFile(join(CLIENT, src), 'utf8'));
    let code = scripts.get(src);
    let deps = '';
    for (const im of code.matchAll(/import\s*(?:([^'"]*?)\s*from\s*)?["'](\.\/[^"']+\.js)["'];?/g)) {
      if (im[1] && im[1].trim()) throw new Error(`${src} imports bindings from ${im[2]}; extend build-preview.mjs to bundle it`);
      deps += await inlineModule(`/_astro/${im[2].slice(2)}`);
    }
    code = code.replace(/import\s*["']\.\/[^"']+\.js["'];?/g, '');
    return deps + '\n' + code;
  };
  const tags = [...body.matchAll(/<script type="module" src="(\/_astro\/[^"]+\.js)"><\/script>/g)];
  for (const t of tags) {
    if (!scripts.has(t[1])) scripts.set(t[1], await readFile(join(CLIENT, t[1]), 'utf8'));
    if (scripts.get(t[1]).includes('fta-motion-bundle')) {
      // Site-wide motion (GSAP and friends): loaded once by the shell and re-started after each page swap.
      if (/import\s*[^'"]*from\s*["']\.\//.test(scripts.get(t[1]))) throw new Error('motion bundle imports shared chunks; inline them in build-preview.mjs');
      shellModules.add(scripts.get(t[1]));
      body = body.replace(t[0], '');
      continue;
    }
    const code = await inlineModule(t[1]);
    // A replacer function: inlined code can contain $' or $& sequences, which a replacement string would expand.
    body = body.replace(t[0], () => (code.trim() ? `<script type="module">${code}</script>` : ''));
  }
  body = body.replaceAll('/images/fta-logo.png', '__FTA_LOGO__');
  body = body.replace(/href="([^"]*)"/g, (all, href) => { const h = toHash(href.replace(/&amp;/g, '&'), route); return h === null ? all : `href="${h.replace(/&/g, '&amp;')}"`; });
  body = body.replace(/<a ((?:(?!>)[^])*?href="(?:https?:|mailto:)[^"]*"(?:(?!>)[^])*?)>/g, (all, attrs) => (/target=/.test(attrs) ? all : `<a ${attrs} target="_blank">`));
  body = `<p class="preview-note" role="note">Website preview. Forms are not connected here, so they offer WhatsApp instead of saving.</p>${body}`;
  pages[route] = { title, html: body };
}

const fontData = async (file) => `data:font/woff2;base64,${(await readFile(join(CLIENT, file))).toString('base64')}`;
let css = '';
for (const f of cssFiles) {
  let text = await readFile(join(CLIENT, f), 'utf8');
  const faces = text.match(/@font-face\{[^}]*\}/g) ?? [];
  for (const face of faces) {
    const woff2 = face.match(/url\((\/_astro\/[^)]+\.woff2)\)/);
    const keep = woff2 && /\/(inter|cinzel)-latin-(wght|500|600)-normal\./.test(woff2[1]);
    if (!keep) { text = text.replace(face, ''); continue; }
    const fmt = /variations/.test(face) ? 'woff2-variations' : 'woff2';
    const next = face.replace(/src:[^;}]+/, `src:url(${await fontData(woff2[1])}) format("${fmt}")`);
    text = text.replace(face, next);
  }
  css += text + '\n';
}
for (const text of inlineCss) css += text + '\n';
css += `.preview-note{margin:0;padding:8px var(--gutter);text-align:center;font-size:.8rem;color:var(--muted);background:rgba(255,244,228,.03);border-bottom:1px solid var(--gold-hair)}`;

const logo = `data:image/png;base64,${(await readFile(join(ROOT, 'public/images/fta-logo.png'))).toString('base64')}`;
const json = (v) => JSON.stringify(v).replace(/<\//g, '<\\/').replace(/<!--/g, '\\u003c!--');

const router = `(function () {
  var P = window.__FTA_PAGES, current = null, currentQuery = null;
  window.FTA_PREVIEW = true;
  function parse(h) {
    h = (h || '').replace(/^#/, ''); var q = '', a = '';
    var i = h.indexOf('?'); if (i >= 0) { q = h.slice(i); h = h.slice(0, i); }
    var j = h.indexOf('--'); if (j >= 0) { a = h.slice(j + 2); h = h.slice(0, j); }
    return { route: h || 'home', anchor: a, query: q };
  }
  function toHash(href) {
    if (/^(https?:|mailto:|tel:|data:)/i.test(href)) return null;
    if (href.charAt(0) === '#') return href;
    var path = href, anchor = '', query = '';
    var hi = path.indexOf('#'); if (hi >= 0) { anchor = path.slice(hi + 1); path = path.slice(0, hi); }
    var qi = path.indexOf('?'); if (qi >= 0) { query = path.slice(qi); path = path.slice(0, qi); }
    if (path.charAt(0) !== '/') return null;
    var clean = path.replace(/^\\/|\\/$/g, '');
    return '#' + (clean ? clean.replace(/\\//g, '-') : 'home') + (anchor ? '--' + anchor : '') + query;
  }
  function toAnchor(id) {
    if (!id) return false;
    var el = document.getElementById(id); if (!el) return false;
    if (el.tagName === 'DETAILS') el.open = true;
    el.scrollIntoView({ block: 'start' });
    if (id === 'main') el.focus({ preventScroll: true });
    return true;
  }
  var calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  function render(r) {
    if (document.startViewTransition && !calm && current !== null) document.startViewTransition(function () { swap(r); });
    else swap(r);
  }
  function swap(r) {
    if (window.__ftaMotion) window.__ftaMotion.destroy();
    var page = P[r.route] || P['not-found'];
    window.__FTA_QUERY = r.query;
    var doc = new DOMParser().parseFromString('<!doctype html><html><head></head><body>' + page.html.split('__FTA_LOGO__').join(window.__FTA_LOGO) + '</body></html>', 'text/html');
    document.title = page.title.replace(/&amp;/g, '&');
    document.documentElement.style.overflow = '';
    var body = document.importNode(doc.body, true);
    document.documentElement.replaceChild(body, document.body);
    Array.prototype.forEach.call(body.querySelectorAll('script'), function (old) {
      var s = document.createElement('script');
      for (var k = 0; k < old.attributes.length; k++) s.setAttribute(old.attributes[k].name, old.attributes[k].value);
      s.textContent = old.textContent; old.parentNode.replaceChild(s, old);
    });
    current = r.route; currentQuery = r.query;
    if (!toAnchor(r.anchor)) { window.scrollTo(0, 0); var m = document.getElementById('main'); if (m) m.focus({ preventScroll: true }); }
    // Let the page's own scripts set up first, then start the site-wide motion for this page.
    setTimeout(function () { if (window.__ftaMotionBoot) window.__ftaMotionBoot(); }, 60);
  }
  function onHash() {
    var r = parse(location.hash);
    if (r.route !== current || r.query !== currentQuery) render(r); else toAnchor(r.anchor);
  }
  document.addEventListener('click', function (e) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var a = e.target.closest && e.target.closest('a[href]'); if (!a || a.target === '_blank') return;
    var h = toHash(a.getAttribute('href')); if (h === null) return;
    e.preventDefault();
    if (location.hash === h) onHash(); else location.hash = h;
  });
  // Sandboxed viewers may block native form submission before any submit event fires,
  // so hand submit buttons and Enter presses to the page's own handlers directly.
  function synthSubmit(form) { form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); }
  document.addEventListener('click', function (e) {
    var btn = e.target.closest && e.target.closest('button[type=submit], input[type=submit]');
    if (!btn || !btn.form || btn.disabled) return;
    e.preventDefault(); synthSubmit(btn.form);
  }, true);
  document.addEventListener('keydown', function (e) {
    var t = e.target;
    if (e.key !== 'Enter' || !t.form || t.tagName === 'TEXTAREA' || t.tagName === 'BUTTON' || t.type === 'checkbox' || t.type === 'radio') return;
    e.preventDefault(); synthSubmit(t.form);
  }, true);
  window.addEventListener('hashchange', onHash);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', onHash); else onHash();
})();`;

const shell = `<!DOCTYPE html>
<html lang="en" class="js">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Final Touch Academy website preview</title>
<meta name="claude:search" content="A browsable preview of the Final Touch Academy public website: home page, programme explorer, programme and subject pages, mentors, approach, FAQs, contact and demo and consultation forms. A deep black design lit by golden light, with smoked-glass cards, warm ivory text and gold accents, in the style of a premium academic institution's site. Forms are not connected in the preview.">
<meta name="theme-color" content="#080706">
<link rel="icon" href="${logo}">
<style>${css}</style>
<script>window.__FTA_LOGO=${json(logo)};window.__FTA_PAGES=${json(pages)};</script>
<script>(function(){var h=document.documentElement;if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;h.classList.add('motion-pending');var r=(location.hash||'').replace(/^#/,'').split('?')[0].split('--')[0];try{if((!r||r==='home')&&!sessionStorage.getItem('fta-intro'))h.classList.add('intro');}catch(e){}setTimeout(function(){h.classList.remove('motion-pending');},2000);setTimeout(function(){if(!h.classList.contains('intro-running'))h.classList.remove('intro');},2600);})();</script>
<script>${router}</script>
${[...shellModules].map((code) => `<script type="module">${code.replace(/<\/script/gi, '<\\/script')}</script>`).join('\n')}
</head>
<body><noscript><p style="padding:24px">This preview needs JavaScript. The production website works without it.</p></noscript></body>
</html>`;

await mkdir(join(ROOT, 'preview'), { recursive: true });
const out = join(ROOT, 'preview/fta-website-preview.html');
await writeFile(out, shell);
console.log(`Wrote ${out}: ${Object.keys(pages).length} pages, ${(shell.length / 1024 / 1024).toFixed(2)} MB`);
