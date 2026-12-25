import { storage } from './storage.js';
import { parseIngredientLine, formatIngredient, formatAmount, mergeIngredients, normalizeIngredient } from './ingredients.js';
import { importFromUrl, parseRecipeFromHtml } from './importer.js';
import { estimateKcal, shopInfo, proteinType, PROTEINS, BAKE, guessKind } from './nutrition.js';
// Färg och etikett: bakverk har egen färg, mat färgas efter protein
const tagOf = (r) => (r.kind === 'bak' ? BAKE : PROTEINS[proteinType(r)]);
import { localAdapter } from './storage.js';
import * as sync from './sync.js';
import { iconFor, shrink } from './images.js';
import { recipeLink, parseRecipeLink } from './share.js';
import * as community from './community.js';
import * as lists from './lists.js';
import * as shared from './shared.js';
import { ui } from './symbols.js';
import { tidyInstructions, tidyIngredientName, splitIngredientName, shopName, ingredientHeading, isSaltOrPepper } from './tidy.js';
import { usernameProblem, recipeProblem, commentProblem, RULES } from './moderation.js';
// Bara egna recept får publiceras: inte importerade från webben eller delade/kopierade från andra
const canPublish = (r) => !r.shared;

const DAYS = ['Måndag', 'Tisdag', 'Onsdag', 'Torsdag', 'Fredag', 'Lördag', 'Söndag'];
const DAYS_SHORT = ['Mån', 'Tis', 'Ons', 'Tor', 'Fre', 'Lör', 'Sön'];

const state = {
  tab: 'recipes',
  query: '',
  recipes: [],
  plan: { weeks: {} }, // weeks['2026-W49'] = 7 dagar, per dag: [{ id, recipeId, servings }]
  weekOffset: 0,
  cat: 'alla',
  shopSpan: 1,
  protein: '',
  kind: 'mat',         // receptlistan visar mat eller bakverk         // receptfilter på proteintyp ('' = alla)         // antal veckor som visas tillsammans på Inköp         // receptfilter: alla | egna | hamtade       // vilken vecka som visas, relativt innevarande
  lists: { lists: [], items: [] }, // egna listor, se lists.js
  openList: null,                  // id för listan som är öppen under Listor
  shop: { status: {}, extras: [] },              // status[key] = 'have' (klart: köpt eller finns redan) | 'buy'
  settings: { proxy: '' },
  sort: localStorage.getItem('matsedel.sort') || 'pop',
};

const $ = (s, el = document) => el.querySelector(s);
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const recipeById = (id) => state.recipes.find((r) => r.id === id);

const ICON = {
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  share: '<svg viewBox="0 0 24 24"><path d="M12 3v12M7 8l5-5 5 5M5 14v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5"/></svg>',
  gear: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
  link: '<svg viewBox="0 0 24 24"><path d="M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1"/></svg>',
};

// ---------- Lagring ----------
async function load() {
  state.recipes = await storage.get('recipes', []);
  state.plan = await storage.get('plan', { weeks: {} });
  if (state.plan.days) state.plan = { weeks: { [weekKey(0)]: state.plan.days } }; // gammalt format: en vecka
  state.plan.weeks ||= {};
  state.shop = await storage.get('shop', { status: {}, extras: [] });
  // äldre format: bockningar utan vecka hör till innevarande vecka
  if (Object.keys(state.shop.status).some((k) => !/^\d{4}-W\d\d\|/.test(k)) || state.shop.extras.some((e) => !e.week)) {
    const wk = weekKey(0);
    state.shop.status = Object.fromEntries(Object.entries(state.shop.status).map(([k, v]) => [/^\d{4}-W\d\d\|/.test(k) ? k : wk + '|' + k, v]));
    state.shop.extras.forEach((e) => (e.week ||= wk));
  }
  state.shop.swaps ||= [];
  state.lists = await storage.get('lists', { lists: [], items: [] });
  state.settings = await storage.get('settings', state.settings);
  if (!state.recipes.length && !(await storage.get('seeded', false))) {
    state.recipes = [exampleRecipe()];
    await storage.set('seeded', true);
    await save('recipes');
  }
}
const save = (key) => storage.set(key, state[key]);

function exampleRecipe() {
  return {
    id: 'exempel-kycklinggryta', name: 'Krämig kycklinggryta (exempel)', servings: 4, image: '', sourceUrl: '',
    ingredients: [
      '600 g kycklingfilé', '1 gul lök', '2 vitlöksklyftor', '2 dl matlagningsgrädde',
      '1 dl vatten', '1 msk kycklingfond', '2 tsk paprikapulver', '1 msk smör', '4 dl ris',
    ].map(parseIngredientLine),
    instructions: '1. Koka riset enligt förpackningen.\n2. Skär kycklingen i bitar och bryn i smör. Salta och peppra.\n3. Hacka lök och vitlök och fräs med.\n4. Tillsätt grädde, vatten, fond och paprika. Låt puttra 10 min.',
    createdAt: Date.now(),
  };
}

// ---------- Allmänt UI ----------
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => (t.hidden = true), 2600);
}

function openSheet(html, onMount) {
  const sheet = $('#sheet');
  sheet.innerHTML = '<div class="grab"></div>' + html;
  sheet.hidden = false;
  $('#backdrop').hidden = false;
  sheet.scrollTop = 0;
  onMount && onMount(sheet);
}
function closeSheet() {
  $('#sheet').hidden = true;
  $('#backdrop').hidden = true;
  $('#sheet').innerHTML = '';
}
$('#backdrop').addEventListener('click', closeSheet);

function confirmSheet(question, okLabel = 'Ja', detail = '') {
  return new Promise((resolve) => {
    openSheet(`<h2>${esc(question)}</h2>${detail ? `<p class="hint">${esc(detail)}</p>` : ''}
      <div class="actions"><button class="btn" id="no">Avbryt</button><button class="btn primary" id="yes">${esc(okLabel)}</button></div>`,
    (sheet) => {
      $('#no', sheet).onclick = () => { closeSheet(); resolve(false); };
      $('#yes', sheet).onclick = () => { closeSheet(); resolve(true); };
    });
  });
}

const MAT = ['week', 'recipes', 'community']; // vyerna under fliken Mat
function setTab(tab) {
  if (tab === 'mat') tab = sessionStorage.getItem('matsedel.mat') || 'recipes';
  if (tab === 'week' || tab === 'recipes') sessionStorage.setItem('matsedel.mat', tab);
  state.tab = tab;
  state.openList = null;
  sessionStorage.setItem('matsedel.tab', tab);
  document.querySelectorAll('.tabbar button').forEach((b) => {
    const on = b.dataset.tab === (MAT.includes(tab) ? 'mat' : tab);
    b.classList.toggle('active', on); b.setAttribute('aria-selected', on);
  });
  render();
  window.scrollTo(0, 0);
  const v = $('#view'); // kort intoning vid flikbyte
  v.classList.remove('tab-in'); void v.offsetWidth; v.classList.add('tab-in');
}
document.querySelectorAll('.tabbar button, #subnav button').forEach((b) => b.addEventListener('click', () => setTab(b.dataset.tab)));

// Community och en öppen lista ligger ett steg in: telefonens bakåtknapp går tillbaka
function enterSub() { if (!history.state?.sub) history.pushState({ sub: 1 }, ''); }
function closeSub() {
  if (state.openList) { state.openList = null; render(); window.scrollTo(0, 0); }
  else if (state.tab === 'community') setTab('mat');
}
function leaveSub() { if (history.state?.sub) history.back(); else closeSub(); }
window.addEventListener('popstate', () => { if (!guest) { closeSheet(); closeSub(); } });
$('#backBtn').onclick = leaveSub;

const topBtn = (id, label, icon) => `<button class="top-btn" id="${id}" aria-label="${label}">${icon}</button>`;
let guest = ''; // nyckeln när någon utan appen har öppnat en delad lista

function render() {
  const view = $('#view');
  const actions = $('#topActions');
  if (guest) return setInput(lists.renderGuest(view, guest));
  document.querySelector('.fab')?.remove();
  const open = state.tab === 'lists' && state.openList ? lists.listById(state.openList) : null;
  $('#backBtn').hidden = !open && state.tab !== 'community';
  $('#subnav').hidden = state.tab !== 'week' && state.tab !== 'recipes';
  document.querySelectorAll('#subnav button').forEach((b) => { b.classList.toggle('on', b.dataset.tab === state.tab); b.setAttribute('aria-pressed', b.dataset.tab === state.tab); });
  $('#title').textContent = { shop: 'Inköp', week: 'Mat', recipes: 'Mat', community: 'Community', lists: open ? '' : 'Listor' }[state.tab];
  const gear = topBtn('settingsBtn', 'Inställningar', ICON.gear);
  actions.innerHTML = open ? topBtn('shareListBtn', 'Dela listan', ui('share')) + topBtn('listMenuBtn', 'Mer', ui('more'))
    : state.tab === 'shop' ? topBtn('shareBtn', 'Dela inköpslistan', ui('share')) + gear
    : state.tab === 'community' ? ''
    : MAT.includes(state.tab) ? topBtn('communityBtn', 'Community', ui('globe')) + gear : gear;
  const on = (id, fn) => { const b = $('#' + id); if (b) b.onclick = fn; };
  on('settingsBtn', openSettings);
  on('shareBtn', shareList);
  on('communityBtn', () => { setTab('community'); enterSub(); });
  on('shareListBtn', () => lists.shareSheet(open.id));
  on('listMenuBtn', () => lists.listMenu(open));
  setInput(open ? lists.listInput(open) : state.tab === 'shop' ? shopInput() : null);
  if (state.tab === 'recipes') renderRecipes(view);
  else if (state.tab === 'week') renderWeek(view);
  else if (state.tab === 'community') renderCommunity(view);
  else if (open) lists.renderOpenList(view, open);
  else if (state.tab === 'lists') lists.renderLists(view);
  else renderShop(view);
  updateBadge();
}

// ---------- Fältet längst ner (Inköp och öppna listor) ----------
// Fältet ligger fast i index.html och ritas aldrig om. Byts det ut stängs tangentbordet, och det man håller på att skriva försvinner.
let input = null; // { ctx, placeholder, active(), earlier(), add(namn) }
const drafts = {};
const HIST_KEY = 'matsedel.hist'; // tidigare rader per lista, bara i den här telefonen
const history_ = (() => { try { return JSON.parse(localStorage.getItem(HIST_KEY)) || {}; } catch { return {}; } })();
function remember(ctx, name) {
  history_[ctx] = [name, ...(history_[ctx] || []).filter((n) => n.toLowerCase() !== name.toLowerCase())].slice(0, 60);
  localStorage.setItem(HIST_KEY, JSON.stringify(history_));
}
function setInput(next) {
  const el = $('#extraIn');
  if (input?.ctx !== next?.ctx) {
    if (input) drafts[input.ctx] = el.value;
    el.value = (next && drafts[next.ctx]) || '';
    stopMic();
    if (document.activeElement === el) el.blur();
  }
  input = next;
  $('#addBar').hidden = !next;
  document.body.classList.toggle('has-add', !!next);
  if (next) { el.placeholder = next.placeholder; drawInput(); }
}
function drawInput() {
  const q = $('#extraIn').value.trim().toLowerCase();
  const active = new Set(input.active().map((n) => n.toLowerCase())), seen = new Set();
  const names = [...(history_[input.ctx] || []), ...input.earlier()].filter((n) => {
    const k = n.toLowerCase();
    if (active.has(k) || seen.has(k) || (q && (k === q || !k.includes(q)))) return false;
    seen.add(k); return true;
  }).slice(0, 8);
  const html = names.map((n) => `<button type="button" class="chip" data-add-name="${esc(n)}">${ui('plus', 15)}${esc(n)}</button>`).join('');
  const box = $('#suggest');
  if (box.innerHTML !== html) box.innerHTML = html;
  box.hidden = !names.length;
  const btn = $('#addBtn'), mic = !q && !!Speech; // tomt fält: mikrofon, annars lägg till
  btn.type = mic ? 'button' : 'submit';
  btn.setAttribute('aria-label', mic ? 'Prata in' : 'Lägg till');
  if (btn.dataset.icon !== (mic ? 'mic' : 'up')) { btn.dataset.icon = mic ? 'mic' : 'up'; btn.innerHTML = ui(btn.dataset.icon, 22); }
}
async function addNames(names) {
  const to = input;
  for (const n of names) { remember(to.ctx, n); await to.add(n); }
  render();
}
$('#extraForm').onsubmit = (e) => {
  e.preventDefault();
  const el = $('#extraIn'), v = el.value.trim();
  if (!v || !input) return;
  el.value = '';
  addNames([v]);
};
$('#extraIn').oninput = () => input && drawInput();
// Knapparna tar inte fokus från fältet, så tangentbordet står kvar och man kan skriva nästa rad
$('#addBar').onmousedown = (e) => { if (e.target.closest('button')) e.preventDefault(); };
$('#suggest').onclick = (e) => {
  const b = e.target.closest('[data-add-name]');
  if (!b) return;
  $('#extraIn').value = '';
  addNames([b.dataset.addName]);
};
// Tangentbordet: göm flikarna medan man skriver, och håll fältet ovanför tangentbordet (iPhone krymper inte sidan själv)
$('#extraIn').onfocus = () => document.body.classList.add('typing');
$('#extraIn').onblur = () => document.body.classList.remove('typing');
window.visualViewport?.addEventListener('resize', () => {
  const v = window.visualViewport;
  document.documentElement.style.setProperty('--kb', (v.scale > 1.01 ? 0 : Math.max(0, Math.round(innerHeight - v.height - v.offsetTop))) + 'px');
});

