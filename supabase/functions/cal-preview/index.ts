// Fetches the preview of a web page for a link on an event. A browser may not read other sites itself.
import { preview, type Resolve } from '../_shared/preview.ts';
import { answer, serve } from '../_shared/signedin.ts';

const resolve: Resolve = async (h) => (await Promise.all((['A', 'AAAA'] as const).map((t) => Deno.resolveDns(h, t).catch(() => [])))).flat();
serve(async ({ url }) => (typeof url !== 'string' || url.length > 2000 ? answer(null, 400) : answer(await preview(url, resolve).catch(() => null))));
