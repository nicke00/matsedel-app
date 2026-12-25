# Vardag (PWA)

Enkel mobilapp för mat, inköp och listor i hemmet (hette tidigare Matsedel; adress, repo och lagringsnycklar har kvar det gamla namnet så att ingen data tappas). Ren HTML/CSS/JS utan byggsteg.

- `storage.js` – lagringslager (localStorage nu, byt adapter för databas senare)
- `ingredients.js` – tolka/slå ihop ingredienser
- `importer.js` – import av recept från länk via schema.org JSON-LD (via gratis CORS-proxy)
- `lists.js` – fliken Listor: hushållets och egna listor, delning
- `shared.js` – listor som någon delat med länk (`#l=…`), fungerar utan konto
- `symbols.js` – listornas symboler och färger
- `sw.js` – offline-cache

Kör lokalt: `python3 -m http.server` i mappen och öppna http://localhost:8000.
Publicering: GitHub Pages (gratis) direkt från main-grenen.

## Synk mellan enheter (Supabase, gratisnivå)

Telefonen är alltid primär lagring; `sync.js` skickar ändringar till hushållets databas och hämtar andras (senaste ändring vinner, synk var 20:e sekund när appen är öppen).

1. Skapa ett gratis projekt på supabase.com.
2. SQL Editor → klistra in `supabase/schema.sql` → Run.
3. Authentication → Sign In / Providers → Email: stäng av "Confirm email" (inloggning sker med e-post och lösenord, inga mejl behövs).
4. Lägg Project URL och den publika nyckeln (anon/publishable) i `config.js`. Aldrig service_role-nyckeln.

## Listor och delning med länk

Kör `supabase/vardag.sql` i SQL Editor (efter `schema.sql`). Den låser egna listor ("Bara jag") till ägaren och lägger till funktionerna för delning med länk. Innan den är körd fungerar appen som vanligt, men egna listor stannar i telefonen och det går bara att dela en lista som text.

## Receptimport via egen Supabase-funktion

`supabase/functions/recipe/index.ts` hämtar receptsidan på serversidan och svarar bara med sidans schema.org-receptdata (ingen HTML), så den fungerar inte som allmän proxy. Interna adresser och IP-nummer blockeras.

Deploy i Supabase-dashboarden: Edge Functions → Deploy a new function → Via Editor → namn `recipe` → klistra in filen → Deploy. Stäng sedan av "Verify JWT" i funktionens inställningar (appen ska kunna importera även utan konto). Appen använder funktionen först och de publika proxyerna som reserv.
