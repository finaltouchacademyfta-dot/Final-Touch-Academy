import type { APIRoute } from 'astro';
import { authorise } from '../../../server/api-auth.mjs';
import { getConfig } from '../../../server/config.mjs';
import { openStore, toRecord, STAGES } from '../../../server/store.mjs';

export const prerender = false;
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

/** Command Center: list enquiries. GET /api/enquiries?status=new_enquiry&since=2026-12-01T00:00:00Z&limit=50&offset=0 */
export const GET: APIRoute = async ({ request, url }) => {
  const auth = authorise(request);
  if (!auth.ok) return json(auth.status!, { ok: false, error: auth.status === 404 ? 'not_found' : 'unauthorised' });
  const status = url.searchParams.get('status') ?? undefined;
  if (status && !STAGES.includes(status)) return json(400, { ok: false, error: 'invalid_status', allowed: STAGES });
  const since = url.searchParams.get('since') ?? undefined;
  if (since && Number.isNaN(Date.parse(since))) return json(400, { ok: false, error: 'invalid_since' });
  const limit = Number(url.searchParams.get('limit') ?? 50) || 50;
  const offset = Number(url.searchParams.get('offset') ?? 0) || 0;
  try {
    const store = await openStore(getConfig().dataDir);
    return json(200, { ok: true, enquiries: (await store.list({ status, since: since ? new Date(since).toISOString() : undefined, limit, offset })).map(toRecord) });
  } catch {
    return json(503, { ok: false, error: 'storage_unavailable' });
  }
};
