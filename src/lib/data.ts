import { getCountries, getCountryCallingCode, parsePhoneNumberFromString } from 'libphonenumber-js/min';
/**
 * Data helpers. Everything the pages, explorer and forms show is derived
 * from the content collections, so a subject appears under a qualification
 * only when that pairing exists in qualifications.yaml.
 */
import { getCollection, getEntry } from 'astro:content';

export type Status = 'available' | 'enquire';

export async function getSite() {
  const entry = await getEntry('site', 'site');
  if (!entry) throw new Error('src/content/data/site.yaml is missing the "site" entry');
  return entry.data;
}

const byOrder = <T extends { data: { order: number } }>(a: T, b: T) => a.data.order - b.data.order;

export const getQualifications = async () => (await getCollection('qualifications')).sort(byOrder);
export const getSubjects = async () => (await getCollection('subjects')).sort(byOrder);
export const getProgrammes = async () => (await getCollection('programmes')).sort(byOrder);
export const getNational = async () => (await getCollection('national')).sort(byOrder);
let mentorCache: Promise<Awaited<ReturnType<typeof getCollection<'mentors'>>>> | null = null;
/** Only approved, verified profiles are ever returned. */
export const getMentors = async () => (await (mentorCache ??= getCollection('mentors'))).filter((m) => m.data.approved);
export const getLeadership = async () => (await getCollection('leadership')).filter((l) => l.data.published).sort((a, b) => a.data.order - b.data.order);
let testimonialCache: Promise<Awaited<ReturnType<typeof getCollection<'testimonials'>>>> | null = null;
/** Only genuine, approved testimonials with written consent are returned. */
export const getTestimonials = async () => (await (testimonialCache ??= getCollection('testimonials'))).filter((t) => t.data.approved && t.data.consent);
export async function getApproach() {
  const entry = await getEntry('approach', 'approach');
  if (!entry) throw new Error('approach.yaml is missing');
  return entry.data;
}
export async function getFaqs() {
  const all = (await getCollection('faqs')).sort(byOrder);
  const groups: { name: string; items: typeof all }[] = [];
  for (const f of all) {
    let g = groups.find((x) => x.name === f.data.group);
    if (!g) groups.push((g = { name: f.data.group, items: [] }));
    g.items.push(f);
  }
  return { all, groups };
}

/** Qualifications (with the board's own subject titles) that are valid for one subject area. */
export async function qualificationsForSubject(subjectId: string) {
  const quals = await getQualifications();
  return quals
    .map((q) => ({ q, entries: q.data.subjects.filter((s) => s.subject.id === subjectId) }))
    .filter((x) => x.entries.length > 0);
}

/* ------------------------------------------------------------------
   Programme explorer
   ------------------------------------------------------------------ */
export const CURRICULA: Record<string, string> = {
  cambridge: 'Cambridge',
  'pearson-edexcel': 'Pearson Edexcel',
  'english-medium-school': 'English Medium school years',
  'bangla-medium': 'Bangla Medium',
  'english-version': 'English Version',
  ielts: 'IELTS',
  sat: 'SAT',
  'spoken-english': 'Spoken English',
  admissions: 'Admissions preparation',
};
export const LEVELS: Record<string, string> = {
  primary: 'Primary years (Class 1–5)',
  'lower-secondary': 'Lower secondary (Class 6–8)',
  gcse: 'IGCSE, O Level and International GCSE',
  ssc: 'SSC (Class 9–10)',
  advanced: 'AS & A Level and International A Level',
  hsc: 'HSC (Class 11–12)',
  test: 'Test preparation',
  skills: 'English skills, all ages',
  admissions: 'Admissions',
};
export const GOALS: Record<string, string> = {
  foundations: 'Strengthen foundations',
  exams: 'Prepare for examinations',
  test: 'Reach a test score',
  fluency: 'Speak with confidence',
  admissions: 'University and admissions',
};
export const FORMATS: Record<string, string> = {
  'one-to-one': 'One to one online',
  'small-group': 'Small group',
};

