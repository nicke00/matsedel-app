// Säsongseffekter i rubriken: snö, tomte och snögubbe i december, raketer på nyår m.m.
// Av/på i Inställningar (localStorage 'matsedel.season' = 'off'). Testa med ?season=snow|newyear|hearts|birthday|easter|midsummer
// eller en viss dag med ?datum=2026-12-24 (valfritt klockslag: ?datum=2026-12-24T14:30)
import { isJulafton, addGift, removeGift } from './julafton.js';

const testDate = new URLSearchParams(location.search).get('datum');
const testTime = testDate ? new Date(testDate.includes('T') ? testDate : testDate + 'T12:00').getTime() : NaN;
const offset = Number.isNaN(testTime) ? 0 : testTime - Date.now();
const now = () => new Date(Date.now() + offset);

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
  if ([0, 7, 14, 21].some((n) => same(addDays(advent4, -n), d))) return 'snow'; // första advent kan infalla i november
  if (m === 12) return 'snow';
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

// Tomten och snögubben bredvid rubriken: en i taget, de byter plats och ibland bråkar de så att bara en blir kvar.
const TOMTE = `<svg class="fig" viewBox="0 0 32 36"><path d="M7 35c0-8 3-13 9-13s9 5 9 13z" fill="#c8372d"/>
  <circle cx="16" cy="18" r="7.5" fill="#f6cfae"/><path d="M8 18c0 9 4 13 8 13s8-4 8-13c-2 3-5 3.5-8 3.5S10 21 8 18z" fill="#fff" stroke="var(--fig-line)" stroke-width=".8"/>
  <path d="M7 15C8 7 13 2 22 2c3 0 5 2 5 5-2-1-4-1-5 0 2 2 3 5 3 8z" fill="#d9443a"/><circle cx="27" cy="8" r="2.5" fill="#fff" stroke="var(--fig-line)" stroke-width=".8"/>
  <rect x="6" y="13" width="20" height="4" rx="2" fill="#fff" stroke="var(--fig-line)" stroke-width=".8"/>
  <circle cx="13" cy="19" r="1.1" fill="#26302b"/><circle cx="19" cy="19" r="1.1" fill="#26302b"/><circle cx="16" cy="21.5" r="1.8" fill="#e8967a"/></svg>`;
const SNOWMAN = `<svg class="fig" viewBox="0 0 32 36"><path d="M6 24 1 19M26 24l5-5" stroke="#8a5a3c" stroke-width="1.6" stroke-linecap="round"/>
  <circle cx="16" cy="27" r="8.5" fill="#fff" stroke="var(--fig-line)"/><circle cx="16" cy="15" r="6.5" fill="#fff" stroke="var(--fig-line)"/>
  <path d="M10.5 19.5c3 2 8 2 11 0M20 21l1.5 5" fill="none" stroke="#2f8f63" stroke-width="2.6" stroke-linecap="round"/>
  <path d="M9 9h14M12 8V2h8v6z" fill="#3d4a45" stroke="#3d4a45" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
  <circle cx="13.5" cy="14" r="1" fill="#26302b"/><circle cx="18.5" cy="14" r="1" fill="#26302b"/><path d="M15.5 15.5 9.5 17l6 .8z" fill="#f08a3c"/>
  <circle cx="16" cy="26" r=".9" fill="#26302b"/><circle cx="16" cy="30" r=".9" fill="#26302b"/></svg>`;
const CLOUD = `<svg class="cloud" viewBox="0 0 56 36"><g fill="var(--fig-cloud)"><circle cx="15" cy="23" r="10"/><circle cx="28" cy="16" r="12"/><circle cx="41" cy="23" r="10"/><circle cx="28" cy="26" r="9"/></g>
  <g fill="var(--star-strong)"><path d="m9 5 1.5 3.5L14 10l-3.5 1.5L9 15l-1.5-3.5L4 10l3.5-1.5z"/><path d="m47 3 1.5 3.5L52 8l-3.5 1.5L47 13l-1.5-3.5L42 8l3.5-1.5z"/></g>
  <path d="m22 14 4 4m0-4-4 4M31 20l4 4m0-4-4 4" stroke="var(--muted)" stroke-width="1.8" stroke-linecap="round"/></svg>`;

function addDuo(bar, still) {
  const duo = document.createElement('div');
  duo.className = 'duo';
  duo.setAttribute('aria-hidden', 'true');
  duo.innerHTML = TOMTE + SNOWMAN + CLOUD;
  bar.querySelector('h1').after(duo);
  const figs = [...duo.querySelectorAll('.fig')];
  if (Math.random() < 0.5) figs.reverse();
  figs[0].classList.add('in');
  if (!still) playDuo(duo, figs);
}

async function playDuo(duo, [here, away]) {
  const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
  let fought = false;
  await wait(rnd(4000, 6000));
  while (duo.isConnected) {
    if (document.hidden) { await wait(2000); continue; }
    if (!fought && Math.random() < 0.4) {
      away.classList.add('side', 'in'); // den andra dyker upp bredvid
      await wait(900);
      duo.classList.add('angry');
      await wait(700);
      duo.classList.replace('angry', 'fight');
      await wait(1500);
      if (Math.random() < 0.5) [here, away] = [away, here]; // vem som helst kan vinna
      away.classList.add('flung');
      duo.classList.remove('fight');
      here.classList.remove('side');
      here.classList.add('win');
      await wait(1000);
      away.classList.remove('in', 'side', 'flung');
      here.classList.remove('win');
      fought = true;
      await wait(rnd(9000, 12000)); // vinnaren får vara ensam en stund
    } else {
      here.classList.remove('in');
      await wait(350);
      away.classList.add('in');
      [here, away] = [away, here];
      fought = false;
      await wait(rnd(6000, 9000));
    }
  }
}

export function applySeason() {
  const bar = document.querySelector('.topbar');
  if (!bar) return;
  bar.querySelector('.season')?.remove();
  bar.querySelector('.duo')?.remove(); // stoppar även playDuo
  removeGift();
  document.body.className = document.body.className.replace(/\bs-\w+/g, '').trim();
  if (localStorage.getItem('matsedel.season') === 'off') return;
  const forced = new URLSearchParams(location.search).get('season');
  const s = forced || seasonFor(now());
  if (!s) return;
  document.body.classList.add('s-' + s);
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (s === 'snow') addDuo(bar, still);
  if (isJulafton(now())) addGift(bar, { now, tomte: TOMTE, still });
  if (still) return; // bara den stilla symbolen
  const layer = document.createElement('div');
  layer.className = 'season';
  layer.setAttribute('aria-hidden', 'true');
  let html = '';
  if (s === 'snow') {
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
// Appen kan ligga öppen över midnatt: byt effekt när den tas fram en ny dag
let shownDay = now().toDateString();
document.addEventListener('visibilitychange', () => {
  if (document.hidden || now().toDateString() === shownDay) return;
  shownDay = now().toDateString();
  applySeason();
});
