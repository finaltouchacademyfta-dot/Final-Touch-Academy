# Handover: Final Touch Academy website

Prepared 9 December 2026, updated 10 December 2026 with the premium design pass, and 13 December 2026 with the 3D design pass and the motion and lighting pass. This document separates what is **implemented**, what is **configured**, what has been **tested** and what is **still pending**, and lists the information only the academy can supply.

## Status

| Area | Implemented | Configured | Tested | Pending |
| --- | --- | --- | --- | --- |
| Pages: Home, About, Programmes, 7 programme pages, 10 subject pages, Mentors, Approach, Book a Demo, Book a Consultation, FAQs, Contact, Privacy, Terms, Class and payment policies, 404 | Yes | Yes | Yes: every route, 182 internal links, no overflow at 375, 768, 1024 and 1440 px | Owner review of wording |
| Structured content with relationships (invalid qualification and subject pairs cannot build) | Yes | Yes | Yes: build validation, and the server refuses invalid pairs | Confirm subject availability |
| Programme explorer (search; curriculum, level, subject, goal and format filters; shareable filter links) | Yes | Yes | Yes | None |
| Demo and consultation forms (conditional fields, shared client and server validation, input kept on errors, works without JavaScript) | Yes | Yes | Yes | None |
| Secure lead store: on Netlify, Netlify Blobs (atomic writes, shared rate limit, retry queue, scheduled retries every 10 minutes); on a Node server, SQLite in `DATA_DIR`. Same references, history, Command Center API and CSV export either way | Yes | Netlify chosen (13 December); `netlify.toml` included | Yes: Blobs store against Netlify's local Blobs server (22 checks, including six simultaneous copies of one form and simultaneous notes); the built Netlify function end to end (12 checks); the Node version again with every earlier suite | Connect the repository on Netlify, set `FORM_SECRET`, add the domain |
| Spam protection, rate limits, duplicate protection | Yes | Yes | Yes | Tune limits after launch if needed |
| WhatsApp staff notification (Cloud API template, retries, status tracking) | Yes | **No** (needs Meta credentials and an approved template) | Against a mock provider only, **not live** | Meta setup (docs/WHATSAPP-TEMPLATE.md) |
| Email fallback (Resend) | Yes | **No** | Against a mock provider only, **not live** | Resend account and verified sender |
| FTA Command Center: read/update API and signed webhook | Yes | **No** (token and URL not set) | API locally; webhook against a mock receiver | Command Center to integrate using docs/ENQUIRY-API.md |
| Direct WhatsApp links (visitor presses Send) | Yes | Uses the number in `site.yaml` | Message encoding checked; phone and email never included | Confirm the number |
| Portal Login link to my.finaltouch.academy | Yes | Yes | Link present on every page; the portal itself was not opened | None |
| SEO: titles, descriptions, canonical URLs, sitemap, social image, structured data without ratings, phone or address | Yes | Yes | Yes: unique titles and descriptions, one h1 per page, no skipped heading levels | Submit sitemap after launch |
| Accessibility: keyboard menus, focus trap, visible focus, labelled fields, error summary, reduced motion | Yes | Yes | Keyboard and automated checks in Chromium | Test with NVDA or VoiceOver, Safari and Firefox |
| Motion: slowly drifting hero light, the hero scene assembling once on load, one sweep of light across each hero headline, a gentle float on two small hero pieces, single drawn ring, soft reveals, hover zoom on illustrations, smooth accordions, page transitions. No flashing, no particles, no constant zoom | Yes | Yes | Reduced motion turns all of it off (transitions are instant); phones get flat, still scenes | Check on a real mid-range Android phone |
| Premium design pass: hero slider (4 slides, pause control), facts strip, benefits grid, Amanah Scroll Manifesto, programme carousel, founder section (founder only, no chairman), testimonial slider (hidden until real testimonials exist) | Yes | Yes | Yes: autoplay, pause, hover and focus pausing, keyboard, swipe, phone layout, reduced motion and no-JavaScript checks | Founder photograph and genuine testimonials |
| 3D design pass (13 December): hero slides as layered 3D scenes that tilt towards the pointer on desktop, with a champagne headline and one sweep of light; “Understanding comes before teaching” rebuilt as a lit comparison panel and refined benefit cards; programme areas as a looping 3D coverflow (drag, swipe, trackpad, arrows, keys, click to centre) | Yes | Yes | Yes: coverflow by mouse, touch and keyboard, click-to-centre, looping, screen-reader announcements, phone layout, reduced motion and no-JavaScript fallback; hero tilt; comparison lighting; inside the sandboxed preview | Check on a real mid-range Android phone and in Safari |
| Look (13 December): deep black page lit by warm gold light (a living ring of golden light in the hero, soft glows along the page edges); smoked-graphite glass cards that float clearly above it; layered, page-like edges on every card and panel (after the stacked pages in the logo), replacing the corner marks; primary buttons as a gold border with a travelling light instead of a gold fill; the menu as a floating glass capsule | Yes | Yes | Yes: screenshots at 375, 1024, 1180 and 1440 px; contrast of body text checked | Owner review on a real screen |
| Motion (13 December, `src/scripts/motion.ts`, GSAP + ScrollTrigger + SplitText + Lenis): opening sequence on the first homepage visit per session (skippable by click), smooth scrolling on desktops (not on form pages), headlines rising line by line, cards turning up into place, gold line drawings drawing themselves, counters, pinned manifesto, sideways journey, programme ring rising in, programme-name band, magnetic buttons, pointer ring, reading-progress line, page transitions | Yes | Yes | Yes: no script errors on 29 pages at four widths, pinned sections measured in page order, sandboxed preview, reduced motion turns all of it off, phones get lighter versions with no pinning, smooth scrolling or WebGL | Check on a real mid-range Android phone, Safari and Firefox |
| Everything editable from the Owner Portal (13 December): all 413 pieces of wording behind keys (`src/content/copy.json`, `t()` in `src/lib/copy.ts`), with `{name}` placeholders for live values; theme (`theme.yaml`: 8 colours, five text-size dials from 70% to 140%, corners, page width, 8 motion switches); homepage sections in any order, each can be hidden (`home.yaml`); every data file | Yes | Yes (defaults reproduce the current design exactly) | Yes: all 31 pages render word-for-word as before; edits to wording, colour, heading size, section order, hiding (the hero too, with a hidden heading kept for screen readers) and motion-off checked in the built site | Owner Portal editor (docs/ADMIN-PANEL-PLAN.md) |
| Owner Portal Website page (my.finaltouch.academy/website/, portal pull request #29): Owner and Admins edit every file, upload the founder photo, save drafts, publish (Netlify rebuilds the site), history and restore; the Owner can limit Admins in Roles & Permissions; nobody else can see it | Yes | **No** (build hook and the shared key to set, see docs/ADMIN-PANEL-PLAN.md) | In the portal: 40 server checks (every role, drafts, conflicts, publishing, build hook, history, restore, permissions) and 25 browser checks; the portal's existing suites still pass | Merge #29, set the three variables |
| Publishing bridge: `scripts/pull-content.mjs` (runs before every `npm run build`) pulls the published files and photos from the portal's `/api/website-content`; `npm run portal-seed` gives the portal the editable files and wording keys | Yes | **No** (needs `SITE_CONTENT_URL`, `SITE_CONTENT_KEY`) | Against a stand-in portal: 19 checks, including wrong key and portal down stopping the build, unknown and escaping paths refused, draft mode for a staging preview, an uploaded founder photo downloaded and shown, a missing photo stopping the build, and invalid content stopping the build so the live site keeps its last version | Command Centre side, per the plan |
| Fees in each visitor's currency (`pricing.yaml`, `Pricing.astro`, `src/scripts/pricing.ts`): base fees in taka, optional exact prices per currency, 16 currencies, dated exchange rates and rounding; chosen by address `?currency=`, saved choice, time zone, browser language, then USD; switcher; converted figures marked approximate | Yes | Sample figures only, `published: false`: hidden on the live build, shown with a “Sample” note in the review preview (`FTA_PREVIEW_SAMPLES=1`) | Yes: 36 checks across nine time zones, fallbacks, switcher, remembered choice, rounding, screen-reader announcement and no-JavaScript | Approved fees and rates |
| International phone numbers: the form accepts any country's number as people write it (local, `+`, or `00` forms) and stores it in international form; 245 countries in the list; extra contact numbers per country in `site.yaml` `phones`, shown in the footer and contact page with optional WhatsApp links | Yes | No extra numbers yet | Yes: eleven countries stored correctly, the same number in two formats recognised as one, three bad inputs refused with a clear message | Numbers to publish |
| Single-file preview for review | Yes | n/a | Yes, inside a sandboxed frame with a strict content policy | None |
| Hosting and deployment: Netlify (README, “Deploying on Netlify”) | Yes | **No** (the academy connects the repository and the domain) | Netlify build and function tested locally, not on Netlify itself | Connect, set `FORM_SECRET`, add finaltouch.academy |

## Information the academy needs to supply or confirm

1. **WhatsApp number.** The site uses +880 1805-527905 from the earlier blueprint. Confirm it, then set `verified: true` in `site.yaml`.
2. **Email address.** The site shows finaltouchacademy@gmail.com from the earlier blueprint. Confirm it, or supply a domain address.
3. **Office address.** “Delta Mor, Rajashon Road, near Savar Bus Stand, Savar, Dhaka” is shown as the administrative office. Confirm it. The earlier blueprint also mentioned 9/15 Junayed Complex, Savar-1340, a branch in Dammam and office hours (Saturday to Thursday, 9am to 9pm); none of these are published until confirmed. No map pin is shown.
4. **Founder photograph** (approved), and approval of the founder message draft and the short founder profile in `leadership.yaml`.
5. **Mentor profiles**: name, photo, subjects, levels, a short introduction and verified qualifications, each approved by the mentor. None are published yet.
6. **Subject availability.** Statuses come from the earlier blueprint where it named subjects; everything else says “Enquire About Availability”. Mark subjects `available` as mentors are confirmed.
7. **Syllabus codes, papers and units**, only if the academy wants them published after checking each board's current documents.
8. **Fees.** The fees section is built and tested but switched off. Supply approved plans in taka (and exact prices in any currency you want fixed), approve the exchange rates, then set `published: true` in `pricing.yaml`. The three plans there now are samples.
9. **Payment and scholarship wording.** Confirm the payment schedule and how scholarship requests are considered.
10. **WhatsApp Business Platform**: business verification, phone number ID, system user token, approved template and opted-in staff numbers. Or decide to use email alerts only.
11. **Email provider**: a Resend account (or another approved provider) and a verified sending domain.
12. **Command Center**: who will build the integration, and the webhook URL if push delivery is wanted.
13. **Legal review** of the Privacy Policy, Terms and class and payment policies.
14. **Official social media links**, if any.
15. **Hosting**: Netlify, with the academy's domain (decided 13 December). Fees, the founder photograph, WhatsApp, email and other contact details will be added by the owner from the Owner Portal later; until then the site shows what it shows now (fees hidden, a portrait placeholder, the contact details from the earlier blueprint).
16. **Programme confirmations**: SAT availability, which admission tests are supported, academic or professional communication in Spoken English, Bangla at Primary and Lower Secondary, humanities subjects for SSC and HSC, and any small group that is open.
17. **Testimonials, results or achievements**, only with genuine evidence and written permission. This section is omitted until then.
18. **Analytics**: none are installed. If wanted, choose a privacy-friendly tool and never send enquiry details to it.

## Assets

| Asset | Source | Notes |
| --- | --- | --- |
| `public/images/fta-logo.png` | Supplied by the academy | Byte-identical copy of the original transparent logo. Not redrawn, recoloured or filtered |
| `public/images/og-image.png` | Generated for this site | 1200 × 630 social preview: the original logo, unmodified, with the motto |
| Inter (variable) and Cinzel 500/600 | Fontsource, SIL Open Font License | Self-hosted; Cinzel only for brand headings |
| Icons | Original inline line icons (`src/components/Icon.astro`) | |
| GSAP 3 with ScrollTrigger and SplitText; Lenis | npm (`gsap`, `lenis`) | GSAP's standard no-charge licence (free for commercial websites); Lenis is MIT. Bundled into one script, about 60 KB compressed |
| Hero light ring | Original WebGL shader in `src/scripts/motion.ts`, with a CSS version for phones and reduced motion | |
| Hero worksheet, programme line drawings, portal preview | Original HTML, CSS and SVG | No stock photography and no generated people. The portal preview is labelled as illustrative |
| Still needed | Academy | Founder photograph; mentor photographs; optionally real, approved portal screenshots; a square icon version of the logo for favicons |

## Quality checks that were run

- Production build with schema validation.
- Crawl of all 29 sitemap pages and the 404 page at four widths: links, overflow, script errors, titles, descriptions, canonical URLs, heading order, image alt text, structured data.
- 3D sections: coverflow tests (buttons, looping, click-to-centre without opening, drag, arrow keys, Home, focus-to-centre, opening the front card, touch on a phone, reduced motion, no JavaScript); hero tilt follows the pointer only on desktop with motion allowed; the comparison panel lights only when scrolled into view and is fully lit otherwise.
- Browser journeys in Chromium: mobile and desktop menus by keyboard, explorer filters, both forms with and without JavaScript, validation messages, conditional fields, prefilled links, successful storage with a reference, duplicate handling, storage failure fallback, the preview build's honest “not connected” state, reduced motion and the mobile action bar.
- API tests: malformed requests, honeypot, expired and too-fast forms, field errors, invalid subject combinations, storage, idempotency, the 15-minute duplicate rule, rate limits, Command Center authentication, listing, updates and history.
- Notification tests against mock providers: two temporary WhatsApp failures followed by success through the retry script, with no duplicate enquiries; permanent WhatsApp failure falling back to email; signed webhook delivery.

- 13 December, final round: text snapshot of all 31 pages before and after moving wording behind keys (identical); fees in nine time zones and fallbacks (36 checks); international numbers through the real form API; the publishing bridge against a stand-in database (13 checks); section order, hiding and motion switches in a built copy (8 checks); plus every earlier suite again.

Not tested: live Meta, Resend or Command Center connections; the Owner Portal editor (not built yet); deployment and HTTPS; Safari and Firefox; screen readers; a physical Android phone.
