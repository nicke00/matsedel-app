// Inköp: egna varor i vanliga listan, fältet längst ner, det avbockade hopfällt under listan.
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
const first = await p.evaluate(() => { const v = document.querySelector('#view'); const f = document.querySelector('#extraForm'), c = v.querySelector('.rows'); return f && c && f.getBoundingClientRect().top > c.getBoundingClientRect().top ? 'fältet ligger under listan' : 'fel ordning'; });
await p.fill('#extraIn', 'Kaffe'); await p.press('#extraIn', 'Enter'); await p.waitForTimeout(200);
const names = async () => (await p.locator('.shop-row .txt').allInnerTexts()).map(t => t.replace(/\n/g, ' / '));
console.log(scheme, first, '| handla:', (await names()).filter(t => /Kaffe|Ris/.test(t)), '| övrigt-rubrik:', await p.locator('text=Övrigt').count());
await p.locator('.shop-row', { hasText: 'Kaffe' }).locator('.check').click(); await p.waitForTimeout(150);
console.log('  handla har kaffe?', (await p.locator('#shopBuy .txt').allInnerTexts()).some(t => t.includes('Kaffe')), '| rubriker:', await p.locator('.shop-top > span, #shopFold').allInnerTexts());
await p.click('#shopFold'); await p.waitForTimeout(150);
console.log('  klart:', (await p.locator('#shopHave .txt').allInnerTexts()));
await p.locator('.shop-row', { hasText: 'Kaffe' }).locator('.check').click(); await p.waitForTimeout(150);
console.log('  tillbaka i handla efter ny bock?', (await p.locator('#shopBuy .txt').allInnerTexts()).some(t => t.includes('Kaffe')));
// flera varor i rad: fältet får aldrig tappa fokus (då stängs tangentbordet), varken med enter eller knappen
await p.evaluate(() => { window.blurs = 0; document.querySelector('#extraIn').addEventListener('blur', () => window.blurs++); });
await p.click('#extraIn'); await p.keyboard.type('Te'); await p.keyboard.press('Enter');
await p.keyboard.type('Saft'); await p.click('#extraForm button');
await p.keyboard.type('Kex'); await p.keyboard.press('Enter'); await p.waitForTimeout(150);
console.log('  flera i rad:', (await names()).filter(t => /^(Te|Saft|Kex)$/.test(t)).length, 'av 3 | tappat fokus:', await p.evaluate(() => window.blurs), '| fältet tomt?', (await p.inputValue('#extraIn')) === '');
await ctx.close();
}
console.log('errors', errors); await b.close();
