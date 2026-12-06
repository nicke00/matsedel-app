// Tolka, skala och slå ihop ingredienser.

const UNITS = {
  // vikt (bas: g)
  g: { fam: 'mass', f: 1 }, gram: { fam: 'mass', f: 1, as: 'g' },
  hg: { fam: 'mass', f: 100 }, kg: { fam: 'mass', f: 1000 },
  // volym (bas: ml)
  ml: { fam: 'vol', f: 1 }, cl: { fam: 'vol', f: 10 }, dl: { fam: 'vol', f: 100 },
  l: { fam: 'vol', f: 1000 }, liter: { fam: 'vol', f: 1000, as: 'l' },
  krm: { fam: 'vol', f: 1, keep: true }, tsk: { fam: 'vol', f: 5, keep: true },
  msk: { fam: 'vol', f: 15, keep: true },
  // styck m.m.
  st: {}, stk: { as: 'st' }, styck: { as: 'st' }, förp: {}, förpackning: { as: 'förp' },
  paket: { as: 'förp' }, pkt: { as: 'förp' }, burk: { as: 'förp' }, burkar: { as: 'förp' },
  klyfta: {}, klyftor: { as: 'klyfta' }, nypa: {}, kruka: {}, krukor: { as: 'kruka' },
  knippe: {}, påse: {}, påsar: { as: 'påse' }, skiva: {}, skivor: { as: 'skiva' },
  ask: {}, askar: { as: 'ask' }, flaska: {}, tärning: {}, tärningar: { as: 'tärning' },
  bit: {}, bitar: { as: 'bit' }, kvist: {}, kvistar: { as: 'kvist' },
  port: {}, portion: { as: 'port' }, portioner: { as: 'port' }, 'port.': { as: 'port' },
  skvätt: {}, skvättar: { as: 'skvätt' }, droppe: {}, droppar: { as: 'droppe' }, näve: {}, nävar: { as: 'näve' },
  blad: {}, stjälk: {}, stjälkar: { as: 'stjälk' }, huvud: {}, huvuden: { as: 'huvud' }, krm: { fam: 'vol', f: 1, keep: true },
  // engelska varianter från utländska receptsidor
  tbsp: { conv: ['msk', 1] }, tsp: { conv: ['tsk', 1] },
  cup: { conv: ['dl', 2.4] }, cups: { conv: ['dl', 2.4] },
  oz: { conv: ['g', 28] }, lb: { conv: ['g', 454] },
};