// Prata in: webbläsarens egen taligenkänning. Saknas den visas ingen mikrofon.
const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
let mic = null;
function stopMic() { mic?.abort(); }
$('#addBtn').onclick = () => {
  if ($('#addBtn').type !== 'button') return; // vanligt Lägg till, sköts av formuläret
  if (mic) return mic.stop();
  mic = new Speech();
  mic.lang = 'sv-SE';
  const done = () => { mic = null; $('#addBtn').classList.remove('on'); };
  mic.onresult = (e) => {
    const names = e.results[0][0].transcript.split(/,|\soch\s/i).map((n) => n.trim()).filter(Boolean).map((n) => n[0].toUpperCase() + n.slice(1));
    if (names.length && input) addNames(names);
  };
  mic.onerror = (e) => { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') toast('Tillåt mikrofonen för att prata in'); else if (e.error === 'network') toast('Prata in kräver nät'); };
  mic.onend = done;
  try { mic.start(); $('#addBtn').classList.add('on'); } catch { done(); }
};

// ---------- Bas/tillbehör ----------
// gram per portion (okokt för ris/pasta m.m.) och sorter som ingrediensnamn
const BASES = {
  potatis: { label: 'Potatis', g: 200, kinds: { vanlig: 'potatis' } },
  potatismos: { label: 'Potatismos', g: 200, kinds: { vanlig: 'potatis (till mos)' } },
  ris: { label: 'Ris', g: 75, kinds: { vanligt: 'ris', fullkorn: 'fullkornsris', basmati: 'basmatiris', jasmin: 'jasminris' } },
  pasta: { label: 'Pasta', g: 80, kinds: { vanlig: 'pasta', fullkorn: 'fullkornspasta' } },
  couscous: { label: 'Couscous', g: 70, kinds: { vanlig: 'couscous', fullkorn: 'fullkornscouscous' } },
  bulgur: { label: 'Bulgur', g: 70, kinds: { vanlig: 'bulgur' } },
  nudlar: { label: 'Nudlar', g: 75, kinds: { ägg: 'äggnudlar', ris: 'risnudlar' } },
  bröd: { label: 'Bröd', g: 60, kinds: { vanligt: 'bröd', fullkorn: 'fullkornsbröd' } },
};
function baseIngredient(r, servings) {
  const b = r.base && BASES[r.base.type];
  if (!b) return null;
  const name = b.kinds[r.base.kind] || Object.values(b.kinds)[0];
  return { amount: b.g * servings, unit: 'g', name };
}
const baseName = (r) => { const i = baseIngredient(r, 1); return i ? i.name.replace(' (till mos)', 'smos') : ''; };
// Receptet inklusive bas, för kcal och inköp
const withBase = (r) => { const b = baseIngredient(r, r.servings || 1); return b ? { ...r, ingredients: [...r.ingredients, b] } : r; };

// ---------- Recept ----------
// Uppskattad kcal och protein per portion (null om för få ingredienser känns igen)
function nutriShort(r) {
  const e = estimateKcal(withBase(r));
  return e ? ` · ≈${e.perPortion} kcal · ${e.proteinPerPortion} g protein` : '';
}

function plannedDays(recipeId) {
  return days().map((d, i) => (d.some((m) => m.recipeId === recipeId) ? i : -1)).filter((i) => i >= 0);
}

// Popularitet: högst betyg (snitt, sedan antal) överst, recept utan betyg efter i A–Ö
// Personligt betyg (1–5) sparas i receptet per person: r.ratings = { <användar-id eller 'me'>: n }.
// Synkas med hushållet som resten av receptet. Visas som snitt om flera i hushållet betygsatt.
const raterId = () => sync.currentUserId() || 'me';
function personalRating(r) {
  const v = Object.values(r.ratings || {}).filter((n) => n >= 1 && n <= 5);
  return v.length ? { avg: v.reduce((a, n) => a + n, 0) / v.length, count: v.length } : null;
}
// Popularitet: personligt betyg i första hand, community-snittet som reserv
const sortRating = (r) => personalRating(r) || community.localRating(r);
const fmtAvg = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(1).replace('.', ','));
// Betyg som liten guldbricka efter receptnamnet. Neutral bricka, stjärnan lyser starkare ju högre betyg (--lvl 0–1), 5 = helt guld
const ratingPill = (avg, label) => `<span class="r-pill${avg >= 4.75 ? ' r-top' : ''}" style="--lvl:${Math.max(0, Math.min(1, (avg - 1) / 4)).toFixed(2)}" role="img" aria-label="${label}: ${fmtAvg(avg)} av 5"><b>★</b>${fmtAvg(avg)}</span>`;

// Minst kcal / Mest protein per portion; recept utan uppskattning hamnar sist
const nutriKey = (r, sort) => { const e = estimateKcal(withBase(r)); return !e ? null : sort === 'kcal' ? e.perPortion : -e.proteinPerPortion; };
function nutriSort(list, sort, get = (r) => r) {
  const k = new Map(list.map((r) => [r, nutriKey(get(r), sort)]));
  const name = (r) => get(r).name || r.name || '';
  return list.sort((a, b) => {
    const x = k.get(a), y = k.get(b);
    if (x != null && y != null && x !== y) return x - y;
    if (x != null && y == null) return -1;
    if (y != null && x == null) return 1;
    return name(a).localeCompare(name(b), 'sv');
  });
}

function recipeSort(a, b) {
  if (state.sort === 'pop') {
    const ra = sortRating(a), rb = sortRating(b);
    if (ra && rb && (ra.avg !== rb.avg || ra.count !== rb.count)) return rb.avg - ra.avg || rb.count - ra.count;
    if (ra && !rb) return -1;
    if (rb && !ra) return 1;
  }
  return a.name.localeCompare(b.name, 'sv');
}

