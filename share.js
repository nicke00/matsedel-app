// Dela recept som länk. Hela receptet ligger komprimerat i länken (efter #r=), så det
// fungerar utan konto och utan databas. Bilder skickas inte med (för stora för en länk).

const b64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64url = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

async function pipe(bytes, stream) {
  const res = new Response(new Blob([bytes]).stream().pipeThrough(stream));
  return new Uint8Array(await res.arrayBuffer());
}

export async function recipeLink(r) {
  const data = {
    v: 1, name: r.name, servings: r.servings, ingredients: r.ingredients,
    instructions: r.instructions, sourceUrl: r.sourceUrl || '', base: r.base || null, protein: r.protein || '', kind: r.kind || 'mat', imported: !!(r.imported || r.importedFrom || r.sourceUrl), importedFrom: r.importedFrom || '', notes: r.notes || '',
  };
  const raw = new TextEncoder().encode(JSON.stringify(data));
  let payload = 'j' + b64url(raw);
  if (typeof CompressionStream !== 'undefined') {
    try { payload = 'z' + b64url(await pipe(raw, new CompressionStream('deflate-raw'))); } catch { /* okomprimerat */ }
  }
  return `${location.origin}${location.pathname}#r=${payload}`;
}

// Känner igen appens egna delningslänkar; returnerar receptdata eller null
export async function parseRecipeLink(text) {
  const m = String(text || '').match(/#r=([zj])([A-Za-z0-9_-]+)/);
  if (!m) return null;
  let bytes = fromB64url(m[2]);
  if (m[1] === 'z') bytes = await pipe(bytes, new DecompressionStream('deflate-raw'));
  const d = JSON.parse(new TextDecoder().decode(bytes));
  if (!d || !d.name || !Array.isArray(d.ingredients)) throw new Error('Länken innehåller inget recept');
  return {
    name: String(d.name), servings: d.servings || 4, ingredients: d.ingredients,
    instructions: d.instructions || '', sourceUrl: d.sourceUrl || '', base: d.base || null, protein: d.protein || '', kind: d.kind || '', imported: !!d.imported, importedFrom: d.importedFrom || '', notes: d.notes || '',
    image: '', shared: true,
  };
}
