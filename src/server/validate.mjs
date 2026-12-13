import { parsePhoneNumberFromString } from 'libphonenumber-js/min';
/**
 * Enquiry validation, shared by the browser and the server so both apply
 * exactly the same rules. No Node-only imports: this file is also bundled
 * into the form script.
 *
 * ctx = { programmes: FormProgramme[], countries: string[] }
 * Multi-value fields (subjects, days, times) are arrays.
 */
export const ROLES = [['guardian', 'Guardian'], ['student', 'Student']];
export const DAYS = [['sat', 'Saturday'], ['sun', 'Sunday'], ['mon', 'Monday'], ['tue', 'Tuesday'], ['wed', 'Wednesday'], ['thu', 'Thursday'], ['fri', 'Friday']];
export const TIMES = [['morning', 'Morning, 8 am to 12 pm'], ['afternoon', 'Afternoon, 12 to 5 pm'], ['evening', 'Evening, 5 to 9 pm'], ['late', 'Late evening, after 9 pm']];
export const TOPICS = [
  ['programme', 'Choosing a programme'],
  ['challenges', "The student's learning challenges"],
  ['mentor', 'Mentor matching'],
  ['fees', 'Fees and a personalised learning plan'],
  ['scholarship', 'Scholarship support'],
  ['admissions', 'Admissions preparation'],
  ['other', 'Something else'],
];
export const CONSENT_TEXT = 'I agree that Final Touch Academy may contact me about this enquiry by WhatsApp, phone or email.';

const str = (v) => (typeof v === 'string' ? v : Array.isArray(v) ? String(v[0] ?? '') : v == null ? '' : String(v)).trim();
const arr = (v) => (Array.isArray(v) ? v : v == null || v === '' ? [] : [v]).map((x) => String(x).trim()).filter(Boolean);
const oneLine = (v) => str(v).replace(/\s+/g, ' ');
const keys = (pairs) => pairs.map(([k]) => k);

export function isTimeZone(tz) {
  if (!tz || tz.length > 64 || !/^[A-Za-z_]+(\/[A-Za-z0-9_+-]+){0,2}$/.test(tz)) return false;
  try { new Intl.DateTimeFormat('en', { timeZone: tz }); return true; } catch { return false; }
}

/**
 * Normalise a phone number from any country to E.164, using the chosen country for numbers typed
 * without a country code (for example 01712 345678 in Bangladesh). Returns '' if it is not a valid number.
 */
export function normalisePhone(input, countryCode) {
  let s = str(input).replace(/[\s().-]/g, '');
  if (s.startsWith('00')) s = `+${s.slice(2)}`;
  if (!s) return '';
  const parsed = parsePhoneNumberFromString(s, s.startsWith('+') ? undefined : (countryCode || undefined));
  // Valid by the numbering plan, or at least the right length for that country:
  // new number ranges are accepted even before the phone library learns them.
  return parsed && (parsed.isValid() || parsed.isPossible()) ? parsed.number : '';
}

const sessionPattern = /^(not-decided|(January|May\/June|June|October|November|SSC|HSC) \d{4}|\d{4}-(0[1-9]|1[0-2]))$/;