const sortSelect = (id, value, opts) => `<label class="hint" style="display:flex;align-items:center;gap:8px;margin:6px 0 8px">Sortera
  <select id="${id}" style="font:inherit;padding:6px 8px;border-radius:8px;border:1px solid currentColor;background:transparent;color:inherit">${opts.map(([k, l]) => `<option value="${k}" ${value === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`;

function renderRecipes(view) {
  const q = state.query.toLowerCase();
  const isImported = (r) => !!r.sourceUrl || !!r.shared;
  const list = state.recipes
    .filter((r) => state.cat === 'alla' || (state.cat === 'hamtade') === isImported(r))
    .filter((r) => (r.kind === 'bak' ? 'bak' : 'mat') === state.kind)
    .filter((r) => state.kind === 'bak' || !state.protein || proteinType(r) === state.protein)
    .filter((r) => !q || r.name.toLowerCase().includes(q) || r.ingredients.some((i) => i.name.toLowerCase().includes(q)))
    .sort(recipeSort);
  if (state.sort === 'kcal' || state.sort === 'protein') nutriSort(list, state.sort);

  const active = [state.kind === 'bak' && ['kind', 'Bakverk'], state.cat !== 'alla' && ['cat', state.cat === 'egna' ? 'Egna recept' : 'Hämtade & delade'],
    state.kind === 'mat' && state.protein && ['protein', PROTEINS[state.protein].label]].filter(Boolean);
  view.innerHTML = `
    <div class="search-row"><input class="search" type="search" placeholder="Sök recept" aria-label="Sök recept eller ingrediens" value="${esc(state.query)}">
      <button type="button" class="top-btn" id="filterBtn" aria-label="Filter och sortering" aria-expanded="${!!state.filters}">${ui('filter')}</button></div>
    ${state.filters ? `<div class="filters">
      <div class="switch"><button data-kind="mat" aria-pressed="${state.kind === 'mat'}">Mat</button><button data-kind="bak" aria-pressed="${state.kind === 'bak'}">Bakverk</button></div>
      ${sortSelect('rsort', state.sort, [['pop', 'Popularitet'], ['az', 'A–Ö'], ['kcal', 'Minst kcal'], ['protein', 'Mest protein']])}
      <div class="chips" style="margin-bottom:12px">${[['alla', 'Alla'], ['egna', 'Egna recept'], ['hamtade', 'Hämtade & delade']]
        .map(([k, l]) => `<button class="chip small ${state.cat === k ? 'on' : ''}" data-cat="${k}">${l}</button>`).join('')}</div>
      ${state.kind === 'bak' ? '' : `<div class="legend">${Object.entries(PROTEINS).map(([k, p]) => `<button class="leg ${state.protein === k ? 'on' : ''}" data-prot="${k}"><i style="background:${p.color}"></i>${p.label}</button>`).join('')}</div>`}
    </div>` : active.length ? `<div class="chips" style="margin-bottom:12px">${active.map(([k, l]) => `<button class="chip small on" data-clear="${k}" aria-label="Ta bort filter ${l}">${l} ×</button>`).join('')}</div>` : ''}
    ${list.length ? list.map((r) => {
      const days = plannedDays(r.id);
      return `<div class="card recipe-item" data-id="${r.id}" style="--tag:${tagOf(r).color};border-left:5px solid var(--tag)">
        <div class="thumb" ${r.image ? `style="background-image:url('${esc(r.image)}')"` : ''}>${r.image ? '' : iconFor(r)}</div>
        <div class="meta">
          <h3><span class="r-name">${esc(r.name)}</span>${(() => { const pr = personalRating(r); if (pr) return ratingPill(pr.avg, 'Ditt betyg'); const rt = community.localRating(r); return rt ? ratingPill(rt.avg, 'Betyg i community') : ''; })()}</h3>
          <p>${r.servings} portioner${nutriShort(r)}</p>
          ${days.length ? `<div class="days-mini">${days.map((d) => `<span>${DAYS_SHORT[d]}</span>`).join('')}</div>` : ''}
        </div>
        <button class="btn small" data-plan="${r.id}">Planera</button>
      </div>`;
    }).join('') : `<div class="empty"><div class="big">📖</div><p>${q ? 'Inga recept matchar sökningen.' : 'Inga recept än. Lägg till ditt första!'}</p></div>`}
  `;
  view.querySelectorAll('[data-cat]').forEach((b) => (b.onclick = () => { state.cat = b.dataset.cat; renderRecipes(view); }));
  $('#filterBtn', view).onclick = () => { state.filters = !state.filters; renderRecipes(view); };
  view.querySelectorAll('[data-clear]').forEach((b) => (b.onclick = () => { Object.assign(state, { kind: { kind: 'mat' }, cat: { cat: 'alla' }, protein: { protein: '' } }[b.dataset.clear]); renderRecipes(view); }));
  if (state.filters) $('#rsort', view).onchange = (e) => { state.sort = e.target.value; localStorage.setItem('matsedel.sort', state.sort); renderRecipes(view); };
  view.querySelectorAll('[data-kind]').forEach((b) => (b.onclick = () => { state.kind = b.dataset.kind; renderRecipes(view); }));
  view.querySelectorAll('[data-prot]').forEach((b) => (b.onclick = () => { state.protein = state.protein === b.dataset.prot ? '' : b.dataset.prot; renderRecipes(view); }));
  const search = $('.search', view);
  search.oninput = () => {
    state.query = search.value;
    const pos = search.selectionStart;
    renderRecipes(view);
    const s = $('.search', view); s.focus(); s.setSelectionRange(pos, pos);
  };
  view.querySelectorAll('.recipe-item').forEach((el) => {
    el.onclick = (e) => {
      if (e.target.closest('[data-plan]')) return openDayPicker(e.target.closest('[data-plan]').dataset.plan);
      openRecipe(el.dataset.id);
    };
  });

  document.querySelectorAll('.fab').forEach((f) => f.remove()); // filtren ritar om listan utan att gå via render()
  const fab = document.createElement('button');
  fab.className = 'fab';
  fab.textContent = '+ Nytt recept';
  fab.onclick = () => openAddChoice();
  document.body.appendChild(fab);
}

function openAddChoice(prefill = '', extra = {}) {
  if (typeof prefill !== 'string') prefill = ''; // skydd: ett klickevent får aldrig bli en länk
  if (!extra || typeof extra !== 'object' || extra instanceof Event) extra = {};
  openSheet(`
    <h2>Lägg till recept</h2>
    <label class="field">Importera från länk
      <input id="impUrl" type="url" inputmode="url" placeholder="https://www.ica.se/recept/..." autocomplete="off">
    </label>
    <button class="btn primary block" id="impBtn">${ICON.link.replace('<svg', '<svg width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"')} Hämta recept</button>
    <div class="error" id="impErr" hidden></div>
    <p class="hint">Fungerar med de flesta receptsajter (ICA, Köket, Arla, Coop m.fl.) och med recept som delats från appen.</p>
    <div class="section-title"><span>eller</span></div>
    <button class="btn block" id="manualBtn">Skriv in manuellt</button>
  `, (sheet) => {
    const urlIn = $('#impUrl', sheet);
    $('#manualBtn', sheet).onclick = () => openEditor();
    if (prefill) setTimeout(() => { urlIn.value = prefill; $('#impBtn', sheet).click(); });
    $('#impBtn', sheet).onclick = async () => {
      const err = $('#impErr', sheet);
      const btn = $('#impBtn', sheet);
      const url = urlIn.value.trim();
      if (!url) return urlIn.focus();
      err.hidden = true;
      btn.disabled = true; btn.textContent = 'Hämtar…';
      try {
        const sharedR = await parseRecipeLink(url);
        if (sharedR) { openEditor({ ...sharedR, id: null }, true); toast('Delat recept. Kontrollera och spara.'); return; }
        const r = await importFromUrl(url, state.settings.proxy);
        openEditor({ ...r, ...extra, id: null, imported: true, importedFrom: r.sourceUrl || '' }, true);
        toast('Receptet hämtades. Kontrollera och spara.');
      } catch (e) {
        err.innerHTML = `${esc(e.message)}. <a href="#" id="pasteHtml">Klistra in sidans källkod istället</a>`;
        err.hidden = false;
        $('#pasteHtml', sheet).onclick = (ev) => { ev.preventDefault(); openPasteHtml(url); };
        btn.disabled = false; btn.textContent = 'Försök igen';
      }
    };
  });
}

function openPasteHtml(url) {
  openSheet(`
    <h2>Klistra in källkod</h2>
    <p class="hint">Om hämtningen misslyckas: öppna receptsidan i en dator-webbläsare, välj "Visa källkod", markera allt och klistra in här.</p>
    <label class="field">Sidans HTML<textarea id="html"></textarea></label>
    <div class="error" id="err" hidden></div>
    <div class="actions"><button class="btn" id="cancel">Avbryt</button><button class="btn primary" id="go">Läs in</button></div>
  `, (sheet) => {
    $('#cancel', sheet).onclick = closeSheet;
    $('#go', sheet).onclick = () => {
      try {
        const r = parseRecipeFromHtml($('#html', sheet).value, url);
        openEditor({ ...r, id: null, imported: true, importedFrom: r.sourceUrl || '' }, true);
      } catch (e) {
        $('#err', sheet).textContent = e.message; $('#err', sheet).hidden = false;
      }
    };
  });
}

// Ingrediensrad i receptvyn; rubriker ("Till servering") visas som underrubrik
const ingLi = (i) => { const h = ingredientHeading(i); return h ? `<li style="list-style:none;margin:10px 0 2px -18px;font-weight:600;color:var(--muted);font-size:13px">${esc(h.title)}</li>` : `<li>${esc(formatIngredient(i))}</li>`; };

function openRecipe(id) {
  const r = recipeById(id);
  if (!r) return;
  const days = plannedDays(id);
  openSheet(`
    ${r.image ? `<div class="hero" style="background-image:url('${esc(r.image)}')"></div>` : ''}
    <div class="sheet-head"><h2>${esc(r.name)}</h2></div>
    <p class="hint" style="margin:-6px 0 8px"><i class="dot" style="background:${tagOf(r).color}"></i> ${tagOf(r).label}</p>
    <p class="hint">${r.servings} portioner${days.length ? ' · Planerad: ' + days.map((d) => DAYS[d]).join(', ') : ''}</p>
    ${r.base ? `<p class="hint" style="margin-top:-6px">Serveras med <b>${esc(baseName(r))}</b> (${BASES[r.base.type].g} g per portion)</p>` : ''}
    ${(() => { const e = estimateKcal(withBase(r)); return e ? `<div class="nutri"><div><b>≈${e.perPortion}</b> kcal/portion</div><div><b>${e.proteinPerPortion} g</b> protein/portion</div></div><p class="hint">Hela receptet: ≈${e.total} kcal och ${e.proteinTotal} g protein. Ungefärlig uppskattning.${e.missing.length ? ` Saknar värden för (räknas inte med): ${esc(e.missing.join(', '))}.` : ''}</p>` : ''; })()}
    <div class="my-rating" style="display:flex;align-items:center;gap:6px;margin:0 0 10px">
      <span class="hint" style="margin:0">Mitt betyg</span>
      <span id="myStars" style="font-size:26px;line-height:1">${[1, 2, 3, 4, 5].map((n) => `<button type="button" data-my="${n}" aria-label="${n} stjärnor" style="background:none;border:0;padding:0 2px;font:inherit;color:var(--orange);cursor:pointer">${(r.ratings?.[raterId()] || 0) >= n ? '★' : '☆'}</button>`).join('')}</span>
      ${(() => { const pr = personalRating(r); return pr && pr.count > 1 ? `<span class="hint" style="margin:0">Hushållet: ★ ${fmtAvg(pr.avg)} (${pr.count})</span>` : ''; })()}
    </div>
    <button class="btn primary block" id="plan">Välj dagar</button>
    <div class="section-title"><span>Ingredienser</span></div>
    <ul class="detail-list">${r.ingredients.map(ingLi).join('')}</ul>
    ${r.instructions ? `<div class="section-title"><span>Gör så här</span></div><div class="card instructions">${esc(r.instructions)}</div>` : ''}
    ${r.imageCredit ? `<p class="source">Bild: <a href="${esc(r.imageCredit.url)}" target="_blank" rel="noopener">${esc(r.imageCredit.text)}</a></p>` : ''}
    ${r.notes ? `<div class="section-title"><span>Mina anteckningar</span></div><div class="card instructions">${esc(r.notes)}</div>` : ''}
    ${r.sourceUrl ? `<p class="source">Källa: <a href="${esc(r.sourceUrl)}" target="_blank" rel="noopener">${esc(r.sourceUrl)}</a></p>` : ''}
    <div class="actions"><button class="btn danger" id="del">Ta bort</button><button class="btn" id="share">Dela</button><button class="btn" id="edit">Redigera</button></div>
    ${!sync.syncConfigured ? '' : community.mine.has(r.id) ? '<button class="btn block" id="pub" style="margin-top:8px">✓ Publikt i community · ta tillbaka</button>'
      : canPublish(r) ? '<button class="btn block" id="pub" style="margin-top:8px">Publicera i community</button>'
      : '<p class="hint" style="margin-top:10px">Recept som någon annan delat med dig kan inte publiceras i community, eftersom de tillhör personen de kom från. Du kan fortfarande spara dem och dela dem i hushållet.</p>'}
    ${!sync.syncConfigured || !sync.syncState().loggedIn ? '' : community.mine.has(r.id) ? (() => {
      const rt = community.localRating(r);
      return `<div class="section-title"><span>Betyg i community</span></div><p class="hint">${rt ? `<b>★ ${rt.avg.toFixed(1).replace('.', ',')}</b> av 5 (${rt.count} ${rt.count === 1 ? 'röst' : 'röster'})` : 'Inga betyg än.'} Community-betyget kommer från andra användare. Ditt eget betyg sätter du under Mitt betyg ovan.</p>`;
    })() : r.communityId ? ratingBlock({ id: r.communityId, isMine: false }) : ''}
  `, (sheet) => {
    $('#plan', sheet).onclick = () => openDayPicker(id);
    $('#edit', sheet).onclick = () => openEditor(r);
    const pub = $('#pub', sheet);
    if (pub) pub.onclick = () => togglePublish(r);
    sheet.querySelectorAll('[data-my]').forEach((b) => (b.onclick = async () => {
      const n = +b.dataset.my, who = raterId();
      const ratings = { ...(r.ratings || {}) };
      if (ratings[who] === n) delete ratings[who]; else ratings[who] = n; // samma stjärna igen tar bort betyget
      state.recipes = state.recipes.map((x) => (x.id === r.id ? { ...x, ratings, updatedAt: Date.now() } : x));
      await save('recipes'); render(); openRecipe(r.id);
    }));
    if (r.communityId && !community.mine.has(r.id) && $('#rateBox', sheet)) bindRating(sheet, { id: r.communityId, isMine: false }, () => openRecipe(id));
    $('#share', sheet).onclick = async () => {
      const link = await recipeLink(r);
      const text = `Recept: ${r.name}\nLägg in i appen Vardag: Nytt recept → klistra in länken.\n${link}`;
      if (navigator.share) { try { await navigator.share({ title: r.name, text }); return; } catch (e) { if (e.name === 'AbortError') return; } }
      try { await navigator.clipboard.writeText(link); toast('Länken kopierades'); }
      catch { openSheet(`<h2>Dela recept</h2><label class="field">Länk<textarea readonly>${esc(link)}</textarea></label>`, (sh) => $('textarea', sh).select()); }
    };
    $('#del', sheet).onclick = async () => {
      if (!(await confirmSheet(`Ta bort "${r.name}"?`, 'Ta bort'))) return openRecipe(id);
      if (community.mine.has(id)) community.unpublish(id).catch(() => {});
      state.recipes = state.recipes.filter((x) => x.id !== id);
      for (const k of Object.keys(state.plan.weeks)) state.plan.weeks[k] = state.plan.weeks[k].map((d) => d.filter((m) => m.recipeId !== id));
      await save('recipes'); await save('plan');
      closeSheet(); render(); toast('Receptet togs bort');
    };
  });
}

const UNIT_CHOICES = ['st', 'g', 'kg', 'dl', 'l', 'ml', 'msk', 'tsk', 'krm', 'förp', 'burk', 'klyfta', 'knippe', 'kruka', 'nypa'];

// Föreslå enhet utifrån ingrediensens namn (enkla nyckelord, första träff vinner)
const UNIT_HINTS = [
  [/mjölk|grädde|filmjölk|yoghurt|vatten|buljong|fond|vin|juice|mjöl|socker|ris|havregryn|ströbröd|crème|creme|kokosmjölk|passerade/, 'dl'],
  [/olja|soja|vinäger|ättika|sirap|honung|senap|ketchup|tomatpuré|majonnäs/, 'msk'],
  [/salt|peppar|paprikapulver|kanel|spiskummin|curry|oregano|timjan|basilika|chili|bakpulver|vanilj|ingefära|krydd|kardemumma|muskot/, 'tsk'],
  [/färs|kyckling|fläsk|biff|kött|lax|torsk|fisk|räkor|bacon|korv|skinka|ost|smör|potatis|pasta|spagetti|makaron|nudlar|bönor|linser|morötter|spenat/, 'g'],
  [/krossade tomater|kokosmjölk|majs|kikärtor/, 'förp'],
  [/vitlök/, 'klyfta'],
  [/dill|persilja|gräslök|koriander/, 'knippe'],
];
function suggestUnit(name) {
  const n = name.toLowerCase();
  for (const [re, unit] of UNIT_HINTS) if (re.test(n)) return unit;
  return 'st';
}

function ingRowHtml(i = { amount: null, unit: '', name: '' }) {
  const unit = i.unit || 'st';
  const opts = UNIT_CHOICES.includes(unit) ? UNIT_CHOICES : [unit, ...UNIT_CHOICES];
  return `<div class="ing-row">
    <input inputmode="decimal" placeholder="Mängd" value="${i.amount != null ? esc(formatAmount(i.amount)) : ''}" data-f="amount">
    <select data-f="unit" aria-label="Enhet"${i.name ? ' data-touched="1"' : ''}>${opts.map((u) => `<option${u === unit ? ' selected' : ''}>${esc(u)}</option>`).join('')}</select>
    <input placeholder="Ingrediens" value="${esc(i.name)}" data-f="name">
    <button type="button" aria-label="Ta bort rad">×</button>
  </div>`;
}

function openEditor(recipe, isImport = false) {
  const r = recipe || { id: null, name: '', servings: 4, ingredients: [], instructions: '', sourceUrl: '', image: '' };
  const rows = r.ingredients.length ? r.ingredients : [undefined, undefined, undefined, undefined, undefined];
  const base = { type: r.base?.type || '', kind: r.base?.kind || '' };
  let kind = r.kind || (r.id ? 'mat' : isImport ? guessKind(r) : state.kind);
  openSheet(`
    <div class="sheet-head sticky-head"><h2>${r.id ? 'Redigera recept' : isImport ? 'Importerat recept' : 'Nytt recept'}</h2><button class="btn primary small" id="saveTop">Spara</button></div>
    <label class="field">Namn<input id="name" value="${esc(r.name)}" placeholder="T.ex. Lasagne"></label>
    <div class="seg kind-seg" id="kindSeg"></div>
    <label class="field">Portioner<input id="servings" type="number" inputmode="numeric" min="1" value="${r.servings}"></label>
    <div class="field" style="font-size:14px;font-weight:600;color:var(--muted)">Ingredienser</div>
    <div id="ings">${rows.map(ingRowHtml).join('')}</div>
    <div class="row"><button class="btn small" id="addIng">+ Rad</button><button class="btn small" id="pasteIng">Klistra in lista</button></div>
    <div id="pasteBox" hidden>
      <label class="field">Klistra in ingredienser, en per rad<textarea id="pasteText" placeholder="2 dl mjölk&#10;1 gul lök&#10;500 g köttfärs"></textarea></label>
      <button class="btn small primary" id="pasteOk">Lägg till raderna</button>
    </div>
    <p class="hint">Tips: med "Klistra in lista" kan du klistra in flera rader som "2 dl mjölk".</p>
    <div class="field" style="font-size:14px;font-weight:600;color:var(--muted)">Serveras med (valfritt)</div>
    <div class="chips" id="baseType"></div>
    <div class="chips" id="baseKind" style="margin-top:6px"></div>
    <div class="field" style="font-size:14px;font-weight:600;color:var(--muted);margin-top:12px">Protein (färg)</div>
    <div class="chips" id="protChips"></div>
    <div style="height:12px"></div>
    <div class="row" style="justify-content:flex-end;margin-bottom:-4px"><button type="button" class="chip small" id="tidy">✨ Förfina text</button><button type="button" class="chip small" id="untidy" hidden>Ångra</button></div>
    <label class="field">Gör så här<textarea id="instructions" placeholder="Steg för steg…">${esc(r.instructions)}</textarea></label>
    <div class="field" style="font-size:14px;font-weight:600;color:var(--muted)">Bild</div>
    <div class="img-row"><div class="thumb" id="imgPrev"></div>
      <div class="chips"><label class="chip small" style="display:inline-flex;align-items:center">Egen bild<input type="file" accept="image/*" id="imgFile" hidden></label>
      <button type="button" class="chip small" id="imgDel">Ta bort</button></div></div>
    <div style="height:12px"></div>
    ${community.isImported(r) ? `<label class="field">Egen kommentar (visas i community)<textarea id="notes" maxlength="500" style="min-height:70px" placeholder="Varför du gillar receptet, egna tips…">${esc(r.notes || '')}</textarea></label>
    <p class="hint" style="margin-top:-6px">Hämtade recept delas i community bara som en länk till originalet, med namnet och din kommentar.</p>` : ''}
    <label class="field">Länk (valfritt)<input id="sourceUrl" type="url" value="${esc(r.sourceUrl)}"></label>
    <div class="error" id="err" hidden></div>
    <div class="actions"><button class="btn" id="cancel">Avbryt</button><button class="btn primary" id="save">Spara</button></div>
  `, (sheet) => {
    const ings = $('#ings', sheet);
    // Bas: snabbval som knappar, sort visas bara när det finns flera
    const drawBase = () => {
      $('#baseType', sheet).innerHTML = [['', 'Ingen'], ...Object.entries(BASES).map(([k, b]) => [k, b.label])]
        .map(([k, l]) => `<button type="button" class="chip ${base.type === k ? 'on' : ''}" data-bt="${k}">${l}</button>`).join('');
      const kinds = base.type ? Object.keys(BASES[base.type].kinds) : [];
      $('#baseKind', sheet).innerHTML = kinds.length > 1 ? kinds.map((k) => `<button type="button" class="chip small ${base.kind === k ? 'on' : ''}" data-bk="${k}">${k[0].toUpperCase() + k.slice(1)}</button>`).join('') : '';
      sheet.querySelectorAll('[data-bt]').forEach((b) => (b.onclick = () => {
        base.type = b.dataset.bt; base.kind = base.type ? Object.keys(BASES[base.type].kinds)[0] : ''; drawBase();
      }));
      sheet.querySelectorAll('[data-bk]').forEach((b) => (b.onclick = () => { base.kind = b.dataset.bk; drawBase(); }));
    };
    drawBase();
    // Proteintyp: automatiskt utifrån ingredienserna, eller valt
    let prot = r.protein || '';
    const currentIngs = () => [...ings.querySelectorAll('.ing-row')].map((row) => ({ amount: parseFloat(row.querySelector('[data-f=amount]').value.replace(',', '.')) || null, unit: row.querySelector('[data-f=unit]').value, name: row.querySelector('[data-f=name]').value }));
    const drawProt = () => {
      const auto = PROTEINS[proteinType({ ingredients: currentIngs() })].label;
      $('#protChips', sheet).innerHTML = `<button type="button" class="chip small ${!prot ? 'on' : ''}" data-p="">Auto (${auto})</button>` +
        Object.entries(PROTEINS).map(([k, p]) => `<button type="button" class="chip small ${prot === k ? 'on' : ''}" data-p="${k}"><i class="dot" style="background:${p.color}"></i> ${p.label}</button>`).join('');
      sheet.querySelectorAll('[data-p]').forEach((b) => (b.onclick = () => { prot = b.dataset.p; drawProt(); }));
    };
    drawProt();
    ings.addEventListener('change', drawProt);
    const drawKind = () => {
      $('#kindSeg', sheet).innerHTML = `<button type="button" class="${kind === 'mat' ? 'on' : ''}" data-k="mat">Mat</button><button type="button" class="${kind === 'bak' ? 'on' : ''}" data-k="bak">Bakverk</button>`;
      sheet.querySelectorAll('[data-k]').forEach((b) => (b.onclick = () => { kind = b.dataset.k; drawKind(); }));
      $('#protChips', sheet).parentElement && ($('#protChips', sheet).hidden = kind === 'bak');
      $('#protChips', sheet).previousElementSibling.hidden = kind === 'bak';
    };
    drawKind();
    // Bild: förhandsvisning, sök, egen bild, ta bort
    const img = { image: r.image || '', imageCredit: r.imageCredit || null, imageTried: !!r.imageTried };
    const drawImg = () => {
      const p = $('#imgPrev', sheet);
      p.style.backgroundImage = img.image ? `url('${img.image}')` : '';
      p.textContent = img.image ? '' : iconFor({ name: $('#name', sheet).value, ingredients: [] });
    };
    drawImg();
    $('#imgFile', sheet).onchange = async (e) => {
      const f = e.target.files[0]; if (!f) return;
      try { img.image = await shrink(f); img.imageCredit = null; img.imageTried = true; drawImg(); } catch (err) { toast(err.message); }
    };
    $('#imgDel', sheet).onclick = () => { img.image = ''; img.imageCredit = null; img.imageTried = true; drawImg(); };
    const bindRemove = () => ings.querySelectorAll('.ing-row').forEach((row) => {
      row.querySelector('button').onclick = () => row.remove();
      const sel = row.querySelector('[data-f=unit]');
      sel.onchange = () => (sel.dataset.touched = '1');
      // föreslå enhet medan man skriver, tills man själv valt enhet
      row.querySelector('[data-f=name]').oninput = (e) => { if (!sel.dataset.touched) sel.value = suggestUnit(e.target.value); };
    });
    bindRemove();
    $('#addIng', sheet).onclick = () => {
      ings.insertAdjacentHTML('beforeend', ingRowHtml()); bindRemove();
      ings.lastElementChild.querySelector('[data-f=amount]').focus();
    };
    $('#pasteIng', sheet).onclick = () => {
      $('#pasteBox', sheet).hidden = false;
      $('#pasteText', sheet).focus();
    };
    $('#pasteOk', sheet).onclick = () => {
      const text = $('#pasteText', sheet).value;
      $('#pasteBox', sheet).hidden = true;
      $('#pasteText', sheet).value = '';
      if (!text.trim()) return;
      // ta bort tomma rader innan nya läggs till
      ings.querySelectorAll('.ing-row').forEach((row) => { if (!row.querySelector('[data-f=name]').value.trim()) row.remove(); });
      text.split(/\n+/).map(parseIngredientLine).filter(Boolean).forEach((i) => ings.insertAdjacentHTML('beforeend', ingRowHtml(i)));
      bindRemove();
    };
    $('#cancel', sheet).onclick = closeSheet;
    $('#saveTop', sheet).onclick = () => $('#save', sheet).click();
    // Förfina: snyggar till ingredienser och instruktioner i formuläret, kan ångras
    let before = null;
    $('#tidy', sheet).onclick = () => {
      const names = [...ings.querySelectorAll('[data-f=name]')];
      before = { text: $('#instructions', sheet).value, names: names.map((i) => i.value) };
      names.forEach((i) => (i.value = tidyIngredientName(i.value)));
      $('#instructions', sheet).value = tidyInstructions($('#instructions', sheet).value);
      $('#untidy', sheet).hidden = false;
    };
    $('#untidy', sheet).onclick = () => {
      if (!before) return;
      $('#instructions', sheet).value = before.text;
      [...ings.querySelectorAll('[data-f=name]')].forEach((i, k) => { if (k < before.names.length) i.value = before.names[k]; });
      $('#untidy', sheet).hidden = true; before = null;
    };
    $('#save', sheet).onclick = async () => {
      const name = $('#name', sheet).value.trim();
      if (!name) { const e = $('#err', sheet); e.textContent = 'Receptet behöver ett namn.'; e.hidden = false; toast('Receptet behöver ett namn'); $('#name', sheet).focus(); return; }
      const ingredients = [...ings.querySelectorAll('.ing-row')].map((row) => {
        const amountRaw = row.querySelector('[data-f=amount]').value.trim();
        const parsed = amountRaw ? parseIngredientLine(amountRaw + ' x') : null;
        return {
          amount: parsed ? parsed.amount : null,
          unit: row.querySelector('[data-f=unit]').value.trim(),
          name: tidyIngredientName(row.querySelector('[data-f=name]').value),
        };
      }).filter((i) => i.name);
      const data = {
        ...r,
        name,
        servings: Math.max(1, parseInt($('#servings', sheet).value, 10) || 4),
        ingredients,
        instructions: $('#instructions', sheet).value.trim(),
        base: base.type ? { ...base } : null,
        protein: prot,
        kind,
        sourceUrl: $('#sourceUrl', sheet).value.trim(),
        ...img,
      };
      if ($('#notes', sheet)) data.notes = $('#notes', sheet).value.trim();
      // Importerad-flaggan följer receptet även om länken tas bort
      if (r.imported || r.importedFrom || r.sourceUrl || data.sourceUrl) {
        data.imported = true;
        const first = [r.sourceUrl, data.sourceUrl].find((u) => /^https?:\/\//i.test(u || ''));
        if (!data.importedFrom && first) data.importedFrom = first;
      }
      data.updatedAt = Date.now();
      if (r.id) {
        state.recipes = state.recipes.map((x) => (x.id === r.id ? data : x));
      } else {
        data.id = uid(); data.createdAt = Date.now();
        state.recipes.push(data);
      }
      await save('recipes');
      if (community.mine.has(data.id)) community.publish(data, proteinType(data)).catch(() => {});
      else if (!r.id && canPublish(data) && !recipeProblem(data) && community.getProfile()?.default_public) community.publish(data, proteinType(data)).then(() => toast('Publicerat i community')).catch(() => {});
      state.kind = kind;
      closeSheet(); render(); toast('Receptet sparades');
    };
  });
}

function openDayPicker(recipeId) {
  const r = recipeById(recipeId);
  const on = new Set(plannedDays(recipeId));
  // andra rätter som redan ligger på dagarna i veckan
  const others = days().map((d) => d.filter((m) => m.recipeId !== recipeId).map((m) => recipeById(m.recipeId)?.name).filter(Boolean));
  openSheet(`
    <h2>Vilka dagar?</h2>
    <p class="hint">${esc(r.name)} · tryck på dagarna du vill laga den</p>
    <div class="day-chips">${DAYS_SHORT.map((d, i) => `<button class="day-chip ${on.has(i) ? 'on' : ''}" data-d="${i}">${d}${others[i].length ? `<i aria-label="har redan en rätt" style="display:block;width:5px;height:5px;border-radius:50%;background:var(--orange);margin:3px auto -8px"></i>` : ''}</button>`).join('')}</div>
    ${others.some((o) => o.length) ? `<p class="hint" style="margin-top:10px"><i style="display:inline-block;width:5px;height:5px;border-radius:50%;background:var(--orange);vertical-align:middle;margin-right:6px"></i>Redan planerat: ${others.map((o, i) => (o.length ? `<b>${DAYS_SHORT[i]}</b> ${esc(o.join(', '))}` : '')).filter(Boolean).join(' · ')}</p>` : ''}
    <div class="actions"><button class="btn primary" id="done">Klar</button></div>
  `, (sheet) => {
    sheet.querySelectorAll('.day-chip').forEach((b) => {
      b.onclick = async () => {
        const d = +b.dataset.d;
        if (on.has(d)) {
          on.delete(d);
          days()[d] = days()[d].filter((m) => m.recipeId !== recipeId);
        } else {
          on.add(d);
          days()[d].push({ id: uid(), recipeId, servings: r.servings });
        }
        b.classList.toggle('on', on.has(d));
        await save('plan');
        updateBadge();
      };
    });
    $('#done', sheet).onclick = () => { closeSheet(); render(); };
  });
}

// ---------- Vecka ----------
function mondayOf(offset = 0) {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + offset * 7);
  return d;
}
function isoWeek(monday) {
  const thu = new Date(monday); thu.setDate(monday.getDate() + 3);
  const jan4 = new Date(thu.getFullYear(), 0, 4, 12);
  const week = 1 + Math.round(((thu - jan4) / 864e5 - 3 + ((jan4.getDay() + 6) % 7)) / 7);
  return { year: thu.getFullYear(), week };
}
function weekKey(offset = 0) {
  const { year, week } = isoWeek(mondayOf(offset));
  return `${year}-W${String(week).padStart(2, '0')}`;
}
// Dagarna för veckan som visas (eller en annan vecka)
function days(offset = state.weekOffset) {
  const k = weekKey(offset);
  return (state.plan.weeks[k] ||= [[], [], [], [], [], [], []]);
}
function weekDates(offset = state.weekOffset) {
  const monday = mondayOf(offset);
  return DAYS.map((_, i) => { const d = new Date(monday); d.setDate(monday.getDate() + i); return d; });
}
const weekLabel = (offset) => offset === 0 ? 'Denna vecka' : offset === 1 ? 'Nästa vecka' : offset === -1 ? 'Förra veckan' : `Vecka ${isoWeek(mondayOf(offset)).week}`;

// Veckoväljare, delas av Vecka och Inköp
function weekNavHtml() {
  const dates = weekDates();
  const wk = isoWeek(mondayOf(state.weekOffset)).week;
  const range = `${dates[0].getDate()}/${dates[0].getMonth() + 1} – ${dates[6].getDate()}/${dates[6].getMonth() + 1}`;
  return `
    <div class="week-nav">
      <button class="icon-btn" id="prevW" aria-label="Föregående vecka">‹</button>
      <div class="week-title"><b>${weekLabel(state.weekOffset)}</b><small>v.${wk} · ${range}</small></div>
      <button class="icon-btn" id="nextW" aria-label="Nästa vecka">›</button>
    </div>
    ${state.weekOffset !== 0 ? '<button class="btn small block" id="thisW" style="margin-bottom:10px">Tillbaka till denna vecka</button>' : ''}`;
}
function bindWeekNav(view, after = () => {}) {
  $('#prevW', view).onclick = () => { state.weekOffset--; render(); after(); };
  $('#nextW', view).onclick = () => { state.weekOffset++; render(); after(); };
  const back = $('#thisW', view); if (back) back.onclick = () => { state.weekOffset = 0; render(); after(); };
}

function renderWeek(view) {
  const dates = weekDates();
  const todayIdx = state.weekOffset === 0 ? (new Date().getDay() + 6) % 7 : -1;
  const count = days().reduce((n, d) => n + d.length, 0);
  view.innerHTML = `
    ${weekNavHtml()}
  ` + `<div class="week-days">${DAYS.map((day, i) => {
    const meals = days()[i].filter((m) => recipeById(m.recipeId));
    return `<div class="day ${i === todayIdx ? 'today' : ''}" data-dayidx="${i}">
      <div class="day-head" aria-label="${day} ${dates[i].getDate()}/${dates[i].getMonth() + 1}">${DAYS_SHORT[i]}<b>${dates[i].getDate()}</b></div>
      <div class="day-meals">${meals.map((m) => {
        const r = recipeById(m.recipeId), e = estimateKcal(withBase(r));
        const info = [`${m.servings} ${m.servings === 1 ? 'portion' : 'portioner'}`, r.base ? 'med ' + baseName(r) : '', e ? `≈${e.perPortion} kcal` : ''].filter(Boolean).join(', ');
        return `<div class="meal" data-drag="${m.id}" data-from="${i}">
          <span class="thumb" style="--tag:${tagOf(r).color}${r.image ? `;background-image:url('${esc(r.image)}')` : ''}">${r.image ? '' : iconFor(r)}</span>
          <span class="name" data-open="${r.id}">${esc(r.name)}<small>${esc(info)}</small></span>
          <button class="top-btn" data-meal="${m.id}" data-day="${i}" aria-label="Ändra ${esc(r.name)}">${ui('more')}</button>
        </div>`;
      }).join('') || `<button type="button" class="day-empty" data-add="${i}" aria-label="Lägg till mat på ${day.toLowerCase()}">Inget planerat${ui('plus')}</button>`}</div>
    </div>`;
  }).join('')}</div>` + (count ? '<button class="btn block danger plain" id="clearWeek">Töm veckan</button>' : '');

  bindWeekNav(view);
  bindMealDrag(view);
  view.querySelectorAll('[data-meal]').forEach((b) => (b.onclick = () => openMeal(+b.dataset.day, b.dataset.meal)));
  view.querySelectorAll('[data-add]').forEach((b) => (b.onclick = () => openRecipePicker(+b.dataset.add)));
  view.querySelectorAll('[data-open]').forEach((b) => (b.onclick = () => openRecipe(b.dataset.open)));
  const clear = $('#clearWeek', view);
  if (clear) clear.onclick = async () => {
    if (!(await confirmSheet('Töm hela veckans matsedel och inköpslistan?', 'Töm'))) return;
    state.plan.weeks[weekKey(state.weekOffset)] = [[], [], [], [], [], [], []];
    const wk = weekKey(state.weekOffset);
    state.shop.status = Object.fromEntries(Object.entries(state.shop.status).filter(([k]) => !k.startsWith(wk + '|')));
    state.shop.extras = state.shop.extras.filter((e) => extraWeek(e) !== wk);
    state.shop.swaps = state.shop.swaps.filter((e) => e.week !== wk);
    await save('plan'); await save('shop'); render();
  };
}

// Portioner och övriga val för en planerad rätt
function openMeal(day, id) {
  const m = days()[day].find((x) => x.id === id), r = m && recipeById(m.recipeId);
  if (!r) return;
  openSheet(`<h2>${esc(r.name)}</h2>
    <div class="opt"><b>Portioner</b><span class="portions"><button class="stepper" data-step="-1" aria-label="Färre portioner">−</button><b id="servings">${m.servings}</b><button class="stepper" data-step="1" aria-label="Fler portioner">+</button></span></div>
    <div class="menu"><button type="button" id="open">Visa receptet</button><button type="button" id="more">Lägg till en rätt till på ${DAYS[day].toLowerCase()}</button>
      <button type="button" id="copy">Kopiera dagen till en annan dag</button><button type="button" class="danger" id="remove">Ta bort från ${DAYS[day].toLowerCase()}</button></div>
    <p class="hint">Håll inne på rätten i veckan för att dra den till en annan dag.</p>`, (sheet) => {
    // slå upp rätten på nytt varje gång: synken kan ha bytt ut veckan medan rutan är öppen
    const change = async (fn) => { fn(); await save('plan'); render(); };
    sheet.querySelectorAll('[data-step]').forEach((b) => (b.onclick = () => change(() => {
      const x = days()[day].find((y) => y.id === id);
      if (!x) return closeSheet();
      x.servings = Math.max(1, x.servings + +b.dataset.step); $('#servings', sheet).textContent = x.servings;
    })));
    $('#open', sheet).onclick = () => openRecipe(r.id);
    $('#more', sheet).onclick = () => openRecipePicker(day);
    $('#copy', sheet).onclick = () => openCopyDay(day);
    $('#remove', sheet).onclick = async () => { await change(() => { days()[day] = days()[day].filter((x) => x.id !== id); }); closeSheet(); };
  });
}

// Håll inne på en rätt och dra den till en annan dag. Kort tryck och vanlig scrollning fungerar som vanligt.
function bindMealDrag(view) {
  let drag = null, timer = null, start = null, swallowClick = false;
  const HOLD_MS = 350, SLOP = 8;
  const dayAt = (x, y) => document.elementFromPoint(x, y)?.closest('[data-dayidx]');
  const mark = (el) => view.querySelectorAll('[data-dayidx]').forEach((d) => {
    const on = d === el && +d.dataset.dayidx !== drag.from;
    d.style.outline = on ? '2px dashed var(--green)' : '';
    d.style.outlineOffset = on ? '4px' : '';
    d.style.borderRadius = on ? '12px' : '';
  });
  const stopTouchScroll = (e) => { if (drag) e.preventDefault(); };
  const cancel = () => { clearTimeout(timer); timer = null; start = null; };
  const finish = async (e) => {
    cancel();
    if (!drag) return;
    const { el, ghost, from, id } = drag;
    const target = dayAt(e.clientX, e.clientY);
    ghost.remove(); el.style.opacity = '';
    view.querySelectorAll('[data-dayidx]').forEach((d) => { d.style.outline = ''; });
    document.removeEventListener('touchmove', stopTouchScroll);
    drag = null; swallowClick = true; setTimeout(() => (swallowClick = false), 300);
    const to = target ? +target.dataset.dayidx : from;
    if (to === from) return;
    const m = days()[from].find((x) => x.id === id);
    if (!m) return;
    days()[from] = days()[from].filter((x) => x.id !== id);
    days()[to].push(m);
    await save('plan'); render();
    toast(`Flyttad till ${DAYS[to].toLowerCase()}`);
  };
  view.querySelectorAll('[data-drag]').forEach((el) => {
    el.addEventListener('pointerdown', (e) => {
      if (e.button > 0 || e.target.closest('button')) return;
      start = { x: e.clientX, y: e.clientY };
      timer = setTimeout(() => {
        const r = el.getBoundingClientRect();
        const ghost = el.cloneNode(true);
        Object.assign(ghost.style, { position: 'fixed', left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', zIndex: 1000, pointerEvents: 'none',
          background: 'var(--card)', boxShadow: 'var(--shadow, 0 8px 24px rgba(0,0,0,.25))', borderRadius: '12px', transform: 'scale(1.03)', opacity: '.95' });
        document.body.appendChild(ghost);
        el.style.opacity = '.3';
        drag = { el, ghost, from: +el.dataset.from, id: el.dataset.drag, dx: start.x - r.left, dy: start.y - r.top };
        document.addEventListener('touchmove', stopTouchScroll, { passive: false });
        navigator.vibrate?.(15);
        try { el.setPointerCapture(e.pointerId); } catch { /* ok */ }
      }, HOLD_MS);
    });
    el.addEventListener('pointermove', (e) => {
      if (!drag) {
        if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > SLOP) cancel(); // det är en scrollning
        return;
      }
      e.preventDefault();
      drag.ghost.style.left = e.clientX - drag.dx + 'px';
      drag.ghost.style.top = e.clientY - drag.dy + 'px';
      mark(dayAt(e.clientX, e.clientY));
      if (e.clientY < 70) window.scrollBy(0, -12); else if (e.clientY > innerHeight - 110) window.scrollBy(0, 12);
    });
    el.addEventListener('pointerup', finish);
    el.addEventListener('pointercancel', (e) => (drag ? finish(e) : cancel()));
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('click', (e) => { if (swallowClick) { e.stopPropagation(); e.preventDefault(); } }, true);
  });
}

// Kopiera en dags recept till en annan dag (i valfri vecka)
function openCopyDay(day) {
  const from = state.weekOffset;
  let target = from < 0 ? 0 : from + 1; // föreslå veckan efter (eller den här veckan om man står på förra)
  const names = days(from)[day].map((m) => recipeById(m.recipeId)?.name).filter(Boolean);
  const draw = (sheet) => {
    // veckonummer först, med en liten text om var veckan ligger i förhållande till i dag
    const rel = (o) => (o === 0 ? 'nu' : o === 1 ? 'nästa' : o === -1 ? 'förra' : '');
    const opts = [from - 1, from, from + 1, from + 2, from + 3].filter((o) => o >= -1).slice(0, 4);
    $('#tw', sheet).innerHTML = opts.map((o) => `<button class="day-chip ${o === target ? 'on' : ''}" data-w="${o}" style="line-height:1.15">v.${isoWeek(mondayOf(o)).week}${o === from ? '<small style="display:block;font-size:11px;font-weight:500;opacity:.75">samma</small>' : rel(o) ? `<small style="display:block;font-size:11px;font-weight:500;opacity:.75">${rel(o)}</small>` : ''}</button>`).join('');
    $('#toLabel', sheet).textContent = `Till v.${isoWeek(mondayOf(target)).week}, dag`;
    sheet.querySelectorAll('[data-w]').forEach((b) => (b.onclick = () => { target = +b.dataset.w; draw(sheet); }));
    // prick på dagar i målveckan som redan har mat
    const planned = days(target).map((d) => d.length > 0);
    $('#td', sheet).innerHTML = DAYS_SHORT.map((d, i) => `<button class="day-chip" data-d="${i}">${d}${planned[i] ? '<i aria-label="har redan mat" style="display:block;width:5px;height:5px;border-radius:50%;background:var(--orange);margin:3px auto -8px"></i>' : ''}</button>`).join('');
    sheet.querySelectorAll('[data-d]').forEach((b) => (b.onclick = async () => {
      const to = +b.dataset.d;
      days(target)[to].push(...days(from)[day].map((m) => ({ ...m, id: uid() })));
      await save('plan');
      closeSheet(); render();
      toast(`Kopierat till ${DAYS[to].toLowerCase()} ${weekLabel(target).toLowerCase()}`);
    }));
  };
  openSheet(`
    <h2>Kopiera från ${DAYS[day].toLowerCase()} v.${isoWeek(mondayOf(from)).week}</h2>
    <p class="hint">${esc(names.join(', '))}</p>
    <div class="section-title"><span>Till vecka</span></div>
    <div class="day-chips" id="tw" style="grid-template-columns:repeat(4,1fr)"></div>
    <div class="section-title"><span id="toLabel">Till dag</span></div>
    <div class="day-chips" id="td"></div>
  `, (sheet) => draw(sheet));
}

function openRecipePicker(day) {
  const list = [...state.recipes].sort((a, b) => a.name.localeCompare(b.name, 'sv'));
  openSheet(`
    <h2>${DAYS[day]}</h2>
    <input class="search" type="search" placeholder="Sök recept">
    <div id="pick">${list.map((r) => `<button class="picker-item" data-id="${r.id}" data-n="${esc(r.name.toLowerCase())}"><span>${esc(r.name)}</span><span>+</span></button>`).join('') || '<p class="empty">Lägg till recept under fliken Recept först.</p>'}</div>
  `, (sheet) => {
    $('.search', sheet).oninput = (e) => {
      const q = e.target.value.toLowerCase();
      sheet.querySelectorAll('.picker-item').forEach((b) => (b.hidden = !b.dataset.n.includes(q)));
    };
    sheet.querySelectorAll('.picker-item').forEach((b) => (b.onclick = async () => {
      const r = recipeById(b.dataset.id);
      days()[day].push({ id: uid(), recipeId: r.id, servings: r.servings });
      await save('plan'); closeSheet(); render();
    }));
  });
}

// ---------- Inköp ----------
const spanOffsets = () => Array.from({ length: state.shopSpan }, (_, i) => state.weekOffset + i);
// Utbytta varor i inköpslistan: gäller bara den veckan och det receptet, receptet ändras inte
const swapKey = (s) => String(s || '').trim().toLowerCase();
const findSwap = (week, recipeId, name) => state.shop.swaps.find((s) => s.week === week && s.recipeId === recipeId && s.from === swapKey(name));
function shoppingItems() {
  const items = [];
  spanOffsets().forEach((o) => days(o).forEach((d) => d.forEach((m) => {
    const r = recipeById(m.recipeId);
    if (!r) return;
    const week = weekKey(o);
    const f = m.servings / (r.servings || 1);
    let optionalSection = false; // rader under "Till servering", "Tillbehör" m.m.
    r.ingredients.forEach((i0) => {
      const head = ingredientHeading(i0);
      if (head) { optionalSection = head.optional; return; } // rubrik, ingen vara
      if (isSaltOrPepper(i0.name)) return; // salt och peppar handlas inte
      const i = normalizeIngredient(i0);
      const sw = findSwap(week, r.id, i0.name);
      const split = sw ? null : splitIngredientName(i.name, i.amount);
      if (split?.items) { // flera varor utan mängd, t.ex. serveringsförslag: egna valfria rader
        split.items.forEach((n) => items.push({ name: n, amount: null, unit: '', recipe: r.name, recipeId: r.id, week, orig: i0.name, origLine: formatIngredient(i0), optional: true }));
        return;
      }
      items.push({ ...i, name: sw ? sw.to : shopName(i.name), amount: i.amount != null ? i.amount * f : null, recipe: r.name, recipeId: r.id, week, orig: i0.name, origLine: formatIngredient(i0), swapped: !!sw, optional: optionalSection });
    });
    const b = baseIngredient(r, m.servings);
    if (b) items.push({ ...b, recipe: r.name });
  })));
  return mergeIngredients(items, shopInfo);
}
// Bockningar och egna varor sparas per vecka
const sk = (key) => weekKey(state.weekOffset) + (state.shopSpan > 1 ? '+' + state.shopSpan : '') + '|' + key;
const statusOf = (key) => state.shop.status[sk(key)] || 'buy';
// Egna varor som inte är avbockade följer med till innevarande vecka. Veckan räknas ut här och
// sparas inte vid start: då skulle en telefon med gammal lista skriva över vad andra redan handlat.
const extraWeek = (e) => (!e.have && e.week < weekKey(0) ? weekKey(0) : e.week);
const weekExtras = () => { const ks = spanOffsets().map((o) => weekKey(o)); return state.shop.extras.filter((e) => ks.includes(extraWeek(e))); };
// Vilken vecka och hur många veckor listan gäller
function openShopWeek() {
  openSheet('<h2>Handla för</h2><div id="wk"></div><div class="actions"><button class="btn primary" id="done">Klar</button></div>', (sheet) => {
    const draw = () => {
      $('#wk', sheet).innerHTML = weekNavHtml() + `<div class="lbl">Antal veckor</div><div class="switch four">${[1, 2, 3, 4].map((n) => `<button type="button" data-span="${n}" aria-pressed="${state.shopSpan === n}">${n}</button>`).join('')}</div>`;
      bindWeekNav($('#wk', sheet), draw);
      sheet.querySelectorAll('[data-span]').forEach((b) => (b.onclick = () => { state.shopSpan = +b.dataset.span; render(); draw(); }));
    };
    draw();
    $('#done', sheet).onclick = closeSheet;
  });
}
const shopWeekLabel = () => (state.shopSpan === 1 ? weekLabel(state.weekOffset) : `v.${isoWeek(mondayOf(state.weekOffset)).week}–${isoWeek(mondayOf(state.weekOffset + state.shopSpan - 1)).week}`);

function updateBadge() {
  const n = shoppingItems().filter((i) => !i.optional && statusOf(i.key) === 'buy').length + weekExtras().filter((e) => !e.have).length;
  const b = $('#shopBadge');
  b.textContent = n; b.hidden = !n;
}

const checkHtml = (attr, id, done, name) =>
  `<button type="button" class="check" role="checkbox" aria-checked="${done}" aria-label="${esc(name)}" ${attr}="${esc(id)}"><span></span></button>`;

function shopRow(it) {
  const st = statusOf(it.key);
  const amount = [formatAmount(it.amount), it.unit].filter(Boolean).join(' ');
  return `<div class="shop-row ${st}">
    ${checkHtml('data-check', it.key, st === 'have', it.name)}
    <div class="txt" data-swap="${esc(it.key)}" role="button" style="cursor:pointer"><b>${esc(it.name)}</b><small>${(() => { const sw = (it.src || []).filter((x) => x.swapped); if (!sw.length) return esc(it.recipes.join(', ')); const was = [...new Map(sw.map((x) => [x.recipe, x])).values()].map((x) => `${x.origLine.toLowerCase()} i ${x.recipe}`); const rest = it.recipes.filter((n) => !sw.some((x) => x.recipe === n)); return esc('ersätter ' + was.join(', ') + (rest.length ? ' · ' + rest.join(', ') : '')); })()}</small></div>
    ${amount ? `<span class="amount">${esc(amount)}</span>` : ''}
  </div>`;
}

function extraRow(e) {
  return `<div class="shop-row ${e.have ? 'have' : 'buy'}">
    ${checkHtml('data-check-extra', e.id, !!e.have, e.name)}
    <div class="txt"><b>${esc(e.name)}</b></div>
    <button class="stepper" data-del-extra="${e.id}" aria-label="Ta bort">×</button>
  </div>`;
}

function renderShop(view) {
  const items = shoppingItems();
  const buy = items.filter((i) => statusOf(i.key) === 'buy');
  const have = items.filter((i) => statusOf(i.key) === 'have');
  const extras = weekExtras();
  const byName = (a, b) => a.name.localeCompare(b.name, 'sv');
  // egna varor först som en grupp, sedan receptens varor
  const rows = (list, ex) => [...[...ex].sort(byName).map(extraRow), ...[...list].sort(byName).map(shopRow)].join('');
  const buyMain = buy.filter((i) => !i.optional), buyOpt = buy.filter((i) => i.optional);
  const exBuy = extras.filter((e) => !e.have), exHave = extras.filter((e) => e.have);
  const nBuy = buyMain.length + exBuy.length, nHave = have.length + exHave.length;
  view.innerHTML = `
    <div class="shop-top"><button type="button" class="chip" id="shopWeek">${esc(shopWeekLabel())}${ui('down', 16)}</button>${nBuy ? `<span>${nBuy} att handla</span>` : ''}</div>
    ${!items.length && !extras.length ? '<div class="empty"><p>Inköpslistan fylls i automatiskt när du lägger recept på veckan. Egna varor lägger du till här nere.</p></div>' : `
    ${nBuy ? `<div class="rows" id="shopBuy">${rows(buyMain, exBuy)}</div>` : '<p class="hint" style="text-align:center;margin:18px 0">Allt är klart 🎉</p>'}
    ${buyOpt.length ? `<div class="lbl">Tillbehör (valfritt)</div><div class="rows" style="opacity:.75">${rows(buyOpt, [])}</div>` : ''}
    ${nHave ? `<button type="button" class="done-fold" id="shopFold" aria-expanded="${!!state.shopDone}">${ui('down', 18)}${nHave === 1 ? '1 klar' : nHave + ' klara'}</button>
      ${state.shopDone ? `<div class="rows" id="shopHave">${rows(have, exHave)}</div>` : ''}` : ''}`}
  `;
  $('#shopWeek', view).onclick = openShopWeek;
  const fold = $('#shopFold', view); if (fold) fold.onclick = () => { state.shopDone = !state.shopDone; render(); };
  view.querySelectorAll('[data-check]').forEach((b) => (b.onclick = async () => {
    const key = b.dataset.check;
    state.shop.status[sk(key)] = statusOf(key) === 'have' ? 'buy' : 'have';
    await save('shop'); render();
  }));
  view.querySelectorAll('[data-check-extra]').forEach((b) => (b.onclick = async () => {
    const e = state.shop.extras.find((x) => x.id === b.dataset.checkExtra);
    if (!e) return;
    e.week = extraWeek(e);
    e.have = !e.have;
    await save('shop'); render();
  }));
  view.querySelectorAll('[data-del-extra]').forEach((b) => (b.onclick = async () => {
    state.shop.extras = state.shop.extras.filter((x) => x.id !== b.dataset.delExtra);
    await save('shop'); render();
  }));
  view.querySelectorAll('[data-swap]').forEach((el) => (el.onclick = () => openSwap(items.find((i) => i.key === el.dataset.swap))));
}

// Förslag på liknande varor när man byter ut något i inköpslistan
const SWAP_GROUPS = [
  ['vispgrädde', 'matlagningsgrädde', 'crème fraiche', 'havregrädde', 'gräddfil', 'mellanmjölk'],
  ['mellanmjölk', 'standardmjölk', 'lättmjölk', 'havredryck', 'mjölk'],
  ['smör', 'margarin', 'olivolja', 'rapsolja', 'smör- och rapsolja'],
  ['riven ost', 'parmesan', 'cheddar', 'mozzarella', 'prästost', 'västerbottensost'],
  ['köttfärs', 'nötfärs', 'blandfärs', 'kycklingfärs', 'vegofärs', 'fläskfärs'],
  ['kycklingfilé', 'kycklinglårfilé', 'kalkonfilé', 'quorn', 'tofu'],
  ['pasta', 'fullkornspasta', 'spaghetti', 'penne', 'glutenfri pasta'],
  ['ris', 'jasminris', 'basmatiris', 'fullkornsris', 'bulgur', 'quinoa', 'couscous'],
  ['gul lök', 'rödlök', 'schalottenlök', 'purjolök'],
  ['krossade tomater', 'passerade tomater', 'tomatpuré', 'färska tomater'],
  ['potatis', 'sötpotatis', 'fast potatis', 'mjölig potatis'],
  ['grädde', 'matlagningsgrädde', 'vispgrädde', 'havregrädde', 'crème fraiche'],
  ['socker', 'farinsocker', 'strösocker', 'honung'],
  ['lax', 'laxfilé', 'torsk', 'sej', 'regnbåge'],
];
function swapSuggestions(name) {
  const n = swapKey(name);
  const g = SWAP_GROUPS.find((grp) => grp.some((x) => n.includes(x) || x.includes(n)));
  return g ? g.filter((x) => !n.includes(x)).slice(0, 6) : [];
}

function openSwap(it) {
  if (!it) return;
  const src = (it.src || []).filter((x) => x.recipeId);
  const occ = [...new Map(src.map((x) => [x.week + '|' + x.recipeId + '|' + swapKey(x.orig), x])).values()];
  if (!occ.length) return toast('Den här raden kan inte bytas ut');
  const swapped = occ.filter((x) => x.swapped);
  const orig = occ[0].orig;
  openSheet(`
    <h2>Byt ut ${esc(it.name)}</h2>
    <p class="hint">Gäller bara inköpslistan för den här veckan. Själva receptet ändras inte.</p>
    <label class="field">Ersätt med<input id="to" autocomplete="off" placeholder="T.ex. matlagningsgrädde" value=""></label>
    ${swapSuggestions(swapped.length ? orig : it.name).length ? `<div class="chips" style="margin:-4px 0 10px">${swapSuggestions(swapped.length ? orig : it.name).map((x) => `<button type="button" class="chip small" data-sug="${esc(x)}">${esc(x)}</button>`).join('')}</div>` : ''}
    ${occ.length > 1 ? `<div class="field" style="font-size:14px;font-weight:600;color:var(--muted)">Gäller recept</div>
      ${occ.map((x, i) => `<label class="occ" style="display:flex;gap:10px;align-items:center;margin:6px 0;padding:8px 10px;border-radius:10px;border:1px solid var(--line)"><input type="checkbox" data-occ="${i}" checked><span><b style="font-weight:600">${esc(x.recipe)}</b><small style="display:block;color:var(--muted)">${esc(x.origLine)}</small></span></label>`).join('')}` : `<p class="hint">Från <b>${esc(occ[0].recipe)}</b>: ${esc(occ[0].origLine)}</p>`}
    <div class="actions">${swapped.length ? `<button class="btn" id="undo">Ångra (${esc([...new Set(swapped.map((x) => x.orig))].join(', '))})</button>` : '<button class="btn" id="cancel">Avbryt</button>'}<button class="btn primary" id="ok">Byt</button></div>
  `, (sheet) => {
    const to = $('#to', sheet);
    sheet.querySelectorAll('[data-sug]').forEach((b) => (b.onclick = () => { to.value = b.dataset.sug; }));
    // markera de rader som bytet gäller
    const mark = () => sheet.querySelectorAll('[data-occ]').forEach((c) => { const l = c.closest('.occ'); l.style.borderColor = c.checked ? 'var(--green)' : 'var(--line)'; l.style.opacity = c.checked ? '1' : '.6'; });
    sheet.querySelectorAll('[data-occ]').forEach((c) => (c.onchange = mark)); mark();
    const cancel = $('#cancel', sheet); if (cancel) cancel.onclick = closeSheet;
    const undo = $('#undo', sheet);
    if (undo) undo.onclick = async () => {
      state.shop.swaps = state.shop.swaps.filter((s) => !occ.some((x) => s.week === x.week && s.recipeId === x.recipeId && s.from === swapKey(x.orig)));
      await save('shop'); closeSheet(); render(); toast('Ångrat');
    };
    $('#ok', sheet).onclick = async () => {
      const v = tidyIngredientName(to.value.trim());
      if (!v) return to.focus();
      const pick = occ.filter((x, i) => { const c = sheet.querySelector(`[data-occ="${i}"]`); return !c || c.checked; });
      for (const x of pick) {
        const from = swapKey(x.orig);
        state.shop.swaps = state.shop.swaps.filter((s) => !(s.week === x.week && s.recipeId === x.recipeId && s.from === from));
        if (swapKey(v) !== from) state.shop.swaps.push({ id: uid(), week: x.week, recipeId: x.recipeId, from, to: v });
      }
      await save('shop'); closeSheet(); render(); toast('Utbytt i inköpslistan');
    };
    setTimeout(() => to.focus(), 50);
  });
}

// Fältet längst ner när Inköp visas
function shopInput() {
  return {
    ctx: 'shop', placeholder: 'Lägg till vara',
    active: () => weekExtras().filter((e) => !e.have).map((e) => e.name),
    earlier: () => [...state.shop.extras].reverse().map((e) => e.name),
    add: async (name) => {
      state.shop.extras.push({ id: uid(), name, have: false, week: weekKey(state.weekOffset) });
      await save('shop');
    },
  };
}

// Text-export: förberett för steg 2 (ICA-appen m.fl. tar emot inklistrad text)
export function shoppingListText() {
  const lines = shoppingItems()
    .filter((i) => statusOf(i.key) === 'buy')
    .map((i) => [formatAmount(i.amount), i.unit, i.name].filter(Boolean).join(' ') + (i.optional ? ' (valfritt)' : ''));
  weekExtras().filter((e) => !e.have).forEach((e) => lines.push(e.name));
  return lines.join('\n');
}

// Dela text eller en länk med telefonens delningsruta. Finns den inte kopieras texten.
async function sendText(title, text, isLink = false) {
  if (navigator.share) {
    try { await navigator.share(isLink ? { title, url: text } : { title, text }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  try { await navigator.clipboard.writeText(text); toast(isLink ? 'Länken kopierades' : 'Listan kopierades. Klistra in den där du vill.'); }
  catch {
    openSheet(`<h2>${esc(title)}</h2><p class="hint">Markera texten och kopiera.</p>
      <label class="field"><textarea readonly style="min-height:160px">${esc(text)}</textarea></label>
      <div class="actions"><button class="btn" id="close">Stäng</button></div>`,
    (sheet) => { $('#close', sheet).onclick = closeSheet; $('textarea', sheet).select(); });
  }
}
async function shareList() {
  const text = shoppingListText();
  if (!text) return toast('Inget att handla just nu');
  await sendText('Inköpslista', text);
}

// ---------- Inställningar / backup ----------
function openSettings() {
  openSheet(`
    <h2>Inställningar</h2>
    ${sync.syncConfigured ? `<div class="section-title"><span>Hushåll och synk</span></div>${syncStatusHtml()}` : ''}
    <div class="section-title"><span>Utseende</span></div>
    <div class="seg theme-seg" id="themeSeg">${[['auto', 'Auto'], ['light', 'Ljust'], ['dark', 'Mörkt']].map(([k, l]) => `<button type="button" data-theme="${k}" class="${(localStorage.getItem('matsedel.theme') || 'auto') === k ? 'on' : ''}">${l}</button>`).join('')}</div>
    <p class="hint">Auto följer telefonens inställning.</p>
    <div class="seg theme-seg" id="seasonSeg" style="margin-top:10px">${[['on', 'Säsongseffekter på'], ['off', 'Av']].map(([k, l]) => `<button type="button" data-season="${k}" class="${(localStorage.getItem('matsedel.season') || 'on') === k ? 'on' : ''}">${l}</button>`).join('')}</div>
    <p class="hint">Snö, tomte och snögubbe i december, en överraskning på julafton, raketer på nyår m.m. i rubriken.</p>
    <details class="fold"><summary>Säkerhetskopia</summary>
    <p class="hint">Allt sparas i telefonen${sync.syncState().household ? ' och synkas med hushållet' : ''}. En kopia kan användas för att flytta data, t.ex. in i ett hushåll.</p>
    <div class="row"><button class="btn" id="exp">Exportera</button><label class="btn">Importera<input type="file" id="imp" accept="application/json,.json" hidden></label></div>
    </details>
    <details class="fold"><summary>Avancerat</summary>
    <label class="field">Egen proxy för receptimport (valfritt)
      <input id="proxy" placeholder="https://min-proxy.workers.dev/?url={url}" value="${esc(state.settings.proxy)}">
    </label>
    <p class="hint">Lämna tomt för att använda gratis publika proxyer.</p>
    <div class="actions"><button class="btn primary" id="saveSet">Spara</button></div>
    </details>
  `, (sheet) => {
    const hh = $('#hh', sheet);
    if (hh) hh.onclick = openHousehold;
    bindSyncStatus(sheet);
    $('#seasonSeg', sheet).onclick = (e) => {
      const btn = e.target.closest('button[data-season]');
      if (!btn) return;
      localStorage.setItem('matsedel.season', btn.dataset.season);
      window.applySeason?.();
      $('#seasonSeg', sheet).querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === btn));
    };
    $('#themeSeg', sheet).onclick = (e) => {
      const btn = e.target.closest('button[data-theme]');
      if (!btn) return;
      localStorage.setItem('matsedel.theme', btn.dataset.theme);
      window.applyTheme?.();
      $('#themeSeg', sheet).querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === btn));
    };
    $('#exp', sheet).onclick = async () => {
      const dump = await storage.exportAll();
      const blob = new Blob([JSON.stringify(dump, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `vardag-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    };
    $('#imp', sheet).onchange = async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        await storage.importAll(JSON.parse(await file.text()));
        await load(); closeSheet(); render(); toast('Säkerhetskopian lästes in');
      } catch (err) { toast('Kunde inte läsa filen: ' + err.message); }
    };
    $('#saveSet', sheet).onclick = async () => {
      state.settings.proxy = $('#proxy', sheet).value.trim();
      await save('settings'); closeSheet(); toast('Sparat');
    };
  });
}

