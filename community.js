// Community: publika recept som alla inloggade användare kan bläddra bland och spara en kopia av.
// Bara ett aktivt val per recept. Inga bilder, hushåll eller e-post skickas.

import { api, currentUserId } from './sync.js';
import { usernameProblem } from './moderation.js';

const MINE_KEY = 'matsedel.community.mine'; // lokala recept-id:n som är publicerade
const PAGE = 30;

let profile = null; // { username, default_public }
export const mine = new Set(JSON.parse(localStorage.getItem(MINE_KEY) || '[]'));
const saveMine = () => localStorage.setItem(MINE_KEY, JSON.stringify([...mine]));

export async function loadProfile() {
  const uid = currentUserId();
  if (!uid) return null;
  const rows = await api(`/rest/v1/profiles?select=username,default_public&user_id=eq.${uid}`);
  profile = rows[0] || null;
  return profile;
}
export const getProfile = () => profile;

export async function saveProfile(username, defaultPublic = false) {
  const u = username.trim().toLowerCase();
  const prob = usernameProblem(u);
  if (prob) throw new Error(prob);
  try {
    await api('/rest/v1/profiles?on_conflict=user_id', {
      method: 'POST', body: { user_id: currentUserId(), username: u, default_public: defaultPublic, rules_accepted_at: new Date().toISOString() },
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    });
  } catch (e) {
    if (/duplicate|unique/i.test(e.message)) throw new Error('Användarnamnet är upptaget');
    if (/rules_accepted_at|column/i.test(e.message)) throw new Error('Databasen saknar communityreglerna. Kör moderation.sql i Supabase.');
    throw e;
  }
  profile = { username: u, default_public: defaultPublic };
  return profile;
}

const SOURCE_NAMES = { 'koket.se': 'Köket.se', 'ica.se': 'ICA.se', 'arla.se': 'Arla.se', 'coop.se': 'Coop.se', 'mathem.se': 'Mathem.se', 'zeta.nu': 'Zeta.nu', 'tasteline.com': 'Tasteline.com' };

export function sourceName(url) {
  try {
    const host = new URL(url).hostname.replace(/^www\./, '');
    const key = Object.keys(SOURCE_NAMES).find((k) => host === k || host.endsWith('.' + k));
    return key ? SOURCE_NAMES[key] : host;
  } catch { return 'källan'; }
}

// Importerade recept delas bara som länk: namn, källa och en egen kommentar.
// Ingredienser, instruktioner och bilder tillhör källsajten och delas aldrig.
export function isImported(r) { return !!(r.imported || r.importedFrom || r.sourceUrl); }

export function publicData(r) {
  const base = {
    name: r.name, servings: r.servings, ingredients: r.ingredients,
    base: r.base || null, protein: r.protein || '', kind: r.kind || 'mat',
  };
  if (!isImported(r)) return { ...base, instructions: r.instructions || '' };
  const url = /^https?:\/\//i.test(r.importedFrom || '') ? r.importedFrom : /^https?:\/\//i.test(r.sourceUrl || '') ? r.sourceUrl : '';
  return { name: r.name, kind: r.kind || 'mat', imported: true, notes: (r.notes || '').trim().slice(0, 500), source: url ? { url, name: sourceName(url) } : null };
}

export async function publish(r, protein) {
  await api('/rest/v1/public_recipes?on_conflict=owner,local_id', {
    method: 'POST',
    body: { owner: currentUserId(), local_id: r.id, name: r.name.slice(0, 120), kind: r.kind === 'bak' ? 'bak' : 'mat', protein: protein || '', data: publicData(r) },
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
  });
  mine.add(r.id); saveMine();
}

export async function unpublish(localId) {
  await api(`/rest/v1/public_recipes?owner=eq.${currentUserId()}&local_id=eq.${encodeURIComponent(localId)}`, { method: 'DELETE' });
  mine.delete(localId); saveMine();
}

// Uppdatera mina publicerade id:n från servern (om de ändrats på annan enhet)
export async function refreshMine() {
  let rows;
  try { rows = await api(`/rest/v1/public_recipes?select=local_id,rating_avg,rating_count&owner=eq.${currentUserId()}`); }
  catch { rows = await api(`/rest/v1/public_recipes?select=local_id&owner=eq.${currentUserId()}`); } // innan betyg.sql är körd
  mine.clear(); rows.forEach((x) => mine.add(x.local_id)); saveMine();
  myRatings = {};
  rows.forEach((x) => { if (x.rating_count) myRatings[x.local_id] = { avg: +x.rating_avg, count: x.rating_count }; });
  localStorage.setItem(RATINGS_KEY, JSON.stringify(myRatings));
}

