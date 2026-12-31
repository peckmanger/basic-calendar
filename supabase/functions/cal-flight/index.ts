// Finds a flight by its number, or the flights between two airports on a day. The key of the flight data service stays here.
import { lookup, readQuery } from '../_shared/flight.ts';
import { answer, serve } from '../_shared/signedin.ts';

serve(async (body) => {
  const q = readQuery(body);
  if (!q) return answer(null, 400);
  const r = await lookup(q, Deno.env.get('RAPIDAPI_KEY'));
  return r.status === 200 ? answer(r.flights) : answer(null, r.status);
});
