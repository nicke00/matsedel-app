// Synk mot Supabase. Telefonen är alltid primär lagring; detta skickar ändringar
// till hushållets databas och hämtar andras ändringar. Senaste ändring vinner, per dokument:
// andras ändringar hämtas alltid innan de egna skickas, så att gammal data inte skriver över ny.
// Pratar direkt med Supabase REST-API (inget extra bibliotek, fungerar offline-först).

import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

const META_KEY = 'matsedel.sync.meta';
const MIRROR_KEY = 'matsedel.sync.docs';
const POLL_MS = 20000;

export const syncConfigured = Boolean(SUPABASE_URL && SUPABASE_KEY);

// meta: { session, household, cursor, dirty: {docKey: när det ändrades (ms)}, lastSync }
let meta = readJson(META_KEY, { dirty: {} });
let mirror = readJson(MIRROR_KEY, {}); // docKey -> { data, deleted, rev } (rev = serverns updated_at som vi senast sett)
let local = null;        // { get, set } för den lokala lagringen
let onRemote = () => {};
let onStatus = () => {};
let timer = null;
let running = null;
let pushTimer = null;

function readJson(k, fb) { try { return JSON.parse(localStorage.getItem(k)) ?? fb; } catch { return fb; } }
const saveMeta = () => localStorage.setItem(META_KEY, JSON.stringify(meta));
const saveMirror = () => localStorage.setItem(MIRROR_KEY, JSON.stringify(mirror));

// ---------- Mappning mellan appens data och dokument ----------
// recipes -> recipe:<id>, plan -> plan:<vecka>, shop.status -> shop:<nyckel>, shop.extras -> extra:<id>
// lists -> list:<id> och item:<id>. Egna listor ("Bara jag") får prefixet own:<användar-id>: och kan bara
// läsas av ägaren. Det skyddet ligger i supabase/vardag.sql: innan den är körd stannar egna listor i telefonen.
const FAMILIES = ['recipes', 'plan', 'shop', 'lists'];
const ownPrefix = () => `own:${currentUserId()}:`;
const listPrefix = (l) => (!l.own ? '' : meta.vardag ? ownPrefix() : null);

function toDocs(key, value) {
  const out = {};
  if (key === 'recipes') (value || []).forEach((r) => (out['recipe:' + r.id] = r));
  if (key === 'plan') Object.entries(value?.weeks || {}).forEach(([w, d]) => { if (d.some((x) => x.length)) out['plan:' + w] = d; });
  if (key === 'shop') {
    Object.entries(value?.status || {}).forEach(([k, s]) => (out['shop:' + k] = { s }));
    (value?.extras || []).forEach((e) => (out['extra:' + e.id] = e));
    (value?.swaps || []).forEach((e) => (out['swap:' + e.id] = e));
  }
  if (key === 'lists') {
    const prefix = {};
    (value?.lists || []).forEach((l) => { prefix[l.id] = listPrefix(l); if (prefix[l.id] != null) out[prefix[l.id] + 'list:' + l.id] = l; });
    (value?.items || []).forEach((i) => { if (prefix[i.list] != null) out[prefix[i.list] + 'item:' + i.id] = i; });
  }
  return out;
}
const familyOf = (docKey) =>
  docKey.startsWith('recipe:') ? 'recipes' : docKey.startsWith('plan:') ? 'plan' : (docKey.startsWith('shop:') || docKey.startsWith('extra:') || docKey.startsWith('swap:')) ? 'shop' : /^(own:[^:]*:)?(list|item):/.test(docKey) ? 'lists' : null;

function fromMirror(family) {
  const live = Object.entries(mirror).filter(([k, d]) => familyOf(k) === family && !d.deleted);
  if (family === 'recipes') return live.map(([, d]) => d.data);
  if (family === 'plan') return { weeks: Object.fromEntries(live.map(([k, d]) => [k.slice(5), d.data])) };
  if (family === 'lists') {
    const mine = live.filter(([k]) => !k.startsWith('own:') || (meta.vardag && k.startsWith(ownPrefix())));
    const of = (kind) => mine.filter(([k]) => k.replace(/^own:[^:]*:/, '').startsWith(kind)).map(([, d]) => d.data);
    return { lists: of('list:'), items: of('item:') };
  }
  const shop = { status: {}, extras: [], swaps: [] };
  live.forEach(([k, d]) => {
    if (k.startsWith('shop:')) shop.status[k.slice(5)] = d.data.s;
    else if (k.startsWith('swap:')) shop.swaps.push(d.data);
    else shop.extras.push(d.data);
  });
  return shop;
}