const NATIONAL_SUBJECT_AREA: Record<string, string> = {
  Bangla: 'bangla', English: 'english', Mathematics: 'mathematics', 'Higher Mathematics': 'mathematics', Science: 'science',
  ICT: 'computing', Physics: 'physics', Chemistry: 'chemistry', Biology: 'biology', Accounting: 'accounting',
  'Finance and Banking': 'finance', 'Finance, Banking and Insurance': 'finance', 'Business Entrepreneurship': 'business',
  'Business Organisation and Management': 'business',
};
/** National curriculum levels (and groups) where a subject area appears, for subject pages. */
export async function nationalForSubject(subjectId: string) {
  const national = await getNational();
  const out: { level: string; classes: string; group: string; title: string; status: Status; levelId: string }[] = [];
  for (const lv of national) for (const g of lv.data.groups) for (const s of g.subjects) {
    if ((NATIONAL_SUBJECT_AREA[s.name] ?? '') === subjectId) out.push({ level: lv.data.name, classes: lv.data.classes, group: g.name, title: s.name, status: s.status, levelId: lv.id });
  }
  return out;
}
const NATIONAL_LEVEL: Record<string, string> = { primary: 'primary', 'junior-secondary': 'lower-secondary', ssc: 'ssc', hsc: 'hsc' };
const STAGE_LEVEL: Record<string, string> = { primary: 'primary', 'lower-secondary': 'lower-secondary', secondary: 'gcse', advanced: 'advanced' };

export type Offering = {
  id: string; title: string; context: string; family: string;
  curriculum: string; level: string; subject: string; subjectLabel: string;
  goals: string[]; formats: string[]; status: Status; href: string; demoHref: string; keywords: string;
  group: string; groupLabel: string; tag?: string;
};

export const slug = (s: string) => s.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

export function demoLink(programme: string, level?: string, subject?: string, check = false) {
  const p = new URLSearchParams({ programme });
  if (level) p.set('level', level);
  if (subject) p.set('subject', subject);
  if (check) p.set('availability', 'check');
  return `/book-a-demo/?${p.toString()}`;
}

