// Import av recept från en webbsida via schema.org/Recipe (JSON-LD).
// Webbläsaren får inte läsa andra sajter direkt (CORS), så sidan hämtas via
// en gratis CORS-proxy. Egen proxy (t.ex. Cloudflare Worker, gratisnivå) kan anges i inställningarna.

import { parseIngredientLine } from './ingredients.js';
import { splitIngredientName } from './tidy.js';
import { SUPABASE_URL } from './config.js';

const PUBLIC_PROXIES = [
  (u) => `https://api.allorigins.win/raw?url=${encodeURIComponent(u)}`,
  (u) => `https://api.codetabs.com/v1/proxy/?quest=${encodeURIComponent(u)}`,
  (u) => `https://corsproxy.io/?url=${encodeURIComponent(u)}`,
];

async function fetchWithTimeout(url, ms = 12000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return await res.text();
  } finally {
    clearTimeout(t);
  }
}

export async function fetchPage(url, customProxy) {
  const proxies = [];
  if (customProxy) proxies.push((u) => customProxy.replace('{url}', encodeURIComponent(u)));
  proxies.push(...PUBLIC_PROXIES);
  let lastErr;
  for (const p of proxies) {
    try {
      const html = await fetchWithTimeout(p(url));
      if (html && html.length > 200) return html;
    } catch (e) { lastErr = e; }
  }
  throw new Error('Kunde inte hämta sidan' + (lastErr ? ` (${lastErr.message})` : ''));
}

function findRecipe(node) {
  if (!node || typeof node !== 'object') return null;
  if (Array.isArray(node)) {
    for (const n of node) { const r = findRecipe(n); if (r) return r; }
    return null;
  }
  const type = node['@type'];
  if (type === 'Recipe' || (Array.isArray(type) && type.includes('Recipe'))) return node;
  if (node['@graph']) return findRecipe(node['@graph']);
  if (node.mainEntity) return findRecipe(node.mainEntity);
  return null;
}

function decode(s) {
  const t = document.createElement('textarea');
  t.innerHTML = String(s ?? '');
  return t.value.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
}

function instructionsToText(ins) {
  if (!ins) return '';
  if (typeof ins === 'string') return decode(ins);
  const lines = [];
  const walk = (n) => {
    if (!n) return;
    if (typeof n === 'string') lines.push(decode(n));
    else if (Array.isArray(n)) n.forEach(walk);
    else if (n['@type'] === 'HowToSection') {
      if (n.name) lines.push({ section: decode(n.name) });
      walk(n.itemListElement);
    } else if (n.text || n.name) lines.push(decode(n.text || n.name));
  };
  walk(ins);
  let i = 0;
  return lines.filter(Boolean).map((l) => (l.section ? `\n${l.section.toUpperCase()}` : `${++i}. ${l}`)).join('\n').trim();
}

function parseYield(y) {
  const arr = Array.isArray(y) ? y : [y];
  for (const v of arr) {
    const m = String(v ?? '').match(/\d+/);
    if (m) return parseInt(m[0], 10);
  }
  return 4;
}

function imageUrl(img) {
  if (!img) return '';
  if (typeof img === 'string') return img;
  if (Array.isArray(img)) return imageUrl(img[0]);
  return img.url || '';
}

// Reserv: schema.org som microdata (itemprop-attribut) i stället för JSON-LD
function microdataRecipe(doc) {
  const root = doc.querySelector('[itemtype*="schema.org/Recipe"]');
  if (!root) return null;
  const all = (p) => [...root.querySelectorAll(`[itemprop="${p}"]`)].map((e) => e.getAttribute('content') || e.textContent);
  return {
    name: all('name')[0],
    recipeYield: all('recipeYield')[0],
    recipeIngredient: all('recipeIngredient').length ? all('recipeIngredient') : all('ingredients'),
    recipeInstructions: all('recipeInstructions'),
    image: root.querySelector('[itemprop="image"]')?.getAttribute('src') || '',
  };
}

export function parseRecipeFromHtml(html, sourceUrl = '') {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  let recipe = null;
  for (const s of doc.querySelectorAll('script[type="application/ld+json"]')) {
    try {
      recipe = findRecipe(JSON.parse(s.textContent));
      if (recipe) break;
    } catch { /* ogiltig JSON, prova nästa */ }
  }
  if (!recipe) recipe = microdataRecipe(doc);
  if (!recipe) throw new Error('Hittade inget receptdata (schema.org) på sidan');
  const ingredients = (recipe.recipeIngredient || recipe.ingredients || [])
    .map((l) => parseIngredientLine(decode(l)))
    .filter(Boolean)
    .map(cleanIngredient);
  return {
    name: decode(recipe.name) || 'Importerat recept',
    servings: parseYield(recipe.recipeYield),
    ingredients,
    instructions: instructionsToText(recipe.recipeInstructions),
    sourceUrl,
    image: imageUrl(recipe.image),
  };
}

// Förstahandsval: egen Supabase-funktion som hämtar sidan på serversidan och svarar med receptdata
async function fetchViaFunction(url) {
  if (!SUPABASE_URL) return null;
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 15000);
  try {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/recipe?url=${encodeURIComponent(url)}`, { signal: ctrl.signal });
    const body = await res.json().catch(() => null);
    if (res.ok && body?.jsonld) {
      // gör om till en minimal HTML-sida så att samma tolkning kan användas
      return body.jsonld.map((j) => `<script type="application/ld+json">${JSON.stringify(j).replace(/</g, '\\u003c')}</script>`).join('');
    }
    if (body?.error) throw new Error(body.error);
    return null;
  } finally {
    clearTimeout(t);
  }
}

export async function importFromUrl(url, customProxy) {
  if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
  let html = null, firstErr = null;
  try { html = await fetchViaFunction(url); } catch (e) { firstErr = e; }
  if (!html) {
    try { html = await fetchPage(url, customProxy); }
    catch (e) { throw firstErr && !/404|Failed to fetch|NetworkError|Load failed/i.test(firstErr.message) ? firstErr : e; }
  }
  return parseRecipeFromHtml(html, url);
}

// Städa importerade ingrediensnamn: "falukorv, nerdelat" -> namn "Falukorv", anteckning "nerdelat".
// Rader med flera varor (serveringsförslag) lämnas som de är.
function cleanIngredient(i) {
  const c = splitIngredientName(i.name, i.amount);
  if (c.items) return { ...i, name: c.items.length ? i.name.replace(/\s+,/g, ',').trim() : i.name };
  return c.note ? { ...i, name: c.name, note: c.note } : { ...i, name: c.name };
}