// Anropas när appen sparar något lokalt: räkna ut vilka dokument som ändrats.
// Jämför med det som låg i telefonen innan (before), inte med molnkopian: annars ser andras
// ändringar, som appen inte hunnit visa, ut som att de ångrats här.
export function noteLocalChange(key, value, before) {
  if (!FAMILIES.includes(key) || !meta.household) return;
  const prev = toDocs(key, before), next = toDocs(key, value);
  const now = Date.now();
  const change = (k, doc) => { mirror[k] = { ...doc, rev: mirror[k]?.rev }; meta.dirty[k] = now; };
  for (const [k, data] of Object.entries(next)) {
    if (!(k in prev) || JSON.stringify(prev[k]) !== JSON.stringify(data)) change(k, { data, deleted: false });
  }
  for (const k of Object.keys(prev)) if (!(k in next)) change(k, { data: null, deleted: true });
  saveMirror(); saveMeta();
  schedulePush();
}

// Ska en egen osänd ändring gälla före molnets rad? Ja om ingen annan ändrat raden sedan vi såg den,
// annars vinner den senaste ändringen.
function localWins(k, row) {
  if (!row || (mirror[k]?.rev && mirror[k].rev === row.updated_at)) return true;
  // osänt från en äldre appversion saknar tid: lita på molnet för inköp, på telefonen för övrigt
  const at = meta.dirty[k] === true ? (familyOf(k) === 'shop' ? 0 : Infinity) : meta.dirty[k];
  return at > Date.parse(row.updated_at);
}

