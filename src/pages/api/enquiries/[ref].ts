import type { APIRoute } from 'astro';
import { authorise } from '../../../server/api-auth.mjs';
import { getConfig } from '../../../server/config.mjs';
import { openStore, toRecord, STAGES } from '../../../server/store.mjs';

export const prerender = false;
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const REF = /^FTA-\d{6}-[A-Z0-9]{5}$/;

async function load(params: Record<string, string | undefined>, request: Request) {
  const auth = authorise(request);
  if (!auth.ok) return { error: json(auth.status!, { ok: false, error: auth.status === 404 ? 'not_found' : 'unauthorised' }) };
  const ref = params.ref ?? '';
  if (!REF.test(ref)) return { error: json(400, { ok: false, error: 'invalid_ref' }) };
  try {
    const store = await openStore(getConfig().dataDir);
    if (!(await store.get(ref))) return { error: json(404, { ok: false, error: 'not_found' }) };
    return { store, ref };
  } catch {
    return { error: json(503, { ok: false, error: 'storage_unavailable' }) };
  }
}

/** Command Center: one enquiry with its event history. */
export const GET: APIRoute = async ({ params, request }) => {
  const r = await load(params, request);
  if ('error' in r) return r.error;
  return json(200, { ok: true, enquiry: toRecord(await r.store.get(r.ref)), events: await r.store.events(r.ref) });
};

/** Command Center: update stage, assignment, follow-up date or add a note. */
export const PATCH: APIRoute = async ({ params, request }) => {
  const r = await load(params, request);
  if ('error' in r) return r.error;
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return json(400, { ok: false, error: 'bad_request' }); }
  const patch: Record<string, string | null> = {};
  const errors: Record<string, string> = {};
  if ('status' in body) { if (typeof body.status === 'string' && STAGES.includes(body.status)) patch.status = body.status; else errors.status = `Use one of: ${STAGES.join(', ')}`; }
  if ('assignedTo' in body) { if (body.assignedTo === null || (typeof body.assignedTo === 'string' && body.assignedTo.length <= 120)) patch.assignedTo = (body.assignedTo as string | null) || null; else errors.assignedTo = 'Use a name or ID of 120 characters or fewer, or null.'; }
  if ('nextFollowUp' in body) { if (body.nextFollowUp === null || (typeof body.nextFollowUp === 'string' && !Number.isNaN(Date.parse(body.nextFollowUp)))) patch.nextFollowUp = (body.nextFollowUp as string | null) || null; else errors.nextFollowUp = 'Use an ISO 8601 date, or null.'; }
  if ('note' in body) { if (typeof body.note === 'string' && body.note.length <= 2000) patch.note = body.note; else errors.note = 'Use 2,000 characters or fewer.'; }
  if (Object.keys(errors).length) return json(422, { ok: false, error: 'invalid', errors });
  const actor = typeof body.actor === 'string' ? body.actor.slice(0, 120) : 'command-center';
  const updated = await r.store.update(r.ref, patch, actor);
  return json(200, { ok: true, enquiry: toRecord(updated) });
};