// ---------- Hushåll och synk ----------
function syncStatusText(st) {
  if (!st.online) return { ok: false, text: 'Offline. Ändringar synkas när nätet är tillbaka' + (st.pending ? ` (${st.pending} väntar)` : '') + '.' };
  if (st.error) return { ok: false, text: 'Synken misslyckades: ' + st.error };
  if (st.pending) return { ok: true, text: `${st.pending} ändringar väntar på att skickas…` };
  if (!st.lastSync) return { ok: true, text: 'Synkar…' };
  const d = new Date(st.lastSync);
  const time = d.toLocaleTimeString('sv-SE', { hour: '2-digit', minute: '2-digit' });
  return { ok: true, text: `Synkad ${d.toDateString() === new Date().toDateString() ? 'kl. ' + time : d.toLocaleDateString('sv-SE') + ' ' + time}` };
}

// Statusruta i Inställningar: visar tydligt om kontot och hushållet är kopplade
function syncStatusHtml() {
  const st = sync.syncState();
  if (!st.loggedIn) return '<button class="btn block" id="hh">Dela med hushållet: logga in</button><p class="hint">Inte inloggad. Allt sparas bara i den här telefonen.</p>';
  const who = `<p style="margin:0 0 4px"><b>✓ Inloggad</b> som ${esc(st.email)}</p>`;
  if (!st.household) return `<div class="card">${who}<p class="hint" style="margin:0">Inget hushåll kopplat än. Skapa ett eller gå med med en kod för att synka med andra.</p></div>
    <button class="btn block" id="hh">Skapa eller gå med i hushåll</button>
    <div class="actions"><button class="btn" id="sOut">Logga ut</button></div>`;
  const s = syncStatusText(st);
  return `<div class="card">${who}
    <p style="margin:0 0 4px">Hushåll: <b>${esc(st.household.name)}</b></p>
    <p style="margin:0 0 4px;display:flex;align-items:center;gap:8px;flex-wrap:wrap">Inbjudningskod: <b style="letter-spacing:.12em">${esc(st.household.invite_code)}</b> <button type="button" class="chip small" id="sCopy">Kopiera</button></p>
    <p class="hint" style="margin:0 0 4px">${state.recipes.length} recept i den här enheten · ${st.cloudRecipes} i molnet</p>
    <p class="${s.ok ? 'hint' : 'error'}" id="sStatus" style="margin:0">${s.ok ? '<span style="color:var(--green)">● </span>' : ''}${esc(s.text)}</p>
  </div>
  ${st.vardag ? '' : '<p class="warn">Databasen är inte uppdaterad för Vardag. Kör filen vardag.sql i Supabase, så synkas även listor med bara dig och det går att dela listor med länk.</p>'}
  ${st.households > 1 ? `<p class="hint">Kontot är med i ${st.households} hushåll. <button type="button" class="chip small" id="sMerge">Slå ihop till ett</button></p>` : ''}
  <div class="actions"><button class="btn" id="sOut">Logga ut</button><button class="btn danger" id="sLeave">Lämna hushållet</button><button class="btn primary" id="sNow">Synka nu</button></div>
  <button type="button" class="chip small" id="sJoin" style="margin-top:4px">Gå med i ett annat hushåll med kod</button>`;
}

