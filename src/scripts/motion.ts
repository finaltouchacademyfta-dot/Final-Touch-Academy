/**
 * Site-wide motion (GSAP, ScrollTrigger, SplitText and Lenis).
 *
 * Desktop: smooth scrolling, an opening sequence on the first homepage
 * visit, a living ring of golden light in the hero, headlines that rise
 * line by line, cards that turn up into place, gold line drawings that draw
 * themselves, counters, a pinned manifesto, a sideways journey, a magnetic
 * pointer on buttons and a reading-progress line.
 * Phones and tablets: the same reveals, lighter, with no pinning, no smooth
 * scrolling and no WebGL.
 * Reduced motion: nothing moves; everything is simply shown.
 * Without JavaScript none of this runs and every element is visible.
 *
 * Every feature is isolated, so one failure cannot hide content. The single-
 * file preview calls window.__ftaMotionBoot() after each page swap, which
 * tears everything down and starts again.
 */
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SplitText } from 'gsap/SplitText';
import Lenis from 'lenis';

gsap.registerPlugin(ScrollTrigger, SplitText);

type Cleanup = () => void;
interface MotionApi { destroy: () => void }
declare global {
  interface Window { __ftaMotion?: MotionApi; __ftaMotionBoot?: () => void; __ftaMotionMark?: string }
}
window.__ftaMotionMark = 'fta-motion-bundle';

const html = document.documentElement;
const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const fine = () => matchMedia('(hover: hover) and (pointer: fine)').matches;
const large = () => window.innerWidth >= 1024;
const $$ = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) => Array.from(root.querySelectorAll<T>(sel));
const EASE_OUT = 'expo.out';

function init(): MotionApi {
  const cleanups: Cleanup[] = [];
  const splits: SplitText[] = [];
  const add = (fn: Cleanup) => cleanups.push(fn);
  const safe = (name: string, fn: () => void) => { try { fn(); } catch (err) { console.warn(`[motion] ${name}`, err); } };

  if (reduce() || html.dataset.motion === 'off') {
    html.classList.remove('motion-pending', 'intro');
    return { destroy() {} };
  }
  // Switches from theme.yaml (Owner Portal): any effect can be turned off for everyone.
  const allow = (flag: string) => html.dataset[flag] !== 'off';
  html.classList.add('motion-on');
  const desktop = large() && fine();

  const ctx = gsap.context(() => {
    // Pages with forms keep native scrolling, so fields focus and scroll exactly as the browser expects.
    if (desktop && allow('smooth') && !document.querySelector('main form')) safe('smooth scroll', () => smoothScroll(add));
    safe('progress', () => progressBar(add));
    if (desktop) {
      if (allow('cursor')) safe('cursor', () => cursor(add));
      if (allow('magnetic')) safe('magnetic', () => magnetic(add));
      if (allow('ring')) safe('hero light', () => heroLight(add));
      safe('hero scroll', heroScroll);
    }
    // Pinned sections are created top to bottom, so each one measures the page after the pins above it.
    if (large() && allow('pin')) {
      // ScrollTrigger pins must be created top to bottom; the Owner Portal can reorder sections.
      const pins: [Element | null, string, () => void][] = [
        [document.querySelector('.manifesto'), 'manifesto', () => manifesto(add)],
        [document.querySelector('[data-journey]'), 'journey', () => journey(add)],
      ];
      pins
        .filter(([el]) => el)
        .sort(([a], [b]) => (a!.compareDocumentPosition(b!) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1))
        .forEach(([, name, run]) => safe(name, run));
    }
    safe('headings', () => headings(splits, desktop));
    safe('paragraphs', paragraphs);
    safe('ornaments', ornaments);
    safe('cards', () => cards(desktop));
    safe('drawings', drawings);
    safe('counters', counters);
    safe('coverflow', coverflow);
    safe('marquee', () => marquee(add));
    safe('entrance', entrance);
  });

  // Late layout changes (fonts, the coverflow measuring itself, split headlines) move everything
  // below them, so pinned sections measure again whenever the page's height really changes.
  safe('remeasure', () => {
    const main = document.querySelector<HTMLElement>('main');
    if (!main || !('ResizeObserver' in window)) return;
    let lastH = main.offsetHeight; let timer = 0;
    const ro = new ResizeObserver(() => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (Math.abs(main.offsetHeight - lastH) < 4) return;
        ScrollTrigger.refresh();
        lastH = main.offsetHeight;
      }, 220);
    });
    ro.observe(main);
    add(() => { ro.disconnect(); window.clearTimeout(timer); });
  });
  document.fonts?.ready.then(() => ScrollTrigger.refresh());
  html.classList.remove('motion-pending');

  return {
    destroy() {
      cleanups.splice(0).reverse().forEach((fn) => { try { fn(); } catch { /* already gone */ } });
      splits.forEach((s) => s.revert());
      $$('.is-split').forEach((el) => el.classList.remove('is-split'));
      ctx.revert();
      ScrollTrigger.getAll().forEach((t) => t.kill());
      html.classList.remove('motion-on');
    },
  };
}

