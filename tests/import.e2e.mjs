// Webbläsartest av receptimporten (kräver Playwright). Starta en server i repot först:
//   python3 -m http.server 8765   och sedan   node tests/import.e2e.mjs
// Kontrollerar bl.a. att länkfältet är tomt när dialogen öppnas (ett klickevent fick aldrig bli en länk).
import { chromium } from 'playwright';
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--no-sandbox'] });
const errors = [];
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
await ctx.route('**/config.js', r => r.fulfill({ contentType: 'text/javascript', body: "export const SUPABASE_URL='http://fake.supabase.test'; export const SUPABASE_KEY='anon';" }));
await ctx.route('http://fake.supabase.test/functions/v1/recipe**', r => r.fulfill({ contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify({ jsonld: [{ '@type': 'Recipe', name: 'Testlasagne', recipeYield: '4', recipeIngredient: ['500 g nötfärs', '1 gul lök'], recipeInstructions: 'Gör så.' }] }) }));
const page = await ctx.newPage(); page.on('pageerror', e => errors.push(e.message));
await page.goto('http://localhost:8765/'); await page.waitForSelector('.recipe-item');
await page.click('.fab'); const start = await page.inputValue('#impUrl'); console.log('fält vid start:', JSON.stringify(start)); if (start) { console.error('FEL: länkfältet är inte tomt'); process.exit(1); }
await page.fill('#impUrl', 'https://www.koket.se/lasagne'); await page.click('#impBtn');
await page.waitForSelector('#saveTop', { timeout: 8000 }); console.log('importerat namn:', await page.inputValue('#name'));
await page.click('#saveTop'); await page.waitForTimeout(300);
console.log('recept:', await page.locator('.recipe-item h3').allInnerTexts());
// delningslänk
await page.click('.recipe-item:has-text("Testlasagne") .meta'); 
const link = await page.evaluate(async () => { const m = await import('./share.js'); const r = JSON.parse(localStorage.getItem('matsedel.v1.recipes')).find(x => x.name === 'Testlasagne'); return m.recipeLink(r); });
await page.click('#backdrop', { position: { x: 10, y: 10 } });
await page.click('.fab'); await page.fill('#impUrl', link); await page.click('#impBtn');
await page.waitForSelector('#saveTop', { timeout: 8000 }); console.log('delad länk namn:', await page.inputValue('#name'));
console.log('errors', errors); await b.close();
if (errors.length) process.exit(1);
