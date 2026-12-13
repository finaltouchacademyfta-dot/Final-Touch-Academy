/**
 * Enhances the enquiry form: conditional fields, the same validation rules
 * as the server, and submission to /api/enquiry. A success message is shown
 * only after the server confirms the enquiry was stored. When storage is
 * unavailable, the visitor is offered a WhatsApp continuation, which they
 * must send themselves.
 */
import { validateEnquiry, summarise } from '../server/validate.mjs';
import { sessionOptions, sessionLabel } from '../lib/sessions';

type Level = { value: string; label: string; subjects: string[]; exam: 'series' | 'national' | 'test' | null; series?: string[]; examName?: string };
type Programme = { value: string; label: string; levels: Level[] };
type Config = { intent: 'demo' | 'consultation'; programmes: Programme[]; countries: [string, string, string][]; countryTz: Record<string, string>; wa: string | null };
type Raw = Record<string, string | string[]>;
declare global { interface Window { FTA_PREVIEW?: boolean; __FTA_QUERY?: string } }

const MULTI = ['subjects', 'days', 'times'];
const LABELS: Record<string, string> = { role: 'Person completing the form', contactName: 'Your name', studentName: "Student's name", programme: 'Programme', level: 'Level', subjects: 'Subjects', otherSubjects: 'Subject', examSession: 'Examination session', country: 'Country', timeZone: 'Time zone', whatsapp: 'WhatsApp number', email: 'Email', topic: 'Topic', message: 'Message', challenges: 'Learning challenges', mentorPreferences: 'Mentor preferences', consent: 'Consent' };
const slug = (s: string) => s.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, ...children: (Node | string | null | false)[]) {
  const el = document.createElement(tag);
  for (const [k, val] of Object.entries(attrs)) el.setAttribute(k, val);
  for (const c of children) if (c) el.append(c);
  return el;
}

const form = document.getElementById('enquiry-form') as HTMLFormElement | null;
const cfgEl = document.getElementById('enquiry-config');
if (form && cfgEl) init(form, JSON.parse(cfgEl.textContent || '{}') as Config);

