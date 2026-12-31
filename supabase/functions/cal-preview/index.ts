// Fetches the preview of a web page for a link on an event. A browser may not read other sites itself.
// Only people who are signed in with their second step can use it.
import { createClient } from '@supabase/supabase-js';
import { preview, type Resolve } from '../_shared/preview.ts';

const keys = JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS') || '{}');
const auth = createClient(Deno.env.get('SUPABASE_URL')!, keys.default ?? Object.values(keys)[0] ?? Deno.env.get('SUPABASE_ANON_KEY')!, { auth: { persistSession: false } }).auth;
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info', 'access-control-allow-methods': 'POST' };
const resolve: Resolve = async (h) => (await Promise.all((['A', 'AAAA'] as const).map((t) => Deno.resolveDns(h, t).catch(() => [])))).flat();

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  const no = (status: number) => Response.json(null, { status, headers: cors });
  const token = /^Bearer (.+)$/.exec(req.headers.get('authorization') ?? '')?.[1];
  if (!token) return no(401);
  const { data, error } = await auth.getUser(token);
  if (error || !data.user) return no(401);
  // The signature was checked just above, so the content can be read.
  const claims = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
  if (claims.aal !== 'aal2') return no(403);
  const { url } = await req.json().catch(() => ({}));
  if (typeof url !== 'string' || url.length > 2000) return no(400);
  return Response.json(await preview(url, resolve).catch(() => null), { headers: cors });
});
