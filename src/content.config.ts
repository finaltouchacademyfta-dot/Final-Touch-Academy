/**
 * Content collections. Schemas validate every edit at build time, and
 * `reference()` guarantees that qualifications and mentors only point at
 * subjects that exist, so invalid combinations fail the build instead of
 * appearing on the website.
 */
import { defineCollection, reference } from 'astro:content';
import { file, glob } from 'astro/loaders';
import { z } from 'astro/zod';
import { isValidPhoneNumber } from 'libphonenumber-js/min';

/** Any country's number in international format, checked against real numbering plans. */
const intlPhone = z.string().refine((v) => isValidPhoneNumber(v), { message: 'Use a valid international number with its country code, for example +880 1712 345678 or +44 7911 123456' });
const currency = z.string().regex(/^[A-Z]{3}$/, 'Use a three-letter currency code, for example BDT or USD');

const status = z.enum(['available', 'enquire']);
const faq = z.object({ q: z.string(), a: z.string() });

const site = defineCollection({
  loader: file('src/content/data/site.yaml'),
  schema: z.object({
    name: z.string(),
    shortName: z.string(),
    url: z.string().url(),
    portalUrl: z.string().url(),
    motto: z.string(),
    belief: z.string(),
    description: z.string(),
    founder: z.object({ name: z.string(), title: z.string() }),
    contact: z.object({
      whatsapp: z.object({ e164: intlPhone, display: z.string().optional(), verified: z.boolean() }).nullable(),
      phones: z.array(z.object({ label: z.string(), e164: intlPhone, whatsapp: z.boolean().default(false), verified: z.boolean().default(false) })).default([]),
      email: z.object({ address: z.string().email(), verified: z.boolean() }).nullable(),
      office: z.object({ label: z.string(), lines: z.array(z.string()), confirmed: z.boolean(), mapUrl: z.string().url().nullable() }),
      hours: z.string().nullable(),
    }),
    social: z.array(z.object({ label: z.string(), url: z.string().url() })),
  }),
});

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Use a colour like #cda35c');
const pct = z.number().min(70).max(140);
const theme = defineCollection({
  loader: file('src/content/data/theme.yaml'),
  schema: z.object({
    colors: z.object({ background: hex, card: hex, gold: hex, goldLight: hex, glow: hex, heading: hex, text: hex, muted: hex }),
    text: z.object({ all: pct, hero: pct, headings: pct, body: pct, small: pct }),
    corners: z.number().min(0).max(40),
    width: z.number().min(960).max(1600),
    motion: z.object({
      enabled: z.boolean(), openingSequence: z.boolean(), smoothScroll: z.boolean(), lightRing: z.boolean(), pointerRing: z.boolean(),
      pinnedSections: z.boolean(), magneticButtons: z.boolean(), heroAutoplay: z.boolean(),
    }),
  }),
});

const HOME_SECTIONS = ['hero', 'facts', 'understanding', 'manifesto', 'marquee', 'programmes', 'journey', 'founder', 'mentors', 'portal', 'fees', 'testimonials', 'faq', 'cta'] as const;
const home = defineCollection({
  loader: file('src/content/data/home.yaml'),
  schema: z.object({ sections: z.array(z.object({ id: z.enum(HOME_SECTIONS), show: z.boolean() })) }),
});

const pricing = defineCollection({
  loader: file('src/content/data/pricing.yaml'),
  schema: z.object({
    published: z.boolean(),
    sampleInPreview: z.boolean().default(false),
    title: z.string(),
    headline: z.string(),
    intro: z.string(),
    note: z.string(),
    baseCurrency: currency,
    fallbackCurrency: currency,
    autoRates: z.boolean().default(false),
    currencies: z.array(currency).min(1),
    rates: z.object({ updated: z.string(), source: z.string(), values: z.record(z.string(), z.number().positive()) }),
    rounding: z.record(z.string(), z.number().positive()).default({}),
    plans: z.array(z.object({
      id: z.string(), name: z.string(), summary: z.string(), period: z.string(),
      prices: z.record(z.string(), z.number().positive()),
      includes: z.array(z.string()).min(1), highlight: z.boolean().default(false),
    })).default([]),
  })
    .refine((p) => p.currencies.every((c) => c in p.rates.values), { message: 'every currency in `currencies` needs a rate in rates.values' })
    .refine((p) => p.plans.every((pl) => p.baseCurrency in pl.prices), { message: 'every plan needs a price in the base currency' })
    .refine((p) => !p.published || p.plans.length > 0, { message: 'published is true but no plans are listed' }),
});