/* ---------------------------------------------------------------- scrolling */

function smoothScroll(add: (c: Cleanup) => void) {
  const lenis = new Lenis({ lerp: 0.09, wheelMultiplier: 0.95, smoothWheel: true, anchors: false, allowNestedScroll: true });
  lenis.on('scroll', ScrollTrigger.update);
  const tick = (time: number) => lenis.raf(time * 1000);
  gsap.ticker.add(tick);
  gsap.ticker.lagSmoothing(0);

  // In-page links glide to their target below the fixed header, then move focus there.
  const onClick = (e: MouseEvent) => {
    const a = (e.target as Element | null)?.closest?.('a[href^="#"]') as HTMLAnchorElement | null;
    if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || a.classList.contains('skip-link')) return;
    const id = decodeURIComponent(a.getAttribute('href')!.slice(1));
    const target = id ? document.getElementById(id) : null;
    if (!target) return;
    e.preventDefault();
    lenis.scrollTo(target, {
      offset: -96, duration: 1.5,
      onComplete: () => { if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1'); target.focus({ preventScroll: true }); },
    });
    history.pushState(null, '', `#${id}`);
  };
  document.addEventListener('click', onClick);
  add(() => { document.removeEventListener('click', onClick); gsap.ticker.remove(tick); lenis.destroy(); });
}

function progressBar(add: (c: Cleanup) => void) {
  const bar = document.createElement('div');
  bar.className = 'fta-progress';
  bar.setAttribute('aria-hidden', 'true');
  document.body.appendChild(bar);
  gsap.to(bar, { scaleX: 1, ease: 'none', scrollTrigger: { start: 0, end: 'max', scrub: 0.4 } });
  add(() => bar.remove());
}

/* ------------------------------------------------------------------ pointer */

function cursor(add: (c: Cleanup) => void) {
  const ring = document.createElement('div');
  ring.className = 'fta-cursor';
  ring.setAttribute('aria-hidden', 'true');
  document.body.appendChild(ring);
  const xTo = gsap.quickTo(ring, 'x', { duration: 0.5, ease: 'power3' });
  const yTo = gsap.quickTo(ring, 'y', { duration: 0.5, ease: 'power3' });
  const move = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') return;
    ring.classList.add('is-on');
    xTo(e.clientX); yTo(e.clientY);
    const t = e.target as Element;
    ring.classList.toggle('is-link', !!t.closest?.('a, button, summary, label, [role="button"]'));
    ring.classList.toggle('is-text', !!t.closest?.('input, textarea, select, [contenteditable="true"]'));
  };
  const out = () => ring.classList.remove('is-on');
  document.addEventListener('pointermove', move, { passive: true });
  html.addEventListener('pointerleave', out);
  add(() => { document.removeEventListener('pointermove', move); html.removeEventListener('pointerleave', out); ring.remove(); });
}

function magnetic(add: (c: Cleanup) => void) {
  $$('.btn').forEach((btn) => {
    btn.classList.add('is-magnetic');
    const xTo = gsap.quickTo(btn, 'x', { duration: 0.7, ease: 'elastic.out(1, 0.45)' });
    const yTo = gsap.quickTo(btn, 'y', { duration: 0.7, ease: 'elastic.out(1, 0.45)' });
    const move = (e: PointerEvent) => {
      const r = btn.getBoundingClientRect();
      xTo((e.clientX - (r.left + r.width / 2)) * 0.22);
      yTo((e.clientY - (r.top + r.height / 2)) * 0.32);
    };
    const leave = () => { xTo(0); yTo(0); };
    btn.addEventListener('pointermove', move);
    btn.addEventListener('pointerleave', leave);
    add(() => { btn.removeEventListener('pointermove', move); btn.removeEventListener('pointerleave', leave); btn.classList.remove('is-magnetic'); gsap.set(btn, { clearProps: 'transform' }); });
  });
}

