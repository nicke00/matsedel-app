# Matsedel (PWA)

Enkel mobilapp för recept, veckomatsedel och inköpslista. Ren HTML/CSS/JS utan byggsteg.

- `storage.js` – lagringslager (localStorage nu, byt adapter för databas senare)
- `ingredients.js` – tolka/slå ihop ingredienser
- `importer.js` – import av recept från länk via schema.org JSON-LD (via gratis CORS-proxy)
- `sw.js` – offline-cache

Kör lokalt: `python3 -m http.server` i mappen och öppna http://localhost:8000.
Publicering: GitHub Pages (gratis) direkt från main-grenen.
