// Enkel låtsas-Supabase för webbläsartesterna (bara i minnet, port 8899).
import http from 'node:http';
const users = {}, households = [], members = [], docs = new Map();
let clock = Date.now();
const send = (res, code, body) => { res.writeHead(code, { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*', 'Content-Type': 'application/json' }); res.end(body === undefined ? '' : JSON.stringify(body)); };
http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') return send(res, 204);
  let raw = ''; for await (const c of req) raw += c; const body = raw ? JSON.parse(raw) : null;
  const u = new URL(req.url, 'http://x'); const p = u.pathname;
  const tok = (req.headers.authorization || '').replace('Bearer ', ''); const user = tok.startsWith('tok-') ? tok.slice(4) : null;
  const sess = (email) => ({ access_token: 'tok-' + email, refresh_token: 'ref-' + email, expires_in: 3600, user: { email, id: email } });
  if (p === '/auth/v1/signup') { if (users[body.email]) return send(res, 422, { msg: 'User already registered' }); users[body.email] = body.password; return send(res, 200, sess(body.email)); }
  if (p === '/auth/v1/token' && u.searchParams.get('grant_type') === 'password') return users[body.email] === body.password ? send(res, 200, sess(body.email)) : send(res, 400, { error_description: 'Invalid login credentials' });
  if (p === '/auth/v1/token' && u.searchParams.get('grant_type') === 'refresh_token') return send(res, 200, sess(body.refresh_token.slice(4)));
  if (p === '/auth/v1/verify') return body.token === '123456' ? send(res, 200, sess(body.email)) : send(res, 403, { msg: 'Token has expired or is invalid' });
  if (p === '/auth/v1/logout') return send(res, 204);
  // vardag.sql: listor som delas med länk. Starta med VARDAG=0 för en databas där filen inte är körd.
  const vardag = process.env.VARDAG !== '0'; globalThis.links ||= {};
  const saveDoc = (hh, key, data) => { clock = Math.max(clock + 1, Date.now()); docs.set(hh + '|' + key, { household_id: hh, key, data, deleted: false, updated_at: new Date(clock).toISOString() }); };
  const prefixOf = (hh, id, uid) => ['', `own:${uid}:`].find((x) => docs.get(`${hh}|${x}list:${id}`)?.deleted === false);
  const shared = (l) => {
    const pre = l && prefixOf(l.hh, l.id, l.by); if (pre == null) return null;
    const d = docs.get(`${l.hh}|${pre}list:${l.id}`).data;
    return { edit: l.edit, list: { id: l.id, name: d.name, color: d.color, icon: d.icon }, items: [...docs.values()].filter((x) => x.household_id === l.hh && x.key.startsWith(pre + 'item:') && !x.deleted && x.data.list === l.id).map((x) => ({ id: x.data.id, name: x.data.name, done: !!x.data.done, made: x.data.made, updatedAt: x.data.updatedAt })) };
  };
  if (vardag && p === '/rest/v1/rpc/shared_list') return send(res, 200, shared(links[body.p_token]));
  if (vardag && p === '/rest/v1/rpc/shared_list_put') {
    const l = links[body.p_token]; const pre = l && prefixOf(l.hh, l.id, l.by); if (pre == null) return send(res, 200, null);
    if (!l.edit) return send(res, 400, { message: 'Listan går bara att läsa' });
    for (const it of body.p_items) { const cur = docs.get(`${l.hh}|${pre}item:${it.id}`); const t = Date.now();
      if (!cur) saveDoc(l.hh, `${pre}item:${it.id}`, { id: it.id, list: l.id, name: it.name, done: !!it.done, made: t, updatedAt: t });
      else if (!cur.deleted) saveDoc(l.hh, cur.key, { ...cur.data, done: !!it.done, updatedAt: t }); }
    return send(res, 200, shared(l));
  }
  if (!user) return send(res, 401, { message: 'no auth' });
  if (vardag && p === '/rest/v1/rpc/vardag_ready') return send(res, 200, true);
  if (vardag && p === '/rest/v1/rpc/create_list_link') { if (prefixOf(body.p_household, body.p_list, user) == null) return send(res, 400, { message: 'Listan finns inte i molnet än' }); let t = Object.keys(links).find((k) => links[k].id === body.p_list && links[k].hh === body.p_household); t ||= [...Array(32)].map(() => Math.floor(Math.random() * 16).toString(16)).join(''); links[t] = { hh: body.p_household, id: body.p_list, by: links[t]?.by || user, edit: body.p_edit }; return send(res, 200, { token: t, edit: body.p_edit }); }
  if (vardag && p === '/rest/v1/rpc/delete_list_link') { for (const k of Object.keys(links)) if (links[k].id === body.p_list) delete links[k]; return send(res, 204); }
  const mine = households.filter(h => members.some(m => m.h === h.id && m.u === user));
  if (p === '/rest/v1/members' && req.method === 'DELETE') { const h = u.searchParams.get('household_id').slice(3); const i = members.findIndex(m => m.h === h && m.u === user); if (i >= 0) members.splice(i, 1); return send(res, 204); }
  if (p === '/rest/v1/households') return send(res, 200, mine);
  if (p === '/rest/v1/rpc/create_household') { const h = { id: 'h' + households.length, name: body.p_name, invite_code: 'ABC12' + households.length }; households.push(h); members.push({ h: h.id, u: user }); return send(res, 200, h); }
  if (p === '/rest/v1/rpc/join_household') { const h = households.find(x => x.invite_code === body.p_code.trim().toUpperCase()); if (!h) return send(res, 400, { message: 'Okänd kod' }); members.push({ h: h.id, u: user }); return send(res, 200, h); }
  if (p === '/rest/v1/docs' && req.method === 'POST') { const saved = []; for (const r of body) { if (!mine.some(h => h.id === r.household_id)) return send(res, 403, { message: 'rls' }); clock = Math.max(clock + 1, Date.now()); const d = { ...r, updated_at: new Date(clock).toISOString() }; docs.set(r.household_id + '|' + r.key, d); saved.push({ key: d.key, updated_at: d.updated_at }); } return /return=representation/.test(req.headers.prefer || '') ? send(res, 201, saved) : send(res, 201); }
  if (p === '/rest/v1/docs') {
    const hh = u.searchParams.get('household_id').slice(3); const gt = u.searchParams.get('updated_at');
    if (!mine.some(h => h.id === hh)) return send(res, 200, []);
    let rows = [...docs.values()].filter(d => d.household_id === hh && (!gt || d.updated_at > gt.slice(3)) && (!d.key.startsWith('own:') || d.key.startsWith(`own:${user}:`))).sort((a, b) => a.updated_at.localeCompare(b.updated_at));
    return send(res, 200, rows.slice(0, 500).map(({ key, data, deleted, updated_at }) => ({ key, data, deleted, updated_at })));
  }
  globalThis.profiles ||= {}; globalThis.pubs ||= [];
  if (p === '/rest/v1/profiles' && req.method === 'GET') { const uid = u.searchParams.get('user_id').slice(3); return send(res, 200, profiles[uid] ? [profiles[uid]] : []); }
  if (p === '/rest/v1/profiles') { if (Object.entries(profiles).some(([k, v]) => v.username === body.username && k !== user)) return send(res, 409, { message: 'duplicate key value violates unique constraint' }); profiles[user] = { username: body.username, default_public: body.default_public }; return send(res, 201); }
  if (p === '/rest/v1/public_recipes' && req.method === 'POST') { const i = pubs.findIndex(x => x.owner === user && x.local_id === body.local_id); const row = { id: 'p' + Math.random().toString(36).slice(2), ...body, owner: user, created_at: new Date().toISOString(), hidden: false }; if (i >= 0) pubs[i] = { ...pubs[i], ...body }; else pubs.push(row); return send(res, 201); }
  if (p === '/rest/v1/public_recipes' && req.method === 'DELETE') { const own = u.searchParams.get('owner').slice(3); const lid = u.searchParams.get('local_id')?.slice(3); const id = u.searchParams.get('id')?.slice(3); globalThis.pubs = pubs.filter(x => !(x.owner === own && (lid ? x.local_id === lid : x.id === id))); return send(res, 204); }
  if (p === '/rest/v1/public_recipes') { let rows = pubs.filter(x => !x.hidden); const own = u.searchParams.get('owner'); if (own) rows = rows.filter(x => x.owner === own.slice(3)); const k = u.searchParams.get('kind'); if (k) rows = rows.filter(x => x.kind === k.slice(3)); const im = u.searchParams.get('data->>imported'); if (im === 'eq.true') rows = rows.filter(x => x.data.imported); if (im === 'is.null') rows = rows.filter(x => !x.data.imported); const ord = u.searchParams.get('order') || ''; if (ord.startsWith('rating')) rows = [...rows].sort((a, b) => (b.rating_avg ?? -1) - (a.rating_avg ?? -1)); if (ord.startsWith('name')) rows = [...rows].sort((a, b) => a.name.localeCompare(b.name)); const nm = u.searchParams.get('name'); if (nm) { const q = nm.slice(6).replace(/\*/g, '').toLowerCase(); rows = rows.filter(x => x.name.toLowerCase().includes(q)); } return send(res, 200, rows.map(x => ({ ...x, profiles: { username: profiles[x.owner]?.username } }))); }
  globalThis.ratings ||= [];
  const recalc = (rid) => { const rs = ratings.filter(r => r.recipe_id === rid); const pr = pubs.find(x => x.id === rid); if (pr) { pr.rating_count = rs.length; pr.rating_avg = rs.length ? rs.reduce((a, r) => a + r.stars, 0) / rs.length : null; } };
  if (p === '/rest/v1/ratings' && req.method === 'POST') { const pr = pubs.find(x => x.id === body.recipe_id); if (pr?.owner === user) return send(res, 400, { message: 'Du kan inte betygsätta ditt eget recept' }); const i = ratings.findIndex(r => r.recipe_id === body.recipe_id && r.user_id === user); const row = { id: 'r' + Math.random().toString(36).slice(2), ...body, user_id: user, updated_at: new Date().toISOString() }; if (i >= 0) ratings[i] = { ...ratings[i], ...body }; else ratings.push(row); recalc(body.recipe_id); return send(res, 201); }
  if (p === '/rest/v1/ratings' && req.method === 'DELETE') { const id = u.searchParams.get('id').slice(3); const r = ratings.find(x => x.id === id); globalThis.ratings = ratings.filter(x => x.id !== id); if (r) recalc(r.recipe_id); return send(res, 204); }
  if (p === '/rest/v1/ratings') { const rid = u.searchParams.get('recipe_id').slice(3); return send(res, 200, ratings.filter(r => r.recipe_id === rid).map(r => ({ ...r, profiles: { username: profiles[r.user_id]?.username } }))); }
  if (p === '/rest/v1/rating_reports') { globalThis.rreps = (globalThis.rreps || 0) + 1; return send(res, 201); }
  if (p === '/rest/v1/reports') { globalThis.reps = (globalThis.reps || 0) + 1; return send(res, 201); }
  send(res, 404, { message: 'nope ' + p });
}).listen(8899);
