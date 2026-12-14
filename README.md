# Final Touch Academy website

The public website for Final Touch Academy (finaltouch.academy): programme and subject pages, a searchable programme explorer, demo and consultation enquiry forms with a secure lead store, staff notifications and a contract for FTA Command Center. The private platform stays at my.finaltouch.academy and is linked through **Portal Login**.

> “Every student deserves to be understood.”

See also: [docs/HANDOVER.md](docs/HANDOVER.md) (status, assets and owner-supplied information), [docs/ENQUIRY-API.md](docs/ENQUIRY-API.md) (Command Center contract) and [docs/WHATSAPP-TEMPLATE.md](docs/WHATSAPP-TEMPLATE.md) (staff notification setup).

## Why Astro

- **Fast, readable pages.** Every content page is plain HTML generated at build time. Pages are readable without waiting for scripts, and work without JavaScript.
- **Content that cannot contradict itself.** Programmes, qualifications, subjects, FAQs and mentors live in structured files with schemas. A qualification can only list subjects that exist, so an invalid combination fails the build instead of reaching the website.
- **Secure forms in the same project.** The booking pages and `/api/*` routes run on a small Node server (`@astrojs/node`), so validation, storage and provider secrets stay on the server.
- **No second admin platform.** The owner edits YAML and Markdown files (for example in GitHub's web editor). The build checks each edit.

## Requirements

- Node.js **22.13 or later** (the lead store uses the built-in `node:sqlite`).
- A host that can run a Node process with a **persistent, private disk** for `DATA_DIR`.

## Commands

| Command | What it does |
| --- | --- |
| `npm install` | Install dependencies |
| `npm run dev` | Local development at http://localhost:4321 |
| `npm run build` | Pull published content from the Owner Portal (when configured), then build static pages and the server into `dist/` |
| `npm run catalog` | Write `content-catalog.json`: everything editable, with current values |
| `npm run pull-content` | Only the pull step (see “Owner Portal publishing”) |
| `npm start` | Run the production server (`node dist/server/entry.mjs`; set `HOST` and `PORT`) |
| `npm run notifications:retry` | Retry staff notifications and Command Center deliveries that are due |
| `npm run enquiries:export > enquiries.csv` | Export enquiries as CSV (contains personal data; store securely) |
| `node scripts/build-preview.mjs` | With the server running, write `preview/fta-website-preview.html`, a single-file review copy |

The scripts read the same environment variables as the server, for example `node --env-file=.env scripts/retry-notifications.mjs`.

## Configuration

Copy `.env.example` to `.env` (never commit it) or set the variables in your host. The minimum for production:

```
SITE_URL=https://finaltouch.academy
DATA_DIR=/var/lib/fta-website      # persistent, readable only by the server user
FORM_SECRET=<openssl rand -hex 32>
```

Optional integrations, each switched on by filling its variables:

- **WhatsApp staff alerts:** `WHATSAPP_*` (see docs/WHATSAPP-TEMPLATE.md).
- **Email fallback:** `RESEND_API_KEY`, `EMAIL_FROM`, `STAFF_EMAILS`.
- **Command Center:** `ENQUIRY_API_TOKEN` for the read/update API, `COMMAND_CENTER_WEBHOOK_URL` and `COMMAND_CENTER_WEBHOOK_SECRET` for push delivery.

What visitors see depends on what is configured:

| Situation | What the visitor sees |
| --- | --- |
| Stored, staff notified | Reference number and “our team has been notified” |
| Stored, no notification provider configured | Reference number and “Your enquiry has been received. You can also send its details to our team on WhatsApp.” |
| Stored, notification failed (will retry) | Reference number, a WhatsApp follow-up option, automatic retries in the background |
| Storage unavailable | No confirmation. “We couldn't save your enquiry online”, the form keeps their input, and **Continue on WhatsApp** opens a prefilled message they must send themselves |

## Deploying on Netlify (chosen host)

`netlify.toml` holds the build settings. On Netlify the pages are served from its CDN, the booking forms and `/api` routes run as Netlify Functions, enquiries are kept in Netlify Blobs (no database to set up), and a scheduled function retries notifications every 10 minutes.

1. Netlify: **Add new site → Import an existing project → GitHub**, choose `finaltouchacademyfta-dot/Final-Touch-Academy` and the `main` branch. The build command and publish folder come from `netlify.toml`.
2. **Site configuration → Environment variables**. Required: `FORM_SECRET`, a long random value (40 or more characters) that never changes; without it the forms cannot be submitted reliably, because each function instance would make its own. Optional, when ready: `ENQUIRY_API_TOKEN` and the Command Center webhook, WhatsApp and email variables from `.env.example`, and `SITE_CONTENT_URL` / `SITE_CONTENT_KEY` for Owner Portal publishing.
3. **Deploy**, then open the `*.netlify.app` address and send a test enquiry.
4. **Domain management → Add a domain**: `finaltouch.academy` (and `www`), then follow Netlify's DNS instructions at the domain registrar. HTTPS is issued automatically. `my.finaltouch.academy` (the Command Centre) is unaffected.
5. For Owner Portal publishing later: **Site configuration → Build hooks** creates the URL the portal calls on Publish.

Enquiries on Netlify are listed through the Command Center API (`/api/enquiries/`, with `ENQUIRY_API_TOKEN`). To export them as CSV from a computer, set `FTA_STORE=blobs`, `NETLIFY_SITE_ID` and `NETLIFY_AUTH_TOKEN`, then run `npm run enquiries:export`.

## Deploying on a Node server (alternative)

1. `npm ci && npm run build`
2. Set the environment variables, then run `npm start` under a process manager (systemd, PM2) or a platform that runs Node (for example Railway, Render or a VPS). Mount persistent storage at `DATA_DIR` and back it up.
3. Put HTTPS in front (Caddy, Nginx or the platform's proxy) and point finaltouch.academy at it.
4. If the proxy sets `X-Forwarded-For`, set `TRUST_PROXY=true` so rate limits use the visitor's address.
5. Astro rejects cross-site form posts. Make sure the proxy forwards the original `Host` header (and protocol), otherwise the no-JavaScript form posts are refused. See Astro's `security` configuration if your proxy rewrites hosts.
6. Optional: run `npm run notifications:retry` every 5 minutes from cron if your host may pause the server. The running server already retries every minute.

API paths end with a slash (`/api/enquiry/`, `/api/enquiries/`), matching the site's trailing-slash URLs.

## Editing content

All public content is in `src/content/`. After an edit, rebuild and redeploy. If an edit breaks a rule, the build stops with a message naming the file and field.

| To change | Edit |
| --- | --- |
| Any wording on any page (headings, buttons, labels, notes) | `src/content/copy.json`: add `"key": "new text"`. Keys and current text are listed in `content-catalog.json` (`npm run catalog`). Keep any `{placeholder}` in the text |
| Colours, text sizes (70% to 140%), corners, page width, each motion effect | `src/content/data/theme.yaml` |
| Homepage section order, hiding a section | `src/content/data/home.yaml` |
| Fees, currencies, exchange rates, rounding | `src/content/data/pricing.yaml` (`published: true` to show) |
| Contact details (any country's numbers in `phones`), founder name, social links | `src/content/data/site.yaml` |
| Whether a mentor is available for a subject | `status: available` or `status: enquire` in `qualifications.yaml` (English Medium) or `national.yaml` (Bangla Medium and English Version) |
| Subjects offered under a qualification | `qualifications.yaml`. Add a subject only after checking the board's current documents |
| Subject page wording | `subjects.yaml` |
| Programme pages, formats (one to one, small group), IELTS, SAT and Spoken English details | `programmes.yaml` |
| FAQs | `faqs.yaml` (`home: true` also shows a question on the homepage) |
| Benefits, journey steps, mentor criteria, portal features | `approach.yaml` |
| Mentor profiles | `mentors.yaml`. Only entries with `approved: true` are published. Put photos in `public/images/mentors/` |
| Founder profile and photograph (hero slide, founder section, About page) | `src/content/data/leadership.yaml`. Add the approved photo to `public/images/leadership/` and set `photo` |
| Testimonials (slider appears only when at least one is approved) | `src/content/data/testimonials.yaml`. Genuine words only, with written permission |
| Founder message | `src/content/pages/founder-message.md` |
| Privacy Policy, Terms, class and payment policies | `src/content/pages/*.md` |
| Logo and images | `public/images/`. Replace `fta-logo.png` only with an official file |

Small groups appear as open only when `formats.smallGroup` is `available` for a programme. Fees appear only when `published: true` in `pricing.yaml`; each plan gives its taka price and, optionally, exact prices in other currencies. Visitors see their own currency (address `?currency=`, their saved choice, time zone, browser language, then USD); converted amounts are marked approximate. `FTA_PREVIEW_SAMPLES=1` at build time shows the sample plans with a “Sample” note, for review copies only.

### Owner Portal publishing

The Owner Portal's Website page (my.finaltouch.academy/website/) edits these same files, including photos and the policy pages. In Netlify set `SITE_CONTENT_URL=https://my.finaltouch.academy/api/website-content` and `SITE_CONTENT_KEY` (the portal's `WEBSITE_CONTENT_TOKEN`); every build then first pulls the published files and photos (`SITE_CONTENT_MODE=draft` for a staging copy showing drafts). If the read fails, a used photo is missing or the content is invalid, the build stops and the live site keeps its last version. When this site's code adds wording keys or content files, run `npm run portal-seed` and copy `portal-seed.json` to the portal repository as `server/website-seed.json`. See `docs/ADMIN-PANEL-PLAN.md`.

## Project structure

```
src/
  content/            structured content (YAML and Markdown)
  content.config.ts   schemas and relationships
  components/         design components (header, footer, forms, explorer parts)
  pages/              routes; pages/api/* are server endpoints
  lib/                data helpers shared by pages
  server/             validation, storage, notifications, rate limits (server only)
  scripts/            browser script for the enquiry form
scripts/              retry, export and preview builders
docs/                 handover and integration documents
```

## Privacy and security notes

- Provider keys are read from environment variables on the server only. Nothing secret is sent to the browser.
- Enquiry details are never placed in URLs or sent to analytics. No analytics or advertising scripts are installed.
- Forms use a hidden honeypot field, a signed form token with a minimum fill time, per-address rate limits (validation errors do not count) and duplicate protection (same submission key, or the same request from the same number within 15 minutes).
- WhatsApp links only open WhatsApp with a prefilled message. The visitor must press Send. Phone numbers and email addresses are not included in those messages.
