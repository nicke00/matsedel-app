// Bilder till recept. Söker en passande bild på Wikipedia (gratis, ingen nyckel) utifrån
// receptets namn och huvudingredienser, krymper den och sparar den i receptet (fungerar offline).
// Hittas inget visas en enkel symbol utifrån typ av rätt.

const ICONS = [
  [/spagetti|spaghetti|pasta|lasagne|carbonara|bolognese|makaron|penne|tagliatelle/, '🍝'],
  [/pizza/, '🍕'], [/taco|burrito|tortilla|quesadilla|wrap/, '🌮'], [/hamburgare|burgare/, '🍔'],
  [/soppa|buljong/, '🥣'], [/sallad/, '🥗'], [/curry|gryta|chili|tikka|dal/, '🍛'],
  [/sushi|ris|risotto|wok|nudlar|ramen/, '🍜'], [/lax|fisk|torsk|räk|skaldjur|sill/, '🐟'],
  [/kyckling|kalkon/, '🍗'], [/biff|kött|fläsk|färs|köttbullar|korv|lamm/, '🥩'],
  [/ägg|omelett|pannkak|våffl/, '🍳'], [/kaka|tårta|paj|dessert|glass|bulle|muffins/, '🍰'],
  [/bröd|smörgås|macka|toast/, '🥪'],
];
export function iconFor(r) {
  const text = (r.name + ' ' + (r.ingredients || []).slice(0, 3).map((i) => i.name).join(' ')).toLowerCase();
  return ICONS.find(([re]) => re.test(text))?.[1] || '🍲';
}

// Sökord: hela namnet, sedan namnets ord (längst först), t.ex. "köttfärssås", "spagetti"
function queries(r) {
  const name = r.name.toLowerCase().replace(/\(.*?\)/g, '').replace(/[^a-zåäöé\s-]/g, ' ').replace(/\s+/g, ' ').trim();
  const stop = new Set(['med', 'och', 'på', 'i', 'till', 'à', 'la', 'min', 'mammas', 'snabb', 'enkel', 'krämig', 'god', 'exempel', 'recept']);
  const words = name.split(' ').filter((w) => w.length > 3 && !stop.has(w)).sort((a, b) => b.length - a.length);
  return [...new Set([name, words.join(' '), ...words.slice(0, 3)])].filter(Boolean);
}

async function wikiSearch(lang, q) {
  const url = `https://${lang}.wikipedia.org/w/api.php?action=query&format=json&origin=*&generator=search` +
    `&gsrsearch=${encodeURIComponent(q)}&gsrlimit=5&prop=pageimages&piprop=thumbnail&pithumbsize=480&pilicense=free`;
  const res = await fetch(url);
  if (!res.ok) return null;
  const pages = Object.values((await res.json()).query?.pages || {}).sort((a, b) => a.index - b.index);
  const p = pages.find((x) => x.thumbnail?.source);
  return p ? { src: p.thumbnail.source, title: p.title, page: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(p.title.replace(/ /g, '_'))}` } : null;
}

// Krymp bilden till en liten JPEG (data-URL) så att den sparas lokalt
export function shrink(blobOrUrl, max = 360) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const s = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      try { resolve(c.toDataURL('image/jpeg', 0.75)); } catch (e) { reject(e); }
    };
    img.onerror = () => reject(new Error('Kunde inte läsa bilden'));
    img.src = typeof blobOrUrl === 'string' ? blobOrUrl : URL.createObjectURL(blobOrUrl);
  });
}

// Returnerar { image, imageCredit } eller null
export async function findImage(r) {
  const qs = queries(r);
  for (const [lang, list] of [['sv', qs], ['en', qs.slice(0, 1)]]) {
    for (const q of list) {
      try {
        const hit = await wikiSearch(lang, q);
        if (!hit) continue;
        let image = hit.src;
        try { image = await shrink(hit.src); } catch { /* behåll länken om den inte kan sparas lokalt */ }
        return { image, imageCredit: { text: `Wikipedia: ${hit.title}`, url: hit.page } };
      } catch { return null; } // offline eller blockerat
    }
  }
  return null;
}
