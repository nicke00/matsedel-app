// Skapar appikoner och iOS-startbilder från SVG. Körs vid behov (kräver Playwright):
//   node tools/make-icons.mjs
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';

const GREEN = '#2f6f4f', LIGHT_BG = '#f6f5f1', DARK_BG = '#111413';
// Symbol: rundad kalender med bock, inom säkra zonen för maskable (80 %)
const glyph = (c = '#fff') => `<g fill="none" stroke="${c}" stroke-width="24" stroke-linecap="round" stroke-linejoin="round">
  <rect x="148" y="150" width="216" height="222" rx="44"/><path d="M148 214h216"/><path d="M210 120v52M302 120v52"/><path d="M208 294l34 34 64-66"/></g>`;
export const svgAny = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="116" fill="${GREEN}"/>${glyph()}</svg>`;
const svgFull = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" fill="${GREEN}"/>${glyph()}</svg>`;

writeFileSync(new URL('../icons/icon.svg', import.meta.url), svgAny + '\n');
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--no-sandbox'] });
const shot = async (html, w, h, file) => {
  const p = await b.newPage({ viewport: { width: w, height: h } });
  await p.setContent(`<html><body style="margin:0">${html}</body></html>`);
  await p.screenshot({ path: new URL('../icons/' + file, import.meta.url).pathname, omitBackground: true });
  await p.close();
};
const img = (svg, s) => svg.replace('<svg ', `<svg width="${s}" height="${s}" style="display:block" `);
await shot(img(svgAny, 192), 192, 192, 'icon-192.png');
await shot(img(svgAny, 512), 512, 512, 'icon-512.png');
await shot(img(svgFull, 512), 512, 512, 'icon-maskable-512.png');
await shot(img(svgFull, 180), 180, 180, 'apple-touch-icon.png'); // iOS rundar själv, så inga genomskinliga hörn

// iOS-startbilder (porträtt): [css-bredd, css-höjd, pixeltäthet]
const DEVICES = [[440, 956, 3], [402, 874, 3], [430, 932, 3], [393, 852, 3], [428, 926, 3], [390, 844, 3], [375, 812, 3], [414, 896, 3], [414, 896, 2], [414, 736, 3], [375, 667, 2]];
const links = [];
for (const [w, h, r] of DEVICES) for (const dark of [false, true]) {
  const file = `splash-${w * r}x${h * r}${dark ? '-dark' : ''}.png`;
  const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: r });
  await p.setContent(`<html><body style="margin:0;height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;background:${dark ? DARK_BG : LIGHT_BG};font-family:-apple-system,system-ui,sans-serif">
    ${img(svgAny, 104)}<div style="margin-top:18px;font-size:17px;font-weight:600;letter-spacing:.02em;color:${dark ? '#e8ebe9' : '#1d2320'};opacity:.8">Matsedel</div></body></html>`);
  await p.screenshot({ path: new URL('../icons/' + file, import.meta.url).pathname });
  await p.close();
  links.push(`  <link rel="apple-touch-startup-image" media="(device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${r}) and (orientation: portrait) and (prefers-color-scheme: ${dark ? 'dark' : 'light'})" href="icons/${file}">`);
}
writeFileSync(new URL('../icons/startup-links.html', import.meta.url), links.join('\n') + '\n');
await b.close();
console.log('klart:', links.length, 'startbilder');
