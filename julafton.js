// Julafton: en julklapp i rubriken som bara syns den 24 december (applySeason i seasonal.js).
// Tryck på klappen och tomten hoppar upp med en hälsning och nedräkning till Kalle Anka.
// Testa med ?datum=2026-12-24 (kl 12) eller ?datum=2026-12-24T14:30
export const isJulafton = (d) => d.getMonth() === 11 && d.getDate() === 24;

const LID = `<g class="g-lid"><path d="M32 20c-6-12-20-12-18-4 1 4 10 5 18 4zM32 20c6-12 20-12 18-4-1 4-10 5-18 4z" fill="none" stroke="#f5c451" stroke-width="4" stroke-linejoin="round"/>
  <rect x="6" y="20" width="52" height="12" rx="3" fill="#d9443a"/><rect x="27" y="20" width="10" height="12" fill="#f5c451"/></g>`;
const BOX = '<path d="M10 32h44v24a4 4 0 0 1-4 4H14a4 4 0 0 1-4-4z" fill="#c8372d"/><path d="M27 32h10v28H27z" fill="#f5c451"/>';
const GIFT = `<svg viewBox="0 0 64 64" aria-hidden="true">${BOX}${LID}</svg>`;

const LINES = ['Finns det några snälla barn här?', 'Glöm inte gröten till mig.', 'Har du smakat på skinkan än?', 'En köttbulle till går alltid ner.', 'Dopp i grytan, någon?', 'Paxa sista skumtomten!', 'Disken? Den tar snögubben.'];

const KALLE = 15 * 60 + 5, KALLE_MIN = 65; // SVT1 15.05–16.10 (2026), efter julvärden kl 15
export function kalleText(d) {
  const min = KALLE - (d.getHours() * 60 + d.getMinutes());
  if (min > 0) {
    const h = Math.floor(min / 60), m = min % 60;
    return `Kalle Anka börjar om ${[h && `${h} tim`, m && `${m} min`].filter(Boolean).join(' ')}`;
  }
  return min > -KALLE_MIN ? 'Nu är det Kalle Anka på tv!' : 'Hoppas att tomten var snäll i år';
}

export function removeGift() {
  document.querySelector('.gift-btn')?.remove();
  document.querySelector('.jul')?.close();
}

export function addGift(bar, { now, tomte, still }) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'gift-btn';
  btn.setAttribute('aria-label', 'Öppna julklappen');
  btn.innerHTML = GIFT;
  btn.onclick = () => openGift({ now, tomte, still });
  bar.querySelector('.topbar-actions').before(btn);
}

function openGift({ now, tomte, still }) {
  if (document.querySelector('.jul')) return;
  // <dialog> ger fokus, Escape och Androids bakåtknapp på köpet
  const dlg = document.createElement('dialog');
  dlg.className = 'jul';
  dlg.setAttribute('aria-labelledby', 'julTitle');
  dlg.innerHTML = `<div class="jul-stage"><button type="button" class="jul-tomte" aria-label="Tomten, tryck för en ny hälsning">${tomte}</button>
      <svg class="jul-gift" viewBox="0 0 64 64" aria-hidden="true">${BOX}${LID}</svg></div>
    <div class="jul-text"><h2 id="julTitle">God jul!</h2><p class="jul-line" aria-live="polite"></p><p class="jul-kalle"></p>
      <button type="button" class="btn primary jul-close">Tack, tomten!</button></div>`;
  const line = dlg.querySelector('.jul-line'), kalle = dlg.querySelector('.jul-kalle');
  let n = Math.floor(Math.random() * LINES.length);
  const say = () => { line.textContent = LINES[n++ % LINES.length]; };
  const tick = () => { kalle.textContent = kalleText(now()); };
  say(); tick();
  const timer = setInterval(tick, 5000);
  dlg.querySelector('.jul-tomte').onclick = (e) => {
    say();
    if (!still) e.currentTarget.querySelector('svg').animate([{ translate: '0 0' }, { translate: '0 -14px' }, { translate: '0 0' }], { duration: 350, easing: 'ease-out' });
  };
  dlg.querySelector('.jul-close').onclick = () => dlg.close();
  dlg.onclose = () => { clearInterval(timer); dlg.remove(); };
  if (!still) dlg.insertAdjacentHTML('afterbegin', `<div class="jul-sky" aria-hidden="true">${sky()}</div>`);
  document.body.append(dlg);
  dlg.showModal();
  dlg.querySelector('.jul-close').focus({ preventScroll: true });
}

const rnd = (a, b) => a + Math.random() * (b - a);
function sky() { // snö hela tiden och en konfettiskur ur paketet
  const colors = ['#f5c451', '#d9443a', '#5cbf8c', '#ffffff'];
  let html = '';
  for (let i = 0; i < 26; i++) {
    const s = rnd(4, 9).toFixed(1);
    html += `<i class="jul-flake" style="left:${rnd(0, 100).toFixed(1)}%;width:${s}px;height:${s}px;--drift:${rnd(-40, 40).toFixed(0)}px;animation-duration:${rnd(7, 13).toFixed(1)}s;animation-delay:-${rnd(0, 13).toFixed(1)}s"></i>`;
  }
  for (let i = 0; i < 32; i++) {
    html += `<i class="jul-conf" style="background:${colors[i % 4]};--x:${rnd(-170, 170).toFixed(0)}px;--y:${rnd(-260, -90).toFixed(0)}px;--r:${rnd(-540, 540).toFixed(0)}deg;animation-delay:${rnd(.65, .8).toFixed(2)}s"></i>`;
  }
  return html;
}
