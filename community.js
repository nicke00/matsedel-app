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

function publicData(r) {
  return {
    name: r.name, servings: r.servings, ingredients: r.ingredients, instructions: r.instructions || '',
    base: r.base || null, protein: r.protein || '', kind: r.kind || 'mat',
  };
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
  const rows = await api(`/rest/v1/public_recipes?select=local_id&owner=eq.${currentUserId()}`);
  mine.clear(); rows.forEach((x) => mine.add(x.local_id)); saveMine();
}

export async function list({ q = '', kind = 'mat', protein = '', page = 0 } = {}) {
  let path = `/rest/v1/public_recipes?select=id,owner,name,kind,protein,data,created_at,profiles(username)&kind=eq.${kind}`;
  if (protein) path += `&protein=eq.${encodeURIComponent(protein)}`;
  if (q.trim()) path += `&name=ilike.${encodeURIComponent('*' + q.trim().replace(/[*,()]/g, ' ') + '*')}`;
  path += `&order=created_at.desc&limit=${PAGE}&offset=${page * PAGE}`;
  const rows = await api(path);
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