/* --------------------------------------------------------------------- hero */

/** Opening sequence (first homepage visit per session), then the hero copy rises in. */
function entrance() {
  const hero = document.querySelector<HTMLElement>('.hero-slider');
  const copy = hero ? $$('.hs-slide.is-active .hs-copy > *', hero) : $$('.page-intro .pi-inner > *:not(h1)');
  const rise = () => {
    if (!copy.length) return;
    gsap.fromTo(copy, { y: 46, opacity: 0, transition: 'none' }, {
      y: 0, opacity: 1, duration: 1.3, ease: EASE_OUT, stagger: 0.085, delay: hero ? 0.05 : 0.2,
      clearProps: 'transform,opacity,transition',
    });
  };
  if (!hero || !html.classList.contains('intro')) { html.classList.remove('intro'); rise(); return; }

  html.classList.add('intro-running');
  try { sessionStorage.setItem('fta-intro', '1'); } catch { /* private mode */ }
  gsap.set(copy, { opacity: 0 });
  const logo = document.querySelector<HTMLImageElement>('.site-header .brand img')?.src ?? '/images/fta-logo.png';
  const el = document.createElement('div');
  el.className = 'fta-intro';
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = `<div class="fta-intro__half fta-intro__half--top"></div><div class="fta-intro__half fta-intro__half--bottom"></div><div class="fta-intro__mark"><img alt="" src="${logo}" /><span class="fta-intro__line"></span></div>`;
  document.body.appendChild(el);
  const img = el.querySelector('img')!;
  const tl = gsap.timeline({ onComplete: () => { el.remove(); html.classList.remove('intro-running'); } });
  tl.fromTo(img, { opacity: 0, scale: 0.9, y: 16 }, { opacity: 1, scale: 1, y: 0, duration: 1.1, ease: EASE_OUT })
    .to(el.querySelector('.fta-intro__line'), { scaleX: 1, duration: 0.9, ease: 'expo.inOut' }, '-=0.7')
    .addLabel('open', '+=0.15')
    .add(() => { html.classList.remove('intro'); rise(); }, 'open')
    .to(el.querySelector('.fta-intro__mark'), { opacity: 0, y: -30, duration: 0.55, ease: 'power2.in' }, 'open')
    .to(el.querySelector('.fta-intro__half--top'), { yPercent: -101, duration: 1.15, ease: 'expo.inOut' }, 'open')
    .to(el.querySelector('.fta-intro__half--bottom'), { yPercent: 101, duration: 1.15, ease: 'expo.inOut' }, 'open');
  el.addEventListener('click', () => tl.progress(1));
}

/** The hero drifts up and dims as the visitor scrolls on; its light sinks more slowly. */
function heroScroll() {
  const hero = document.querySelector<HTMLElement>('.hero-slider');
  if (!hero) return;
  const st = { trigger: hero, start: 'top top', end: 'bottom top', scrub: true };
  gsap.to(hero.querySelector('.hs-viewport'), { yPercent: -7, opacity: 0.3, ease: 'none', scrollTrigger: st });
  gsap.to(hero.querySelector('.hs-bg'), { yPercent: 16, ease: 'none', scrollTrigger: { ...st } });
  gsap.to(hero.querySelector('.hs-controls'), { opacity: 0, ease: 'none', scrollTrigger: { trigger: hero, start: 'top top', end: '40% top', scrub: true } });
}

