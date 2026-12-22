// Receptlistan: vanliga rättnamn ska synas i sin helhet på en smal telefon, bara mycket långa klipps.
// Kräver Playwright och en server: python3 -m http.server 8765, kör sedan node tests/names-layout.e2e.mjs
// Sätt SHOTS=<mapp> för att även spara skärmdumpar.
import { chromium } from 'playwright';
const NAMES = ['Tacos', 'Flanksteksmackor med rödlök', 'Fläskkotletter med potatisklyftor', 'Gulaschsoppa med vitlöksbröd', 'Krämig pasta med kyckling, soltorkade tomater och spenat'];
const LONG = 'Långkokt högrev med rostade rotfrukter, rödvinssås, picklad lök, krämigt potatismos och en stor grönsallad med vinägrett';
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--no-sandbox'] });
let failed = 0;
for (const scheme of ['light', 'dark']) {
  const ctx = await b.newContext({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 2, serviceWorkers: 'block', colorScheme: scheme });
  const p = await ctx.newPage();
  await p.goto('http://localhost:8765/'); await p.waitForSelector('.recipe-item');
  await p.evaluate((names) => {
    const k = 'matsedel.v1.recipes'; const [r] = JSON.parse(localStorage.getItem(k));
    localStorage.setItem(k, JSON.stringify(names.map((name, i) => ({ ...r, id: 'n' + i, name, ratings: { me: 5 - (i % 4) } }))));
  }, [...NAMES, LONG]);
  await p.reload(); await p.waitForSelector('.recipe-item');
  const clipped = await p.locator('.r-name').evaluateAll((els) => els.filter((e) => e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent));
  const ok = clipped.length === 1 && clipped[0] === LONG;
  if (!ok) failed++;
  console.log(ok ? 'OK ' : 'FEL', scheme, 'klippta:', clipped);
  if (process.env.SHOTS) { await p.waitForTimeout(3000); await p.locator('.recipe-item').first().evaluate((e) => window.scrollTo(0, e.offsetTop - 90)); await p.waitForTimeout(200); await p.screenshot({ path: `${process.env.SHOTS}/namn-${scheme}.png` }); }
  await ctx.close();
}
await b.close();
process.exit(failed ? 1 : 0);