export async function buildOfferings() {
  const [quals, subjects, programmes, national] = await Promise.all([getQualifications(), getSubjects(), getProgrammes(), getNational()]);
  const subjectName = (id: string) => subjects.find((s) => s.id === id)?.data.name ?? id;
  const subjectHasPage = (id: string) => !!subjects.find((s) => s.id === id)?.data.page;
  const prog = (id: string) => programmes.find((p) => p.id === id)!;
  const out: Offering[] = [];
  const fmt = (status: Status, family: string) => (status === 'available' && prog(family).data.formats.oneToOne === 'available' ? ['one-to-one'] : []);

  for (const q of quals) {
    const curriculum = q.data.board === 'Cambridge' ? 'cambridge' : q.data.board === 'Pearson Edexcel' ? 'pearson-edexcel' : 'english-medium-school';
    const level = STAGE_LEVEL[q.data.stage];
    const goals = q.data.stage === 'primary' || q.data.stage === 'lower-secondary' ? ['foundations'] : ['foundations', 'exams'];
    for (const s of q.data.subjects) {
      const sid = s.subject.id;
      out.push({
        id: `${q.id}--${slug(s.title)}`, title: s.title, context: q.data.name, family: 'cambridge-edexcel', curriculum, level, group: q.id, groupLabel: q.data.name,
        subject: sid, subjectLabel: subjectName(sid), goals, formats: fmt(s.status, 'cambridge-edexcel'), status: s.status,
        href: subjectHasPage(sid) ? `/subjects/${sid}/` : `/programmes/cambridge-edexcel/#${q.id}`,
        demoHref: demoLink('cambridge-edexcel', q.id, slug(s.title), s.status === 'enquire'),
        keywords: [s.title, q.data.name, q.data.shortName, q.data.board, subjectName(sid)].join(' ').toLowerCase(),
      });
    }
  }
  for (const family of ['bangla-medium', 'english-version'] as const) {
    for (const lv of national) {
      for (const g of lv.data.groups) {
        for (const s of g.subjects) {
          const area = NATIONAL_SUBJECT_AREA[s.name] ?? slug(s.name);
          out.push({
            id: `${family}--${lv.id}--${slug(s.name)}`, title: s.name, context: `${prog(family).data.name}, ${lv.data.name} (${lv.data.classes})${g.name.includes('group') ? `, ${g.name}` : ''}`,
            family, curriculum: family, level: NATIONAL_LEVEL[lv.id], subject: area, group: `${family}--${lv.id}`, groupLabel: `${lv.data.name} (${lv.data.classes})`, tag: g.name.includes('group') ? g.name : undefined, subjectLabel: area === 'finance' ? 'Finance and Banking' : subjectName(area),
            goals: lv.data.examination ? ['foundations', 'exams'] : ['foundations'], formats: fmt(s.status, family), status: s.status,
            href: `/programmes/${family}/#${lv.id}`, demoHref: demoLink(family, lv.id, slug(s.name), s.status === 'enquire'),
            keywords: [s.name, lv.data.name, lv.data.classes, prog(family).data.name, g.name].join(' ').toLowerCase(),
          });
        }
      }
    }
  }
  const tests: [string, string][] = [['ielts', 'english'], ['sat', '']];
  for (const [family, area] of tests) {
    const p = prog(family);
    for (const m of p.data.modules) {
      const subj = area || (m.name === 'Math' ? 'mathematics' : 'english');
      out.push({
        id: `${family}--${slug(m.name)}`, title: family === 'sat' ? `SAT ${m.name}` : m.name, context: p.data.name, family, curriculum: family, level: 'test', group: family, groupLabel: family === 'sat' ? 'SAT sections' : 'IELTS modules',
        subject: subj, subjectLabel: subjectName(subj), goals: p.data.goals, formats: fmt(m.status, family), status: m.status,
        href: `/programmes/${family}/`, demoHref: family === 'sat' ? demoLink('sat', 'sat', slug(m.name), m.status === 'enquire') : demoLink(family, slug(m.name), undefined, m.status === 'enquire'), keywords: [m.name, p.data.name, 'test exam score'].join(' ').toLowerCase(),
      });
    }
  }
  const spoken = prog('spoken-english');
  for (const f of spoken.data.focus) {
    const st: Status = f.status ?? 'available';
    out.push({
      id: `spoken-english--${slug(f.name)}`, title: f.name, context: 'Spoken English', family: 'spoken-english', curriculum: 'spoken-english', level: 'skills', group: 'spoken-english', groupLabel: 'Focus areas',
      subject: 'english', subjectLabel: 'English', goals: spoken.data.goals, formats: fmt(st, 'spoken-english'), status: st,
      href: '/programmes/spoken-english/', demoHref: demoLink('spoken-english', undefined, slug(f.name), st === 'enquire'), keywords: [f.name, 'spoken english speaking conversation'].join(' ').toLowerCase(),
    });
  }
  const adm = prog('admissions-preparation');
  out.push({
    id: 'admissions-preparation', title: 'Admission tests and interviews', context: adm.data.name, family: 'admissions-preparation', curriculum: 'admissions', level: 'admissions', group: 'admissions-preparation', groupLabel: 'By arrangement',
    subject: 'admissions', subjectLabel: 'Admissions', goals: adm.data.goals, formats: [], status: 'enquire',
    href: '/programmes/admissions-preparation/', demoHref: '/book-a-consultation/?topic=admissions', keywords: 'admission test interview university school',
  });

  const subjectOptions: Record<string, string> = {};
  for (const o of out) subjectOptions[o.subject] = o.subjectLabel;
  return { offerings: out, subjectOptions };
}

/* ------------------------------------------------------------------
   Enquiry form options (programme -> level -> subjects / exam series)
   ------------------------------------------------------------------ */
