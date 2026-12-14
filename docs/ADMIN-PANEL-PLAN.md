# Owner Portal: Website page

Built 13 December 2026 in the Command Centre repository (`finaltouchacademyfta-dot/fta-command`, pull request #29). This file is the website-side summary; the full plan for the academy, in Bengali with a diagram, is the doc "FTA ওয়েবসাইট: Owner Portal অ্যাডমিন প্যানেলের পরিকল্পনা".

## How it fits together

| Piece | Where | What it does |
| --- | --- | --- |
| Website page | my.finaltouch.academy/website/ (`public/website/` in the portal) | Edit every file listed below, save drafts, publish, history, restore. Same Gmail sign-in as the portal |
| Access | `public/vendor/fta-policy.js` `canWeb` | Owner always; Admins unless the Owner limits or switches them off in Roles & Permissions ("Website · finaltouch.academy": view, edit, approve = publish); every other role refused by the server |
| Storage | portal `records` table: collection `web` (one per file: draft, published, version, photos) and `webv` (every published version) | No new tables; never sent through the app's pull/push |
| Actions | portal `server/website.mjs` via `/api` | `webLoad`, `webSave` (refuses stale copies), `webPublish`, `webHistory`, `webRestore`, `webDiscard`; every change in the audit trail |
| Rebuild | `WEBSITE_BUILD_HOOK` (portal) | Publishing calls the website's Netlify build hook |
| Content for the build | portal `/api/website-content` with `WEBSITE_CONTENT_TOKEN` | Published files (or drafts with `?mode=draft`) and short-lived links to the photos they use |
| Pull step | this repository, `scripts/pull-content.mjs` (runs before every `npm run build`) | Writes only known files (`src/content/copy.json`, `src/content/data/*.yaml`, `src/content/pages/*.md`), downloads referenced photos into `public/images/uploads/`; a read failure, a missing photo or invalid content stops the build, so the live site keeps its last version |
| Starting content | `npm run portal-seed` here → `portal-seed.json` → portal `server/website-seed.json` | Every editable file with its current content, and the 413 wording keys with their default text |

## Editable files

All wording (`copy.json`), theme (colours, text sizes, corners, width, motion switches), homepage sections, fees and currencies, site and contact details (numbers from any country), founder (photo upload, description, profile, quote), founder message, programmes, subjects, English-medium levels, Bangla Medium and English Version, FAQs, approach, mentors, testimonials, class and payment policies, privacy policy, terms.

## Setup (once)

1. Website's Netlify project → Build & deploy → Build hooks → add one (branch `main`).
2. Portal's Netlify project: `WEBSITE_BUILD_HOOK` = that URL; `WEBSITE_CONTENT_TOKEN` = a random secret of 40 or more characters. Trigger a deploy.
3. Website's Netlify project: `SITE_CONTENT_URL` = `https://my.finaltouch.academy/api/website-content`; `SITE_CONTENT_KEY` = the same secret. Trigger a deploy.

## When this site's code changes

If new wording keys or content files are added, run `npm run portal-seed` and copy `portal-seed.json` into the portal repository as `server/website-seed.json`, so the Website page lists them.

## Still to do

- Enquiries from the website into the portal (`/api/website-enquiry` receiving the signed webhook described in docs/ENQUIRY-API.md).
- Optional staging copy of the website built from drafts (`SITE_CONTENT_MODE=draft`) for a live preview before publishing.
