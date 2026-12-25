// Enkla communityregler i appen (samma regler kontrolleras också i databasen, supabase/moderation.sql).
// Ett ordfilter blir aldrig heltäckande; anmälningar och admin-spärr är det viktiga skyddet.

// Ord som inte får förekomma. Kontrolleras som delord i användarnamn och som hela ord i recept.
export const BLOCKED = [
  // svordomar och sexuella ord
  'fuck', 'shit', 'bitch', 'cunt', 'dick', 'cock', 'pussy', 'whore', 'slut', 'porn', 'porr', 'knulla', 'fitta', 'kuk', 'hora', 'jävla', 'javla', 'horunge', 'rape', 'våldta', 'valdta', 'pedo', 'pedofil',
  // hat och nedsättande ord
  'nigger', 'nigga', 'neger', 'faggot', 'fagot', 'retard', 'mongo', 'blatte', 'svartskalle', 'nazi', 'hitler', 'heil', 'kkk', 'judejävel',
  // trakasserier
  'kill yourself', 'kys', 'döda dig',
];
// Namn som kan härma appen eller personal (bara för användarnamn)
const IMPERSONATE = ['admin', 'moderator', 'support', 'official', 'officiell', 'matsedel', 'vardag', 'staff', 'system', 'anthropic', 'claude'];

const fold = (s) => String(s || '').toLowerCase()
  .replace(/0/g, 'o').replace(/1/g, 'i').replace(/3/g, 'e').replace(/4/g, 'a').replace(/5/g, 's').replace(/7/g, 't').replace(/@/g, 'a').replace(/\$/g, 's');

export function usernameProblem(name) {
  const u = String(name || '').trim().toLowerCase();
  if (!/^[a-z0-9_]{3,20}$/.test(u)) return 'Användarnamnet ska vara 3–20 tecken: a–z, 0–9 eller _';
  const f = fold(u);
  const joined = f.replace(/_/g, '');
  const tokens = f.split(/[_\d]+/);
  // långa ord som delord, korta ord bara som egna delar (så att t.ex. "cocktail" går bra)
  const AMBIG = ['cock', 'dick', 'hora', 'kuk', 'kys', 'heil', 'kkk', 'mongo', 'neger'];
  const bad = BLOCKED.map((w) => w.replace(/\s/g, '')).some((w) => (AMBIG.includes(w) ? tokens.includes(w) : joined.includes(w)));
  if (bad || IMPERSONATE.some((w) => joined.includes(w))) return 'Användarnamnet är inte tillåtet';
  return null;
}

const LINK = /https?:\/\/|www\.|[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}|\b[a-z0-9-]+\.(se|com|nu|net|org|io)\b/i;
const PHONE = /(\+46|\b0)\s?7\d[\s-]?\d{3}[\s-]?\d{2}[\s-]?\d{2}\b/;

export function recipeProblem(r) {
  // Bara egen text kontrolleras: för importerade recept delas anteckningarna, inte instruktionerna.
  const own = r.imported || r.importedFrom || r.sourceUrl ? r.notes : r.instructions;
  const parts = [r.name, own, ...(r.ingredients || []).map((i) => i.name)];
  const text = parts.join(' \n ');
  if ((r.name || '').length > 120) return 'Namnet är för långt';
  if ((own || '').length > 5000) return 'Texten är för lång (max 5000 tecken)';
  if ((r.ingredients || []).length > 60) return 'För många ingredienser (max 60)';
  if (LINK.test(text)) return 'Publika recept får inte innehålla länkar eller e-postadresser';
  if (PHONE.test(text)) return 'Publika recept får inte innehålla telefonnummer';
  const words = ' ' + fold(text).replace(/[^a-zåäö0-9 ]+/g, ' ').replace(/\s+/g, ' ') + ' ';
  if (BLOCKED.some((w) => words.includes(' ' + w + ' '))) return 'Receptet innehåller ord som inte är tillåtna i community';
  return null;
}

export function commentProblem(text) {
  const t = String(text || '');
  if (t.length > 500) return 'Kommentaren är för lång (max 500 tecken)';
  if (LINK.test(t)) return 'Kommentarer får inte innehålla länkar eller e-postadresser';
  if (PHONE.test(t)) return 'Kommentarer får inte innehålla telefonnummer';
  const words = ' ' + fold(t).replace(/[^a-zåäö0-9 ]+/g, ' ').replace(/\s+/g, ' ') + ' ';
  if (BLOCKED.some((w) => words.includes(' ' + w + ' '))) return 'Kommentaren innehåller ord som inte är tillåtna';
  return null;
}

export const RULES = [
  'Inget kränkande, hatiskt, sexuellt eller hotfullt innehåll.',
  'Inga personuppgifter: inga namn på andra, adresser, telefonnummer eller e-post.',
  'Inga länkar eller reklam.',
  'Bara recept: dela det du själv vill att andra ska kunna laga.',
  'Recept som bryter mot reglerna kan döljas, och konton kan spärras.',
];