export type FormLevel = { value: string; label: string; subjects: string[]; exam: 'series' | 'national' | 'test' | null; series?: string[]; examName?: string };
export type FormProgramme = { value: string; label: string; levels: FormLevel[] };

export async function formOptions(): Promise<FormProgramme[]> {
  const [quals, programmes, national] = await Promise.all([getQualifications(), getProgrammes(), getNational()]);
  const prog = (id: string) => programmes.find((p) => p.id === id)!;
  const em: FormLevel[] = quals.map((q) => ({
    value: q.id, label: q.data.name, subjects: q.data.subjects.map((s) => s.title),
    exam: q.data.examSeries.length ? 'series' : null, series: q.data.examSeries,
  }));
  em.push({ value: 'not-sure', label: 'Not sure which qualification', subjects: [], exam: null });
  const nationalLevels = (): FormLevel[] => {
    const levels: FormLevel[] = [];
    for (const lv of national) {
      const subjects = [...new Set(lv.data.groups.flatMap((g) => g.subjects.map((s) => s.name)))];
      const [from, to] = lv.data.classes.replace('Class ', '').split('–').map(Number);
      for (let c = from; c <= to; c++) {
        levels.push({ value: `class-${c}`, label: `Class ${c}${lv.data.examination ? ` (${lv.data.examination})` : ''}`, subjects, exam: lv.data.examination ? 'national' : null, examName: lv.data.examination });
      }
    }
    return levels;
  };
  const ielts = prog('ielts'), sat = prog('sat'), spoken = prog('spoken-english');
  return [
    { value: 'cambridge-edexcel', label: 'Cambridge or Pearson Edexcel (English Medium)', levels: em },
    { value: 'bangla-medium', label: 'Bangla Medium (national curriculum)', levels: nationalLevels() },
    { value: 'english-version', label: 'English Version (national curriculum)', levels: nationalLevels() },
    { value: 'ielts', label: 'IELTS', levels: [
      ...ielts.data.modules.map((m) => ({ value: m.name.toLowerCase().replace(/\s+/g, '-'), label: m.name, subjects: [...ielts.data.focus.map((f) => f.name), 'All four skills'], exam: 'test' as const })),
      { value: 'not-sure', label: 'Not sure which module', subjects: [...ielts.data.focus.map((f) => f.name), 'All four skills'], exam: 'test' as const },
    ] },
    { value: 'sat', label: 'SAT', levels: [{ value: 'sat', label: 'SAT', subjects: sat.data.modules.map((m) => m.name), exam: 'test' }] },
    { value: 'spoken-english', label: 'Spoken English', levels: [
      { value: 'school-student', label: 'School student', subjects: spoken.data.focus.map((f) => f.name), exam: null },
      { value: 'university-student', label: 'University student', subjects: spoken.data.focus.map((f) => f.name), exam: null },
      { value: 'working-adult', label: 'Working adult', subjects: spoken.data.focus.map((f) => f.name), exam: null },
    ] },
    { value: 'admissions-preparation', label: 'Admissions preparation', levels: [] },
    { value: 'not-sure', label: 'Not sure yet', levels: [] },
  ];
}

/**
 * Every country and territory with its calling code (libphonenumber metadata, English names from ICU),
 * as [name, dial code, ISO code]. The countries most families write from come first.
 */
const PRIORITY = ['BD', 'SA', 'AE', 'QA', 'KW', 'OM', 'BH', 'GB', 'US', 'CA', 'AU', 'MY', 'SG', 'IN', 'IT', 'DE', 'JP'];
const regionNames = new Intl.DisplayNames(['en'], { type: 'region' });
const allCountries = getCountries().map((code) => [regionNames.of(code) ?? code, `+${getCountryCallingCode(code)}`, code] as [string, string, string]);
export const COUNTRIES: [string, string, string][] = [
  ...PRIORITY.map((code) => allCountries.find((c) => c[2] === code)!).filter(Boolean),
  ...allCountries.filter((c) => !PRIORITY.includes(c[2])).sort((x, y) => x[0].localeCompare(y[0], 'en')),
];
export const COUNTRY_CODES: Record<string, string> = Object.fromEntries(COUNTRIES.map(([name, , code]) => [name, code]));

