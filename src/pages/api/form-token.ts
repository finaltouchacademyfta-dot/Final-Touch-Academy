import type { APIRoute } from 'astro';
import { newFormToken } from '../../server/service.mjs';

export const prerender = false;

export const GET: APIRoute = () =>
  new Response(JSON.stringify({ formToken: newFormToken() }), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
