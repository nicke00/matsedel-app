// Supabase Edge Function "recipe": hämtar en receptsida på serversidan och svarar BARA med
// sidans schema.org-receptdata (JSON-LD). Den kan därför inte användas som allmän proxy:
// ingen HTML, inga bilder eller andra filer skickas vidare.
//
// Deploy: Supabase → Edge Functions → Deploy a new function → Via Editor,
// namn "recipe", klistra in denna fil, Deploy. Stäng sedan av "Verify JWT" för funktionen.

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
};
const MAX_BYTES = 3_000_000;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

// Stoppa anrop mot interna adresser (localhost, IP-nummer)
function allowedUrl(raw: string): URL | null {
  try {
    const u = new URL(raw);
    if (!['http:', 'https:'].includes(u.protocol)) return null;
    const h = u.hostname.toLowerCase();
    if (h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal') || !h.includes('.')) return null;
    if (/^[\d.]+$/.test(h) || h.includes(':')) return null; // IP-adresser
    return u;
  } catch {
    return null;
  }
}

function hasRecipe(node: unknown): boolean {
  if (!node || typeof node !== 'object') return false;
  if (Array.isArray(node)) return node.some(hasRecipe);
  const n = node as Record<string, unknown>;
  const t = n['@type'];
  if (t === 'Recipe' || (Array.isArray(t) && t.includes('Recipe'))) return true;
  return hasRecipe(n['@graph']) || hasRecipe(n['mainEntity']);
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  const target = allowedUrl(new URL(req.url).searchParams.get('url') || '');
  if (!target) return json({ error: 'Ogiltig länk' }, 400);

  let html = '';
  try {
    const res = await fetch(target, {
      redirect: 'follow',
      signal: AbortSignal.timeout(10_000),
      headers: {
        'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
        'Accept': 'text/html,application/xhtml+xml',
        'Accept-Language': 'sv-SE,sv;q=0.9,en;q=0.8',
      },
    });
    if (!res.ok) return json({ error: `Sajten svarade ${res.status}` }, 502);
    const reader = res.body!.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > MAX_BYTES) { await reader.cancel(); break; }
      chunks.push(value);
    }
    const all = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
    let off = 0;
    for (const c of chunks) { all.set(c, off); off += c.length; }
    html = new TextDecoder().decode(all);
  } catch (e) {
    return json({ error: 'Kunde inte hämta sidan: ' + (e as Error).message }, 502);
  }

  // Plocka ut JSON-LD-block som innehåller ett Recipe
  const blocks: unknown[] = [];
  const re = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  for (const m of html.matchAll(re)) {
    try {
      const data = JSON.parse(m[1].trim());
      if (hasRecipe(data)) blocks.push(data);
    } catch { /* ogiltig JSON, hoppa över */ }
  }
  if (!blocks.length) return json({ error: 'Hittade inget receptdata på sidan' }, 404);
  return json({ url: target.href, jsonld: blocks });
});
