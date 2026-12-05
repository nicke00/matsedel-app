// Två simulerade enheter (dator och telefon) med olika recept loggar in på samma konto
// och ska efteråt ha samma recept. Kräver Playwright. Starta först:
//   python3 -m http.server 8765   och   node tests/mock-supabase.mjs   (låtsas-Supabase på port 8899)
// och kör sedan: node tests/sync.e2e.mjs
import { chromium } from 'playwright';
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--no-sandbox'] });
const errors = [];
async function dev(name, extra) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  await ctx.route('**/config.js', r => r.fulfill({ contentType: 'text/javascript', body: "export const SUPABASE_URL='http://localhost:8899'; export const SUPABASE_KEY='anon';" }));
  const p = await ctx.newPage(); p.on('pageerror', e => errors.push(name + ': ' + e.message));
  await p.goto('http://localhost:8765/'); await p.waitForSelector('.recipe-item');
  await p.evaluate((n) => { const k = 'matsedel.v1.recipes'; const r = JSON.parse(localStorage.getItem(k)); r.push({ ...r[0], id: 'id-' + n, name: n + 'recept' }); localStorage.setItem(k, JSON.stringify(r)); }, name);
  await p.reload(); await p.waitForSelector('.recipe-item');
  return p;
}
const names = (p) => p.locator('.recipe-item h3').allInnerTexts().then(a => a.sort());
const D = await dev('Dator');
await D.click('#settingsBtn'); await D.click('#hh'); await D.fill('#email', 'nick@x.se'); await D.fill('#pw', 'hemligt1'); await D.click('#signup');
await D.waitForSelector('#leave'); await D.click('#backdrop', { position: { x: 10, y: 10 } }); await D.waitForTimeout(500);
console.log('Dator efter inloggning:', await names(D));
const T = await dev('Telefon');
await T.click('#settingsBtn'); await T.click('#hh'); await T.fill('#email', 'nick@x.se'); await T.fill('#pw', 'hemligt1'); await T.click('#signin');
await T.waitForSelector('#leave'); await T.click('#backdrop', { position: { x: 10, y: 10 } }); await T.waitForTimeout(500);
console.log('Telefon efter inloggning:', await names(T));
await D.click('#settingsBtn'); await D.click('#sNow'); await D.waitForTimeout(600);
console.log('Dator status:', (await D.locator('.sheet .card').first().innerText()).replace(/\n+/g, ' | '));
await D.click('#backdrop', { position: { x: 10, y: 10 } }); await D.waitForTimeout(300);
console.log('Dator efter Synka nu:', await names(D));
// radering på datorn ska inte återuppstå
await D.click('.recipe-item:has-text("Telefonrecept") .meta'); await D.click('#del'); await D.click('#yes'); await D.waitForTimeout(1500);
await T.click('#settingsBtn'); await T.click('#sNow'); await T.waitForTimeout(600); await T.click('#backdrop', { position: { x: 10, y: 10 } }); await T.waitForTimeout(300);
console.log('Telefon efter radering på datorn:', await names(T));
// omstart på telefonen
await T.reload(); await T.waitForSelector('.recipe-item'); await T.waitForTimeout(800);
console.log('Telefon efter omstart:', await names(T));
await D.reload(); await D.waitForSelector('.recipe-item'); await D.waitForTimeout(800);
console.log('Dator efter omstart:', await names(D));
console.log('errors', errors); await b.close();
