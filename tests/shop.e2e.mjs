// Inköp: egna varor i vanliga listan, Lägg till överst, flikarna Att handla / Har hemma.
// Kräver Playwright och en server: python3 -m http.server 8765, kör sedan node tests/shop.e2e.mjs
import { chromium } from 'playwright';
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--no-sandbox'] });
const errors = [];
for (const scheme of ['light', 'dark']) {
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, serviceWorkers: 'block', colorScheme: scheme });
const p = await ctx.newPage(); p.on('pageerror', e => errors.push(e.message));
await p.goto('http://localhost:8765/'); await p.waitForSelector('.recipe-item');
await p.click('[data-plan]'); await p.click('[data-d="0"]'); await p.click('#done');
await p.click('[data-tab=shop]'); await p.waitForTimeout(200);
const first = await p.evaluate(() => { const v = document.querySelector('#view'); const f = v.querySelector('#extraForm'), c = v.querySelector('.card'); return f && c && (f.compareDocumentPosition(c) & 4) ? 'formulär före listan' : 'fel ordning'; });
await p.fill('#extraIn', 'Kaffe'); await p.press('#extraIn', 'Enter'); await p.waitForTimeout(200);
const names = async () => (await p.locator('.shop-row .txt').allInnerTexts()).map(t => t.replace(/\n/g, ' / '));
console.log(scheme, first, '| handla:', (await names()).filter(t => /Kaffe|Ris/.test(t)), '| övrigt-rubrik:', await p.locator('text=Övrigt').count());
await p.locator('.shop-row', { hasText: 'Kaffe' }).locator('[data-s=have]').click(); await p.waitForTimeout(150);
console.log('  handla har kaffe?', (await names()).some(t => t.includes('Kaffe')), '| flikar:', await p.locator('[data-page]').allInnerTexts());
await p.click('[data-page=have]'); await p.waitForTimeout(150);
console.log('  har hemma:', await names());

await ctx.close();
}
console.log('errors', errors); await b.close();
