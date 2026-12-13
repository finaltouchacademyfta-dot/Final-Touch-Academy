/**
 * Server side of the booking pages. Handles the no-JavaScript form post:
 * validates, stores and either re-renders the form with the visitor's input
 * and errors, or renders the genuine confirmation.
 */
import type { AstroGlobal } from 'astro';
import { randomUUID } from 'node:crypto';
import { submitEnquiry, newFormToken, clientAddress } from '../server/service.mjs';
import { validateEnquiry, summarise } from '../server/validate.mjs';
import { getConfig } from '../server/config.mjs';
import { enquiryContext } from './enquiry-context';

export type Values = Record<string, string | string[]>;
export type PageState = {
  values: Values; errors: Record<string, string>; formToken: string; idempotencyKey: string;
  result: null | { ok: true; ref: string; duplicate: boolean; notification: string; summary: string } | { ok: false; error: string; summary: string };
};

const MULTI = ['subjects', 'days', 'times'];

export async function handleEnquiryRequest(Astro: AstroGlobal, intent: 'demo' | 'consultation'): Promise<PageState> {
  Astro.response.headers.set('Cache-Control', 'no-store');
  const ctx = await enquiryContext();
  if (Astro.request.method !== 'POST') {
    const q = Astro.url.searchParams;
    const values: Values = {};
    for (const k of ['programme', 'level', 'subject', 'availability', 'topic']) { const v = q.get(k); if (v && v.length < 80) values[k] = v; }
    return { values, errors: {}, formToken: newFormToken(), idempotencyKey: randomUUID(), result: null };
  }
  const fd = await Astro.request.formData();
  const raw: Values = {};
  for (const [k, v] of fd.entries()) {
    if (typeof v !== 'string') continue;
    if (MULTI.includes(k)) raw[k] = [...((raw[k] as string[]) ?? []), v];
    else raw[k] = v;
  }
  raw.intent = intent;
  let address = 'unknown';
  try { address = clientAddress(Astro.request, Astro.clientAddress, getConfig().trustProxy); } catch { /* ignore */ }
  const res = await submitEnquiry(raw, { address, ctx });
  const value = validateEnquiry(raw, ctx).value;
  const body = res.body as Record<string, unknown>;
  const keep = { values: raw, formToken: typeof body.formToken === 'string' ? body.formToken : String(raw.formToken ?? newFormToken()), idempotencyKey: String(raw.idempotencyKey ?? randomUUID()) };
  if (res.status === 201 || res.status === 200) {
    return { ...keep, errors: {}, result: { ok: true, ref: String(body.ref), duplicate: !!body.duplicate, notification: String(body.notification), summary: summarise(value, String(body.ref)) } };
  }
  if (res.status === 422) { Astro.response.status = 422; return { ...keep, errors: body.errors as Record<string, string>, result: null }; }
  if (res.status === 409) return { ...keep, formToken: String(body.formToken), errors: { _form: 'This form had been open for a long time, so it needed refreshing. Your details are still here. Please check them and send again.' }, result: null };
  if (res.status === 400 && body.error === 'too_fast') return { ...keep, errors: { _form: 'Please take a moment to check the details, then send again.' }, result: null };
  Astro.response.status = res.status;
  return { ...keep, errors: {}, result: { ok: false, error: String(body.error), summary: summarise(value) } };
}