// ---------- HTTP ----------
export async function api(path, { method = 'GET', body, auth = true, headers = {} } = {}) {
  if (auth) await ensureFreshToken();
  const res = await fetch(SUPABASE_URL + path, {
    method,
    headers: {
      apikey: SUPABASE_KEY,
      'Content-Type': 'application/json',
      ...(auth && meta.session ? { Authorization: 'Bearer ' + meta.session.access_token } : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  const json = text ? JSON.parse(text) : null;
  if (!res.ok) {
    const msg = json?.msg || json?.message || json?.error_description || json?.error || 'HTTP ' + res.status;
    const err = new Error(msg); err.status = res.status; throw err;
  }
  return json;
}

function setSession(s) {
  meta.session = s ? {
    access_token: s.access_token,
    refresh_token: s.refresh_token,
    expires_at: Date.now() + (s.expires_in || 3600) * 1000,
    email: s.user?.email || meta.session?.email,
    user_id: s.user?.id || meta.session?.user_id,
  } : null;
  saveMeta();
}

async function ensureFreshToken() {
  const s = meta.session;
  if (!s || Date.now() < s.expires_at - 60000) return;
  const r = await api('/auth/v1/token?grant_type=refresh_token', { method: 'POST', auth: false, body: { refresh_token: s.refresh_token } });
  setSession(r);
}

// ---------- Inloggning ----------
export async function signIn(email, password) {
  const r = await api('/auth/v1/token?grant_type=password', { method: 'POST', auth: false, body: { email, password } });
  setSession(r);
  await loadHousehold().catch((e) => { lastError = e.message || String(e); onStatus(); });
}
export async function signUp(email, password) {
  const r = await api('/auth/v1/signup', { method: 'POST', auth: false, body: { email, password } });
  if (!r?.access_token) throw new Error('Kontot skapades men måste bekräftas via e-post. Stäng av "Confirm email" i Supabase.');
  setSession(r);
  await loadHousehold().catch((e) => { lastError = e.message || String(e); onStatus(); });
}
export async function logout() {
  try { await api('/auth/v1/logout', { method: 'POST' }); } catch { /* ok offline */ }
  stopPolling();
  meta = { dirty: {} }; mirror = {};
  saveMeta(); saveMirror();
  onStatus();
}

// ---------- Hushåll ----------
// Ett konto har alltid ett hushåll: finns inget skapas "Mitt hushåll" automatiskt.
// Har kontot flera hushåll används det som enheten redan använder, annars det äldsta.
async function loadHousehold({ autoCreate = true } = {}) {
  const rows = await api('/rest/v1/households?select=id,name,invite_code,created_at&order=created_at.asc');
  meta.households = rows;
  const keep = meta.household && rows.find((h) => h.id === meta.household.id);
  const pick = keep || rows[0] || null;
  if (!pick && autoCreate) return createHousehold('Mitt hushåll');
  if (pick?.id !== meta.household?.id) { meta.household = pick; mirror = {}; meta.cursor = null; meta.dirty = {}; saveMirror(); }
  else meta.household = pick;
  saveMeta();
  if (meta.household) { await reconcile(); startPolling(); }
  onStatus();
}
export async function createHousehold(name) {
  const h = await api('/rest/v1/rpc/create_household', { method: 'POST', body: { p_name: name } });
  meta.household = h; meta.households = [...(meta.households || []), h];
  meta.cursor = null; meta.dirty = {}; mirror = {};
  saveMeta(); saveMirror();
  await reconcile(); // för över telefonens data
  startPolling();
  onStatus();
}
// Gå med i ett annat hushåll: telefonens data slås ihop med hushållets (inget raderas).
// Ett tidigare hushåll som bara var ditt eget lämnas efter sammanslagningen.
export async function joinHousehold(code) {
  const prev = meta.household;
  const h = await api('/rest/v1/rpc/join_household', { method: 'POST', body: { p_code: code } });
  meta.household = h; meta.cursor = null; meta.dirty = {}; mirror = {};
  saveMeta(); saveMirror();
  await reconcile();
  if (prev && prev.id !== h.id) await mergeHousehold(prev.id).catch(() => {});
  startPolling();
  onStatus();
}

// Hämta dokumenten i ett hushåll, alla eller bara de som ändrats efter en viss tid
async function fetchAllDocs(hh, since = null) {
  const out = [];
  for (;;) {
    const rows = await api(`/rest/v1/docs?select=key,data,deleted,updated_at&household_id=eq.${hh}` +
      (since ? `&updated_at=gt.${encodeURIComponent(since)}` : '') + '&order=updated_at.asc&limit=500');
    out.push(...rows);
    if (rows.length < 500) break;
    since = rows[rows.length - 1].updated_at;
  }
  return out;
}

const EMPTY = { recipes: [], plan: { weeks: {} }, shop: { status: {}, extras: [], swaps: [] }, lists: { lists: [], items: [] } };

// Full avstämning åt båda håll: unionen av telefonens och molnets data.
// Samma recept på båda sidor: senaste ändring (updatedAt) vinner. Något som aldrig synkats raderas inte.
export async function reconcile() {
  try { await doReconcile(); lastError = ''; onStatus(); }
  catch (e) { lastError = e.message || String(e); onStatus(); throw e; }
}
async function doReconcile() {
  if (!meta.household || !meta.session || !local) return;
  while (running) await running.catch(() => {});
  await exclusive(async () => {
    const hh = meta.household?.id;
    if (!hh) return;
    await checkVardag();
    const rows = await fetchAllDocs(hh);
    if (meta.household?.id !== hh) return; // bytt hushåll eller utloggad under tiden
    const known = mirror; // det som senast var synkat, plus egna osända ändringar
    const next = {};
    let cursor = null;
    const byKey = {};
    for (const r of rows) {
      byKey[r.key] = r;
      next[r.key] = { data: r.data, deleted: r.deleted, rev: r.updated_at };
      if (!cursor || r.updated_at > cursor) cursor = r.updated_at;
    }
    // egna osända ändringar och raderingar
    for (const k of Object.keys(meta.dirty)) {
      if (known[k] && localWins(k, byKey[k])) next[k] = known[k];
      else delete meta.dirty[k];
    }
    for (const f of FAMILIES) {
      const docs = toDocs(f, await local.get(f, EMPTY[f]));
      for (const [k, data] of Object.entries(docs)) {
        if (meta.dirty[k]) continue; // redan avgjort ovan
        const remote = next[k];
        const take = (d = data) => { next[k] = { data: d, deleted: false, rev: remote?.rev }; meta.dirty[k] = Date.now(); };
        if (!remote) { take(); continue; }
        // raderat på annan enhet; behåll bara recept och planer som aldrig synkats härifrån
        if (remote.deleted) { if (!known[k] && f !== 'shop' && f !== 'lists') take(); continue; }
        if (JSON.stringify(remote.data) === JSON.stringify(data)) continue;
        if ((f === 'recipes' || f === 'lists') && (data?.updatedAt || 0) > (remote.data?.updatedAt || 0)) { take(); continue; }
        if (f === 'plan' && !known[k] && Array.isArray(remote.data) && Array.isArray(data)) {
          take(remote.data.map((day, i) => {
            const have = new Set((day || []).map((m) => JSON.stringify(m)));
            return [...(day || []), ...((data[i] || []).filter((m) => !have.has(JSON.stringify(m))))];
          }));
        }
      }
    }
    mirror = next; meta.cursor = cursor;
    saveMirror(); saveMeta();
    await showInApp(FAMILIES); // före sändningen, så att telefonen är rätt även om nätet försvinner
    await cycle(); // skicka upp det som saknas i molnet
  });
  onStatus();
}

// Skriv in den synkade datan i telefonens lagring och rita om appen
async function showInApp(families) {
  for (const f of families) await local.set(f, f === 'lists' ? keepLocalOnly(fromMirror(f), await local.get(f, EMPTY.lists)) : fromMirror(f));
  onRemote([...families]);
}

// Listor som molnet inte känner till (egna listor innan vardag.sql är körd) finns bara i telefonen och får inte försvinna
function keepLocalOnly(next, cur) {
  const have = new Set(next.lists.map((l) => l.id));
  const lists = (cur.lists || []).filter((l) => {
    if (have.has(l.id)) return false;
    const prefix = listPrefix(l);
    return prefix == null || !mirror[prefix + 'list:' + l.id];
  });
  const ids = new Set(lists.map((l) => l.id));
  return { lists: [...next.lists, ...lists], items: [...next.items, ...(cur.items || []).filter((i) => ids.has(i.list))] };
}

// Är supabase/vardag.sql körd? Frågas vid varje full avstämning. Vid nätfel behålls det senaste svaret.
async function checkVardag() {
  try { meta.vardag = (await api('/rest/v1/rpc/vardag_ready', { method: 'POST', body: {} })) === true; }
  catch (e) { if (e.status === 404) meta.vardag = false; }
  if (!meta.vardag) for (const k of Object.keys(meta.dirty)) if (k.startsWith('own:')) delete meta.dirty[k];
  saveMeta();
}

// ---------- Listor som delas med länk (supabase/vardag.sql) ----------
const rpc = (name, body, opts) => api('/rest/v1/rpc/' + name, { method: 'POST', body, ...opts });
export async function createListLink(listId, edit) {
  // listan måste finnas i molnet innan den kan delas
  for (let i = 0; i < 3 && Object.keys(meta.dirty).some((k) => familyOf(k) === 'lists'); i++) await syncNow();
  const r = await rpc('create_list_link', { p_household: meta.household.id, p_list: listId, p_edit: edit });
  return { ...r, hh: meta.household.id };
}
export const deleteListLink = (listId) => rpc('delete_list_link', { p_household: meta.household.id, p_list: listId });
// Fungerar utan konto, för den som fått en länk
export const getSharedList = (token) => rpc('shared_list', { p_token: token }, { auth: false });
export const putSharedList = (token, items) => rpc('shared_list_put', { p_token: token, p_items: items }, { auth: false });

// Slå ihop ett annat hushåll (som kontot också är med i) in i det nuvarande, och lämna det sedan
export async function mergeHousehold(otherId) {
  if (!meta.household || otherId === meta.household.id) return;
  const rows = await fetchAllDocs(otherId);
  for (const r of rows) {
    if (r.deleted) continue;
    const cur = mirror[r.key];
    const newer = familyOf(r.key) === 'recipes' && cur && !cur.deleted && (r.data?.updatedAt || 0) > (cur.data?.updatedAt || 0);
    if (!cur || cur.deleted || newer) { mirror[r.key] = { data: r.data, deleted: false, rev: cur?.rev }; meta.dirty[r.key] = Date.now(); }
  }
  saveMirror(); saveMeta();
  await syncNow();
  await showInApp(FAMILIES);
  await api(`/rest/v1/members?household_id=eq.${otherId}&user_id=eq.${currentUserId()}`, { method: 'DELETE' });
  meta.households = (meta.households || []).filter((h) => h.id !== otherId);
  saveMeta(); onStatus();
}
export async function mergeAllHouseholds() {
  for (const h of [...(meta.households || [])]) if (h.id !== meta.household?.id) await mergeHousehold(h.id);
}

// Lämna hushållet: telefonens data finns kvar och appen fortsätter lokalt
export async function leaveHousehold() {
  const hh = meta.household?.id;
  if (hh && currentUserId()) {
    await api(`/rest/v1/members?household_id=eq.${hh}&user_id=eq.${currentUserId()}`, { method: 'DELETE' });
  }
  stopPolling();
  meta.household = null; meta.cursor = null; meta.dirty = {}; mirror = {};
  saveMeta(); saveMirror();
  onStatus();
}

// ---------- Synk ----------
function schedulePush() {
  if (!meta.household) return;
  clearTimeout(pushTimer);
  pushTimer = setTimeout(() => syncNow().catch(() => {}), 800);
}

let lastError = '';

// Kör en synk i taget. Det som ändrats under tiden skickas strax efteråt.
function exclusive(work) {
  running = work()
    .then(() => {
      lastError = '';
      if (Object.keys(meta.dirty).length) schedulePush();
      onStatus();
    })
    .catch((e) => { lastError = e.message || String(e); onStatus(); throw e; })
    .finally(() => { running = null; });
  return running;
}

export function syncNow() {
  if (!meta.household || !meta.session) return Promise.resolve();
  return running || exclusive(cycle);
}

async function cycle() {
  const hh = meta.household?.id;
  if (!hh) return;
  // 1) hämta andras ändringar (lite överlapp för säkerhets skull)
  const since = meta.cursor ? new Date(new Date(meta.cursor).getTime() - 5000).toISOString() : null;
  const rows = await fetchAllDocs(hh, since);
  if (meta.household?.id !== hh) return; // bytt hushåll eller utloggad under tiden
  const touched = new Set();
  for (const r of rows) {
    meta.cursor = r.updated_at;
    if (meta.dirty[r.key]) {
      if (localWins(r.key, r)) continue;
      delete meta.dirty[r.key];
    }
    const cur = mirror[r.key];
    const same = cur && cur.deleted === r.deleted && JSON.stringify(cur.data) === JSON.stringify(r.data);
    mirror[r.key] = { data: r.data, deleted: r.deleted, rev: r.updated_at };
    const f = familyOf(r.key);
    if (!same && f) touched.add(f);
  }
  saveMirror(); saveMeta();
  if (touched.size && local) await showInApp([...touched]);

  // 2) skicka egna ändringar
  const keys = Object.keys(meta.dirty);
  for (let i = 0; i < keys.length; i += 200) {
    const sent = keys.slice(i, i + 200).map((k) => [k, mirror[k]]);
    const saved = await api('/rest/v1/docs?on_conflict=household_id,key&select=key,updated_at', {
      method: 'POST',
      body: sent.map(([k, d]) => ({ household_id: hh, key: k, data: d?.data ?? null, deleted: !!d?.deleted })),
      headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
    });
    if (meta.household?.id !== hh) return;
    const revs = Object.fromEntries((saved || []).map((r) => [r.key, r.updated_at]));
    for (const [k, d] of sent) {
      if (mirror[k] === d) delete meta.dirty[k]; // annars ändrad igen medan vi skickade: skickas nästa gång
      if (mirror[k] && revs[k]) mirror[k].rev = revs[k];
    }
    saveMirror(); saveMeta();
  }
  meta.lastSync = Date.now();
  saveMeta();
}

function startPolling() {
  stopPolling();
  timer = setInterval(() => { if (document.visibilityState === 'visible') syncNow().catch(() => {}); }, POLL_MS);
}
function stopPolling() { clearInterval(timer); timer = null; }

export function currentUserId() {
  if (meta.session?.user_id) return meta.session.user_id;
  try { return JSON.parse(atob(meta.session.access_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).sub || null; } catch { return null; }
}

export function syncState() {
  return {
    configured: syncConfigured,
    loggedIn: !!meta.session,
    vardag: !!meta.vardag, // databasen klarar egna listor och delning med länk
    email: meta.session?.email || '',
    household: meta.household || null,
    pending: Object.keys(meta.dirty).length,
    households: meta.households?.length || (meta.household ? 1 : 0),
    cloudRecipes: Object.entries(mirror).filter(([k, d]) => k.startsWith('recipe:') && !d.deleted && !meta.dirty[k]).length,
    lastSync: meta.lastSync || null,
    error: lastError,
    online: navigator.onLine !== false,
  };
}

export function initSync({ localStore, onRemoteChange, onStatusChange }) {
  local = localStore;
  onRemote = onRemoteChange || onRemote;
  onStatus = onStatusChange || onStatus;
  if (!syncConfigured) return;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') syncNow().catch(() => {});
  });
  window.addEventListener('online', () => syncNow().catch(() => {}));
  window.addEventListener('focus', () => syncNow().catch(() => {})); // datorfönster som får fokus igen
  if (!meta.session) return;
  // Vid start: full avstämning åt båda håll (skapar hushåll om kontot saknar ett)
  loadHousehold().catch((e) => { lastError = e.message || String(e); onStatus(); if (meta.household) startPolling(); });
}