/** A living ring of golden light behind the floating hero cards (WebGL, desktop only). */
function heroLight(add: (c: Cleanup) => void) {
  const hero = document.querySelector<HTMLElement>('.hero-slider');
  const host = hero?.querySelector<HTMLElement>('.hs-bg');
  if (!hero || !host) return;
  const canvas = document.createElement('canvas');
  canvas.className = 'hs-gl';
  const gl = canvas.getContext('webgl', { antialias: false, premultipliedAlpha: true, alpha: true, powerPreference: 'low-power' });
  if (!gl) return;

  const vert = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
  const frag = `precision highp float;
uniform vec2 r;uniform float t;uniform vec2 c;uniform float R;uniform vec2 m;
float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);vec2 u=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1.,0.)),u.x),mix(h(i+vec2(0.,1.)),h(i+vec2(1.,1.)),u.x),u.y);}
float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<4;i++){v+=a*n(p);p*=2.03;a*=.5;}return v;}
void main(){
  vec2 p=gl_FragCoord.xy-c-m*R*.05;p.y/=.78;
  float d=length(p)/R;float a=atan(p.y,p.x);float tt=t*.055;
  float s1=fbm(vec2(a*2.5-tt*5.,d*6.+tt));
  float s2=fbm(vec2(a*6.+tt*4.+10.,d*13.-tt*1.5));
  float core=exp(-pow((d-1.)/(.032+.03*s1),2.));
  float halo=exp(-abs(d-1.)*5.5)*.34;
  float fil=pow(s2,2.6)*exp(-pow((d-1.-.06*(s1-.5))/.13,2.))*1.25;
  float arc=.55+.45*sin(a+tt*2.+2.2);
  float side=mix(.28,1.,smoothstep(-.85,.35,cos(a)));
  float k=((core*(.5+.45*s1)+fil)*(.4+.6*arc)+halo*(.3+.3*arc))*side*1.05;
  vec3 deep=vec3(.24,.12,.04),amber=vec3(.84,.62,.33),cream=vec3(1.,.94,.8);
  vec3 col=deep*smoothstep(0.,.55,k)+amber*smoothstep(.2,1.,k)+cream*smoothstep(.85,1.8,k);
  col*=smoothstep(.5,.93,d)*.85+.15;
  float fade=smoothstep(0.,r.y*.22,gl_FragCoord.y);
  col*=fade;
  float al=clamp(max(col.r,max(col.g,col.b)),0.,1.);
  gl_FragColor=vec4(col,al);
}`;
  const sh = (type: number, src: string) => {
    const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
    return s;
  };
  const prog = gl.createProgram()!;
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, vert));
  gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, frag));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
  gl.useProgram(prog);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'p');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const u = (name: string) => gl.getUniformLocation(prog, name);
  const uR = u('r'), uT = u('t'), uC = u('c'), uRad = u('R'), uM = u('m');

  host.prepend(canvas);
  hero.classList.add('has-gl');
  const scale = Math.min(1, 0.6 * (window.devicePixelRatio || 1));
  let W = 1, H = 1;
  const size = () => {
    const rect = host.getBoundingClientRect();
    W = Math.max(1, Math.round(rect.width * scale)); H = Math.max(1, Math.round(rect.height * scale));
    canvas.width = W; canvas.height = H;
    gl.viewport(0, 0, W, H);
  };
  size();
  window.addEventListener('resize', size);

  const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
  const onMove = (e: PointerEvent) => {
    const rect = hero.getBoundingClientRect();
    pointer.tx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
    pointer.ty = -((e.clientY - rect.top) / rect.height - 0.5) * 2;
  };
  hero.addEventListener('pointermove', onMove);
  let visible = true;
  const io = new IntersectionObserver(([en]) => { visible = en.isIntersecting; });
  io.observe(hero);

  const t0 = performance.now();
  let raf = 0; let last = 0;
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    if (!visible || document.hidden || now - last < 24) return;
    last = now;
    pointer.x += (pointer.tx - pointer.x) * 0.04; pointer.y += (pointer.ty - pointer.y) * 0.04;
    // Ring centred behind the floating cards: 72% across, 46% down, sized to the hero.
    const R = Math.min(W * 0.3, H * 0.46);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform2f(uR, W, H); gl.uniform1f(uT, (now - t0) / 1000);
    gl.uniform2f(uC, W * 0.72, H * (1 - 0.46)); gl.uniform1f(uRad, R);
    gl.uniform2f(uM, pointer.x, pointer.y);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  raf = requestAnimationFrame(frame);
  gsap.fromTo(canvas, { opacity: 0 }, { opacity: 1, duration: 2.2, ease: 'power2.out', delay: html.classList.contains('intro') ? 1.6 : 0.2 });

  add(() => {
    cancelAnimationFrame(raf); io.disconnect();
    window.removeEventListener('resize', size); hero.removeEventListener('pointermove', onMove);
    hero.classList.remove('has-gl'); canvas.remove();
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  });
}

/* ----------------------------------------------------------------- reveals */

/** Section headlines rise line by line out of their own masks, with a slight 3D turn. */
function headings(splits: SplitText[], desktop: boolean) {
  $$('main h1.brand-heading, main h2.brand-heading')
    .filter((h) => !h.closest('.hero-slider, .manifesto, [data-no-split]'))
    .forEach((h) => {
      const champagne = h.classList.contains('champagne');
      const split = SplitText.create(h, {
        type: 'lines', mask: 'lines', linesClass: 'sl', autoSplit: true,
        onSplit(self) {
          if (champagne) h.classList.add('is-split');
          const inView = h.getBoundingClientRect().top < window.innerHeight * 0.9;
          return gsap.from(self.lines, {
            yPercent: 115, rotationX: desktop ? -42 : 0, transformPerspective: 800, opacity: 0.15,
            duration: 1.25, ease: EASE_OUT, stagger: 0.1, delay: inView ? 0.25 : 0,
            scrollTrigger: inView ? undefined : { trigger: h, start: 'top 90%', once: true },
          });
        },
      });
      splits.push(split);
    });
}

