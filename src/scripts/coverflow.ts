/**
 * 3D coverflow for [data-cf] carousels (the homepage programme areas).
 *
 * Markup: [data-cf] root with a [data-cf-track] list of [data-cf-item]
 * items (each holding one link), plus optional [data-cf-prev],
 * [data-cf-next], [data-cf-dot] buttons, [data-cf-count] and [data-cf-live].
 *
 * The centre card faces the visitor; the others turn towards it and step
 * back into depth. The ring loops. Cards follow a drag, a swipe or a
 * horizontal trackpad scroll and settle on the nearest card; arrow keys,
 * Home and End work inside the carousel; keyboard focus on a card brings
 * it to the centre; a click on a side card centres it instead of opening it.
 * Without JavaScript the list stays a plain horizontal scroller.
 */
const pad = (n: number) => String(n).padStart(2, '0');

function init(root: HTMLElement) {
  if (root.dataset.mode === '3d') return;
  const track = root.querySelector<HTMLElement>('[data-cf-track]');
  const items = Array.from(root.querySelectorAll<HTMLElement>('[data-cf-item]'));
  if (!track || items.length < 3) return;
  const links = items.map((it) => it.querySelector<HTMLAnchorElement>('a')!);
  const shades = items.map((it) => it.querySelector<HTMLElement>('[data-cf-shade]'));
  const dots = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-cf-dot]'));
  const count = root.querySelector<HTMLElement>('[data-cf-count]');
  const live = root.querySelector<HTMLElement>('[data-cf-live]');
  const n = items.length;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');

  root.dataset.mode = '3d';
  let pos = 0; // continuous position; the centred card is round(pos) mod n
  let geo = { w: 320, s1: 240, s2: 130, depth: 150, angle: 38 };
  const lastD = new Array<number>(n).fill(0);

  const wrap = (d: number) => ((((d + n / 2) % n) + n) % n) - n / 2;
  const indexOf = (p: number) => ((Math.round(p) % n) + n) % n;

  function measure() {
    const w = items[0].offsetWidth || 320;
    const small = window.innerWidth <= 760;
    geo = { w, s1: w * (small ? 0.86 : 0.9), s2: w * (small ? 0.3 : 0.38), depth: small ? 120 : 170, angle: small ? 34 : 42 };
    // All cards share the height of the tallest one.
    track!.style.setProperty('--cf-h', 'auto');
    const h = Math.max(...items.map((it) => it.firstElementChild instanceof HTMLElement ? it.firstElementChild.offsetHeight : 0));
    track!.style.setProperty('--cf-h', `${Math.ceil(h)}px`);
  }

  function render() {
    const active = indexOf(pos);
    items.forEach((it, i) => {
      const d = wrap(i - pos);
      const ad = Math.abs(d);
      const s = Math.sign(d);
      const x = s * (Math.min(ad, 1) * geo.s1 + Math.max(0, ad - 1) * geo.s2);
      const z = -Math.min(ad, 3.5) * geo.depth;
      const ry = -s * Math.min(ad, 1) * geo.angle;
      const sc = 1 - Math.min(ad, 3) * 0.05;
      const op = ad <= 2.4 ? 1 : Math.max(0, 1 - (ad - 2.4) / 0.9);
      // A card that wraps from one end of the ring to the other jumps without animating.
      if (Math.abs(d - lastD[i]) > n / 2) {
        it.style.transition = 'none';
        requestAnimationFrame(() => requestAnimationFrame(() => { it.style.transition = ''; }));
      }
      lastD[i] = d;
      it.style.transform = `translate3d(${x.toFixed(1)}px, 0, ${z.toFixed(1)}px) rotateY(${ry.toFixed(2)}deg) scale(${sc.toFixed(3)})`;
      it.style.opacity = op.toFixed(3);
      it.style.zIndex = String(100 - Math.round(ad * 10));
      it.style.visibility = op <= 0.01 ? 'hidden' : '';
      const shade = shades[i];
      if (shade) shade.style.opacity = Math.min(0.8, ad * 0.34).toFixed(3);
      it.classList.toggle('is-active', i === active);
    });
    dots.forEach((d, k) => { d.classList.toggle('is-active', k === active); d.setAttribute('aria-current', k === active ? 'true' : 'false'); });
    if (count) count.textContent = `${pad(active + 1)} / ${pad(n)}`;
    root.style.setProperty('--cf-progress', String((active + 1) / n));
  }

  function goTo(k: number, announce = false) {
    // Take the shortest way round the ring.
    const cur = indexOf(pos);
    let delta = ((k - cur) % n + n) % n;
    if (delta > n / 2) delta -= n;
    pos = Math.round(pos) + delta;
    render();
    if (announce && live) {
      const t = items[indexOf(pos)].querySelector('[data-cf-title]')?.textContent ?? '';
      live.textContent = `Programme ${indexOf(pos) + 1} of ${n}: ${t}`;
    }
  }
  const step = (dir: number, announce = true) => goTo(indexOf(pos) + dir, announce);

  // Buttons and dots.
  root.querySelector('[data-cf-prev]')?.addEventListener('click', () => step(-1));
  root.querySelector('[data-cf-next]')?.addEventListener('click', () => step(1));
  dots.forEach((d, k) => d.addEventListener('click', () => goTo(k, true)));

  // Keyboard inside the carousel.
  root.addEventListener('keydown', (e) => {
    const k = e.key;
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(k)) return;
    e.preventDefault();
    if (k === 'ArrowLeft') step(-1);
    if (k === 'ArrowRight') step(1);
    if (k === 'Home') goTo(0, true);
    if (k === 'End') goTo(n - 1, true);
    if (links.includes(document.activeElement as HTMLAnchorElement)) links[indexOf(pos)].focus({ preventScroll: true });
  });
  // Keyboard focus on a card centres it.
  links.forEach((a, i) => a.addEventListener('focus', () => {
    if (a.matches(':focus-visible') && indexOf(pos) !== i) goTo(i, true);
  }));

  // Pointer: drag or swipe; a click on a side card centres it.
  let startX = 0, startY = 0, startPos = 0, lastX = 0, lastT = 0, vel = 0;
  let pointerId = -1, dragging = false, moved = false, downIndex = -1, downWasActive = false;
  track.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    pointerId = e.pointerId; startX = lastX = e.clientX; startY = e.clientY; startPos = pos; lastT = e.timeStamp; vel = 0;
    dragging = false; moved = false;
    const it = (e.target as HTMLElement).closest<HTMLElement>('[data-cf-item]');
    downIndex = it ? items.indexOf(it) : -1;
    downWasActive = downIndex === indexOf(pos);
  });
  track.addEventListener('pointermove', (e) => {
    if (e.pointerId !== pointerId) return;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    if (!dragging) {
      if (Math.abs(dx) < 7 || Math.abs(dx) < Math.abs(dy)) return;
      dragging = true; moved = true;
      root.classList.add('is-dragging');
      track.setPointerCapture(pointerId);
    }
    const dt = Math.max(1, e.timeStamp - lastT);
    vel = 0.8 * ((e.clientX - lastX) / dt) + 0.2 * vel;
    lastX = e.clientX; lastT = e.timeStamp;
    pos = startPos - dx / geo.s1;
    render();
  });
  const release = (e: PointerEvent) => {
    if (e.pointerId !== pointerId) return;
    pointerId = -1;
    if (!dragging) return;
    dragging = false;
    root.classList.remove('is-dragging');
    // Settle on the nearest card, carried a little further by a quick flick.
    const projected = pos - (vel * 140) / geo.s1;
    const target = Math.max(startPos - 3, Math.min(startPos + 3, Math.round(projected)));
    pos = Math.round(pos);
    goTo(indexOf(target), true);
  };
  track.addEventListener('pointerup', release);
  track.addEventListener('pointercancel', release);
  track.addEventListener('click', (e) => {
    const a = (e.target as HTMLElement).closest('a');
    const i = a ? links.indexOf(a as HTMLAnchorElement) : -1;
    if (i === -1) return;
    if (e.detail === 0) {
      // Keyboard activation: open the centred card; centre any other first.
      if (i !== indexOf(pos)) { e.preventDefault(); goTo(i, true); }
      return;
    }
    if (moved) { e.preventDefault(); return; }
    // A press on a card that was not centred only centres it.
    if (!(downIndex === i && downWasActive)) { e.preventDefault(); goTo(i, true); }
  });
  track.addEventListener('dragstart', (e) => e.preventDefault());

  // Horizontal trackpad scrolling moves the ring smoothly, then settles.
  let settle = 0;
  track.addEventListener('wheel', (e) => {
    if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
    e.preventDefault();
    root.classList.add('is-dragging');
    pos += e.deltaX / (geo.s1 * 1.6);
    render();
    window.clearTimeout(settle);
    settle = window.setTimeout(() => { root.classList.remove('is-dragging'); goTo(indexOf(pos), true); }, 140);
  }, { passive: false });

  let resizeRaf = 0;
  window.addEventListener('resize', () => {
    cancelAnimationFrame(resizeRaf);
    resizeRaf = requestAnimationFrame(() => { measure(); render(); });
  });
  reduce.addEventListener?.('change', render);
  document.fonts?.ready.then(() => { measure(); render(); });

  measure();
  // First layout without animating from the flat list.
  root.classList.add('is-dragging');
  render();
  requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove('is-dragging')));
}

document.querySelectorAll<HTMLElement>('[data-cf]').forEach(init);