function bindSyncStatus(sheet) {
  const st = sync.syncState();
  const out = $('#sOut', sheet);
  if (out) out.onclick = async () => {
    if (!(await confirmSheet('Logga ut? Datan finns kvar i telefonen men synkas inte längre.', 'Logga ut'))) return openSettings();
    await sync.logout(); toast('Utloggad'); openSettings();
  };
  const leave = $('#sLeave', sheet);
  if (leave) leave.onclick = async () => {
    if (!(await confirmSheet('Lämna hushållet? Datan finns kvar i telefonen men delas inte längre.', 'Lämna'))) return openSettings();
    try { await sync.leaveHousehold(); toast('Du har lämnat hushållet'); } catch (err) { toast('Kunde inte lämna: ' + err.message); }
    openSettings();
  };
  const copy = $('#sCopy', sheet);
  if (copy) copy.onclick = async () => {
    try { await navigator.clipboard.writeText(st.household.invite_code); toast('Koden kopierad'); } catch { toast('Koden är ' + st.household.invite_code); }
  };
  const merge = $('#sMerge', sheet);
  if (merge) merge.onclick = async () => {
    merge.disabled = true; merge.textContent = 'Slår ihop…';
    try { await sync.mergeAllHouseholds(); toast('Hushållen är ihopslagna'); } catch (e) { toast('Misslyckades: ' + e.message); }
    openSettings();
  };
  const join = $('#sJoin', sheet);
  if (join) join.onclick = () => openSheet(`
    <h2>Gå med i ett annat hushåll</h2>
    <p class="hint">Dina recept och din planering följer med in i det nya hushållet. Inget raderas.</p>
    <label class="field">Inbjudningskod<input id="code" autocapitalize="characters" maxlength="6" placeholder="T.ex. 3F9A2C"></label>
    <div class="error" id="err" hidden></div>
    <div class="actions"><button class="btn" id="no">Avbryt</button><button class="btn primary" id="go">Gå med</button></div>
  `, (sh) => {
    $('#no', sh).onclick = openSettings;
    $('#go', sh).onclick = async (e) => {
      e.target.disabled = true; e.target.textContent = 'Går med…';
      try { await sync.joinHousehold($('#code', sh).value); toast('Du är med i hushållet'); openSettings(); }
      catch (err) { const el = $('#err', sh); el.textContent = err.message; el.hidden = false; e.target.disabled = false; e.target.textContent = 'Gå med'; }
    };
  });
  const now = $('#sNow', sheet);
  if (now) now.onclick = async () => {
    now.disabled = true; now.textContent = 'Synkar…';
    try { await sync.reconcile(); toast('Synkat'); } catch { /* visas i statusraden */ }
    if ($('#sNow')) openSettings();
  };
}

