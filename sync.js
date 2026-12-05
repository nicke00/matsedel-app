// Synk mot Supabase. Telefonen är alltid primär lagring; detta skickar ändringar
// till hushållets databas och hämtar andras ändringar. Senaste ändring vinner.
// Pratar direkt med Supabase REST-API (inget extra bibliotek, fungerar offline-först).

import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

const META_KEY = 'matsedel.sync.meta';
const MIRROR_KEY = 'matsedel.sync.docs';
const POLL_MS = 20000;

export const syncConfigured = Boolean(SUPABASE_URL && SUPABASE_KEY);

// meta: { session, household, cursor, dirty: {docKey: true}, lastSync }
let meta = readJson(META_KEY, { dirty: {} });
let mirror = readJson(MIRROR_KEY, {}); // docKey -> { data, deleted }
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
const FAMILIES = ['recipes', 'plan', 'shop'];

function toDocs(key, value) {
  const out = {};
  if (key === 'recipes') (value || []).forEach((r) => (out['recipe:' + r.id] = r));
  if (key === 'plan') Object.entries(value?.weeks || {}).forEach(([w, d]) => { if (d.some((x) => x.length)) out['plan:' + w] = d; });
  if (key === 'shop') {
    Object.entries(value?.status || {}).forEach(([k, s]) => (out['shop:' + k] = { s }));
    (value?.extras || []).forEach((e) => (out['extra:' + e.id] = e));
    (value?.swaps || []).forEach((e) => (out['swap:' + e.id] = e));
  }
  return out;
}
const familyOf = (docKey) =>
  docKey.startsWith('recipe:') ? 'recipes' : docKey.startsWith('plan:') ? 'plan' : (docKey.startsWith('shop:') || docKey.startsWith('extra:') || docKey.startsWith('swap:')) ? 'shop' : null;

function fromMirror(family) {
  const live = Object.entries(mirror).filter(([k, d]) => familyOf(k) === family && !d.deleted);
  if (family === 'recipes') return live.map(([, d]) => d.data);
  if (family === 'plan') return { weeks: Object.fromEntries(live.map(([k, d]) => [k.slice(5), d.data])) };
  const shop = { status: {}, extras: [], swaps: [] };
  live.forEach(([k, d]) => {
    if (k.startsWith('shop:')) shop.status[k.slice(5)] = d.data.s;
    else if (k.startsWith('swap:')) shop.swaps.push(d.data);
    else shop.extras.push(d.data);
  });
  return shop;
}