function init(form: HTMLFormElement, cfg: Config) {
  const ctx = { programmes: cfg.programmes, countries: cfg.countries.map((c) => c[0]), countryCodes: Object.fromEntries(cfg.countries.map((c) => [c[0], c[2]])) };
  const q = <T extends Element>(sel: string) => form.querySelector<T>(sel);
  const programmeSel = q<HTMLSelectElement>('#f-programme')!;
  const levelSel = q<HTMLSelectElement>('#f-level')!;
  const levelField = q<HTMLElement>('[data-field="level"]')!;
  const subjectsField = q<HTMLElement>('[data-field="subjects"]');
  const subjectsBox = q<HTMLElement>('[data-subjects]');
  const subjectsHint = q<HTMLElement>('[data-subjects-hint]');
  const otherLabel = q<HTMLElement>('[data-other-label]');
  const examField = q<HTMLElement>('[data-field="examSession"]');
  const examSel = q<HTMLSelectElement>('#f-examSession');
  const examLabel = q<HTMLElement>('[data-exam-label]');
  const studentField = q<HTMLElement>('[data-field="studentName"]')!;
  const countrySel = q<HTMLSelectElement>('#f-country')!;
  const tzSel = q<HTMLSelectElement>('#f-timeZone')!;
  const phone = q<HTMLInputElement>('#f-whatsapp')!;
  const submit = q<HTMLButtonElement>('#f-submit')!;
  const alertBox = q<HTMLElement>('#form-alert')!;
  const fallback = document.getElementById('enquiry-fallback')!;
  const result = document.getElementById('enquiry-result')!;
  const scholarshipNote = q<HTMLElement>('[data-scholarship-note]');
  let pendingSubject = form.dataset.pendingSubject ?? '';
  let submitted = false;
  let tzTouched = false;
  let lastDial = '';

  const prog = () => cfg.programmes.find((p) => p.value === programmeSel.value);
  const lvl = () => prog()?.levels.find((l) => l.value === levelSel.value);
  const radio = (name: string) => (form.querySelector<HTMLInputElement>(`input[name="${name}"]:checked`)?.value ?? '');

  function renderRole() {
    studentField.hidden = radio('role') === 'student';
  }

  function renderLevels() {
    const p = prog();
    const keep = levelSel.value;
    levelSel.replaceChildren(new Option(p ? 'Choose a level' : 'Choose a programme first', ''));
    for (const l of p?.levels ?? []) levelSel.add(new Option(l.label, l.value));
    levelSel.value = p?.levels.some((l) => l.value === keep) ? keep : '';
    levelSel.disabled = !p;
    levelField.hidden = !!p && p.levels.length === 0;
    renderSubjects();
    renderExam();
  }

  function renderSubjects() {
    if (!subjectsBox || !subjectsField) return;
    const l = lvl();
    const checked = new Set(Array.from(subjectsBox.querySelectorAll<HTMLInputElement>('input:checked')).map((i) => i.value));
    subjectsBox.replaceChildren();
    for (const s of l?.subjects ?? []) {
      const input = h('input', { type: 'checkbox', name: 'subjects', value: s });
      if (checked.has(s) || (pendingSubject && slug(s) === pendingSubject)) input.checked = true;
      subjectsBox.append(h('label', { class: 'choice' }, input, h('span', {}, s)));
    }
    if (l && pendingSubject && l.subjects.some((s) => slug(s) === pendingSubject)) pendingSubject = '';
    const has = !!l && l.subjects.length > 0;
    subjectsField.hidden = !has;
    if (subjectsHint) subjectsHint.hidden = !!l || (!!prog() && prog()!.levels.length === 0);
    if (otherLabel) {
      otherLabel.textContent = has ? 'Another subject' : 'Subjects required';
      const opt = otherLabel.parentElement?.querySelector('.opt');
      if (has && !opt) otherLabel.after(h('span', { class: 'opt' }, ' (optional)'));
      if (!has && opt) opt.remove();
    }
  }

  function renderExam() {
    if (!examSel || !examField) return;
    const l = lvl();
    const opts = sessionOptions(l);
    const keep = examSel.value;
    examSel.replaceChildren(new Option('Choose if known', ''));
    for (const o of opts) examSel.add(new Option(o.label, o.value));
    examSel.add(new Option('Not decided yet', 'not-decided'));
    examSel.value = opts.some((o) => o.value === keep) || keep === 'not-decided' ? keep : '';
    examField.hidden = opts.length === 0;
    if (examLabel) examLabel.textContent = sessionLabel(l);
  }

  function setTz(tz: string) {
    if (!tz) return;
    if (!Array.from(tzSel.options).some((o) => o.value === tz)) tzSel.add(new Option(tz.replace(/_/g, ' '), tz), 1);
    tzSel.value = tz;
  }

  function onCountry() {
    const dial = cfg.countries.find((c) => c[0] === countrySel.value)?.[1] ?? '';
    const current = phone.value.trim();
    if (dial && (!current || current === lastDial.trim())) phone.value = `${dial} `;
    lastDial = dial ? `${dial} ` : '';
    const tz = cfg.countryTz[countrySel.value];
    if (tz && !tzTouched) setTz(tz);
  }

  // Sensible defaults from the browser's time zone, never overriding the visitor's own choices.
  try {
    const browserTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (!tzSel.value && browserTz) setTz(browserTz);
    if (!countrySel.value && browserTz) {
      const match = Object.entries(cfg.countryTz).find(([, tz]) => tz === browserTz);
      if (match) { countrySel.value = match[0]; if (!phone.value.trim()) onCountry(); }
    }
  } catch { /* Intl unavailable */ }

  function collect(): Raw {
    const raw: Raw = {};
    for (const [k, val] of new FormData(form)) {
      if (typeof val !== 'string') continue;
      if (MULTI.includes(k)) raw[k] = [...((raw[k] as string[]) ?? []), val];
      else raw[k] = val;
    }
    raw.intent = cfg.intent;
    return raw;
  }

  function fieldOf(name: string) { return form.querySelector<HTMLElement>(`[data-field="${name}"]`); }

  function showErrors(errors: Record<string, string>, focus: boolean) {
    form.querySelectorAll<HTMLElement>('[data-field]').forEach((f) => {
      const name = f.dataset.field!;
      const msg = errors[name];
      const errEl = f.querySelector<HTMLElement>(`#e-${name}`);
      f.classList.toggle('has-error', !!msg);
      if (errEl) { errEl.textContent = msg ?? ''; errEl.hidden = !msg; }
      f.querySelectorAll('input:not([type="hidden"]), select, textarea').forEach((c) => {
        if (msg) c.setAttribute('aria-invalid', 'true'); else c.removeAttribute('aria-invalid');
        const ids = new Set((c.getAttribute('aria-describedby') ?? '').split(' ').filter(Boolean));
        if (msg && !(f.tagName === 'FIELDSET')) ids.add(`e-${name}`); else ids.delete(`e-${name}`);
        if (ids.size) c.setAttribute('aria-describedby', [...ids].join(' ')); else c.removeAttribute('aria-describedby');
      });
      if (f.tagName === 'FIELDSET') { if (msg) f.setAttribute('aria-describedby', `e-${name}`); else f.removeAttribute('aria-describedby'); }
    });
    const entries = Object.entries(errors).filter(([k]) => fieldOf(k) && !fieldOf(k)!.hidden);
    if (!entries.length) { alertBox.hidden = true; alertBox.replaceChildren(); return; }
    const label = (k: string) => LABELS[k] ?? k;
    alertBox.replaceChildren(
      h('p', {}, h('strong', {}, entries.length === 1 ? 'Please check this field:' : `Please check these ${entries.length} fields:`)),
      h('ul', {}, ...entries.map(([k, m]) => {
        const target = fieldOf(k)!.querySelector<HTMLElement>('input:not([type="hidden"]), select, textarea');
        const a = h('a', { href: `#${target?.id ?? `f-${k}`}` }, `${label(k)}: ${m}`);
        a.addEventListener('click', (e) => { e.preventDefault(); target?.focus(); });
        return h('li', {}, a);
      })),
    );
    alertBox.hidden = false;
    if (focus) { alertBox.focus({ preventScroll: true }); alertBox.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }
  }

  function revalidate(only?: string) {
    const { errors } = validateEnquiry(collect(), ctx);
    if (submitted) { showErrors(errors, false); return; }
    if (!only) return;
    const f = fieldOf(only);
    if (!f) return;
    // Before the first submit, only clear errors that have been fixed, and flag finished fields on blur.
    const current = Object.fromEntries(Array.from(form.querySelectorAll<HTMLElement>('[data-field].has-error')).map((x) => [x.dataset.field!, x.querySelector('.error-text')?.textContent ?? '']));
    if (errors[only]) current[only] = errors[only]; else delete current[only];
    showErrors(current, false);
  }

  function waLinkFor(text: string) { return cfg.wa ? `https://wa.me/${cfg.wa}?text=${encodeURIComponent(text)}` : null; }

  function showFallback(kind: 'preview' | 'storage' | 'network' | 'rate' | 'rejected', value: Record<string, unknown>) {
    const copy = {
      preview: ['This preview is not connected to the enquiry service', 'Your request has not been saved. In this preview you can continue on WhatsApp instead: the message opens with your details ready, and you need to press Send for our team to receive it.'],
      storage: ["We couldn't save your enquiry online", 'Nothing has been received yet. Your details are still in the form, so you can try again in a moment, or continue on WhatsApp: the message opens with your details ready, and you need to press Send for our team to receive it.'],
      network: ["We couldn't reach our server", 'Nothing has been received yet. Check your connection and try again, or continue on WhatsApp: the message opens with your details ready, and you need to press Send.'],
      rate: ['Several enquiries were sent from this connection', 'Please wait a few minutes before sending again, or continue on WhatsApp: the message opens with your details ready, and you need to press Send.'],
      rejected: ["We couldn't accept this submission", 'Please continue on WhatsApp instead: the message opens with your details ready, and you need to press Send.'],
    }[kind];
    const link = waLinkFor(summarise(value));
    const actions = h('div', { class: 'btn-row' });
    if (link) actions.append(h('a', { class: 'btn btn-secondary', href: link, rel: 'noopener', target: '_blank' }, 'Continue on WhatsApp'));
    if (kind === 'storage' || kind === 'network') {
      const retry = h('button', { class: 'btn btn-ghost', type: 'button' }, 'Try again');
      retry.addEventListener('click', () => form.requestSubmit());
      actions.append(retry);
    }
    fallback.replaceChildren(h('h2', { class: 'fb-title' }, copy[0]), h('p', {}, copy[1]), actions);
    fallback.hidden = false;
    fallback.focus({ preventScroll: true });
    fallback.scrollIntoView({ block: 'start', behavior: 'auto' });
  }

  function showSuccess(ref: string, notification: string, duplicate: boolean, value: Record<string, unknown>) {
    const notified = notification === 'sent' || notification === 'fallback_sent';
    const lead = duplicate
      ? 'We already have this enquiry, so it has not been sent twice.'
      : notification === 'not_configured'
        ? 'Your enquiry has been received. You can also send its details to our team on WhatsApp.'
        : notified
          ? 'Your enquiry has been received, and our team has been notified.'
          : 'Your enquiry has been received and saved. If you would like to follow up, you can also send its details on WhatsApp.';
    const link = !notified || duplicate ? waLinkFor(summarise(value, ref)) : null;
    result.replaceChildren(
      h('h2', { class: 'brand-heading res-title' }, 'Thank you.'),
      h('p', { class: 'res-lead' }, lead),
      h('p', { class: 'res-ref' }, 'Your reference: ', h('strong', {}, ref)),
      h('h3', { class: 'res-sub' }, 'What happens next'),
      h('ol', { class: 'res-steps' },
        h('li', {}, 'We review the details you have shared.'),
        h('li', {}, 'We contact you on WhatsApp to understand the student’s needs and confirm availability.'),
        h('li', {}, cfg.intent === 'demo' ? 'Where a suitable mentor is available, we arrange a demo class with you.' : 'We arrange a consultation at a time that suits you.')),
      h('p', { class: 'res-note' }, 'Your preferred time is a request. Our team will contact you to confirm availability.'),
      h('div', { class: 'btn-row' },
        link ? h('a', { class: 'btn btn-secondary', href: link, rel: 'noopener', target: '_blank' }, 'Send details on WhatsApp') : null,
        h('a', { class: 'btn btn-ghost', href: '/programmes/' }, 'Explore Programmes')),
      link ? h('p', { class: 'res-small' }, 'WhatsApp opens with your enquiry details. Nothing is sent until you press Send.') : null,
    );
    form.hidden = true;
    fallback.hidden = true;
    result.hidden = false;
    result.focus({ preventScroll: true });
    result.scrollIntoView({ block: 'start', behavior: 'auto' });
  }

  async function send(raw: Raw) {
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => ctrl.abort(), 20000);
    let res: Response;
    try {
      res = await fetch('/api/enquiry/', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(raw), credentials: 'same-origin', signal: ctrl.signal });
    } finally { window.clearTimeout(timer); }
    let body: Record<string, unknown> = {};
    try { body = await res.json(); } catch { /* not JSON: treated as unavailable */ }
    return { status: res.status, body };
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    submitted = true;
    fallback.hidden = true;
    const raw = collect();
    const { ok, value, errors } = validateEnquiry(raw, ctx);
    if (!ok) { showErrors(errors, true); return; }
    showErrors({}, false);
    if (window.FTA_PREVIEW) { showFallback('preview', value); return; }
    const label = submit.textContent;
    submit.disabled = true; submit.textContent = 'Sending…'; form.setAttribute('aria-busy', 'true');
    try {
      let r = await send(raw);
      if (r.status === 409 && typeof r.body.formToken === 'string') {
        (form.elements.namedItem('formToken') as HTMLInputElement).value = r.body.formToken;
        r = await send({ ...raw, formToken: r.body.formToken });
      }
      const b = r.body as { ok?: boolean; ref?: string; notification?: string; duplicate?: boolean; error?: string; errors?: Record<string, string> };
      if ((r.status === 201 || r.status === 200) && b.ok && b.ref) showSuccess(b.ref, b.notification ?? 'pending', !!b.duplicate, value);
      else if (r.status === 422 && b.errors) showErrors(b.errors, true);
      else if (r.status === 429) showFallback('rate', value);
      else if (r.status === 400 && b.error === 'too_fast') { alertBox.replaceChildren(h('p', {}, 'Please take a moment to check the details, then send again.')); alertBox.hidden = false; alertBox.focus(); }
      else if (r.status === 400 && b.error === 'rejected') showFallback('rejected', value);
      else showFallback('storage', value);
    } catch {
      showFallback('network', value);
    } finally {
      submit.disabled = false; submit.textContent = label; form.removeAttribute('aria-busy');
    }
  });

  form.addEventListener('change', (e) => {
    const t = e.target as HTMLInputElement;
    if (t.name === 'role') renderRole();
    if (t === programmeSel) renderLevels();
    if (t === levelSel) { renderSubjects(); renderExam(); }
    if (t === countrySel) onCountry();
    if (t === tzSel) tzTouched = true;
    if (t.name === 'topic' && scholarshipNote) scholarshipNote.hidden = t.value !== 'scholarship';
    const f = t.closest<HTMLElement>('[data-field]');
    revalidate(f?.dataset.field);
  });
  form.addEventListener('focusout', (e) => {
    const t = e.target as HTMLInputElement;
    if (!(t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement) || t.type === 'checkbox' || t.type === 'radio') return;
    if (!submitted && !t.value.trim()) return;
    revalidate(t.closest<HTMLElement>('[data-field]')?.dataset.field);
  });
  form.addEventListener('input', (e) => {
    const f = (e.target as HTMLElement).closest<HTMLElement>('[data-field].has-error');
    if (f) revalidate(f.dataset.field);
  });

  // The single-file preview has no server to read the link's choices, so apply them here.
  if (window.FTA_PREVIEW && window.__FTA_QUERY) {
    const qp = new URLSearchParams(window.__FTA_QUERY);
    const pv = qp.get('programme'); const lv = qp.get('level'); const sv = qp.get('subject'); const tv = qp.get('topic');
    if (pv && cfg.programmes.some((p) => p.value === pv)) { programmeSel.value = pv; renderLevels(); if (lv && prog()?.levels.some((l) => l.value === lv)) levelSel.value = lv; }
    if (sv) { pendingSubject = sv; form.dataset.pendingSubject = sv; }
    if (tv) { const r = form.querySelector<HTMLInputElement>(`input[name="topic"][value="${CSS.escape(tv)}"]`); if (r) { r.checked = true; if (scholarshipNote) scholarshipNote.hidden = tv !== 'scholarship'; } }
    const note = q<HTMLElement>('[data-avail-note]'); if (note) note.hidden = qp.get('availability') !== 'check';
  }

  // Initial state (also restores a server-rendered form after a failed no-JavaScript post).
  renderRole();
  const serverLevel = levelSel.value;
  renderLevels();
  if (serverLevel && !levelSel.value) levelSel.value = serverLevel;
  if (countrySel.value) lastDial = (cfg.countries.find((c) => c[0] === countrySel.value)?.[1] ?? '') + ' ';
}