// Betyg för ett lokalt recept: från min publicerade kopia, annars från community-receptet det kopierades från
const RATINGS_KEY = 'matsedel.community.ratings';
let myRatings = (() => { try { return JSON.parse(localStorage.getItem(RATINGS_KEY)) || {}; } catch { return {}; } })();
export function localRating(r) {
  return myRatings[r.id] || (r.communityRating?.count ? r.communityRating : null);
}

// kind: 'mat' | 'bak' | 'extern' (rekommenderade externa recept, bara länkar). sort: 'top' | 'az' | 'new'
export async function list({ q = '', kind = 'mat', protein = '', page = 0, sort = 'top' } = {}) {
  let path = '/rest/v1/public_recipes?select=id,owner,name,kind,protein,data,created_at,rating_avg,rating_count,profiles(username)';
  path += kind === 'extern' ? '&data->>imported=eq.true' : `&kind=eq.${kind}&data->>imported=is.null`;
  if (protein && kind !== 'extern') path += `&protein=eq.${encodeURIComponent(protein)}`;
  if (q.trim()) path += `&name=ilike.${encodeURIComponent('*' + q.trim().replace(/[*,()]/g, ' ') + '*')}`;
  const tail = `&limit=${PAGE}&offset=${page * PAGE}`;
  let rows;
  try {
    noRatings = false;
    rows = await api(path + `&order=${sort === 'top' ? 'rating_avg.desc.nullslast,rating_count.desc,name.asc' : sort === 'az' ? 'name.asc' : 'created_at.desc'}` + tail);
  } catch (e) {
    if (!/rating/i.test(e.message)) throw e;
    noRatings = true;
    // betyg.sql inte körd än: visa utan betyg
    rows = await api(path.replace(',rating_avg,rating_count', '') + `&order=${sort === 'az' ? 'name.asc' : 'created_at.desc'}` + tail);
  }
  // Samma namn flera gånger: visa användarnamnet
  const count = {};
  rows.forEach((x) => (count[x.name.toLowerCase()] = (count[x.name.toLowerCase()] || 0) + 1));
  return rows.map((x) => ({
    ...x,
    username: x.profiles?.username || '',
    display: count[x.name.toLowerCase()] > 1 ? `${x.name} (${x.profiles?.username || 'okänd'})` : x.name,
    isMine: x.owner === currentUserId(),
  }));
}
export const PAGE_SIZE = PAGE;

export async function report(id, reason, category = 'annat') {
  try {
    await api('/rest/v1/reports', { method: 'POST', body: { recipe_id: id, reason: (reason || '').slice(0, 300), category }, headers: { Prefer: 'return=minimal' } });
  } catch (e) {
    if (!/duplicate|unique/i.test(e.message)) throw e; // redan anmält = ok
  }
}

export async function removeById(id) {
  await api(`/rest/v1/public_recipes?id=eq.${id}&owner=eq.${currentUserId()}`, { method: 'DELETE' });
}

// ---- Betyg och kommentarer (supabase/betyg.sql) ----
let noRatings = false;
export const ratingsMissing = () => noRatings;
// Felet när betyg.sql inte är körd (tabellen eller kolumnerna saknas)
export function isRatingsMissing(e) {
  const m = String(e?.message || e);
  const hit = /ratings|rating_avg|schema cache|does not exist|42P01|PGRST20/i.test(m);
  if (hit) noRatings = true;
  return hit;
}
export async function listRatings(recipeId) {
  const rows = await api(`/rest/v1/ratings?select=id,user_id,stars,comment,updated_at,profiles(username)&recipe_id=eq.${recipeId}&order=updated_at.desc&limit=100`);
  const me = currentUserId();
  return rows.map((x) => ({ ...x, username: x.profiles?.username || 'okänd', isMine: x.user_id === me }));
}

export async function rate(recipeId, stars, comment) {
  await api('/rest/v1/ratings?on_conflict=recipe_id,user_id', {
    method: 'POST',
    body: { recipe_id: recipeId, user_id: currentUserId(), stars: Math.max(0, Math.min(5, stars | 0)), comment: (comment || '').trim().slice(0, 500) },
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
  });
}

export async function removeRating(id) {
  await api(`/rest/v1/ratings?id=eq.${id}`, { method: 'DELETE' });
}

export async function reportRating(id, category = 'annat') {
  try {
    await api('/rest/v1/rating_reports', { method: 'POST', body: { rating_id: id, category }, headers: { Prefer: 'return=minimal' } });
  } catch (e) {
    if (!/duplicate|unique/i.test(e.message)) throw e;
  }
}