function paragraphs() {
  $$('main .lead, main .section-head > p:not(.ornament), .u-intro .stack > p, .sp-body > p:not(.ornament), .journey-note, .u-foot, .pr-foot, .cf-bar')
    .filter((el) => !el.closest('.hero-slider, .page-intro, [data-reveal]'))
    .forEach((el) => {
      gsap.from(el, { y: 34, opacity: 0, duration: 1.15, ease: 'power3.out', scrollTrigger: { trigger: el, start: 'top 92%', once: true } });
    });
}

/** Gold hairlines draw out when their label arrives. */
function ornaments() {
  $$('.hero-slider .ornament').forEach((o) => o.classList.add('drawn'));
  ScrollTrigger.batch($$('.ornament').filter((o) => !o.closest('.hero-slider')), {
    start: 'top 94%', once: true, onEnter: (els) => els.forEach((el) => el.classList.add('drawn')),
  });
  $$('.u-rule, .facts-strip .foil-rule, .page-intro + * .foil-rule').forEach((r) => {
    gsap.from(r, { scaleX: 0, transformOrigin: 'left center', duration: 1.6, ease: 'expo.inOut', scrollTrigger: { trigger: r, start: 'top 94%', once: true } });
  });
}

/** Cards turn up out of the page into place, in small groups. */
function cards(desktop: boolean) {
  const els = $$('.bn > li, [data-anim="card"], [data-anim="rise"], .tf, .criteria li, .how-work > div, .route, .pp-figure, .wa-composer')
    .filter((el) => !el.closest('.hero-slider, [data-mode="h"]') && !el.hasAttribute('data-reveal'));
  if (!els.length) return;
  gsap.set(els, { opacity: 0, y: 76, rotationX: desktop ? 26 : 0, transformPerspective: 1100, transformOrigin: '50% 100%', transition: 'none' });
  ScrollTrigger.batch(els, {
    start: 'top 92%', once: true,
    onEnter: (batch) => gsap.to(batch, {
      opacity: 1, y: 0, rotationX: 0, duration: 1.2, ease: 'power3.out', stagger: 0.09, overwrite: true,
      clearProps: 'opacity,transform,transition',
    }),
  });
}

/** The gold line drawings draw themselves as they come into view. */
function drawings() {
  $$<SVGGeometryElement>('.plate .accent, .plate .soft')
    .filter((el) => !el.closest('.hero-slider') && !el.getAttribute('stroke-dasharray') && typeof el.getTotalLength === 'function')
    .forEach((el) => {
      const len = Math.ceil(el.getTotalLength());
      if (!len) return;
      gsap.fromTo(el, { strokeDasharray: len, strokeDashoffset: len }, {
        strokeDashoffset: 0, duration: 1.9, ease: 'power2.inOut',
        scrollTrigger: { trigger: el.closest('.plate') ?? el, start: 'top 90%', once: true },
        onComplete: () => gsap.set(el, { clearProps: 'strokeDasharray,strokeDashoffset' }),
      });
    });
}

function counters() {
  $$('.fs-num').forEach((el) => {
    const txt = (el.textContent ?? '').trim();
    if (!/^\d+$/.test(txt)) {
      gsap.from(el, { scale: 0.6, opacity: 0, duration: 1.1, ease: 'back.out(1.8)', scrollTrigger: { trigger: el, start: 'top 94%', once: true } });
      return;
    }
    const end = Number(txt);
    const box = { v: 0 };
    ScrollTrigger.create({
      trigger: el, start: 'top 94%', once: true,
      onEnter: () => gsap.to(box, { v: end, duration: 1.8, ease: 'power3.out', onUpdate: () => { el.textContent = String(Math.round(box.v)); } }),
    });
  });
}

/* ------------------------------------------------------------ set pieces */

