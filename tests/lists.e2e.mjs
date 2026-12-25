// Listor: hushållets och egna listor, delning med länk till någon utan appen och till någon med appen.
// Kräver Playwright. Starta först:
//   python3 -m http.server 8765   och   node tests/mock-supabase.mjs   (starta om den före varje körning)
// och kör sedan: node tests/lists.e2e.mjs   Med VARDAG=0 för båda testas en databas där vardag.sql inte är körd.
// Sätt SHOTS=<mapp> för skärmdumpar.
import { chromium } from 'playwright';
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--no-sandbox'] });
const URL_ = 'http://localhost:8765/', API = 'http://localhost:8899/**', old = process.env.VARDAG === '0';
let failed = 0; const errors = [];
const check = (label, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) failed++;
  console.log(ok ? 'OK ' : 'FEL', label, ok ? '' : `\n     fick ${JSON.stringify(got)}\n     ville ha ${JSON.stringify(want)}`);
};
async function phone(name, { login, url = URL_, scheme = 'light', ua } = {}) {
  const ctx = await b.newContext({ viewport: { width: 360, height: 780 }, serviceWorkers: 'block', colorScheme: scheme, deviceScaleFactor: 2, ...(ua ? { userAgent: ua } : {}) });
  await ctx.route('**/config.js', (r) => r.fulfill({ contentType: 'text/javascript', body: "export const SUPABASE_URL='http://localhost:8899'; export const SUPABASE_KEY='anon';" }));
  await ctx.addInitScript(() => { window.sent = []; navigator.share = async (d) => { window.sent.push(d); }; });
  ctx.setDefaultTimeout(8000);
  const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(name + ': ' + e.message));
  await p.goto(url); await p.waitForSelector('#splash', { state: 'detached' });
  const d = { p, ctx, name };
  d.close = () => p.click('#backdrop', { position: { x: 10, y: 10 } });
  d.shot = async (n) => { if (process.env.SHOTS) { await p.waitForTimeout(250); await p.screenshot({ path: `${process.env.SHOTS}/${n}.png` }); } };
  d.sync = async () => { await p.evaluate(() => window.dispatchEvent(new Event('focus'))); await p.waitForTimeout(500); };
  d.cards = () => p.locator('.list-card[data-list] b').allInnerTexts();
  d.rows = () => p.locator('#view .shop-row').evaluateAll((els) => els.map((e) => (e.classList.contains('have') ? '✓' : '') + e.querySelector('b').textContent));
  d.add = async (n) => { await p.fill('#extraIn', n); await p.press('#extraIn', 'Enter'); await p.waitForTimeout(60); };
  d.tick = (n) => p.locator('#view .shop-row', { has: p.getByText(n, { exact: true }) }).locator('.check').click();
  d.make = async (n, own) => { await p.click('#newList'); await p.fill('#name', n); await p.click(`[data-own="${own ? 1 : ''}"]`); await p.click('#ok'); await p.waitForSelector('.list-head'); };
  if (login) {
    await p.click('#settingsBtn'); await p.click('#hh'); await p.fill('#email', login[0]); await p.fill('#pw', 'hemligt1'); await p.click(login[1]);
    await p.waitForSelector('#leave').catch(async (e) => { console.log(await p.locator('#sheet').innerText(), errors); throw e; }); await d.close(); await p.waitForTimeout(300);
  }
  return d;
}

const N = await phone('Nicklas', { login: ['hem@x.se', '#signup'] });
await N.p.click('[data-tab=lists]'); await N.make('Packa'); check('ny lista är tom', await N.rows(), []);
for (const n of ['Vantar', 'Termos', 'Solkräm']) await N.add(n);
await N.tick('Termos'); await N.p.waitForTimeout(100);
check('avbockat hamnar sist', await N.rows(), ['Vantar', 'Solkräm', '✓Termos']);
await N.add('termos'); check('klar rad plockas tillbaka i stället för dubblett', (await N.rows()).sort(), ['Solkräm', 'Termos', 'Vantar']);
await N.tick('Termos'); await N.p.waitForTimeout(100);
check('förslag ur tidigare rader', await N.p.locator('#suggest .chip').allInnerTexts(), ['termos']);
await N.p.goBack(); await N.p.waitForTimeout(150); check('telefonens bakåtknapp går till överblicken', await N.cards(), ['Packa']);
await N.make('Hemlig', true); await N.add('Ring'); await N.p.click('#backBtn'); await N.p.waitForTimeout(1500);
check('kort: antal kvar', await N.p.locator('.list-card em').allInnerTexts(), ['2 kvar', '1 kvar']);