const FRACTIONS = { '½': 0.5, '¼': 0.25, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': 0.125 };

export function canonicalUnit(u) {
  if (!u) return '';
  const k = u.toLowerCase().replace(/\.$/, '');
  const def = UNITS[k];
  if (!def) return u;
  return def.as || k;
}

function parseNumber(s) {
  s = s.trim();
  let total = 0;
  for (const part of s.split(/\s+/)) {
    if (FRACTIONS[part] != null) total += FRACTIONS[part];
    else if (/^\d+\/\d+$/.test(part)) { const [a, b] = part.split('/'); total += +a / +b; }
    else if (/^\d+[½¼¾⅓⅔⅛]$/.test(part)) total += parseFloat(part) + FRACTIONS[part.slice(-1)];
    else total += parseFloat(part.replace(',', '.'));
  }
  return isNaN(total) ? null : total;
}

// "ca 1 ½ dl vispgrädde" -> { amount: 1.5, unit: 'dl', name: 'vispgrädde' }
export function parseIngredientLine(line) {
  let s = String(line).replace(/\s+/g, ' ').trim();
  if (!s) return null;
  s = s.replace(/^[-•*–]\s*/, '').replace(/^(ca\.?|cirka|ungefär)\s+/i, '');
  const num = '(?:\\d+\\/\\d+|\\d+[.,]?\\d*(?:\\s*[½¼¾⅓⅔⅛]|\\s+\\d+\\/\\d+)?|[½¼¾⅓⅔⅛])';
  const re = new RegExp(`^(${num})(?:\\s*[-–]\\s*(${num}))?\\s*(.*)$`);
  const m = s.match(re);
  let amount = null, rest = s;
  if (m) {
    const a = parseNumber(m[1]);
    const b = m[2] ? parseNumber(m[2]) : null;
    amount = b != null && a != null ? b : a; // "2-3 st" -> räkna med det högre
    rest = m[3];
  }
  let unit = '';
  const um = rest.match(/^([A-Za-zåäöÅÄÖ]+\.?)\s+(.*)$/);
  if (um && UNITS[um[1].toLowerCase().replace(/\.$/, '')]) {
    unit = um[1].replace(/\.$/, '');
    rest = um[2];
  }
  const def = UNITS[unit.toLowerCase()];
  if (def && def.conv) {
    // engelska enheter -> metriskt
    if (amount != null) amount *= def.conv[1];
    unit = def.conv[0];
  }
  return { amount, unit: canonicalUnit(unit), name: rest.trim() };
}

export function formatAmount(n) {
  if (n == null || n === '') return '';
  const r = Math.round(n * 100) / 100;
  const whole = Math.floor(r);
  const frac = r - whole;
  const map = [[0.25, '¼'], [0.5, '½'], [0.75, '¾'], [1 / 3, '⅓'], [2 / 3, '⅔']];
  for (const [v, sym] of map) {
    if (Math.abs(frac - v) < 0.01) return (whole ? whole + ' ' : '') + sym;
  }
  return String(r).replace('.', ',');
}

export function formatIngredient(i) {
  return [formatAmount(i.amount), i.unit, i.name].filter(Boolean).join(' ') + (i.note ? ', ' + i.note : '');
}

function normName(n) {
  return n.toLowerCase().replace(/\(.*?\)/g, '').replace(/,.*$/, '').replace(/\s+/g, ' ').trim();
}

// Välj en läsbar enhet för en mängd i basenheten
function bestUnit(fam, base) {
  if (fam === 'mass') {
    if (base >= 1000) return { amount: Math.round(base / 10) / 100, unit: 'kg' };
    return { amount: base >= 100 ? Math.round(base / 10) * 10 : Math.round(base), unit: 'g' };
  }
  const q = (x) => Math.round(x * 4) / 4; // närmaste kvart
  if (base >= 1000) return { amount: Math.round(base / 10) / 100, unit: 'l' };
  if (base >= 100) return { amount: q(base / 100), unit: 'dl' };
  if (base >= 15) return { amount: q(base / 15), unit: 'msk' };
  if (base >= 5) return { amount: q(base / 5), unit: 'tsk' };
  return { amount: q(base), unit: 'krm' };
}

// Gör om en rad till gram om det går (för att kunna summera t.ex. "2 st" och "300 g")
function toGrams(it, info) {
  if (it.amount == null || !info) return null;
  const unit = canonicalUnit(it.unit).toLowerCase();
  const def = UNITS[unit];
  if (def?.fam === 'mass') return it.amount * def.f;
  if (def?.fam === 'vol' && info.gPerMl) return it.amount * def.f * info.gPerMl;
  if ((!unit || unit === 'st') && info.gPerPiece) return it.amount * info.gPerPiece;
  return null;
}

// items: [{amount, unit, name, recipe}] -> sammanslagna rader.
// resolve(name) kan ge { key, display, gPerMl, gPerPiece } så att stavningar och böjningar slås ihop.
export function mergeIngredients(items, resolve = () => null) {
  // 1) samla per vara
  const byName = new Map();
  for (const it of items) {
    if (!it.name) continue;
    const info = resolve(it.name);
    const nk = info ? info.key : normName(it.name);
    // visa användarens eget namn (första förekomsten), aldrig ett annat varunamn
    if (!byName.has(nk)) byName.set(nk, { info, name: it.name.trim(), rows: [] });
    byName.get(nk).rows.push(it);
  }
  const out = [];
  for (const [nk, { info, name, rows }] of byName) {
    const recipesOf = (rs) => [...new Set(rs.map((r) => r.recipe).filter(Boolean))];
    const fams = new Set(rows.filter((r) => r.amount != null).map((r) => UNITS[canonicalUnit(r.unit).toLowerCase()]?.fam || 'u:' + canonicalUnit(r.unit).toLowerCase().replace(/^st$/, '')));
    // 2) olika enheter för samma vara: räkna om allt till gram om det går
    if (fams.size > 1 && info) {
      const grams = rows.map((r) => (r.amount == null ? 0 : toGrams(r, resolve(r.name) || info)));
      if (grams.every((g) => g != null)) {
        const { amount, unit } = bestUnit('mass', grams.reduce((a, b) => a + b, 0));
        out.push({ key: nk + '|mass', name, amount, unit, recipes: recipesOf(rows), src: rows, optional: rows.every((r) => r.optional) });
        continue;
      }
    }
    // 3) annars: en rad per enhetsfamilj
    const groups = new Map();
    // rader utan mängd ("salt") läggs på samma rad som de med mängd
    const firstWithAmount = rows.find((r) => r.amount != null);
    for (const it0 of rows) {
      const it = it0.amount == null && firstWithAmount ? { ...it0, unit: firstWithAmount.unit } : it0;
      const unit = canonicalUnit(it.unit);
      const def = UNITS[unit.toLowerCase()];
      const fam = def && def.fam ? def.fam : 'u:' + (unit.toLowerCase() === 'st' ? '' : unit.toLowerCase());
      let g = groups.get(fam);
      if (!g) { g = { fam, base: 0, hasAmount: false, unit: unit === 'st' ? '' : unit, rows: [] }; groups.set(fam, g); }
      if (it.amount != null && !isNaN(it.amount)) { g.hasAmount = true; g.base += def && def.f ? it.amount * def.f : it.amount; }
      g.rows.push(it);
    }
    for (const g of groups.values()) {
      let amount = g.hasAmount ? g.base : null;
      let unit = g.unit;
      if (g.hasAmount && (g.fam === 'mass' || g.fam === 'vol')) ({ amount, unit } = bestUnit(g.fam, g.base));
      else if (g.hasAmount) amount = Math.ceil(amount * 2 - 0.01) / 2; // styck m.m.: avrunda uppåt till halva
      out.push({ key: nk + '|' + g.fam, name, amount, unit, recipes: recipesOf(g.rows), src: g.rows, optional: g.rows.every((r) => r.optional) });
    }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, 'sv'));
}

