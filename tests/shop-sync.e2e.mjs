// Två telefoner i samma hushåll delar inköpslista. Det den ena handlat eller tagit bort
// får inte dyka upp igen när den andra öppnar appen, inte ens med gammal data eller långsamt nät.
// Kräver Playwright. Starta först:
//   python3 -m http.server 8765   och   node tests/mock-supabase.mjs   (starta om den före varje körning)
// och kör sedan: node tests/shop-sync.e2e.mjs
import { chromium } from 'playwright';
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--no-sandbox'] });
const API = 'http://localhost:8899/**';
const errors = [];
let failed = 0;
const check = (label, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log(ok ? 'OK ' : 'FEL', label, ok ? '' : `\n     fick ${JSON.stringify(got)}\n     ville ha ${JSON.stringify(want)}`);
};
const LAST_WEEK = -7 * 86400000; // telefonens klocka, förskjuten

async function phone(name) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  await ctx.route('**/config.js', (r) => r.fulfill({ contentType: 'text/javascript', body: "export const SUPABASE_URL='http://localhost:8899'; export const SUPABASE_KEY='anon';" }));
  const d = { ctx, name };
  d.open = async (offset = 0) => {
    d.p = await ctx.newPage();
    d.p.on('pageerror', (e) => errors.push(name + ': ' + e.message));
    await d.p.addInitScript((ms) => {
      const Real = Date;
      window.Date = class extends Real {
        constructor(...a) { if (a.length) super(...a); else super(Real.now() + ms); }
        static now() { return Real.now() + ms; }
      };
    }, offset);
    await d.p.goto('http://localhost:8765/'); await d.p.waitForSelector('.recipe-item');
  };
  d.close = () => d.p.close();
  d.slow = (ms) => ctx.route(API, async (r) => { await new Promise((ok) => setTimeout(ok, ms)); await r.continue().catch(() => {}); });
  d.fast = () => ctx.unroute(API);
  d.login = async (button) => {
    const p = d.p;
    await p.click('#settingsBtn'); await p.click('#hh'); await p.fill('#email', 'hem@x.se'); await p.fill('#pw', 'hemligt1'); await p.click(button);
    await p.waitForSelector('#leave'); await p.click('#backdrop', { position: { x: 10, y: 10 } }); await p.waitForTimeout(400);
  };
  d.shop = () => d.p.click('[data-tab=shop]');
  d.sync = async () => { await d.p.evaluate(() => window.dispatchEvent(new Event('focus'))); await d.p.waitForTimeout(700); };
  d.list = async (page) => {
    if (page === 'have') await d.unfold();
    return (await d.p.locator(`#shop${page === 'have' ? 'Have' : 'Buy'} .shop-row b`).allInnerTexts()).filter((n) => ['Kaffe', 'Mjölk', 'Bröd', 'Ost', 'Ris'].includes(n)).sort();
  };
  d.unfold = async () => { if (await d.p.locator('#shopFold[aria-expanded=false]').count()) await d.p.click('#shopFold'); };
  d.add = async (n) => { await d.p.fill('#extraIn', n); await d.p.press('#extraIn', 'Enter'); await d.p.waitForTimeout(50); };
  d.mark = async (n, s) => {
    if (s !== 'have') await d.unfold();
    await d.p.locator(`#shop${s === 'have' ? 'Buy' : 'Have'} .shop-row`, { has: d.p.getByText(n, { exact: true }) }).locator('.check').click();
  };
  return d;
}

const S = await phone('Sambo'), N = await phone('Nicklas');

// Förra veckan: listan skrivs och finns på båda telefonerna. Sedan stängs Nicklas app.
await S.open(LAST_WEEK); await S.login('#signup'); await S.shop();
for (const n of ['Kaffe', 'Mjölk', 'Bröd', 'Ost']) await S.add(n);
await S.p.waitForTimeout(1300);
await N.open(LAST_WEEK); await N.login('#signin'); await N.shop();
check('Nicklas har listan från förra veckan', await N.list('buy'), ['Bröd', 'Kaffe', 'Mjölk', 'Ost']);
await N.close(); await S.close();

// Den här veckan: sambon handlar
await S.open(); await S.p.waitForTimeout(500);
await S.p.click('[data-plan]'); await S.p.click('[data-d="0"]'); await S.p.click('#done'); await S.shop();
check('Egna varor följer med till ny vecka', await S.list('buy'), ['Bröd', 'Kaffe', 'Mjölk', 'Ost', 'Ris']);
await S.mark('Kaffe', 'have'); await S.mark('Ris', 'have');
await S.p.locator('.shop-row', { hasText: 'Mjölk' }).locator('[data-del-extra]').click();
await S.p.waitForTimeout(1500);