const COMMON_TIME_ZONES = [
  'Asia/Dhaka', 'Asia/Riyadh', 'Asia/Dubai', 'Asia/Qatar', 'Asia/Kuwait', 'Asia/Muscat', 'Asia/Bahrain', 'Europe/London', 'Europe/Rome',
  'Europe/Berlin', 'America/New_York', 'America/Chicago', 'America/Los_Angeles', 'America/Toronto', 'Australia/Sydney', 'Asia/Kuala_Lumpur',
  'Asia/Singapore', 'Asia/Kolkata', 'Asia/Tokyo',
];
/** Common time zones first, then every other zone the platform knows. */
export const TIME_ZONES: string[] = [
  ...COMMON_TIME_ZONES,
  ...((Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.('timeZone') ?? []).filter((z) => !COMMON_TIME_ZONES.includes(z)),
];

/** Time zone suggested when a country is chosen (only where a country has one main zone). */
export const COUNTRY_TZ: Record<string, string> = {
  Bangladesh: 'Asia/Dhaka', 'Saudi Arabia': 'Asia/Riyadh', 'United Arab Emirates': 'Asia/Dubai', Qatar: 'Asia/Qatar', Kuwait: 'Asia/Kuwait',
  Oman: 'Asia/Muscat', Bahrain: 'Asia/Bahrain', 'United Kingdom': 'Europe/London', Italy: 'Europe/Rome', Germany: 'Europe/Berlin',
  Malaysia: 'Asia/Kuala_Lumpur', Singapore: 'Asia/Singapore', India: 'Asia/Kolkata', Japan: 'Asia/Tokyo',
};


/* ---------------------------------------------------------------- pricing */

export const getPricing = async () => {
  const entry = await getEntry('pricing', 'pricing');
  if (!entry) throw new Error('pricing.yaml is missing');
  return entry.data;
};
/** Sample fees are drawn only in the review preview build (FTA_PREVIEW_SAMPLES=1), never on the live site. */
export const showSampleFees = () => process.env.FTA_PREVIEW_SAMPLES === '1';

/** Which currency each country uses (for countries the academy may price in; others fall back). */
export const COUNTRY_CURRENCY: Record<string, string> = {
  BD: 'BDT', US: 'USD', GB: 'GBP', SA: 'SAR', AE: 'AED', QA: 'QAR', KW: 'KWD', OM: 'OMR', BH: 'BHD', MY: 'MYR', SG: 'SGD', IN: 'INR',
  CA: 'CAD', AU: 'AUD', JP: 'JPY', DE: 'EUR', FR: 'EUR', IT: 'EUR', ES: 'EUR', NL: 'EUR', BE: 'EUR', IE: 'EUR', PT: 'EUR', AT: 'EUR',
  FI: 'EUR', GR: 'EUR', LU: 'EUR', SK: 'EUR', SI: 'EUR', EE: 'EUR', LV: 'EUR', LT: 'EUR', CY: 'EUR', MT: 'EUR', HR: 'EUR',
};
/** A visitor's likely country from their time zone (used only to pick a currency; nothing is stored or sent). */
export const ZONE_COUNTRY: Record<string, string> = {
  'Asia/Dhaka': 'BD', 'Asia/Riyadh': 'SA', 'Asia/Dubai': 'AE', 'Asia/Qatar': 'QA', 'Asia/Kuwait': 'KW', 'Asia/Muscat': 'OM', 'Asia/Bahrain': 'BH',
  'Europe/London': 'GB', 'Asia/Kuala_Lumpur': 'MY', 'Asia/Singapore': 'SG', 'Asia/Kolkata': 'IN', 'Asia/Calcutta': 'IN', 'Asia/Tokyo': 'JP',
  'America/New_York': 'US', 'America/Chicago': 'US', 'America/Denver': 'US', 'America/Los_Angeles': 'US', 'America/Phoenix': 'US',
  'America/Anchorage': 'US', 'Pacific/Honolulu': 'US', 'America/Toronto': 'CA', 'America/Vancouver': 'CA', 'America/Edmonton': 'CA',
  'America/Winnipeg': 'CA', 'America/Halifax': 'CA', 'Australia/Sydney': 'AU', 'Australia/Melbourne': 'AU', 'Australia/Brisbane': 'AU',
  'Australia/Perth': 'AU', 'Australia/Adelaide': 'AU', 'Europe/Berlin': 'DE', 'Europe/Paris': 'FR', 'Europe/Rome': 'IT', 'Europe/Madrid': 'ES',
  'Europe/Amsterdam': 'NL', 'Europe/Brussels': 'BE', 'Europe/Dublin': 'IE', 'Europe/Lisbon': 'PT', 'Europe/Vienna': 'AT', 'Europe/Helsinki': 'FI',
  'Europe/Athens': 'GR',
};

/* -------------------------------------------------------- contact numbers */

/** Every published contact number, formatted from its international form. */
/**
 * Every published number, in any country's format. The main WhatsApp number
 * comes first; extra numbers (other offices or countries) follow in the order
 * the academy lists them. Display text is formatted from the E.164 value.
 */
export async function getContactNumbers() {
  const site = await getSite();
  const fmt = (e164: string) => parsePhoneNumberFromString(e164)?.formatInternational() ?? e164;
  const list: { label: string; e164: string; display: string; whatsapp: boolean; primary: boolean }[] = [];
  if (site.contact.whatsapp) list.push({ label: 'WhatsApp', e164: site.contact.whatsapp.e164, display: site.contact.whatsapp.display ?? fmt(site.contact.whatsapp.e164), whatsapp: true, primary: true });
  for (const p of site.contact.phones) list.push({ label: p.label, e164: p.e164, display: fmt(p.e164), whatsapp: p.whatsapp, primary: false });
  return list;
}


/* ------------------------------------------------------------------ theme */

export const getTheme = async () => {
  const entry = await getEntry('theme', 'theme');
  if (!entry) throw new Error('theme.yaml is missing');
  return entry.data;
};
export const getHome = async () => {
  const entry = await getEntry('home', 'home');
  if (!entry) throw new Error('home.yaml is missing');
  return entry.data;
};
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(', ');
/** The theme as CSS custom properties, layered over the defaults in global.css. */
export async function themeCss() {
  const th = await getTheme();
  const c = th.colors; const k = th.text;
  const vars: Record<string, string> = {
    '--bg': c.background, '--surface': c.card, '--gold': c.gold, '--gold-rgb': rgb(c.gold), '--gold-soft': c.goldLight,
    '--amber': rgb(c.glow), '--ivory': c.heading, '--text': c.text, '--muted': c.muted,
    '--k-all': String(k.all / 100), '--k-hero': String(k.hero / 100), '--k-headings': String(k.headings / 100),
    '--k-body': String(k.body / 100), '--k-small': String(k.small / 100),
    '--r': `${th.corners}px`, '--r-s': `${Math.max(0, th.corners - 8)}px`, '--r-l': `${th.corners + 8}px`, '--container': `${th.width}px`,
  };
  return `:root{${Object.entries(vars).map(([n, v]) => `${n}:${v}`).join(';')}}`;
}
/** Motion switches as attributes on <html>, read by the head script and motion.ts. */
export async function motionFlags() {
  const m = (await getTheme()).motion;
  const off = (on: boolean) => (on ? undefined : 'off');
  return {
    'data-motion': off(m.enabled), 'data-intro': off(m.openingSequence), 'data-smooth': off(m.smoothScroll), 'data-ring': off(m.lightRing),
    'data-cursor': off(m.pointerRing), 'data-pin': off(m.pinnedSections), 'data-magnetic': off(m.magneticButtons), 'data-autoplay': off(m.heroAutoplay),
  };
}