// Ungefärlig mängd per portion, för att räkna om "4 port ris" till gram i inköpslistan
const PORTION_G = [[/ris\b|risotto|jasmin|basmati/, 70], [/pasta|spagetti|spaghetti|penne|makaron|tagliatelle|fusilli|farfalle/, 100], [/nudlar/, 80], [/couscous|bulgur|quinoa|matvete|korngryn/, 60], [/potatis/, 200], [/mos\b/, 200]];

// Rätta rader där enheten hamnat i namnet ("Port ris" utan enhet -> 'port' + "ris")
// och räkna om portioner till gram när varan har en känd portionsstorlek.
export function normalizeIngredient(i) {
  let { amount, unit, name } = i;
  name = String(name || '').trim();
  if (!unit) {
    const m = name.match(/^([A-Za-zåäöÅÄÖ]+\.?)\s+(.+)$/);
    if (m && UNITS[m[1].toLowerCase().replace(/\.$/, '')] && !UNITS[m[1].toLowerCase().replace(/\.$/, '')].conv) { unit = canonicalUnit(m[1].replace(/\.$/, '')); name = m[2]; }
  }
  else name = name.replace(/^(port|portion|portioner)\.?\s+/i, ''); // "300 g Port ris"
  if (canonicalUnit(unit) === 'port' && amount != null) {
    const hit = PORTION_G.find(([re]) => re.test(name.toLowerCase()));
    if (hit) { amount = amount * hit[1]; unit = 'g'; }
  }
  return { ...i, amount, unit, name };
}