/** The six journey steps travel sideways while the section stays pinned. */
function journey(add: (c: Cleanup) => void) {
  const jr = document.querySelector<HTMLElement>('[data-journey]');
  const track = jr?.querySelector<HTMLElement>('[data-journey-track]');
  const section = jr?.closest<HTMLElement>('section');
  if (!jr || !track || !section) return;
  jr.dataset.mode = 'h';
  section.classList.add('jr-pinned');
  const steps = Array.from(track.children) as HTMLElement[];
  gsap.set(steps, { transition: 'none' });
  const dist = () => Math.max(0, track.scrollWidth - jr.clientWidth);
  const slide = gsap.to(track, {
    x: () => -dist(), ease: 'none',
    scrollTrigger: {
      trigger: section, start: 'top top', end: () => `+=${dist() + window.innerHeight * 0.35}`,
      pin: true, scrub: 0.9, invalidateOnRefresh: true, anticipatePin: 1,
      onUpdate: (s) => {
        jr.style.setProperty('--jr-p', s.progress.toFixed(4));
        const cx = window.innerWidth * 0.66;
        steps.forEach((st) => st.classList.toggle('is-on', st.getBoundingClientRect().left < cx));
      },
    },
  });
  steps.forEach((st, i) => {
    if (i < 3) return; // the first cards are already on screen
    gsap.from(st, {
      y: 70, rotationY: -24, opacity: 0.15, transformPerspective: 1200, transformOrigin: '0% 50%', ease: 'power2.out',
      scrollTrigger: { trigger: st, containerAnimation: slide, start: 'left 100%', end: 'left 62%', scrub: true },
    });
  });
  add(() => { delete jr.dataset.mode; section.classList.remove('jr-pinned'); gsap.set([track, ...steps], { clearProps: 'all' }); });
}

/** The manifesto holds the screen while its words light one by one. */
function manifesto(add: (c: Cleanup) => void) {
  const sec = document.querySelector<HTMLElement>('.manifesto');
  const text = sec?.querySelector<HTMLElement>('.mani-text');
  if (!sec || !text) return;
  const words = $$('.mw', sec);
  const meter = sec.querySelector<HTMLElement>('.mani-meter');
  sec.dataset.driven = 'motion';
  html.classList.add('mani-ready');
  const light = (p: number) => {
    const n = p >= 0.92 ? words.length : Math.floor((p / 0.92) * words.length);
    words.forEach((w, i) => w.classList.toggle('lit', i < n));
    meter?.style.setProperty('--mp', Math.min(1, p / 0.92).toFixed(3));
  };
  light(0);
  const tl = gsap.timeline({
    scrollTrigger: { trigger: sec, start: 'top top', end: '+=150%', pin: true, scrub: 0.6, onUpdate: (s) => light(s.progress) },
  });
  tl.fromTo(text, { scale: 1.08, letterSpacing: '0.02em' }, { scale: 1, letterSpacing: '0.005em', ease: 'none' });
  add(() => { delete sec.dataset.driven; words.forEach((w) => w.classList.add('lit')); });
}

/** The programme ring rises and turns into place when it first comes into view. */
function coverflow() {
  const cf = document.querySelector<HTMLElement>('[data-cf]');
  const track = cf?.querySelector<HTMLElement>('[data-cf-track]');
  if (!cf || !track) return;
  gsap.from(track, {
    y: 130, rotationX: 34, scale: 0.9, opacity: 0, transformPerspective: 1600, transformOrigin: '50% 100%',
    duration: 1.6, ease: EASE_OUT, scrollTrigger: { trigger: cf, start: 'top 86%', once: true },
    clearProps: 'transform,opacity',
  });
}

/** The programme-name band leans with the speed of the scroll. */
function marquee(add: (c: Cleanup) => void) {
  const band = document.querySelector<HTMLElement>('.marquee');
  const inner = band?.querySelector<HTMLElement>('.marquee__inner');
  if (!band || !inner) return;
  const skewTo = gsap.quickTo(inner, 'skewX', { duration: 0.6, ease: 'power3' });
  const st = ScrollTrigger.create({
    trigger: band, start: 'top bottom', end: 'bottom top',
    onUpdate: (s) => skewTo(gsap.utils.clamp(-9, 9, s.getVelocity() / -320)),
    onLeave: () => skewTo(0), onLeaveBack: () => skewTo(0),
  });
  add(() => st.kill());
}

/* ------------------------------------------------------------------ boot */

function boot() {
  window.__ftaMotion?.destroy();
  window.__ftaMotion = init();
}
window.__ftaMotionBoot = boot;
// The single-file preview loads this before any page is drawn and boots it itself after each swap.
if (document.querySelector('main')) boot();