// samma konto på en till enhet: hushållets lista och (när databasen klarar det) den egna
const D = await phone('Dator', { login: ['hem@x.se', '#signin'] }); await D.p.click('[data-tab=lists]');
check('synk till egen enhet', await D.cards(), old ? ['Packa'] : ['Packa', 'Hemlig']);

// sambon har ett eget konto i samma hushåll och ska aldrig få den egna listan
const code = await N.p.evaluate(() => JSON.parse(localStorage.getItem('matsedel.sync.meta')).household.invite_code);
const S = await phone('Sambo', { login: ['sambo@x.se', '#signup'] });
await S.p.click('#settingsBtn'); await S.p.click('#accFold summary'); await S.p.click('#sJoin'); await S.p.fill('#code', code); await S.p.click('#go'); await S.p.waitForSelector('#sNow'); await S.p.waitForTimeout(400); await S.close();
await S.p.click('[data-tab=lists]'); check('sambon ser bara hushållets lista', await S.cards(), ['Packa']);
check('den egna listan finns inte alls i sambons telefon', await S.p.evaluate(() => JSON.stringify(localStorage).includes('Hemlig')), false);
await S.p.click('[data-list]'); await S.tick('Vantar'); await S.add('Karta'); await S.p.waitForTimeout(1300); await S.sync(); await N.sync();
await N.p.click('[data-list]'); check('sambons ändringar syns', await N.rows(), ['Solkräm', 'Karta', '✓Vantar', '✓Termos']);
await N.p.click('#backBtn'); await N.p.waitForTimeout(100);

// egen lista överlever omstart, och skickas aldrig till en databas utan skydd
await N.p.reload(); await N.p.waitForSelector('.list-card'); await N.p.waitForTimeout(800);
check('listorna finns kvar efter omstart', await N.cards(), ['Packa', 'Hemlig']);

