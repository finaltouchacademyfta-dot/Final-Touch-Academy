import type { APIRoute } from 'astro';
import { submitEnquiry, clientAddress } from '../../server/service.mjs';
import { getConfig } from '../../server/config.mjs';
import { enquiryContext } from '../../lib/enquiry-context';

export const prerender = false;

const json = (status: number, body: unknown, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra } });

export const POST: APIRoute = async ({ request, clientAddress: addr }) => {
  if (!(request.headers.get('content-type') ?? '').includes('application/json')) return json(415, { ok: false, error: 'unsupported_media_type' });
  const len = Number(request.headers.get('content-length') ?? 0);
  if (len > 32_000) return json(413, { ok: false, error: 'too_large' });
  let raw: Record<string, unknown>;
  try {
    const text = await request.text();
    if (text.length > 32_000) return json(413, { ok: false, error: 'too_large' });
    raw = JSON.parse(text);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('not an object');
  } catch {
    return json(400, { ok: false, error: 'bad_request' });
  }
  let address = 'unknown';
  try { address = clientAddress(request, addr, getConfig().trustProxy); } catch { /* clientAddress unavailable */ }
  const result = await submitEnquiry(raw, { address, ctx: await enquiryContext() });
  const extra: Record<string, string> = result.status === 429 && 'retryAfter' in result.body ? { 'Retry-After': String((result.body as { retryAfter: number }).retryAfter) } : {};
  return json(result.status, result.body, extra);
};