// Nicklas öppnar appen med gammal lista och långsamt nät
await N.slow(600); await N.open(); await N.shop(); await N.p.waitForTimeout(5000); await N.fast();
await S.sync();
for (const d of [N, S]) {
  check(`${d.name}: handlat kommer inte tillbaka`, await d.list('buy'), ['Bröd', 'Ost']);
  check(`${d.name}: klart`, await d.list('have'), ['Kaffe', 'Ris']);
}

// Nicklas bockar av en vara medan appen fortfarande hämtar sambons ändringar
await N.close();
await S.mark('Bröd', 'have'); await S.p.waitForTimeout(1300);
await N.slow(500); await N.open(); await N.shop(); await N.p.waitForTimeout(1300);
await N.mark('Ost', 'have'); await N.p.waitForTimeout(4500); await N.fast();
await S.sync();
for (const d of [N, S]) check(`${d.name}: tryck under pågående synk skriver inte över`, await d.list('have'), ['Bröd', 'Kaffe', 'Ost', 'Ris']);

// Bara skickandet misslyckas: nästa tryck får inte återställa sambons ändringar
await S.mark('Kaffe', 'buy'); await S.p.waitForTimeout(1300);
await N.ctx.route(API, (r) => (r.request().method() === 'POST' ? r.abort() : r.continue()));
await N.mark('Bröd', 'buy'); await N.p.waitForTimeout(1300);
await N.p.reload(); await N.p.waitForSelector('#shopWeek'); await N.p.waitForTimeout(700);
await N.mark('Ost', 'buy'); await N.p.waitForTimeout(1000);
await N.fast(); await N.sync(); await S.sync();
for (const d of [N, S]) check(`${d.name}: misslyckad sändning skriver inte över`, await d.list('buy'), ['Bröd', 'Kaffe', 'Ost']);

// Äldre ändring gjord utan nät får inte slå en nyare
await N.ctx.setOffline(true);
await N.mark('Ost', 'have'); await N.p.waitForTimeout(1200);
await S.mark('Ost', 'have'); await S.p.waitForTimeout(1300);
await S.mark('Ost', 'buy'); await S.p.waitForTimeout(1300);
await N.ctx.setOffline(false); await N.sync(); await S.sync();
for (const d of [N, S]) check(`${d.name}: nyaste ändringen vinner`, await d.list('buy'), ['Bröd', 'Kaffe', 'Ost']);

// Det man håller på att skriva försvinner inte när den andras ändringar kommer in
await N.p.click('#extraIn'); await N.p.keyboard.type('Halvskriv');
await S.mark('Kaffe', 'have'); await S.p.waitForTimeout(1300); await N.sync(); await N.p.keyboard.type('et');
check('Nicklas: skriver vidare under synk', await N.p.inputValue('#extraIn'), 'Halvskrivet');
await N.p.fill('#extraIn', ''); await S.mark('Kaffe', 'buy'); await S.p.waitForTimeout(1300); await N.sync();

// Snabba tryck fram och tillbaka: sista trycket gäller
await N.slow(400);
await N.mark('Ost', 'have'); await N.p.waitForTimeout(1300);
await N.mark('Ost', 'buy'); await N.p.waitForTimeout(600);
await N.mark('Kaffe', 'have'); await N.p.waitForTimeout(4000); await N.fast();
await S.sync();
for (const d of [N, S]) check(`${d.name}: sista trycket gäller`, [await d.list('buy'), await d.list('have')], [['Bröd', 'Ost'], ['Kaffe', 'Ris']]);

// Nästa vecka börjar om: receptvaror och avbockat är borta, egna varor som inte köpts ligger kvar
for (const d of [N, S]) {
  await d.close(); await d.open(-LAST_WEEK); await d.shop(); await d.p.waitForTimeout(700);
  check(`${d.name}: ny vecka, bara egna ohandlade varor`, await d.p.locator('.shop-row b').allInnerTexts(), ['Bröd', 'Ost']);
  check(`${d.name}: ny vecka, inget är klart`, await d.list('have'), []);
}

check('inga sidfel', errors, []);
await b.close();
console.log(failed ? `${failed} fel` : 'Allt OK');
process.exit(failed ? 1 : 0);
