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