function syncLabel() {
  const st = sync.syncState();
  if (!st.loggedIn) return 'Dela med hushållet: logga in';
  if (!st.household) return 'Skapa eller gå med i hushåll';
  return `${st.household.name}: synkas` + (st.pending ? ` (${st.pending} väntar)` : '');
}

function openHousehold() {
  const st = sync.syncState();
  const fail = (sheet, e) => { const el = $('#err', sheet); el.textContent = e.message || String(e); el.hidden = false; };
  const busy = (btn, on, text) => { btn.disabled = on; if (text) btn.textContent = text; };

  if (!st.loggedIn) {
    return openSheet(`
      <h2>Dela med hushållet</h2>
      <p class="hint">Valfritt. Appen fungerar fullt ut utan konto. Logga in så synkas recept, veckomatsedel, inköp och listor mellan era telefoner. Appen fungerar som vanligt offline, och synkar när nätet finns.</p>
      <label class="field">E-post<input id="email" type="email" inputmode="email" autocomplete="email" value="${esc(st.email)}"></label>
      <label class="field">Lösenord<input id="pw" type="password" autocomplete="current-password" minlength="6"></label>
      <div class="actions"><button class="btn" id="signup">Skapa konto</button><button class="btn primary" id="signin">Logga in</button></div>
      <p class="hint">Första gången: välj ett lösenord (minst 6 tecken) och tryck "Skapa konto".</p>
      <div class="error" id="err" hidden></div>
    `, (sheet) => {
      const go = (fn, label) => async (e) => {
        const email = $('#email', sheet).value.trim();
        const pw = $('#pw', sheet).value;
        if (!email) return $('#email', sheet).focus();
        if (pw.length < 6) { fail(sheet, new Error('Lösenordet behöver minst 6 tecken')); return $('#pw', sheet).focus(); }
        busy(e.target, true, 'Vänta…'); $('#err', sheet).hidden = true;
        try { await fn(email, pw); openHousehold(); }
        catch (err) {
          const m = /invalid login/i.test(err.message) ? 'Fel e-post eller lösenord' : /already registered/i.test(err.message) ? 'Kontot finns redan, tryck Logga in' : err.message;
          fail(sheet, new Error(m)); busy(e.target, false, label);
        }
      };
      $('#signin', sheet).onclick = go(sync.signIn, 'Logga in');
      $('#signup', sheet).onclick = go(sync.signUp, 'Skapa konto');
    });
  }

  if (!st.household) {
    return openSheet(`
      <h2>Hushåll</h2>
      <p class="hint">Inloggad som ${esc(st.email)}</p>
      <div class="section-title"><span>Gå med i ett hushåll</span></div>
      <label class="field">Inbjudningskod<input id="code" autocapitalize="characters" maxlength="6" placeholder="T.ex. 3F9A2C"></label>
      <button class="btn primary block" id="join">Gå med</button>
      <p class="hint">Dina recept och din planering slås ihop med hushållets. Inget raderas.</p>
      <div class="section-title"><span>eller</span></div>
      <button class="btn block" id="create">Skapa nytt hushåll med min data</button>
      <div class="error" id="err" hidden></div>
      <div class="actions"><button class="btn" id="out">Logga ut</button></div>
    `, (sheet) => {
      $('#join', sheet).onclick = async (e) => {
        busy(e.target, true, 'Går med…');
        try { await sync.joinHousehold($('#code', sheet).value); await load(); render(); openHousehold(); toast('Du är med i hushållet'); }
        catch (err) { fail(sheet, err); busy(e.target, false, 'Gå med'); }
      };
      $('#create', sheet).onclick = async (e) => {
        busy(e.target, true, 'Skapar…');
        try {
          await sync.createHousehold('Mitt hushåll');
          openHousehold();
        } catch (err) { fail(sheet, err); busy(e.target, false, 'Skapa nytt hushåll med min data'); }
      };
      $('#out', sheet).onclick = async () => { await sync.logout(); closeSheet(); };
    });
  }

  const last = st.lastSync ? new Date(st.lastSync).toLocaleTimeString('sv-SE', { hour: '2-digit', minute: '2-digit' }) : 'aldrig';
  openSheet(`
    <h2>${esc(st.household.name)}</h2>
    <p class="hint">Inloggad som ${esc(st.email)} · senast synkad ${last}${st.pending ? ` · ${st.pending} ändringar väntar på nät` : ''}</p>
    <div class="section-title"><span>Bjud in</span></div>
    <div class="card" style="text-align:center"><div class="hint" style="margin:0">Inbjudningskod</div><div style="font-size:32px;font-weight:800;letter-spacing:.15em">${esc(st.household.invite_code)}</div></div>
    <p class="hint">Den som ska gå med öppnar appen, loggar in under Inställningar och skriver in koden.</p>
    <div class="actions"><button class="btn" id="share">Dela koden</button><button class="btn primary" id="now">Synka nu</button></div>
    <div class="error" id="err" hidden></div>
    <div class="actions"><button class="btn danger" id="leave">Lämna hushållet</button><button class="btn" id="out">Logga ut</button></div>
    <p class="hint">Allt ligger kvar i telefonen om du loggar ut eller lämnar hushållet. Appen fortsätter då lokalt.</p>
  `, (sheet) => {
    $('#leave', sheet).onclick = async () => {
      if (!(await confirmSheet('Lämna hushållet? Datan finns kvar i telefonen men delas inte längre.', 'Lämna'))) return openHousehold();
      try { await sync.leaveHousehold(); toast('Du har lämnat hushållet'); closeSheet(); }
      catch (err) { toast('Kunde inte lämna: ' + err.message); }
    };
    $('#share', sheet).onclick = async () => {
      const text = `Gå med i vårt hushåll i appen Vardag: ${location.origin + location.pathname}\nKod: ${st.household.invite_code}`;
      if (navigator.share) { try { await navigator.share({ text }); return; } catch (e) { if (e.name === 'AbortError') return; } }
      try { await navigator.clipboard.writeText(text); toast('Kopierat'); } catch { toast('Koden är ' + st.household.invite_code); }
    };
    $('#now', sheet).onclick = async (e) => {
      busy(e.target, true, 'Synkar…');
      try { await sync.reconcile(); openHousehold(); toast('Synkat'); }
      catch (err) { fail(sheet, err); busy(e.target, false, 'Synka nu'); }
    };
    $('#out', sheet).onclick = async () => {
      if (!(await confirmSheet('Logga ut? Datan finns kvar i telefonen men synkas inte längre.', 'Logga ut'))) return openHousehold();
      await sync.logout(); toast('Utloggad');
    };
  });
}

