// Listor som någon delat med länk (#l=<nyckel>). Fungerar utan konto. Senast hämtade version och
// egna bockningar som inte hunnit skickas ligger i telefonen, så att listan går att använda utan nät.
import { getSharedList, putSharedList } from './sync.js';

const KEY = 'matsedel.links'; // nyckel -> { list, edit, items, pending: { id: rad }, ended }
let store = (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } })();
const save = () => localStorage.setItem(KEY, JSON.stringify(store));
const running = {};
let onChange = () => {};
export const onSharedChange = (fn) => { onChange = fn; };

export const linkFor = (token) => `${location.origin}${location.pathname}#l=${token}`;
export const parseListLink = (text) => String(text || '').match(/#l=([a-f0-9]{32})\b/)?.[1] || null;

export const get = (token) => store[token] || null;
export function items(token) {
  const s = store[token];
  if (!s) return [];
  const out = new Map(s.items.map((i) => [i.id, i]));
  for (const p of Object.values(s.pending)) out.set(p.id, { ...out.get(p.id), ...p });
  return [...out.values()];
}
export function forget(token) { delete store[token]; save(); }

export function change(token, item) {
  const s = store[token];
  if (!s || !s.edit || s.ended) return;
  s.pending[item.id] = { id: item.id, name: item.name, done: !!item.done, made: item.made, updatedAt: Date.now() };
  save();
  refresh(token).catch(() => {});
}

// Skicka egna ändringar och hämta listan. Ger null om länken inte gäller längre, kastar vid nätfel.
export function refresh(token) {
  running[token] ||= run(token).finally(() => { delete running[token]; });
  return running[token];
}
async function run(token) {
  let more = true;
  while (more) {
    const sent = Object.values(store[token]?.pending || {}).slice(0, 100);
    let res;
    try {
      res = sent.length ? await putSharedList(token, sent.map(({ id, name, done }) => ({ id, name, done }))) : await getSharedList(token);
    } catch (e) {
      if (!sent.length || !(e.status >= 400 && e.status < 500)) throw e;
      drop(token, sent); // servern tog inte emot raderna (t.ex. bara läsning): visa läget som det är
      res = await getSharedList(token);
    }
    const before = JSON.stringify(store[token]);
    if (!res) {
      if (store[token]) { store[token].ended = true; store[token].pending = {}; }
    } else {
      drop(token, sent);
      store[token] = { list: res.list, edit: res.edit, items: res.items, pending: store[token]?.pending || {} };
    }
    save();
    if (JSON.stringify(store[token]) !== before) onChange(token);
    more = !!res && Object.keys(store[token].pending).length > 0;
  }
  return store[token]?.ended ? null : store[token] || null;
}
function drop(token, sent) {
  const p = store[token]?.pending;
  if (p) for (const x of sent) if (p[x.id] === x) delete p[x.id]; // ändrad igen under tiden: skickas nästa varv
}
