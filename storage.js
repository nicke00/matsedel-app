// Lagringslager. Allt annat i appen pratar bara med detta objekt,
// så att localStorage senare kan bytas mot en databas (t.ex. Supabase/Firebase gratisnivå)
// genom att skriva en ny adapter med samma async-metoder.

const PREFIX = 'matsedel.v1.';

const localAdapter = {
  async get(key, fallback) {
    try {
      const raw = localStorage.getItem(PREFIX + key);
      return raw == null ? fallback : JSON.parse(raw);
    } catch {
      return fallback;
    }
  },
  async set(key, value) {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  },
  async keys() {
    return Object.keys(localStorage)
      .filter((k) => k.startsWith(PREFIX))
      .map((k) => k.slice(PREFIX.length));
  },
};

let adapter = localAdapter;

export const storage = {
  use(newAdapter) { adapter = newAdapter; },
  get: (key, fallback) => adapter.get(key, fallback),
  set: (key, value) => adapter.set(key, value),

  // Hela datamängden, för backup/export och framtida synk
  async exportAll() {
    const out = {};
    for (const k of await adapter.keys()) out[k] = await adapter.get(k);
    return { app: 'matsedel', version: 1, exportedAt: new Date().toISOString(), data: out };
  },
  async importAll(dump) {
    if (!dump || dump.app !== 'matsedel' || !dump.data) throw new Error('Okänt filformat');
    for (const [k, v] of Object.entries(dump.data)) await adapter.set(k, v);
  },
};

// Be webbläsaren att inte rensa lagringen automatiskt (stöds i de flesta mobilwebbläsare)
if (navigator.storage && navigator.storage.persist) {
  navigator.storage.persist().catch(() => {});
}
