# Owner Portal: website module (plan)

The full plan for the academy, in Bengali with a diagram, is the doc “FTA ওয়েবসাইট: Owner Portal অ্যাডমিন প্যানেলের পরিকল্পনা”. This file is the developer summary.

## What the website already provides

| Piece | Where | Notes |
| --- | --- | --- |
| Every piece of wording behind a key | `src/content/copy.json` (overrides), `t(key, default)` in components | Empty `copy.json` = the current wording. `{name}`-style placeholders insert live values |
| Theme | `src/content/data/theme.yaml` | 8 colours (hex), text dials 70–140 (%), corners, width, 8 motion switches; validated by `src/content.config.ts` |
| Homepage layout | `src/content/data/home.yaml` | Section ids in order, `show: false` hides one |
| All other content | `src/content/data/*.yaml` | Programmes, subjects, levels, FAQs, mentors, founder, testimonials, fees, contact numbers |
| Catalog | `npm run catalog` → `content-catalog.json` | Every key with its default and current value, grouped by component or page; theme, home and every data document with current content |
| Publishing bridge | `scripts/pull-content.mjs`, run by `npm run build` | Reads Supabase before the build; writes only known paths |

## Database (Supabase, same project as the Command Centre)

```sql
create table website_documents (
  path text primary key,            -- 'src/content/copy.json' or 'src/content/data/<name>.yaml'
  draft jsonb, published jsonb,
  version int not null default 0,
  updated_by uuid, updated_at timestamptz,
  published_by uuid, published_at timestamptz
);
create table website_document_versions (
  id bigserial primary key,
  path text not null references website_documents(path),
  version int not null, content jsonb not null,
  published_by uuid, published_at timestamptz not null default now(), note text
);
alter table website_documents enable row level security;
alter table website_document_versions enable row level security;  -- no policies: server only
```

YAML documents are stored as JSON (a list with one object for single-entry collections such as `site`, `theme`, `home`, `pricing`; a list of entries for the others), exactly as `content-catalog.json` shows them.

## Hosting

The website is hosted on Netlify (decided 13 December). Enquiries are stored in Netlify Blobs by the site itself and delivered to the Owner Portal by the signed webhook; the portal can also read them with `ENQUIRY_API_TOKEN`. Publishing calls a Netlify build hook.

## Build variables (Netlify site settings, never in browser code)

| Variable | Meaning |
| --- | --- |
| `SITE_CONTENT_URL` | Supabase project URL |
| `SITE_CONTENT_KEY` | A server-side key that can read `path, draft, published, version` (a restricted role is best) |
| `SITE_CONTENT_MODE` | `published` (live, default) or `draft` (staging preview) |

If the variables are set and the read fails, the build stops and the live site keeps its last version. Invalid content also stops the build (schema validation).

## Owner Portal work

1. Tables above; seed them from `content-catalog.json`.
2. `api.mjs` actions: list, get, saveDraft, preview (staging build hook), publish (copy draft to published, version + 1, history row, production build hook), history, restore. Owner only; Admin only with an explicit permission. Teachers, mentors, students and other staff: no access, enforced on the server and by RLS.
3. Editor: wording grouped by page and section with search; colour pickers and sliders for the theme; drag to reorder homepage sections; forms for fees and currencies, numbers (country picker, stored as E.164), programmes, subjects, FAQs and mentors.
4. Validation before save: hex colours, dials 70–140, E.164 numbers, `{placeholders}` kept.
5. Photo uploads (for example the founder's) to the Supabase Storage bucket `website-media`; the document then holds `/images/uploads/<file>`. The website side is done: `pull-content` downloads every referenced photo before the build (images only, up to 10 MB; a missing photo stops the build).
6. `/api/website-enquiry`: verify the website's HMAC signature (`COMMAND_CENTER_WEBHOOK_SECRET`) and store each enquiry as a `lead` record (docs/ENQUIRY-API.md).
7. AI agent may write drafts, never publish. Audit log for every change.