export function validateEnquiry(raw, ctx) {
  const errors = {};
  const intent = str(raw.intent) === 'consultation' ? 'consultation' : 'demo';
  const v = { intent };

  v.role = str(raw.role);
  if (!keys(ROLES).includes(v.role)) errors.role = 'Choose who is completing the form.';

  v.contactName = oneLine(raw.contactName);
  if (!v.contactName) errors.contactName = v.role === 'student' ? 'Enter your name.' : 'Enter your name, so we know who to contact.';
  else if (v.contactName.length > 100) errors.contactName = 'Use 100 characters or fewer.';

  v.studentName = v.role === 'student' ? v.contactName : oneLine(raw.studentName);
  if (v.role === 'guardian' && intent === 'demo' && !v.studentName) errors.studentName = "Enter the student's name.";
  else if (v.studentName.length > 100) errors.studentName = 'Use 100 characters or fewer.';

  v.programme = str(raw.programme);
  const programme = ctx.programmes.find((p) => p.value === v.programme);
  if (!v.programme) { if (intent === 'demo') errors.programme = 'Choose a programme, or select Not sure yet.'; }
  else if (!programme) errors.programme = 'Choose a programme from the list.';
  v.programmeLabel = programme?.label ?? '';

  v.level = str(raw.level);
  const level = programme?.levels.find((l) => l.value === v.level);
  if (programme && programme.levels.length) {
    if (!v.level) { if (intent === 'demo') errors.level = "Choose the student's level."; }
    else if (!level) errors.level = 'Choose a level from the list.';
  } else v.level = '';
  v.levelLabel = level?.label ?? '';

  const allowed = level?.subjects ?? [];
  v.subjects = arr(raw.subjects).filter((s) => allowed.includes(s));
  v.otherSubjects = oneLine(raw.otherSubjects);
  if (v.otherSubjects.length > 200) errors.otherSubjects = 'Use 200 characters or fewer.';
  if (intent === 'demo' && level && !v.subjects.length && !v.otherSubjects) {
    if (allowed.length) errors.subjects = 'Choose at least one subject, or type the subject in the box below.';
    else errors.otherSubjects = 'Tell us which subject the student needs.';
  }

  v.examSession = str(raw.examSession);
  if (!level?.exam) v.examSession = '';
  else if (v.examSession && !sessionPattern.test(v.examSession)) errors.examSession = 'Choose a session from the list.';

  v.country = str(raw.country);
  if (!v.country) errors.country = 'Choose a country.';
  else if (!ctx.countries.includes(v.country)) errors.country = 'Choose a country from the list.';

  v.timeZone = str(raw.timeZone);
  if (!v.timeZone) errors.timeZone = 'Choose a time zone.';
  else if (!isTimeZone(v.timeZone)) errors.timeZone = 'Choose a time zone from the list.';

  v.days = arr(raw.days).filter((d) => keys(DAYS).includes(d));
  v.times = arr(raw.times).filter((t) => keys(TIMES).includes(t));

  const phoneRaw = str(raw.whatsapp);
  v.whatsapp = normalisePhone(phoneRaw, ctx.countryCodes?.[v.country]);
  if (!phoneRaw) errors.whatsapp = 'Enter a WhatsApp number, starting with + and the country code.';
  else if (!v.whatsapp) errors.whatsapp = 'Check the number: include the country code (for example +880, +44 or +966) and all the digits.';

  v.email = str(raw.email).toLowerCase();
  if (v.email && (v.email.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.email))) errors.email = 'Enter an email address like name@example.com, or leave it blank.';

  v.topic = str(raw.topic);
  if (intent === 'consultation') {
    if (!v.topic) errors.topic = "Choose what you'd like to discuss.";
    else if (!keys(TOPICS).includes(v.topic)) errors.topic = 'Choose a topic from the list.';
  } else v.topic = '';

  for (const k of ['challenges', 'mentorPreferences', 'message']) {
    v[k] = str(raw[k]).replace(/\r\n/g, '\n');
    if (v[k].length > 1000) errors[k] = 'Use 1,000 characters or fewer.';
  }
  if (intent === 'demo') v.message = '';

  const consent = str(raw.consent);
  v.consent = consent === 'yes' || consent === 'on' || consent === 'true';
  if (!v.consent) errors.consent = 'Please confirm that we may contact you about this enquiry.';

  v.sourcePage = str(raw.sourcePage).slice(0, 120);
  if (!/^\/[A-Za-z0-9/_-]*$/.test(v.sourcePage)) v.sourcePage = intent === 'consultation' ? '/book-a-consultation/' : '/book-a-demo/';

  return { ok: Object.keys(errors).length === 0, value: v, errors };
}

/** Plain-text summary for WhatsApp continuation and staff notifications (no phone or email). */
export function summarise(v, ref) {
  const label = (pairs, k) => pairs.find(([x]) => x === k)?.[1] ?? k;
  const lines = [
    `Assalamu alaikum, Final Touch Academy. I would like to ${v.intent === 'consultation' ? 'book a consultation' : 'request a demo class'}.`,
    ref ? `Reference: ${ref}` : '',
    v.topic ? `Topic: ${label(TOPICS, v.topic)}` : '',
    v.contactName ? `Contact: ${v.contactName}${v.role ? ` (${label(ROLES, v.role).toLowerCase()})` : ''}` : '',
    v.role === 'guardian' && v.studentName ? `Student: ${v.studentName}` : '',
    v.programmeLabel ? `Programme: ${v.programmeLabel}` : '',
    v.levelLabel ? `Level: ${v.levelLabel}` : '',
    v.subjects?.length || v.otherSubjects ? `Subjects: ${[...(v.subjects ?? []), v.otherSubjects].filter(Boolean).join(', ')}` : '',
    v.examSession && v.examSession !== 'not-decided' ? `Examination session: ${v.examSession}` : '',
    v.country ? `Country and time zone: ${v.country}, ${v.timeZone}` : '',
    v.days?.length ? `Preferred days: ${v.days.map((d) => label(DAYS, d)).join(', ')}` : '',
    v.times?.length ? `Preferred times: ${v.times.map((t) => label(TIMES, t)).join('; ')}` : '',
  ];
  return lines.filter(Boolean).join('\n');
}
