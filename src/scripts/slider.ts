/**
 * Accessible slider used by the hero, leadership and testimonial sections.
 *
 * Markup: [data-slider] root (optional data-autoplay="7000") containing
 * [data-slide] items, and optional [data-prev], [data-next], [data-dot],
 * [data-pause], [data-counter] and [data-live] (the element whose
 * aria-live changes when the visitor takes control).
 *
 * Rotation pauses while the pointer or keyboard focus is inside, when the
 * tab is hidden, on small screens and when reduced motion is requested.
 * Inactive slides are inert, so keyboard and screen reader users only
 * meet the visible slide.
 */
const pad = (n: number) => String(n).padStart(2, '0');

function init(root: HTMLElement) {
  const slides = Array.from(root.querySelectorAll<HTMLElement>('[data-slide]'));
  if (slides.length < 2 || root.dataset.ready) return;
  root.dataset.ready = 'true';
  const dots = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-dot]'));
  const prev = root.querySelector<HTMLButtonElement>('[data-prev]');
  const next = root.querySelector<HTMLButtonElement>('[data-next]');
  const pauseBtn = root.querySelector<HTMLButtonElement>('[data-pause]');
  const counter = root.querySelector<HTMLElement>('[data-counter]');
  const live = root.querySelector<HTMLElement>('[data-live]');
  const interval = Number(root.dataset.autoplay || 0);
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const small = matchMedia('(max-width: 760px)');

  let index = Math.max(0, slides.findIndex((s) => s.classList.contains('is-active')));
  let timer = 0;
  let userPaused = false;
  let hovering = false;
  let focused = false;

  const canRotate = () => interval > 0 && !reduce.matches && !small.matches;

  function restartProgress() {
    root.classList.remove('is-counting');
    void root.offsetWidth; // restart the CSS progress animation
    if (canRotate() && !userPaused) root.classList.add('is-counting');
  }

  function render() {
    slides.forEach((s, k) => {
      const on = k === index;
      s.classList.toggle('is-active', on);
      s.toggleAttribute('inert', !on);
      s.setAttribute('aria-hidden', String(!on));
    });
    dots.forEach((d, k) => {
      d.classList.toggle('is-active', k === index);
      d.setAttribute('aria-current', k === index ? 'true' : 'false');
    });
    if (counter) counter.textContent = `${pad(index + 1)} / ${pad(slides.length)}`;
    root.style.setProperty('--slide-index', String(index));
  }

  function schedule() {
    window.clearTimeout(timer);
    const running = canRotate() && !userPaused && !hovering && !focused && !document.hidden;
    root.classList.toggle('is-paused', !running);
    if (running) timer = window.setTimeout(() => go(index + 1), interval);
    if (pauseBtn) {
      pauseBtn.hidden = !canRotate();
      pauseBtn.setAttribute('aria-label', userPaused ? 'Play slideshow' : 'Pause slideshow');
      pauseBtn.classList.toggle('is-playing', !userPaused);
    }
  }

  function go(i: number, byUser = false) {
    index = (i + slides.length) % slides.length;
    render();
    if (byUser && live) live.setAttribute('aria-live', 'polite');
    restartProgress();
    schedule();
  }

  prev?.addEventListener('click', () => go(index - 1, true));
  next?.addEventListener('click', () => go(index + 1, true));
  dots.forEach((d, k) => d.addEventListener('click', () => go(k, true)));
  pauseBtn?.addEventListener('click', () => {
    userPaused = !userPaused;
    if (live) live.setAttribute('aria-live', userPaused ? 'polite' : 'off');
    restartProgress();
    schedule();
  });

  root.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') { hovering = true; schedule(); } });
  root.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') { hovering = false; restartProgress(); schedule(); } });
  root.addEventListener('focusin', () => { focused = true; schedule(); });
  root.addEventListener('focusout', (e) => {
    if (!root.contains(e.relatedTarget as Node | null)) { focused = false; restartProgress(); schedule(); }
  });
  document.addEventListener('visibilitychange', schedule);
  reduce.addEventListener?.('change', () => { restartProgress(); schedule(); });
  small.addEventListener?.('change', () => { restartProgress(); schedule(); });

  // Arrow keys move between slides while focus is on the slider's own controls.
  root.addEventListener('keydown', (e) => {
    const t = e.target as HTMLElement;
    if (!t.closest('[data-controls]')) return;
    if (e.key === 'ArrowRight') { e.preventDefault(); go(index + 1, true); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); go(index - 1, true); }
  });

  // Swipe on touch screens.
  let startX = 0; let startY = 0; let tracking = false;
  const area = root.querySelector<HTMLElement>('[data-swipe]') ?? root;
  area.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse') { tracking = true; startX = e.clientX; startY = e.clientY; } });
  area.addEventListener('pointerup', (e) => {
    if (!tracking) return;
    tracking = false;
    const dx = e.clientX - startX; const dy = e.clientY - startY;
    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.3) go(index + (dx < 0 ? 1 : -1), true);
  });
  area.addEventListener('pointercancel', () => { tracking = false; });

  root.classList.add('is-ready');
  render();
  restartProgress();
  schedule();
}

document.querySelectorAll<HTMLElement>('[data-slider]').forEach(init);