// ---------- Community ----------
async function ensureProfile() {
  if (!sync.syncState().loggedIn) { toast('Logga in först för att använda community'); openHousehold(); return null; }
  const p = community.getProfile() || (await community.loadProfile());
  if (p) return p;
  return new Promise((resolve) => {
    openSheet(`
      <h2>Välj användarnamn</h2>
      <p class="warn">Det du publicerar syns för alla som använder appen, tillsammans med ditt användarnamn. Bilder, e-post och hushåll delas aldrig.</p>
      <div class="section-title"><span>Communityregler</span></div>
      <ul class="detail-list" style="font-size:14px">${RULES.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
      <label class="hint" style="display:flex;gap:8px;align-items:center;margin-bottom:12px"><input type="checkbox" id="acc"> Jag har läst och följer reglerna</label>
      <label class="field">Användarnamn<input id="un" autocapitalize="none" autocomplete="nickname" maxlength="20" placeholder="t.ex. nicke"></label>
      <p class="hint">3–20 tecken: a–z, 0–9 eller _</p>
      <label class="hint" style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="dp"> Publicera mina nya recept automatiskt</label>
      <div class="error" id="err" hidden></div>
      <div class="actions"><button class="btn" id="no">Avbryt</button><button class="btn primary" id="ok">Spara</button></div>
    `, (sheet) => {
      $('#no', sheet).onclick = () => { closeSheet(); resolve(null); };
      $('#ok', sheet).onclick = async () => {
        const fail2 = (m) => { $('#err', sheet).textContent = m; $('#err', sheet).hidden = false; };
        if (!$('#acc', sheet).checked) return fail2('Du behöver godkänna reglerna');
        const prob = usernameProblem($('#un', sheet).value);
        if (prob) return fail2(prob);
        try { const p2 = await community.saveProfile($('#un', sheet).value, $('#dp', sheet).checked); closeSheet(); resolve(p2); }
        catch (e) { $('#err', sheet).textContent = e.message; $('#err', sheet).hidden = false; }
      };
    });
  });
}

async function togglePublish(r) {
  if (community.mine.has(r.id)) {
    if (!(await confirmSheet(`Ta bort "${r.name}" från community? Ditt eget recept finns kvar.`, 'Ta bort'))) return openRecipe(r.id);
    try { await community.unpublish(r.id); toast('Borttaget från community'); } catch (e) { toast('Misslyckades: ' + e.message); }
    return openRecipe(r.id);
  }
  if (!canPublish(r)) return toast('Recept som delats med dig kan inte publiceras');
  const problem = recipeProblem(r);
  if (problem) return toast(problem);
  const p = await ensureProfile();
  if (!p) return;
  const imp = community.isImported(r);
  const src = imp ? community.publicData(r).source : null;
  const msg = `Publicera "${r.name}"? Det syns för alla som använder appen, med användarnamnet ${p.username}.`;
  if (imp && !src) return toast('Lägg in länken till originalreceptet för att kunna dela det');
  const detail = imp ? `Receptet är hämtat från ${src.name}, så det delas som en rekommendation under Externa recept: bara namnet, länken till originalet och din kommentar. Ingredienser, instruktioner och bilder tillhör ${src.name} och delas inte.${r.notes ? '' : ' Du kan skriva en egen kommentar när du redigerar receptet.'}` : '';
  if (!(await confirmSheet(msg, 'Publicera', detail))) return openRecipe(r.id);
  try { await community.publish(r, proteinType(r)); toast('Publicerat i community'); } catch (e) { toast('Misslyckades: ' + e.message); }
  openRecipe(r.id);
}

const comm = { q: '', kind: 'mat', protein: '', sort: 'top', page: 0, items: [], loading: false, done: false, error: '' };

async function loadCommunity(reset = true) {
  if (reset) { comm.page = 0; comm.items = []; comm.done = false; }
  comm.loading = true; comm.error = '';
  if (state.tab === 'community') renderCommunity($('#view'), false);
  try {
    const rows = await community.list({ q: comm.q, kind: comm.kind, protein: comm.kind === 'mat' ? comm.protein : '', page: comm.page, sort: comm.sort });
    comm.items = reset ? rows : [...comm.items, ...rows];
    // kcal/protein räknas i appen, så de sorteras bland de hämtade recepten
    if (comm.sort === 'kcal' || comm.sort === 'protein') nutriSort(comm.items, comm.sort, (x) => x.data);
    comm.done = rows.length < community.PAGE_SIZE;
  } catch (e) { comm.error = e.message; }
  comm.loading = false;
  if (state.tab === 'community') renderCommunity($('#view'), false);
}

function renderCommunity(view, fetch = true) {
  if (!sync.syncConfigured) { view.innerHTML = '<div class="empty"><p>Community kräver att synken är påslagen.</p></div>'; return; }
  if (!sync.syncState().loggedIn) {
    view.innerHTML = `<div class="empty"><div class="big">👥</div><p>Här hittar du recept som andra användare av appen har gjort publika. Logga in för att se dem och dela dina egna.</p><button class="btn primary" id="li">Logga in</button></div>`;
    $('#li', view).onclick = openHousehold;
    return;
  }
  if (fetch) { loadCommunity(); return; }
  view.innerHTML = `
    <p class="hint" style="margin-top:0">Recept som andra har valt att göra publika. Tryck för att se och spara en egen kopia.</p>
    <div class="seg kind-seg"><button class="${comm.kind === 'mat' ? 'on' : ''}" data-ck="mat">Mat</button><button class="${comm.kind === 'bak' ? 'on' : ''}" data-ck="bak">Bakverk</button><button class="${comm.kind === 'extern' ? 'on' : ''}" data-ck="extern">Externa</button></div>
    ${comm.kind === 'extern' ? '<p class="hint">Recept från andra sajter som användare rekommenderar. Öppna länken för att läsa, eller importera till dina recept.</p>' : ''}
    <input class="search" type="search" placeholder="Sök i community" value="${esc(comm.q)}">
    ${sortSelect('csort', comm.sort, [['top', 'Popularitet'], ['az', 'A–Ö'], ['new', 'Nyast'], ...(comm.kind === 'extern' ? [] : [['kcal', 'Minst kcal'], ['protein', 'Mest protein']])])}
    ${comm.kind !== 'mat' ? '' : `<div class="legend">${Object.entries(PROTEINS).map(([k, p]) => `<button class="leg ${comm.protein === k ? 'on' : ''}" data-cp="${k}"><i style="background:${p.color}"></i>${p.label}</button>`).join('')}</div>`}
    ${comm.error ? `<p class="error">${esc(comm.error)}</p>` : ''}
    ${community.ratingsMissing() ? '<p class="error">Betyg är inte aktiverat i databasen än. Kör filen supabase/betyg.sql i Supabase (SQL Editor).</p>' : ''}
    ${comm.items.map((x, i) => `<div class="card recipe-item" data-ci="${i}" style="--tag:${(x.kind === 'bak' ? BAKE : PROTEINS[x.protein] || PROTEINS.vego).color};border-left:5px solid var(--tag)">
      <div class="thumb">${x.data.imported ? '🔗' : iconFor(x.data)}</div>
      <div class="meta"><h3><span class="r-name">${esc(x.display)}</span>${x.rating_count ? ratingPill(Number(x.rating_avg), `Betyg i community (${x.rating_count} röster)`) : ''}</h3><p class="comm-meta">${x.data.imported ? esc(x.data.source?.name || 'Extern') + ' · ' : ''}${x.isMine ? 'Ditt recept' : 'av ' + esc(x.username)}${x.data.imported ? '' : ` · ${x.data.servings || '?'} portioner${(() => { const e = estimateKcal(withBase(x.data)); return e ? ` · ≈${e.perPortion} kcal` : ''; })()}`}</p>${x.isMine || community.ratingsMissing() ? '' : `<button class="chip small" data-crate="${i}" style="margin-top:4px">★ Betygsätt</button>`}</div>
    </div>`).join('')}
    ${comm.loading ? '<p class="hint" style="text-align:center">Laddar…</p>' : ''}
    ${!comm.loading && !comm.items.length && !comm.error ? '<div class="empty"><p>Inga publika recept här än. Publicera ett eget från receptvyn!</p></div>' : ''}
    ${!comm.loading && !comm.done && comm.items.length ? '<button class="btn block" id="more">Visa fler</button>' : ''}
  `;
  view.querySelectorAll('[data-ck]').forEach((b) => (b.onclick = () => { comm.kind = b.dataset.ck; loadCommunity(); }));
  $('#csort', view).onchange = (e) => { comm.sort = e.target.value; loadCommunity(); };
  view.querySelectorAll('[data-cp]').forEach((b) => (b.onclick = () => { comm.protein = comm.protein === b.dataset.cp ? '' : b.dataset.cp; loadCommunity(); }));
  const search = $('.search', view);
  search.onchange = () => { comm.q = search.value; loadCommunity(); };
  search.onkeydown = (e) => { if (e.key === 'Enter') search.blur(); };
  view.querySelectorAll('[data-ci]').forEach((el) => (el.onclick = () => openCommunityRecipe(comm.items[+el.dataset.ci])));
  view.querySelectorAll('[data-crate]').forEach((b) => (b.onclick = (e) => {
    e.stopPropagation();
    openCommunityRecipe(comm.items[+b.dataset.crate]);
    setTimeout(() => $('#rateBox')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 250);
  }));
  const more = $('#more', view); if (more) more.onclick = () => { comm.page++; loadCommunity(false); };
}

