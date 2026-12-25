// Julafton: klappen syns bara den 24 december, går att öppna och stänga, och följer säsongsvalet och minskad rörelse.
// Kräver Playwright och en server: python3 -m http.server 8765, kör sedan node tests/julafton.e2e.mjs
// Sätt SHOTS=<mapp> för att även spara skärmdumpar.
import { chromium } from 'playwright';
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--no-sandbox'] });
let failed = 0;
const check = (ok, name) => { if (!ok) failed++; console.log(ok ? 'OK ' : 'FEL', name); };
async function open(datum, opts = {}) {
  const ctx = await b.newContext({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 2, serviceWorkers: 'block', ...opts });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => check(false, 'JS-fel: ' + e.message));
  if (opts.off) await p.addInitScript(() => localStorage.setItem('matsedel.season', 'off'));
  await p.goto('http://localhost:8765/' + (datum ? '?datum=' + datum : '')); await p.waitForSelector('.recipe-item');
  await p.waitForSelector('#splash', { state: 'detached' });
  return p;
}
const jobs = [];
const job = (fn) => jobs.push(fn());
for (const [d, want] of [['2026-12-23', 0], ['2026-12-24', 1], ['2026-12-25', 0], ['2026-12-31', 0], ['2027-06-24', 0], ['2027-12-24T00:00', 1], ['2026-12-24T23:59', 1]]) job(async () => {
  const p = await open(d);
  check(await p.locator('.gift-btn').count() === want, `${d}: ${want ? 'klapp' : 'ingen klapp'}`);
  await p.context().close();
});
for (const [t, text] of [['12:51', 'Kalle Anka börjar om 2 tim 14 min'], ['14:05', 'Kalle Anka börjar om 1 tim'], ['15:04', 'Kalle Anka börjar om 1 min'], ['15:05', 'Nu är det Kalle Anka på tv!'], ['16:09', 'Nu är det Kalle Anka på tv!'], ['16:10', 'Hoppas att tomten var snäll i år']]) job(async () => {
  const p = await open('2026-12-24T' + t);
  await p.click('.gift-btn');
  const got = await p.textContent('.jul-kalle');
  check(got === text, `${t}: ${got}`);
  await p.context().close();
});
for (const colorScheme of ['light', 'dark']) job(async () => {
  const p = await open('2026-12-24T12:51', { colorScheme });
  for (const tab of ['shop', 'lists', 'mat', 'week', 'recipes']) {
    await p.click(`[data-tab="${tab}"]`);
    const fits = await p.evaluate(() => document.querySelector('.topbar').scrollWidth <= innerWidth && document.querySelector('#title').getClientRects().length === 1 && document.querySelector('#title').offsetHeight < 60);
    check(fits && await p.locator('.gift-btn').isVisible(), `${colorScheme}: rubriken får plats i ${tab}`);
    if (process.env.SHOTS && tab === 'shop') await p.screenshot({ path: `${process.env.SHOTS}/inkop-${colorScheme}.png` });
  }
  if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/start-${colorScheme}.png` });
  await p.click('.gift-btn'); await p.waitForTimeout(2800);
  if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/oppen-${colorScheme}.png` });
  const before = await p.textContent('.jul-line');
  await p.click('.jul-tomte');
  check(before !== await p.textContent('.jul-line'), `${colorScheme}: ny replik när man trycker på tomten`);
  await p.click('.jul-close'); await p.waitForTimeout(100);
  check(await p.locator('.jul').count() === 0, `${colorScheme}: stängs med knappen`);
  await p.click('.gift-btn'); await p.keyboard.press('Escape'); await p.waitForTimeout(100);
  check(await p.locator('.jul').count() === 0, `${colorScheme}: stängs med Escape`);
  await p.context().close();
});
job(async () => {
  const p = await open('2026-12-24', { off: true });
  check(await p.locator('.gift-btn').count() === 0, 'säsongseffekter av: ingen klapp');
  await p.context().close();
});
job(async () => {
  const p = await open('2026-12-24', { reducedMotion: 'reduce' });
  await p.click('.gift-btn');
  const still = await p.evaluate(() => !document.querySelector('.jul-sky') && document.getAnimations().length === 0);
  check(still && await p.locator('.jul-close').isVisible(), 'minskad rörelse: hälsning utan animation');
  if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/stilla.png` });
  await p.context().close();
});
// liten telefon och liggande
for (const viewport of [{ width: 320, height: 568 }, { width: 740, height: 360 }]) job(async () => {
  const p = await open('2026-12-24', { viewport });
  await p.click('.gift-btn'); await p.waitForTimeout(1800);
  const box = await p.locator('.jul-close').boundingBox();
  check(box.y >= 0 && box.y + box.height <= viewport.height, `${viewport.width}x${viewport.height}: knappen syns`);
  if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/v${viewport.width}.png` });
  await p.context().close();
});
await Promise.all(jobs);
await b.close();
process.exit(failed ? 1 : 0);
