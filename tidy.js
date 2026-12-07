// Förfina recepttext: bara form (versaler, mellanslag, radbrytning, numrering).
// Ändrar aldrig siffror, mängder eller ord.

const cap = (s) => s.charAt(0).toLocaleUpperCase('sv-SE') + s.slice(1);
const squeeze = (s) => s.replace(/\s+/g, ' ').trim();

export function tidyIngredientName(name) {
  return cap(squeeze(String(name || '')).replace(/\s+,/g, ','));
}

const ABBR = /(?:^|\s)(ca|t\.ex|bl\.a|ev|resp|ung|dvs|osv|kl|max)\.$/i;
// Dela ett stycke i meningar, men inte efter förkortningar eller före siffror
function splitSentences(text) {
  const parts = text.split(/(?<=[.!?])\s+/);
  const out = [];
  for (const p of parts) {
    const prev = out[out.length - 1];
    if (prev && (ABBR.test(prev) || /^\d/.test(p))) out[out.length - 1] = prev + ' ' + p;
    else out.push(p);
  }
  return out;
}

export function tidyInstructions(text) {
  const raw = String(text || '').replace(/\r/g, '').trim();
  if (!raw) return '';
  // 1) rader; ett enda långt stycke delas vid meningsslut följt av stor bokstav
  let lines = raw.split(/\n+/).map(squeeze).filter(Boolean);
  if (lines.length === 1) lines = splitSentences(lines[0]);
  // 2) ta bort befintlig numrering/punkter, stor bokstav, punkt på slutet
  let n = 0;
  return lines.map((l) => {
    let t = l.replace(/^(\d+\s*[.):]|[-•*–]|steg\s*\d+\s*[.:)]?)\s*/i, '').trim();
    if (!t) return '';
    const heading = t.endsWith(':') || (t === t.toUpperCase() && /[A-ZÅÄÖ]/.test(t) && t.length < 40);
    if (heading) return '\n' + cap(t);
    t = cap(t);
    if (!/[.!?:)]$/.test(t)) t += '.';
    return `${++n}. ${t}`;
  }).filter(Boolean).join('\n').trim();
}

// ---------- Varunamn: städa bort kommentarer och tillagningsanvisningar ----------
// Text efter komma/inom parentes som bara beskriver hur varan ska förberedas eller användas.
const PREP_WORD = /^(ner|ned|upp|fin|grov)?(delad|delat|delade|skuren|skuret|skurna|hackad|hackat|hackade|skivad|skivat|skivade|tärnad|tärnat|tärnade|strimlad|strimlat|strimlade|riven|rivet|rivna|pressad|pressade|krossad|krossade|skalad|skalade|urkärnad|urkärnade|rensad|rensade|mosad|mixad|smält|smälta|kokt|kokta|stekt|stekta|rumsvarm|rumsvarmt|rumstempererad|kall|kallt|mjuk|mjukt|valfritt|valfri|benfri|skinnfri)$/i;
const PREP_PHRASE = /^(i (bitar|skivor|tärningar|klyftor|strimlor)|till (servering|garnering|stekning|pensling)|att (servera|smaka|steka|pensla)|efter smak|för servering|gärna|om (du|man|så)|ev\b|t\.?\s?ex|ca\b|cirka|några|lite|en skvätt|droppar?|ungefär|eller\b|skinn|delad|delade)/i;
const isPrep = (p) => PREP_WORD.test(p) || PREP_PHRASE.test(p);
const LEAD_ADJ = /^(fin|grov)?(hackad|hackade|riven|rivna|skivad|skivade|tärnad|tärnade|strimlad|strimlade|pressad|stekt|stekta|färsk|färska|fryst|frysta)\s+/i;
const sentence = (s) => { const t = squeeze(s).toLocaleLowerCase('sv-SE'); return t ? cap(t) : ''; };

// Delar upp en ingrediensrad i { name, note, items }:
//  name  – själva varan ("Falukorv" av "falukorv, nerdelat")
//  note  – det som togs bort (parenteser, "några droppar…", "eller …")
//  items – flera varor på samma rad utan mängd ("bröd, stekt bacon, finhackad persilja"), annars null
export function splitIngredientName(raw, amount = null) {
  let s = squeeze(String(raw || '')).replace(/\s+,/g, ',');
  const notes = [];
  s = s.replace(/\(([^)]*)\)/g, (_, x) => { if (x.trim()) notes.push(x.trim()); return ' '; });
  s = s.replace(/\(.*$/, '');
  const orIdx = s.search(/\s(eller)\s/i);
  if (orIdx > 0) { notes.push(s.slice(orIdx).trim()); s = s.slice(0, orIdx); }
  const parts = s.split(',').map(squeeze).filter(Boolean);
  if (!parts.length) return { name: sentence(raw), note: '', items: null };
  const rest = parts.slice(1);
  const restIsPrep = rest.every(isPrep);
  if (rest.length && !restIsPrep && amount == null) {
    const items = parts.map((p) => sentence(p.replace(LEAD_ADJ, ''))).filter(Boolean);
    return { name: sentence(parts[0]), note: notes.join('; '), items: items.length > 1 ? items : null };
  }
  notes.unshift(...rest);
  return { name: sentence(parts[0]), note: notes.join(', '), items: null };
}

// Visningsnamn i inköpslistan: bara varan, utan tillagningsord i början
export function shopName(raw) {
  return sentence(splitIngredientName(raw, 1).name.replace(LEAD_ADJ, '')) || sentence(raw);
}

// Rubrikrader bland ingredienserna ("Till servering", "Sås:", "Topping") är inga varor
const HEAD_RE = /^(till servering|servering|serveras med|servera med|att servera|tillbehör|garnering|till garnering|garnityr|topping|toppning|sås|såsen|dressing|marinad|fyllning|deg|degen|smet|glasyr|frosting|kräm|botten|täcke|crumble|smul|till pensling|pensling|gräddsås|salsa|röra|till stekning|till formen|till sallad)$/i;
const OPTIONAL_HEAD = /servering|serveras|servera|tillbehör|garner|garnityr/i;
export function ingredientHeading(i) {
  if (!i || i.amount != null) return null;
  const n = squeeze(String(i.name || '')).replace(/[:.]+$/, '');
  if (!n) return null;
  if (/:$/.test(String(i.name).trim()) || HEAD_RE.test(n)) return { title: cap(n.toLocaleLowerCase('sv-SE')), optional: OPTIONAL_HEAD.test(n) };
  return null;
}

// Salt och peppar finns alltid hemma: tas inte med i inköpslistan (receptet ändras inte)
const BASIC_WORDS = new Set(['salt', 'peppar', 'svartpeppar', 'vitpeppar', 'havssalt', 'flingsalt', 'grovsalt', 'bordssalt', 'finsalt', 'mineralsalt',
  'och', '&', '+', 'nymalen', 'nymald', 'malen', 'mald', 'grovmalen', 'efter', 'smak', 'lite', 'en', 'nypa', 'krm']);
export function isSaltOrPepper(name) {
  const words = String(name || '').toLocaleLowerCase('sv-SE').replace(/\(.*?\)/g, ' ').replace(/,.*$/, '').split(/[\s/]+/).filter(Boolean);
  return words.length > 0 && words.some((w) => /salt|peppar/.test(w)) && words.every((w) => BASIC_WORDS.has(w));
}
