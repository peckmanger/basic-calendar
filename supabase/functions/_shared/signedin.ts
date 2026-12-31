// For functions the app calls: only people who passed their second sign-in step get an answer.
import { createClient } from '@supabase/supabase-js';

const keys = JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS') || '{}');
const auth = createClient(Deno.env.get('SUPABASE_URL')!, keys.default ?? Object.values(keys)[0] ?? Deno.env.get('SUPABASE_ANON_KEY')!, { auth: { persistSession: false } }).auth;
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info', 'access-control-allow-methods': 'POST' };
export const answer = (body: unknown, status = 200) => Response.json(body, { status, headers: cors });

/** Answers with `run`, given the body of the request, once the sign-in is checked. */
export const serve = (run: (body: Record<string, unknown>) => Promise<Response>) => Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  const token = /^Bearer (.+)$/.exec(req.headers.get('authorization') ?? '')?.[1];
  if (!token) return answer(null, 401);
  const { data, error } = await auth.getUser(token);
  if (error || !data.user) return answer(null, 401);
  // The signature was checked just above, so the content can be read.
  const claims = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
  if (claims.aal !== 'aal2') return answer(null, 403);
  return run((await req.json().catch(() => null)) ?? {});
});