await N.p.click('[data-list]'); await N.p.click('#shareListBtn'); await N.shot('dela-start');
if (old) {
  check('utan vardag.sql: ingen länk, men text', [await N.p.locator('#send').count(), await N.p.locator('#text').count()], [0, 1]);
  await N.p.click('#text'); check('skickas som text', (await N.p.evaluate(() => window.sent))[0].text, 'Packa\n- Solkräm\n- Karta');
} else {
  await N.p.click('#send'); await N.p.waitForSelector('#stop'); await N.p.waitForTimeout(100); await N.shot('dela-aktiv');
  const link = (await N.p.evaluate(() => window.sent)).at(-1).url;
  check('länken', /^http:\/\/localhost:8765\/#l=[a-f0-9]{32}$/.test(link), true); await N.close(); await N.p.waitForTimeout(1300);

  // någon utan appen
  const G = await phone('Gäst', { url: link }); await G.p.waitForSelector('.list-head');
  check('gästen ser bara listan', [await G.rows(), await G.p.locator('.tabbar').isVisible()], [['Solkräm', 'Karta', '✓Vantar', '✓Termos'], false]); await G.shot('gast');
  await G.tick('Karta'); await G.add('Kortlek'); await G.p.waitForTimeout(500); await N.sync(); await N.sync();
  check('gästens ändringar når hushållet', await N.rows(), ['Solkräm', 'Kortlek', '✓Karta', '✓Vantar', '✓Termos']);
  await G.ctx.route(API, (r) => r.abort()); await G.tick('Solkräm'); await G.p.waitForTimeout(200);
  await G.p.reload(); await G.p.waitForSelector('.list-head'); check('gästens bock utan nät finns kvar', (await G.rows()).includes('✓Solkräm'), true);
  await G.ctx.unroute(API); await G.p.reload(); await G.p.waitForSelector('.list-head'); await G.p.waitForTimeout(500); await N.sync(); check('och skickas när nätet är tillbaka', (await N.rows()).includes('✓Solkräm'), true);
  await G.p.click('#guestBtn'); await G.p.waitForSelector('#sheet #ok'); check('gästen kan gå vidare till appen', await G.p.locator('#sheet .list-head h2').innerText(), 'Packa');
  const I = await phone('iPhone', { url: link, ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15' });
  check('iPhone: kopiera länken', await I.p.locator('#guestBtn').innerText(), 'Kopiera länk');

  // någon med appen, utan konto: klistrar in länken
  const V = await phone('Vän', { scheme: 'dark' }); await V.p.click('[data-tab=lists]'); await V.p.click('#newList'); await V.shot('ny-lista');
  await V.p.click('#paste'); await V.p.fill('#url', 'https://exempel.se'); await V.p.click('#go'); check('fel länk', await V.p.locator('#err').innerText(), 'Det där är ingen länk till en lista.');
  await V.p.fill('#url', link); await V.p.click('#go'); await V.p.waitForSelector('#sheet .tile'); await V.shot('spara');
  await V.p.click('#ok'); await V.p.waitForSelector('#view .list-head'); await V.add('Plåster'); await V.p.waitForTimeout(500); await N.sync();
  check('vännens rad når hushållet', (await N.rows()).includes('Plåster'), true);
  await V.p.click('#backBtn'); await V.p.waitForTimeout(150); check('sparad bland vännens listor', await V.cards(), ['Packa']); await V.shot('van-listor');
  // samma länk igen öppnar listan i stället för att spara en till
  await V.p.goto(link); await V.p.waitForSelector('#view .list-head'); await V.p.click('#backBtn'); await V.p.waitForTimeout(150); check('ingen dubblett', await V.cards(), ['Packa']);

  // bara titta
  await N.p.click('#shareListBtn'); await N.p.click('#canEdit'); await N.p.waitForTimeout(500);
  await V.p.click('[data-list]'); await V.p.waitForTimeout(500);
  check('bara titta: inget fält och inga bockar', [await V.p.locator('#extraForm').isVisible(), await V.p.locator('.check:enabled').count()], [false, 0]);
  // sluta dela
  await N.p.click('#stop'); await N.p.waitForSelector('#stop', { state: 'detached' }); await N.close();
  await V.p.click('#backBtn'); await V.p.waitForTimeout(100); await V.p.click('[data-list]'); await V.p.waitForSelector('.warn');
  check('sluta dela', await V.p.locator('.warn').innerText(), 'Delningen har avslutats. Listan uppdateras inte längre.');
  const G2 = await phone('Gäst 2', { url: link }); check('gammal länk', (await G2.p.locator('#view').innerText()).trim(), 'Länken gäller inte längre. Be den som delade listan om en ny.');
}
if (old) await N.close();

// byta från hushållets till egen, rensa och ta bort
await N.p.click('#listMenuBtn'); await N.p.click('#clear'); await N.p.waitForTimeout(100); check('rensa klart', (await N.rows()).some((x) => x[0] === '✓'), false);
await N.p.click('#listMenuBtn'); await N.p.click('#edit'); await N.p.click('[data-own="1"]'); await N.p.click('[data-sym="🎄"]'); await N.p.click('#ok'); await N.p.waitForTimeout(1300);
await S.p.click('#backBtn'); await S.sync(); check('gjord egen: borta hos sambon', await S.cards(), []);
check('men kvar hos mig, med rader', [(await N.rows()).length > 0, await N.p.locator('.tile').innerText()], [true, '🎄']);
await N.p.click('#listMenuBtn'); await N.p.click('#del'); await N.p.click('#yes'); await N.p.waitForTimeout(1300); check('ta bort lista', await N.cards(), ['Hemlig']);
await N.p.reload(); await N.p.waitForSelector('.list-card'); await N.p.waitForTimeout(700); check('återuppstår inte', await N.cards(), ['Hemlig']);
check('recepten är orörda', await N.p.evaluate(() => JSON.parse(localStorage.getItem('matsedel.v1.recipes')).length), 1);
check('inga sidfel', errors, []);
await b.close(); console.log(failed ? `${failed} fel` : 'Allt OK'); process.exit(failed ? 1 : 0);