const subjects = defineCollection({
  loader: file('src/content/data/subjects.yaml'),
  schema: z.object({
    name: z.string(),
    page: z.boolean(),
    order: z.number(),
    keywords: z.array(z.string()).default([]),
    lead: z.string().optional(),
    whoFor: z.array(z.string()).default([]),
    challenges: z.array(z.string()).default([]),
    covers: z.array(z.string()).default([]),
    foundation: z.string().optional(),
    examPractice: z.array(z.string()).default([]),
    homework: z.string().optional(),
    note: z.string().optional(),
    faqs: z.array(faq).default([]),
  }),
});

const qualifications = defineCollection({
  loader: file('src/content/data/qualifications.yaml'),
  schema: z.object({
    name: z.string(),
    shortName: z.string(),
    board: z.enum(['Cambridge', 'Pearson Edexcel', 'School curriculum']),
    stage: z.enum(['primary', 'lower-secondary', 'secondary', 'advanced']),
    order: z.number(),
    summary: z.string(),
    examSeries: z.array(z.string()).default([]),
    seriesNote: z.string().optional(),
    subjects: z.array(z.object({ subject: reference('subjects'), title: z.string(), status })),
  }),
});

const programmes = defineCollection({
  loader: file('src/content/data/programmes.yaml'),
  schema: z.object({
    name: z.string(),
    menuLabel: z.string(),
    kind: z.enum(['qualifications', 'national', 'test', 'skills', 'enquire']),
    status: z.enum(['offered', 'enquire']),
    order: z.number(),
    plate: z.string(),
    instruction: z.string().optional(),
    summary: z.string(),
    lead: z.string(),
    audience: z.string(),
    languageNote: z.string().optional(),
    levels: z.array(z.string()).default([]),
    modules: z.array(z.object({ name: z.string(), status })).default([]),
    focus: z.array(z.object({ name: z.string(), text: z.string(), status: status.optional() })).default([]),
    includes: z.array(z.string()).default([]),
    goals: z.array(z.enum(['foundations', 'exams', 'test', 'fluency', 'admissions'])),
    formats: z.object({ oneToOne: status, smallGroup: status }),
    faqs: z.array(faq).default([]),
  }),
});

const national = defineCollection({
  loader: file('src/content/data/national.yaml'),
  schema: z.object({
    name: z.string(),
    classes: z.string(),
    order: z.number(),
    summary: z.string(),
    examination: z.string().optional(),
    groups: z.array(z.object({ name: z.string(), subjects: z.array(z.object({ name: z.string(), status })) })),
    note: z.string().optional(),
  }),
});

const faqs = defineCollection({
  loader: file('src/content/data/faqs.yaml'),
  schema: z.object({ group: z.string(), order: z.number(), home: z.boolean().default(false), q: z.string(), a: z.string() }),
});

const approach = defineCollection({
  loader: file('src/content/data/approach.yaml'),
  schema: z.object({
    comparison: z.array(z.object({ covering: z.string(), understanding: z.string() })),
    benefits: z.array(z.object({ icon: z.string(), title: z.string(), text: z.string() })),
    journey: z.array(z.object({ title: z.string(), text: z.string(), action: z.object({ label: z.string(), href: z.string() }) })),
    mentorCriteria: z.array(z.object({ title: z.string(), text: z.string() })),
    portal: z.array(z.string()),
  }),
});

const mentors = defineCollection({
  loader: file('src/content/data/mentors.yaml'),
  schema: z.object({
    name: z.string(),
    photo: z.string().nullable().default(null),
    subjects: z.array(reference('subjects')),
    levels: z.array(z.string()).default([]),
    introduction: z.string(),
    qualifications: z.array(z.string()).default([]),
    video: z.string().url().nullable().default(null),
    approved: z.boolean().default(false),
  }),
});

const pages = defineCollection({
  loader: glob({ pattern: '*.md', base: './src/content/pages' }),
  schema: z.object({ title: z.string(), description: z.string().optional(), updated: z.coerce.date().optional(), status: z.string().optional() }),
});

const leadership = defineCollection({
  loader: file('src/content/data/leadership.yaml'),
  schema: z.object({
    order: z.number(),
    role: z.string(),
    name: z.string().nullable().default(null),
    photo: z.string().nullable().default(null),
    photoAlt: z.string().nullable().default(null),
    profile: z.string().nullable().default(null),
    quote: z.string().nullable().default(null),
    messageLink: z.string().nullable().default(null),
    published: z.boolean().default(false),
  }).refine((l) => !l.photo || !!l.photoAlt, { message: 'A leadership photo needs photoAlt text' }),
});

const testimonials = defineCollection({
  loader: file('src/content/data/testimonials.yaml'),
  schema: z.object({
    quote: z.string().min(10),
    name: z.string(),
    relation: z.string(),
    programme: z.string().optional(),
    consent: z.literal(true),
    approved: z.boolean().default(false),
  }),
});

export const collections = { site, theme, home, pricing, subjects, qualifications, programmes, national, faqs, approach, mentors, pages, leadership, testimonials };
