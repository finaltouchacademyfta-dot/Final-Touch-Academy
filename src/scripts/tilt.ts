/**
 * Pointer-driven 3D tilt for [data-tilt] scenes and [data-tilt-card] cards.
 * Only on desktops with a fine pointer and motion allowed. Values ease
 * towards the pointer (requestAnimationFrame) and settle back on leave.
 * CSS reads --tx and --ty, each between -1 and 1.
 */
const allowed = () =>
  matchMedia('(hover: hover) and (pointer: fine)').matches &&
  !matchMedia('(prefers-reduced-motion: reduce)').matches &&
  window.innerWidth > 900;

function attach(el: HTMLElement, zone: HTMLElement, ease: number) {
  if (el.dataset.tiltReady) return;
  el.dataset.tiltReady = 'true';
  let tx = 0; let ty = 0; let cx = 0; let cy = 0; let raf = 0;
  const step = () => {
    cx += (tx - cx) * ease; cy += (ty - cy) * ease;
    el.style.setProperty('--tx', cx.toFixed(4));
    el.style.setProperty('--ty', cy.toFixed(4));
    raf = Math.abs(tx - cx) > 0.0015 || Math.abs(ty - cy) > 0.0015 ? requestAnimationFrame(step) : 0;
  };
  const kick = () => { if (!raf) raf = requestAnimationFrame(step); };
  zone.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || !allowed()) return;
    const r = el.getBoundingClientRect();
    tx = Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width - 0.5) * 2));
    ty = Math.max(-1, Math.min(1, ((e.clientY - r.top) / r.height - 0.5) * 2));
    kick();
  });
  zone.addEventListener('pointerleave', () => { tx = 0; ty = 0; kick(); });
}

document.querySelectorAll<HTMLElement>('[data-tilt]').forEach((el) => attach(el, el.closest<HTMLElement>('[data-tilt-zone]') ?? el, 0.06));
document.querySelectorAll<HTMLElement>('[data-tilt-card]').forEach((el) => attach(el, el, 0.12));
