// Skapar appikoner och iOS-startbilder från SVG. Körs vid behov (kräver Playwright):
//   node tools/make-icons.mjs
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';

const SPLASH_BG = '#111413';
// Symbol: vit skål med grönt blad, inom säkra zonen för maskable (80 %)
const glyph = `<path d="M128 262h256a128 128 0 0 1-256 0z" fill="#f4f7f5" stroke="#f4f7f5" stroke-width="20" stroke-linejoin="round"/><path d="M256 214c0-52 34-86 88-88 2 54-34 88-88 88z" fill="#5cd699"/>`;
const svg = (rx) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><defs><linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#2c3531"/><stop offset="1" stop-color="#171c19"/></linearGradient></defs><rect width="512" height="512" rx="${rx}" fill="url(#bg)"/>${glyph}</svg>`;
export const svgAny = svg(116);
const svgFull = svg(0);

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

// iOS-startbilder (porträtt), samma mörka bild i ljust och mörkt läge: [css-bredd, css-höjd, pixeltäthet]
const DEVICES = [[440, 956, 3], [402, 874, 3], [430, 932, 3], [393, 852, 3], [428, 926, 3], [390, 844, 3], [375, 812, 3], [414, 896, 3], [414, 896, 2], [414, 736, 3], [375, 667, 2]];
const links = [];
for (const [w, h, r] of DEVICES) {
  const file = `splash-${w * r}x${h * r}.png`;
  const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: r });
  await p.setContent(`<html><body style="margin:0;height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;background:${SPLASH_BG};font-family:-apple-system,system-ui,sans-serif">
    ${img(svgAny, 104)}<div style="margin-top:24px;font-size:20px;color:#e9edea">Matsedel</div></body></html>`);
  await p.screenshot({ path: new URL('../icons/' + file, import.meta.url).pathname });
  await p.close();
  links.push(`  <link rel="apple-touch-startup-image" media="(device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${r}) and (orientation: portrait)" href="icons/${file}">`);
}
writeFileSync(new URL('../icons/startup-links.html', import.meta.url), links.join('\n') + '\n');
await b.close();
console.log('klart:', links.length, 'startbilder');