const starsText = (x) => (x.rating_count ? ` · ★ ${Number(x.rating_avg).toFixed(1).replace('.', ',')} (${x.rating_count})` : community.ratingsMissing() ? '' : ' · ☆ Inga betyg än');
const starRow = (n) => '★★★★★'.slice(0, n) + '☆☆☆☆☆'.slice(0, 5 - n);

function reportSheet(title, hint, send, back) {
  openSheet(`
    <h2>${esc(title)}</h2>
    <p class="hint">${esc(hint)}</p>
    <div class="chips" id="cats" style="margin-bottom:12px">${['kränkande', 'spam', 'personuppgifter', 'annat'].map((c, i) => `<button type="button" class="chip small ${i === 0 ? 'on' : ''}" data-cat2="${c}">${c[0].toUpperCase() + c.slice(1)}</button>`).join('')}</div>
    <label class="field">Beskriv gärna (valfritt)<textarea id="why" maxlength="300" style="min-height:80px"></textarea></label>
    <div class="actions"><button class="btn" id="no">Avbryt</button><button class="btn primary" id="go">Skicka anmälan</button></div>
  `, (sh) => {
    $('#no', sh).onclick = back || closeSheet;
    let cat = 'kränkande';
    sh.querySelectorAll('[data-cat2]').forEach((b) => (b.onclick = () => { cat = b.dataset.cat2; sh.querySelectorAll('[data-cat2]').forEach((o) => o.classList.toggle('on', o === b)); }));
    $('#go', sh).onclick = async () => { try { await send(cat, $('#why', sh).value); closeSheet(); toast('Tack, anmälan skickad'); } catch (e) { toast(e.message); } };
  });
}

// Betyg: x = { id (community-receptets id), isMine, rating_avg, rating_count }
function ratingBlock(x) {
  return `<div class="section-title"><span>Betyg och kommentarer</span></div>
    <div id="rateBox">${x.isMine ? '<p class="hint">Community-betyget kommer från andra. Ditt eget betyg sätter du under Mitt betyg i receptet.</p>' : `<div id="rateForm">
      <p class="hint" style="margin:0 0 4px">Ditt betyg (tryck på en stjärna):</p>
      <div class="chips" id="stars" style="font-size:26px;gap:2px">${[0, 1, 2, 3, 4, 5].map((n) => `<button type="button" class="chip small" data-star="${n}" aria-label="${n} stjärnor">${n === 0 ? '0' : '☆'}</button>`).join('')}</div>
      <label class="field" style="margin-top:8px">Kommentar (valfritt)<textarea id="cmt" maxlength="500" style="min-height:60px" placeholder="Hur blev det?"></textarea></label>
      <div class="error" id="rErr" hidden></div>
      <button class="btn block" id="rate">Spara betyg</button></div>`}</div>
    <div id="cmts"><p class="hint">Laddar betyg…</p></div>`;
}

function bindRating(sheet, x, reopen) {
    let stars = -1;
    const paint = () => sheet.querySelectorAll('[data-star]').forEach((b) => {
      const n = +b.dataset.star;
      b.classList.toggle('on', n === 0 ? stars === 0 : n <= stars);
      if (n) b.textContent = n <= stars ? '★' : '☆';
    });
    sheet.querySelectorAll('[data-star]').forEach((b) => (b.onclick = () => { stars = +b.dataset.star; paint(); }));
    const rate = $('#rate', sheet);
    if (rate) rate.onclick = async () => {
      const err = $('#rErr', sheet);
      const cmt = $('#cmt', sheet).value.trim();
      if (stars < 0) { err.textContent = 'Välj 0–5 stjärnor'; err.hidden = false; return; }
      const problem = commentProblem(cmt);
      if (problem) { err.textContent = problem; err.hidden = false; return; }
      const p = await ensureProfile();
      if (!p) return reopen();
      try { await community.rate(x.id, stars, cmt); toast('Tack för ditt betyg'); loadCommunity(false); } catch (e) { toast('Misslyckades: ' + e.message); }
      reopen();
    };

    community.listRatings(x.id).then((list) => {
      const box = $('#cmts', sheet);
      if (!box || !box.isConnected) return;
      const mine = list.find((c) => c.isMine);
      if (mine && $('#cmt', sheet)) { stars = mine.stars; $('#cmt', sheet).value = mine.comment || ''; paint(); $('#rate', sheet).textContent = 'Uppdatera betyg'; }
      const shown = list.filter((c) => c.comment || c.isMine);
      box.innerHTML = list.length
        ? `<p class="hint">${list.length} betyg · snitt ${(list.reduce((a, c) => a + c.stars, 0) / list.length).toFixed(1).replace('.', ',')} ★</p>` + shown.map((c) => `
          <div class="card" style="padding:10px 12px;margin-bottom:8px">
            <div style="display:flex;justify-content:space-between;gap:8px"><b>${esc(c.username)}</b><span aria-label="${c.stars} av 5">${starRow(c.stars)}</span></div>
            ${c.comment ? `<p style="margin:6px 0 0;white-space:pre-wrap">${esc(c.comment)}</p>` : ''}
            <div style="text-align:right">${c.isMine || x.isMine ? `<button class="chip small" data-crm="${c.id}">Ta bort</button>` : ''}${c.isMine ? '' : ` <button class="chip small" data-crep="${c.id}">Anmäl</button>`}</div>
          </div>`).join('')
        : '<p class="hint">Inga betyg än.</p>';
      box.querySelectorAll('[data-crm]').forEach((b) => (b.onclick = async () => {
        if (!(await confirmSheet('Ta bort kommentaren och betyget?', 'Ta bort'))) return reopen();
        try { await community.removeRating(b.dataset.crm); toast('Borttaget'); loadCommunity(false); } catch (e) { toast(e.message); }
        reopen();
      }));
      box.querySelectorAll('[data-crep]').forEach((b) => (b.onclick = () => reportSheet('Anmäl kommentar', 'Kommentarer som anmäls av flera döljs automatiskt.',
        (cat) => community.reportRating(b.dataset.crep, cat), () => reopen())));
    }).catch((e) => {
      const box = $('#cmts', sheet);
      if (!box) return;
      if (community.isRatingsMissing(e)) {
        box.innerHTML = '<p class="error">Betyg är inte aktiverat i databasen än. Kör filen supabase/betyg.sql i Supabase (SQL Editor) så dyker stjärnorna upp.</p>';
        const form = $('#rateForm', sheet); if (form) form.hidden = true;
      } else box.innerHTML = `<p class="hint">Kunde inte hämta betyg (${esc(e.message)}).</p>`;
    });
}

function openCommunityRecipe(x) {
  const d = x.data;
  const ext = !!d.imported;
  const url = ext && d.source && /^https?:\/\//i.test(d.source.url) ? d.source.url : '';
  openSheet(`
    <h2>${esc(x.display)}</h2>
    <p class="hint">${ext ? `Från ${esc(d.source?.name || 'extern sajt')} · rekommenderat av ` : ''}${x.isMine ? (ext ? 'dig' : 'Ditt recept') : (ext ? '' : 'av ') + esc(x.username)}${ext ? '' : ` · ${d.servings} portioner`}${starsText(x)}</p>
    ${ext ? `
      ${d.notes ? `<div class="card instructions">${esc(d.notes)}</div>` : ''}
      ${url ? `<a class="btn primary block" style="margin-top:12px;text-decoration:none;display:block;text-align:center" href="${esc(url)}" target="_blank" rel="noopener noreferrer">Öppna hos ${esc(d.source.name || 'källan')} ↗</a>
      <button class="btn block" id="imp" style="margin-top:8px">Importera till mina recept</button>` : ''}
    ` : `
      <button class="btn primary block" id="save">Spara en kopia hos mig</button>
      <div class="section-title"><span>Ingredienser</span></div>
      <ul class="detail-list">${(d.ingredients || []).map(ingLi).join('')}</ul>
      ${d.instructions ? `<div class="section-title"><span>Gör så här</span></div><div class="card instructions">${esc(d.instructions)}</div>` : ''}
    `}
    ${ratingBlock(x)}
    <div class="actions">${x.isMine ? '<button class="btn danger" id="rm">Ta bort från community</button>' : '<button class="btn" id="rep">Anmäl recept</button>'}</div>
  `, (sheet) => {
    const save = $('#save', sheet);
    const communityRating = x.rating_count ? { avg: +x.rating_avg, count: x.rating_count } : null;
    if (save) save.onclick = () => openEditor({ ...d, id: null, image: '', shared: true, sourceUrl: '', communityRating, communityId: x.id }, true);
    const imp = $('#imp', sheet);
    if (imp) imp.onclick = () => openAddChoice(url, { communityRating, communityId: x.id });
    const rm = $('#rm', sheet);
    if (rm) rm.onclick = async () => {
      if (!(await confirmSheet('Ta bort receptet från community?', 'Ta bort'))) return openCommunityRecipe(x);
      try { await community.removeById(x.id); await community.refreshMine(); closeSheet(); loadCommunity(); toast('Borttaget'); } catch (e) { toast(e.message); }
    };
    const rep = $('#rep', sheet);
    if (rep) rep.onclick = () => reportSheet('Anmäl recept', 'Anmäl om innehållet är olämpligt, stötande eller reklam. Recept som anmäls av flera döljs automatiskt.',
      (cat, why) => community.report(x.id, why, cat), () => openCommunityRecipe(x));

    bindRating(sheet, x, () => openCommunityRecipe(x));
  });
}

// ---------- Start ----------
// Startskärmen tonas bort när första vyn är ritad och animationen har spelats klart. Ett tryck hoppar över den.
const SPLASH_MS = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 900;
function hideSplash() {
  const el = document.getElementById('splash');
  if (!el) return;
  const hide = () => { window.splashDone = true; window.applyTheme(); el.style.opacity = '0'; setTimeout(() => el.remove(), 260); };
  el.addEventListener('pointerdown', hide, { once: true });
  const elapsed = el.querySelector('.sp-bowl')?.getAnimations?.()[0]?.currentTime ?? SPLASH_MS;
  setTimeout(() => requestAnimationFrame(hide), Math.max(0, SPLASH_MS - elapsed));
}

lists.initLists({ state, $, esc, uid, openSheet, closeSheet, confirmSheet, toast, save, render, setTab, openHousehold, sendText, enterSub, leaveSub });

// Den som fått en länk och inte använder appen ser bara listan
const usesApp = () => localStorage.getItem('matsedel.v1.recipes') || matchMedia('(display-mode: standalone)').matches || navigator.standalone;
async function startGuest(token) {
  guest = token;
  document.body.classList.add('guest');
  $('#title').textContent = 'Vardag';
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent); // där kan en länk inte öppnas i en app på hemskärmen
  $('#guestBar').innerHTML = `<p><b>Har du Vardag?</b><small>${ios ? 'Klistra in länken under Ny lista' : 'Spara listan bland dina egna'}</small></p><button type="button" class="btn primary" id="guestBtn">${ios ? 'Kopiera länk' : 'Öppna i Vardag'}</button>`;
  $('#guestBar').hidden = false;
  $('#guestBtn').onclick = async () => {
    if (!ios) { sessionStorage.setItem('matsedel.useapp', '1'); return location.reload(); }
    try { await navigator.clipboard.writeText(shared.linkFor(token)); toast('Länken kopierades'); } catch { toast('Kopiera länken från adressfältet'); }
  };
  try { await shared.refresh(token); }
  catch { if (!shared.get(token)) { $('#view').innerHTML = '<div class="empty"><p>Kunde inte hämta listan. Kontrollera nätet och ladda om sidan.</p></div>'; return hideSplash(); } }
  render(); hideSplash();
  poll(() => shared.refresh(token).catch(() => {}));
}
// Delade listor hämtas om medan appen är framme
function poll(fn) {
  setInterval(() => { if (document.visibilityState === 'visible') fn(); }, 10000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') fn(); });
}

(async function start() {
  // Öppnas en länk medan appen redan är igång ändras bara adressen
  window.addEventListener('hashchange', () => { if (/^#[lr]=/.test(location.hash)) location.reload(); });
  const listToken = shared.parseListLink(location.hash);
  if (listToken && !usesApp() && !sessionStorage.getItem('matsedel.useapp')) return startGuest(listToken);
  sessionStorage.removeItem('matsedel.useapp');
  await load();
  sync.initSync({
    localStore: localAdapter,
    onRemoteChange: async () => { await load(); render(); },
  });
  // Appen kan ligga öppen över ett veckoskifte: visa den nya veckan när den tas fram igen
  let shownWeek = weekKey(0);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || weekKey(0) === shownWeek) return;
    shownWeek = weekKey(0); render();
  });
  state.tab = sessionStorage.getItem('matsedel.tab') || 'recipes';
  if (sync.syncState().loggedIn) community.loadProfile().then(() => community.refreshMine()).then(() => { if (state.tab === 'recipes') render(); }).catch(() => {});
  // Ta bort automatiskt hämtade bilder från tidigare version (de kunde bli fel)
  if (state.recipes.some((r) => r.imageCredit?.text?.startsWith('Wikipedia'))) {
    state.recipes.forEach((r) => { if (r.imageCredit?.text?.startsWith('Wikipedia')) { r.image = ''; r.imageCredit = null; } });
    save('recipes');
  }
  if (state.tab === 'community') state.tab = 'recipes';
  if (!['shop', 'week', 'recipes', 'lists'].includes(state.tab)) state.tab = 'recipes';
  setTab(state.tab);
  hideSplash();
  lists.refreshLinks();
  poll(() => lists.refreshLinks(state.openList));
  // Delning till appen (Android share target): ?url=... eller ?text=... med en länk
  const params = new URLSearchParams(location.search);
  const shared_ = params.get('url') || (params.get('text') || '').match(/https?:\/\/\S+/)?.[0];
  // Delad receptlänk som öppnats direkt (#r=...)
  if (listToken) {
    history.replaceState(null, '', location.pathname);
    lists.openLink(listToken);
  } else if (shared_ && shared.parseListLink(shared_)) { // länken delad till appen från t.ex. Meddelanden
    history.replaceState(null, '', location.pathname);
    lists.openLink(shared.parseListLink(shared_));
  } else if (location.hash.startsWith('#r=')) {
    try {
      const r = await parseRecipeLink(location.hash);
      history.replaceState(null, '', location.pathname);
      if (r) openEditor({ ...r, id: null }, true);
    } catch { toast('Kunde inte läsa receptlänken'); }
  } else if (shared_) {
    history.replaceState(null, '', location.pathname);
    openAddChoice();
    $('#impUrl').value = shared_;
  }
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