// Anropas när appen sparar något lokalt: räkna ut vilka dokument som ändrats
export function noteLocalChange(key, value) {
  if (!FAMILIES.includes(key) || !meta.household) return;
  const next = toDocs(key, value);
  for (const [k, data] of Object.entries(next)) {
    const cur = mirror[k];
    if (!cur || cur.deleted || JSON.stringify(cur.data) !== JSON.stringify(data)) {
      mirror[k] = { data, deleted: false };
      meta.dirty[k] = true;
    }
  }
  for (const [k, d] of Object.entries(mirror)) {
    if (familyOf(k) === key && !d.deleted && !(k in next)) {
      mirror[k] = { data: null, deleted: true };
      meta.dirty[k] = true;
    }
  }
  saveMirror(); saveMeta();
  schedulePush();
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

// Hämta alla dokument i ett hushåll
async function fetchAllDocs(hh) {
  const out = [];
  let since = null;
  for (;;) {
    const rows = await api(`/rest/v1/docs?select=key,data,deleted,updated_at&household_id=eq.${hh}` +
      (since ? `&updated_at=gt.${encodeURIComponent(since)}` : '') + '&order=updated_at.asc&limit=500');
    out.push(...rows);
    if (rows.length < 500) break;
    since = rows[rows.length - 1].updated_at;
  }
  return out;
}

const EMPTY = { recipes: [], plan: { weeks: {} }, shop: { status: {}, extras: [], swaps: [] } };

// Full avstämning åt båda håll: unionen av telefonens och molnets data.
// Samma recept på båda sidor: senaste ändring (updatedAt) vinner. Något som aldrig synkats raderas inte.
export async function reconcile() {
  try { await doReconcile(); lastError = ''; onStatus(); }
  catch (e) { lastError = e.message || String(e); onStatus(); throw e; }
}
async function doReconcile() {
  if (!meta.household || !meta.session || !local) return;
  if (running) await running.catch(() => {});
  const known = mirror; // det som senast var synkat
  const rows = await fetchAllDocs(meta.household.id);
  const next = {};
  let cursor = null;
  for (const r of rows) { next[r.key] = { data: r.data, deleted: r.deleted }; if (!cursor || r.updated_at > cursor) cursor = r.updated_at; }
  // lokala raderingar som inte skickats än
  for (const k of Object.keys(meta.dirty)) if (known[k]?.deleted) next[k] = { data: null, deleted: true };
  for (const f of FAMILIES) {
    const docs = toDocs(f, await local.get(f, EMPTY[f]));
    for (const [k, data] of Object.entries(docs)) {
      const remote = next[k];
      const take = () => { next[k] = { data, deleted: false }; meta.dirty[k] = true; };
      if (!remote) { take(); continue; }
      if (remote.deleted) { if (!known[k]) take(); continue; } // raderat på annan enhet; behåll bara det som aldrig synkats
      if (JSON.stringify(remote.data) === JSON.stringify(data)) { delete meta.dirty[k]; continue; }
      if (meta.dirty[k]) { take(); continue; } // egen osänd ändring
      if (f === 'recipes' && (data?.updatedAt || 0) > (remote.data?.updatedAt || 0)) { take(); continue; }
      if (f === 'plan' && !known[k] && Array.isArray(remote.data) && Array.isArray(data)) {
        const merged = remote.data.map((day, i) => {
          const have = new Set((day || []).map((m) => JSON.stringify(m)));
          return [...(day || []), ...((data[i] || []).filter((m) => !have.has(JSON.stringify(m))))];
        });
        next[k] = { data: merged, deleted: false }; meta.dirty[k] = true;
      }
    }
  }
  mirror = next; meta.cursor = cursor;
  saveMirror(); saveMeta();
  await syncNow(); // skicka upp det som saknas i molnet
  for (const f of FAMILIES) await local.set(f, fromMirror(f));
  onRemote([...FAMILIES]);
  onStatus();
}

// Slå ihop ett annat hushåll (som kontot också är med i) in i det nuvarande, och lämna det sedan
export async function mergeHousehold(otherId) {
  if (!meta.household || otherId === meta.household.id) return;
  const rows = await fetchAllDocs(otherId);
  for (const r of rows) {
    if (r.deleted) continue;
    const cur = mirror[r.key];
    const newer = familyOf(r.key) === 'recipes' && cur && !cur.deleted && (r.data?.updatedAt || 0) > (cur.data?.updatedAt || 0);
    if (!cur || cur.deleted || newer) { mirror[r.key] = { data: r.data, deleted: false }; meta.dirty[r.key] = true; }
  }
  saveMirror(); saveMeta();
  await syncNow();
  for (const f of FAMILIES) await local.set(f, fromMirror(f));
  onRemote([...FAMILIES]);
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
export function syncNow(fullReplace = false) {
  if (!meta.household || !meta.session) return Promise.resolve();
  if (running) return running;
  running = (async () => {
    const hh = meta.household.id;
    // 1) skicka egna ändringar
    const keys = Object.keys(meta.dirty);
    if (keys.length) {
      const rows = keys.map((k) => ({ household_id: hh, key: k, data: mirror[k]?.data ?? null, deleted: !!mirror[k]?.deleted }));
      for (let i = 0; i < rows.length; i += 200) {
        await api('/rest/v1/docs?on_conflict=household_id,key', {
          method: 'POST', body: rows.slice(i, i + 200),
          headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
        });
      }
      keys.forEach((k) => delete meta.dirty[k]);
      saveMeta();
    }
    // 2) hämta andras ändringar (lite överlapp för säkerhets skull)
    let since = meta.cursor ? new Date(new Date(meta.cursor).getTime() - 5000).toISOString() : null;
    const touched = new Set();
    if (fullReplace) {
      Object.keys(mirror).forEach((k) => touched.add(familyOf(k)));
      mirror = {};
      FAMILIES.forEach((f) => touched.add(f));
    }
    for (;;) {
      const q = `/rest/v1/docs?select=key,data,deleted,updated_at&household_id=eq.${hh}` +
        (since ? `&updated_at=gt.${encodeURIComponent(since)}` : '') + '&order=updated_at.asc&limit=500';
      const rows = await api(q);
      for (const r of rows) {
        if (meta.dirty[r.key]) continue; // egen osänd ändring vinner tills den skickats
        const cur = mirror[r.key];
        const same = cur && cur.deleted === r.deleted && JSON.stringify(cur.data) === JSON.stringify(r.data);
        if (!same) {
          mirror[r.key] = { data: r.data, deleted: r.deleted };
          const f = familyOf(r.key);
          if (f) touched.add(f);
        }
        meta.cursor = r.updated_at;
      }
      if (rows.length < 500) break;
      since = meta.cursor;
    }
    saveMirror();
    meta.lastSync = Date.now();
    saveMeta();
    // 3) skriv in ändringarna i telefonens lagring och rita om appen
    if (touched.size && local) {
      for (const f of touched) await local.set(f, fromMirror(f));
      onRemote([...touched]);
    }
    lastError = '';
    onStatus();
  })().catch((e) => { lastError = e.message || String(e); onStatus(); throw e; }).finally(() => { running = null; });
  return running;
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
  if (!syncConfigured || !meta.session) return;
  // Vid start: full avstämning åt båda håll (skapar hushåll om kontot saknar ett)
  loadHousehold().catch((e) => { lastError = e.message || String(e); onStatus(); if (meta.household) startPolling(); });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') syncNow().catch(() => {});
  });
  window.addEventListener('online', () => syncNow().catch(() => {}));
  window.addEventListener('focus', () => syncNow().catch(() => {})); // datorfönster som får fokus igen
}
