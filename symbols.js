// Listornas linjesymboler och färger. En lista kan i stället ha en valfri emoji.
const P = {
  home: '<path d="M4 11l8-7 8 7v8a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 19zM10 20v-6h4v6"/>',
  bag: '<rect x="5" y="8" width="14" height="12" rx="2.5"/><path d="M9 8V6a3 3 0 0 1 6 0v2M9 13h6"/>',
  gift: '<rect x="4" y="9" width="16" height="11" rx="2"/><path d="M4 13h16M12 9v11M12 9C8 9 7 7 8 5.5S12 5.5 12 9c0-3.5 3-5 4-3.5S16 9 12 9"/>',
  tool: '<path d="M14.5 6.5a4 4 0 0 1 5-1l-2.7 2.7 1.5 1.5L21 7a4 4 0 0 1-5.5 5L8 19.5a2 2 0 0 1-3-3L12.5 9a4 4 0 0 1 2-2.5z"/>',
  heart: '<path d="M12 20S4 15 4 9.3A4.3 4.3 0 0 1 12 7a4.3 4.3 0 0 1 8 2.3C20 15 12 20 12 20z"/>',
  book: '<path d="M12 6.5C10 5 7 4.5 4 5v13c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5V5c-3-.5-6 0-8 1.5zM12 6.5v13"/>',
  star: '<path d="M12 4l2.5 5.2 5.7.8-4.1 4 1 5.7L12 17l-5.1 2.7 1-5.7-4.1-4 5.7-.8z"/>',
  paw: '<circle cx="7" cy="10" r="1.7"/><circle cx="17" cy="10" r="1.7"/><circle cx="10" cy="6" r="1.7"/><circle cx="14" cy="6" r="1.7"/><path d="M12 11.5c-3 0-5 3-5 5s2 2.5 5 2.5 5-.5 5-2.5-2-5-5-5z"/>',
  car: '<path d="M4 16v-3.5l2-5.5A2 2 0 0 1 8 5.7h8A2 2 0 0 1 18 7l2 5.5V16zM4 12.5h16M6 16v2.5M18 16v2.5"/>',
  plane: '<path d="M20 4L4 10.5l6 2.5 2.5 6zM10 13l4-4"/>',
  ball: '<circle cx="12" cy="12" r="8.5"/><path d="M12 8l3.8 2.8-1.5 4.4H9.7l-1.5-4.4zM12 3.5V8M15.8 10.8l4.4-1.3M14.3 15.2l2.6 3.7M9.7 15.2l-2.6 3.7M8.2 10.8L3.8 9.5"/>',
  music: '<circle cx="7.5" cy="17.5" r="2.5"/><circle cx="16.5" cy="15.5" r="2.5"/><path d="M10 17.5V6.5l9-2v11"/>',
  plant: '<path d="M12 20v-8M12 13c0-4-2.5-6-7-6 0 4 2.5 6 7 6zM12 11c0-3.5 2.5-5.5 7-5.5 0 3.5-2.5 5.5-7 5.5z"/>',
  health: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8v8M8 12h8"/>',
  pen: '<path d="M5 19l1-4L16 5l3 3L9 18z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M18.4 5.6L17 7M7 17l-1.4 1.4"/>',
};
// Symboler i gränssnittet
const UI = {
  back: '<path d="M15 5l-7 7 7 7"/>', down: '<path d="M6 9l6 6 6-6"/>', plus: '<path d="M12 5v14M5 12h14"/>', check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  more: '<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3"/>',
  share: '<path d="M12 15V4M8 7.5L12 3.5l4 4M5 12v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/>',
  up: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.5 2.5 3.5 5.3 3.5 8.5s-1 6-3.5 8.5c-2.5-2.5-3.5-5.3-3.5-8.5s1-6 3.5-8.5z"/>',
  filter: '<path d="M4 7h16M7 12h10M10 17h4"/>',
  people: '<circle cx="9" cy="8" r="3.2"/><circle cx="17" cy="9.5" r="2.5"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M14.5 14.6c.8-.4 1.6-.6 2.5-.6 2.8 0 4.5 2.2 4.5 5"/>',
  lock: '<rect x="5" y="11" width="14" height="9" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3.2-3.2a4 4 0 0 0-5.7-5.7L12 6.3M14 10a4 4 0 0 0-5.7 0l-3.2 3.2a4 4 0 0 0 5.7 5.7L12 17.7"/>',
};
const svg = (d, size) => `<svg class="ic" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
export const ui = (name, size = 24) => svg(UI[name], size);

export const SYMBOLS = Object.keys(P);
export const EMOJI = ['🎄', '🎂', '⚽', '🏕️', '🐶', '👶', '🧹'];
export const COLORS = ['Grön', 'Blå', 'Lila', 'Rosa', 'Röd', 'Orange', 'Gul', 'Turkos'];
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
// Okänd symbol eller emoji från en delad lista visas alltid som text
export const symbol = (icon, size = 24) => (Object.hasOwn(P, icon || '') ? svg(P[icon], size) : `<span class="emo" style="font-size:${Math.round(size * .88)}px;line-height:${size}px">${esc(firstEmoji(icon) || '📝')}</span>`);
export const colorVar = (n) => `var(--c${n >= 1 && n <= 8 ? n | 0 : 1})`;
export function firstEmoji(text) {
  const t = String(text || '').trim();
  if (!t) return '';
  return typeof Intl.Segmenter === 'function' ? [...new Intl.Segmenter('sv').segment(t)][0].segment.slice(0, 16) : [...t].slice(0, 2).join('');
}
