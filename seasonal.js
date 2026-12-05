// Säsongseffekter i rubriken: snö i december, tomte på advent och jul, raketer på nyår m.m.
// Av/på i Inställningar (localStorage 'matsedel.season' = 'off'). Testa med ?season=snow|xmas|newyear|hearts|birthday|easter|midsummer
const pad = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const same = (a, b) => a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

function easter(y) { // Gregoriansk påskdag
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(y, month - 1, day);
}
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

export function seasonFor(date = new Date()) {
  const d = pad(date), y = d.getFullYear(), m = d.getMonth() + 1, day = d.getDate();
  if ((m === 12 && day === 31) || (m === 1 && day === 1)) return 'newyear';
  const xmas = new Date(y, 11, 25);
  const advent4 = addDays(xmas, -(xmas.getDay() || 7)); // söndagen före juldagen
  if ([0, 7, 14, 21].some((n) => same(addDays(advent4, -n), d))) return 'xmas'; // första advent kan infalla i november
  if (m === 12) return day >= 24 && day <= 26 ? 'xmas' : 'snow';
  if (m === 2 && day === 14) return 'hearts';
  if (m === 2 && day === 16) return 'birthday';
  const e = easter(y);
  if (d >= addDays(e, -2) && d <= addDays(e, 1)) return 'easter';
  if (m === 6 && day >= 19 && day <= 26) { // midsommarafton (fre 19–25 juni) och midsommardagen
    const eve = [19, 20, 21, 22, 23, 24, 25].map((x) => new Date(y, 5, x)).find((x) => x.getDay() === 5);
    if (same(eve, d) || same(addDays(eve, 1), d)) return 'midsummer';
  }
  return '';
}

const rnd = (a, b) => a + Math.random() * (b - a);

export function applySeason() {
  const bar = document.querySelector('.topbar');
  if (!bar) return;
  bar.querySelector('.season')?.remove();
  document.body.className = document.body.className.replace(/\bs-\w+/g, '').trim();
  if (localStorage.getItem('matsedel.season') === 'off') return;
  const forced = new URLSearchParams(location.search).get('season');
  const s = forced || seasonFor();
  if (!s) return;
  document.body.classList.add('s-' + s);
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return; // bara den stilla symbolen
  const layer = document.createElement('div');
  layer.className = 'season';
  layer.setAttribute('aria-hidden', 'true');
  let html = '';
  if (s === 'snow' || s === 'xmas') {
    for (let i = 0; i < 16; i++) {
      const size = rnd(3, 6.5).toFixed(1);
      html += `<i class="flake" style="left:${rnd(0, 100).toFixed(1)}%;width:${size}px;height:${size}px;animation-duration:${rnd(5, 10).toFixed(1)}s;animation-delay:-${rnd(0, 10).toFixed(1)}s;--drift:${rnd(-14, 14).toFixed(0)}px"></i>`;
    }
  } else if (s === 'newyear') {
    const colors = ['#f5c451', '#ef6a5a', '#64a5f5', '#5cbf8c', '#f08cbc'];
    for (let b = 0; b < 5; b++) {
      const c = colors[b % colors.length];
      html += `<span class="burst" style="left:${(10 + b * 19 + rnd(-4, 4)).toFixed(0)}%;top:${rnd(25, 60).toFixed(0)}%;--c:${c};animation-delay:${(b * 0.55).toFixed(2)}s">`;
      for (let k = 0; k < 10; k++) html += `<i style="--a:${k * 36}deg"></i>`;
      html += '</span>';
    }
  } else if (s === 'birthday') {
    const colors = ['#f5c451', '#ef6a5a', '#64a5f5', '#5cbf8c', '#f08cbc', '#b496e6'];
    for (let i = 0; i < 18; i++) html += `<i class="confetti" style="left:${rnd(0, 100).toFixed(1)}%;background:${colors[i % colors.length]};animation-duration:${rnd(4, 8).toFixed(1)}s;animation-delay:-${rnd(0, 8).toFixed(1)}s;--drift:${rnd(-18, 18).toFixed(0)}px;--r:${rnd(180, 720).toFixed(0)}deg"></i>`;
  } else if (s === 'hearts') {
    for (let i = 0; i < 8; i++) html += `<i class="float" style="left:${rnd(0, 100).toFixed(0)}%;animation-duration:${rnd(5, 8).toFixed(1)}s;animation-delay:-${rnd(0, 8).toFixed(1)}s">♥</i>`;
  } else if (s === 'midsummer' || s === 'easter') {
    const ch = s === 'midsummer' ? '✿' : '•';
    for (let i = 0; i < 10; i++) html += `<i class="petal" style="left:${rnd(0, 100).toFixed(0)}%;animation-duration:${rnd(6, 10).toFixed(1)}s;animation-delay:-${rnd(0, 10).toFixed(1)}s;--drift:${rnd(-20, 20).toFixed(0)}px">${ch}</i>`;
  }
  layer.innerHTML = html;
  bar.prepend(layer);
}

window.applySeason = applySeason;
applySeason();
