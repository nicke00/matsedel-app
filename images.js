// Bilder till recept: en symbol utifrån typ av rätt, eller en egen bild som krymps
// och sparas i receptet (fungerar offline). Ingen automatisk bildsökning.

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

