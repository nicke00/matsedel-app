// Veckovyn: håll inne på en rätt och dra den till en annan dag (touch). Kräver Playwright och
// en server: python3 -m http.server 8765, kör sedan node tests/drag.e2e.mjs
import { chromium, devices } from 'playwright';
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--no-sandbox'] });
const errors = [];
for (const scheme of ['light', 'dark']) {
const ctx = await b.newContext({ ...devices['Pixel 7'], serviceWorkers: 'block', colorScheme: scheme });
const p = await ctx.newPage(); p.on('pageerror', e => errors.push(e.message));
await p.goto('http://localhost:8765/'); await p.waitForSelector('.recipe-item');
await p.tap('[data-plan]'); await p.tap('[data-d="0"]'); await p.tap('#done');
await p.tap('[data-tab=week]'); await p.waitForTimeout(200);
const cdp = await ctx.newCDPSession(p);
const box = await p.locator('[data-drag] .name').first().boundingBox();
const tgt = await p.locator('[data-dayidx="2"] .day-head').boundingBox();
const tp = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
const sx = box.x + 20, sy = box.y + box.height / 2;
await tp('touchStart', sx, sy); await p.waitForTimeout(450);
for (let k = 1; k <= 10; k++) { await tp('touchMove', sx, sy + (tgt.y + 10 - sy) * k / 10); await p.waitForTimeout(30); }

await tp('touchEnd'); await p.waitForTimeout(300);
const where = await p.evaluate(() => { const w = JSON.parse(localStorage.getItem('matsedel.v1.plan')).weeks; return Object.values(w)[0].map(d => d.length).join(','); });
console.log(scheme, 'efter dragning (antal per dag):', where, '| sheet öppnat?', await p.locator('.sheet.open, .sheet:visible').count());
// kort tryck öppnar fortfarande receptet
await p.tap('[data-open]'); await p.waitForTimeout(300); console.log('  kort tryck öppnar recept:', await p.locator('#plan').count());
// scroll (snabb rörelse) ska inte flytta
await ctx.close();
}
console.log('errors', errors); await b.close();
