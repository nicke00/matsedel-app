// Fliken Listor: överblick, öppen lista, ny/ändra lista och delning med länk.
// Data: state.lists = { lists: [{ id, name, color, icon, own, made, updatedAt, share?, link? }],
//                       items: [{ id, list, name, done, made, updatedAt }] }
// own = "Bara jag". share = { token, edit, hh } när hushållets eller min lista delas med länk.
// link = nyckeln när listan är någon annans, sparad från en länk. Då ligger raderna i shared.js.
import * as sync from './sync.js';
import * as shared from './shared.js';
import { ui, symbol, colorVar, firstEmoji, SYMBOLS, EMOJI, COLORS } from './symbols.js';

let app; // hjälpare från app.js: { state, $, esc, uid, openSheet, closeSheet, confirmSheet, toast, save, render, openHousehold, sendText, enterSub, leaveSub }
export function initLists(helpers) {
  app = helpers;
  shared.onSharedChange(() => app.render());
}

const all = () => app.state.lists.lists;
export const listById = (id) => all().find((l) => l.id === id);
const metaOf = (l) => (l.link && shared.get(l.link)?.list ? { ...l, ...shared.get(l.link).list, id: l.id } : l); // namn och färg följer ägarens lista
const canEdit = (l) => !l.link || !!(shared.get(l.link)?.edit && !shared.get(l.link)?.ended);
export const itemsOf = (l) => (l.link ? shared.items(l.link) : app.state.lists.items.filter((i) => i.list === l.id));
const split = (items) => ({
  open: items.filter((i) => !i.done).sort((a, b) => (a.made || 0) - (b.made || 0)),
  done: items.filter((i) => i.done).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)),
});
// En länk hör till det hushåll den skapades i. Har man bytt hushåll gäller den inte längre.
const activeShare = (l) => (l.share && l.share.hh === sync.syncState().household?.id ? l.share : null);
const who = (l) => (l.link || activeShare(l) ? ['link', 'Delad med länk'] : l.own ? ['lock', 'Bara jag'] : ['people', 'Hushållet']);

async function saveList(id, patch) {
  app.state.lists.lists = all().map((l) => (l.id === id ? { ...l, ...patch, updatedAt: Date.now() } : l));
  await app.save('lists');
}
async function saveItem(id, patch) {
  app.state.lists.items = app.state.lists.items.map((i) => (i.id === id ? { ...i, ...patch, updatedAt: Date.now() } : i));
  await app.save('lists');
}

// Hämta om listor som andra delat med mig
export function refreshLinks(only) {
  all().filter((l) => l.link && !shared.get(l.link)?.ended && (!only || l.id === only)).forEach((l) => shared.refresh(l.link).catch(() => {}));
}

// ---------- Överblick ----------
export function renderLists(view) {
  const { esc, $ } = app;
  view.innerHTML = `<div class="list-grid">${[...all()].sort((a, b) => (a.made || 0) - (b.made || 0)).map((l0) => {
    const l = metaOf(l0), { open } = split(itemsOf(l0)), [ic, label] = who(l0);
    return `<button type="button" class="list-card" data-list="${esc(l.id)}" style="--c:${colorVar(l.color)}">
      <span class="lc-top">${symbol(l.icon, 26)}<span role="img" aria-label="${label}">${ui(ic, 20)}</span></span>
      <b>${esc(l.name)}</b><em>${open.length ? open.length + ' kvar' : itemsOf(l0).length ? 'Allt klart' : 'Tom'}</em>
      ${open.slice(0, 3).map((i) => `<span class="lc-row">${esc(i.name)}</span>`).join('')}</button>`;
  }).join('')}<button type="button" class="list-card new" id="newList">${ui('plus', 32)}Ny lista</button></div>
  ${all().length ? '' : '<p class="hint" style="text-align:center;margin-top:20px">Att göra, packning, presenttips. Gör en lista för vad du vill.</p>'}`;
  view.querySelectorAll('[data-list]').forEach((b) => (b.onclick = () => openList(b.dataset.list)));
  $('#newList', view).onclick = () => editList();
}

export function openList(id) {
  app.state.openList = id;
  app.enterSub();
  app.render();
  window.scrollTo(0, 0);
  refreshLinks(id);
}

// ---------- Öppen lista ----------
const row = (i, edit) => `<div class="shop-row ${i.done ? 'have' : ''}">
  <button type="button" class="check" role="checkbox" aria-checked="${!!i.done}" aria-label="${app.esc(i.name)}" data-item="${app.esc(i.id)}" ${edit ? '' : 'disabled'}><span></span></button>
  <div class="txt" data-edit="${app.esc(i.id)}"><b>${app.esc(i.name)}</b></div></div>`;

export function listBody(l0, { fold = true } = {}) {
  const l = metaOf(l0), { open, done } = split(itemsOf(l0)), edit = canEdit(l0), ended = l0.link && shared.get(l0.link)?.ended;
  return `<div class="list-head" style="--c:${colorVar(l.color)}"><span class="tile">${symbol(l.icon, 28)}</span>
      <div><h2>${app.esc(l.name)}</h2><p>${open.length ? open.length + ' kvar' : done.length ? 'Allt klart' : 'Tom lista'}, ${l0.link ? 'delad med dig' : activeShare(l0) ? 'delad med länk' : l0.own ? 'bara jag' : 'hushållet'}</p></div></div>
    ${ended ? '<p class="warn">Delningen har avslutats. Listan uppdateras inte längre.</p>' : l0.link && !edit ? '<p class="hint">Du kan titta på listan men inte ändra den.</p>' : ''}
    <div class="rows">${open.map((i) => row(i, edit)).join('')}</div>
    ${done.length ? `<button type="button" class="done-fold" id="doneFold" aria-expanded="${fold}">${ui('down', 18)}${done.length === 1 ? '1 klar' : done.length + ' klara'}</button>
      ${fold ? `<div class="rows">${done.map((i) => row(i, edit)).join('')}</div>` : ''}` : ''}`;
}
let foldOpen = true;
export function renderOpenList(view, l) {
  view.innerHTML = listBody(l, { fold: foldOpen });
  const fold = app.$('#doneFold', view); if (fold) fold.onclick = () => { foldOpen = !foldOpen; app.render(); };
  view.querySelectorAll('[data-item]').forEach((b) => (b.onclick = async () => {
    const i = itemsOf(l).find((x) => x.id === b.dataset.item);
    if (!i) return;
    if (l.link) shared.change(l.link, { ...i, done: !i.done }); else await saveItem(i.id, { done: !i.done });
    app.render();
  }));
  if (!l.link) view.querySelectorAll('[data-edit]').forEach((el) => (el.onclick = () => editItem(el.dataset.edit)));
}

// Beskriver inmatningsfältet längst ner för den öppna listan (null = går inte att lägga till)
export function listInput(l) {
  if (!canEdit(l)) return null;
  return {
    ctx: l.id, placeholder: 'Lägg till i listan',
    active: () => split(itemsOf(l)).open.map((i) => i.name),
    earlier: () => split(itemsOf(l)).done.map((i) => i.name),
    add: async (name) => {
      // står den redan som klar plockas den tillbaka i stället för att bli dubbel
      const again = itemsOf(l).find((i) => i.done && i.name.toLowerCase() === name.toLowerCase());
      if (l.link) shared.change(l.link, again ? { ...again, done: false } : { id: app.uid(), name, done: false, made: Date.now() });
      else if (again) await saveItem(again.id, { done: false });
      else {
        const t = Date.now();
        app.state.lists.items = [...app.state.lists.items, { id: app.uid(), list: l.id, name, done: false, made: t, updatedAt: t }];
        await app.save('lists');
      }
    },
  };
}

function editItem(id) {
  const i = app.state.lists.items.find((x) => x.id === id);
  if (!i) return;
  app.openSheet(`<h2>Ändra rad</h2><label class="field">Text<input id="name" maxlength="200" value="${app.esc(i.name)}"></label>
    <div class="actions"><button class="btn danger" id="del">Ta bort</button><button class="btn primary" id="ok">Spara</button></div>`, (sheet) => {
    app.$('#del', sheet).onclick = async () => {
      app.state.lists.items = app.state.lists.items.filter((x) => x.id !== id);
      await app.save('lists'); app.closeSheet(); app.render();
    };
    app.$('#ok', sheet).onclick = async () => {
      const name = app.$('#name', sheet).value.trim();
      if (!name) return app.$('#name', sheet).focus();
      await saveItem(id, { name }); app.closeSheet(); app.render();
    };
  });
}

export function listMenu(l) {
  const done = l.link ? 0 : split(itemsOf(l)).done.length;
  app.openSheet(`<h2>${app.esc(metaOf(l).name)}</h2><div class="menu">
    ${l.link ? '' : '<button type="button" id="edit">Ändra namn, färg och symbol</button>'}
    ${done ? `<button type="button" id="clear">Rensa det som är klart (${done})</button>` : ''}
    <button type="button" id="del" class="danger">${l.link ? 'Ta bort från mina listor' : 'Ta bort listan'}</button></div>`, (sheet) => {
    const edit = app.$('#edit', sheet); if (edit) edit.onclick = () => editList(l);
    const clear = app.$('#clear', sheet); if (clear) clear.onclick = async () => {
      app.state.lists.items = app.state.lists.items.filter((i) => i.list !== l.id || !i.done);
      await app.save('lists'); app.closeSheet(); app.render();
    };
    app.$('#del', sheet).onclick = async () => {
      const detail = l.link ? 'Listan finns kvar hos den som delade den.' : l.own ? '' : 'Den försvinner för alla i hushållet.';
      if (!(await app.confirmSheet(`Ta bort "${metaOf(l).name}"?`, 'Ta bort', detail))) return;
      if (activeShare(l)) sync.deleteListLink(l.id).catch(() => {}); // länken slutar ändå gälla när listan är borta
      app.state.lists = { lists: all().filter((x) => x.id !== l.id), items: app.state.lists.items.filter((i) => i.list !== l.id) };
      if (l.link) shared.forget(l.link);
      await app.save('lists'); app.leaveSub(); app.toast('Listan togs bort');
    };
  });
}

// ---------- Ny eller ändrad lista ----------
export function editList(l) {
  const { $, esc } = app, st = sync.syncState();
  const v = l ? { ...l } : { name: '', color: (all().length % 8) + 1, icon: 'home', own: !st.household };
  app.openSheet(`
    <div class="sheet-head"><h2>${l ? 'Ändra lista' : 'Ny lista'}</h2>${l ? '' : '<button type="button" class="link-btn" id="paste">Klistra in länk</button>'}</div>
    <input class="big-in" id="name" maxlength="80" placeholder="Namn, t.ex. Sommarstugan" aria-label="Namn" autocomplete="off" value="${esc(v.name)}">
    <div class="lbl">Färg</div><div class="swatches" role="radiogroup" aria-label="Färg">${COLORS.map((n, k) => `<button type="button" role="radio" data-color="${k + 1}" aria-label="${n}" style="--c:${colorVar(k + 1)}">${ui('check', 19)}</button>`).join('')}</div>
    <div class="lbl">Symbol</div><div class="symbols" id="symbols"></div>
    <form id="emoForm" hidden><input class="big-in" id="emo" placeholder="Skriv en emoji" aria-label="Valfri emoji" autocomplete="off" maxlength="16"></form>
    <div class="lbl">Vem ser listan?</div>
    <div class="switch" id="own"><button type="button" data-own="">${ui('people', 19)}Hushållet</button><button type="button" data-own="1">${ui('lock', 18)}Bara jag</button></div>
    <p class="hint" id="ownHint"></p>
    <button type="button" class="btn primary block" id="ok">${l ? 'Spara' : 'Skapa lista'}</button>`, (sheet) => {
    const draw = () => {
      sheet.style.setProperty('--c', colorVar(v.color));
      sheet.querySelectorAll('[data-color]').forEach((b) => b.setAttribute('aria-checked', +b.dataset.color === v.color));
      const own = v.icon && !SYMBOLS.includes(v.icon) && !EMOJI.includes(v.icon) ? [v.icon] : [];
      $('#symbols', sheet).innerHTML = [...SYMBOLS, ...EMOJI.slice(0, 7 - own.length), ...own].map((s) => `<button type="button" data-sym="${esc(s)}" aria-label="Symbol ${esc(s)}" aria-pressed="${s === v.icon}">${symbol(s, 24)}</button>`).join('')
        + `<button type="button" id="moreEmo" aria-label="Valfri emoji">${ui('plus', 21)}</button>`;
      sheet.querySelectorAll('[data-sym]').forEach((b) => (b.onclick = () => { v.icon = b.dataset.sym; draw(); }));
      $('#moreEmo', sheet).onclick = () => { $('#emoForm', sheet).hidden = false; $('#emo', sheet).value = ''; $('#emo', sheet).focus(); };
      sheet.querySelectorAll('[data-own]').forEach((b) => b.setAttribute('aria-pressed', !!b.dataset.own === !!v.own));
      $('#ownHint', sheet).textContent = !v.own && !st.household ? 'Logga in under Inställningar så delas listan med hushållet.'
        : v.own && st.household && !st.vardag ? 'Listan sparas bara i den här telefonen tills databasen är uppdaterad.' : '';
    };
    draw();
    sheet.querySelectorAll('[data-color]').forEach((b) => (b.onclick = () => { v.color = +b.dataset.color; draw(); }));
    sheet.querySelectorAll('[data-own]').forEach((b) => (b.onclick = () => { v.own = !!b.dataset.own; draw(); }));
    const pick = () => { const e = firstEmoji($('#emo', sheet).value); if (!e) return; v.icon = e; $('#emoForm', sheet).hidden = true; draw(); };
    $('#emo', sheet).oninput = (e) => { if (/\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(e.target.value)) setTimeout(pick, 0); };
    $('#emoForm', sheet).onsubmit = (e) => { e.preventDefault(); pick(); };
    const paste = $('#paste', sheet); if (paste) paste.onclick = pasteLink;
    $('#ok', sheet).onclick = async () => {
      const name = $('#name', sheet).value.trim();
      if (!name) return $('#name', sheet).focus();
      const data = { name, color: v.color, icon: v.icon, own: !!v.own };
      if (l) { await saveList(l.id, data); app.closeSheet(); app.render(); return; }
      const t = Date.now(), id = app.uid();
      app.state.lists.lists = [...all(), { id, ...data, made: t, updatedAt: t }];
      await app.save('lists'); app.closeSheet(); openList(id);
    };
    if (!l) setTimeout(() => $('#name', sheet)?.focus(), 50);
  });
}

function pasteLink() {
  const { $ } = app;
  app.openSheet(`<h2>Klistra in länk</h2><p class="hint">Har någon delat en lista med dig? Klistra in länken här så sparas den bland dina listor.</p>
    <input class="big-in" id="url" type="url" inputmode="url" placeholder="https://…" aria-label="Länk" autocomplete="off">
    <div class="error" id="err" hidden></div><button type="button" class="btn primary block" id="go" style="margin-top:16px">Öppna listan</button>`, (sheet) => {
    const url = $('#url', sheet);
    navigator.clipboard?.readText?.().then((t) => { if (shared.parseListLink(t) && !url.value) url.value = t.trim(); }).catch(() => {});
    $('#go', sheet).onclick = () => {
      const token = shared.parseListLink(url.value);
      if (token) return openLink(token);
      $('#err', sheet).textContent = 'Det där är ingen länk till en lista.'; $('#err', sheet).hidden = false;
    };
  });
}

// ---------- Någon har delat en lista med mig ----------
export async function openLink(token) {
  const { esc, $ } = app;
  const mine = all().find((l) => l.link === token || l.share?.token === token);
  if (mine) { app.closeSheet(); app.setTab('lists'); return openList(mine.id); }
  let s;
  try { s = await shared.refresh(token); } catch { return app.toast('Kunde inte hämta listan. Kontrollera nätet och försök igen.'); }
  if (!s) { shared.forget(token); app.closeSheet(); return app.toast('Länken gäller inte längre'); }
  const { open } = split(shared.items(token));
  const names = open.slice(0, 3).map((i) => i.name).join(', ') + (open.length > 3 ? ` och ${open.length - 3} till` : '');
  app.openSheet(`<h2>Spara delad lista?</h2>
    <div class="card"><div class="list-head" style="--c:${colorVar(s.list.color)};margin:0"><span class="tile">${symbol(s.list.icon, 28)}</span><div><h2>${esc(s.list.name)}</h2><p>${open.length} kvar</p></div></div>
      ${names ? `<p class="hint" style="margin:12px 0 0;font-size:15px">${esc(names)}</p>` : ''}</div>
    <p class="hint" style="font-size:15px">Listan hamnar i Listor och uppdateras för alla som har den.</p>
    <button type="button" class="btn primary block" id="ok">Spara i Listor</button><button type="button" class="btn block plain" id="no">Inte nu</button>`, (sheet) => {
    $('#no', sheet).onclick = () => { shared.forget(token); app.closeSheet(); };
    $('#ok', sheet).onclick = async () => {
      const t = Date.now(), id = app.uid();
      app.state.lists.lists = [...all(), { id, name: s.list.name, color: s.list.color, icon: s.list.icon, own: true, link: token, made: t, updatedAt: t }];
      await app.save('lists'); app.closeSheet(); app.setTab('lists'); openList(id); app.toast('Sparad i Listor');
    };
  });
}

// ---------- Dela ----------
const listText = (l) => [metaOf(l).name, ...split(itemsOf(l)).open.map((i) => '- ' + i.name)].join('\n');

export function shareSheet(id) {
  const { $, esc } = app, l = listById(id);
  if (!l) return;
  const st = sync.syncState(), sh = l.link ? { token: l.link } : activeShare(l), name = metaOf(l).name;
  const ready = l.link || (st.loggedIn && st.household && st.vardag);
  app.openSheet(`<h2>Dela ${esc(name)}</h2>
    ${ready ? `<p class="hint" style="font-size:15px">Har mottagaren Vardag kan listan sparas där. Annars öppnas den i webbläsaren, utan konto.</p>
      ${l.link ? '' : `<label class="opt"><span><b>Får bocka av och lägga till</b><small>Stäng av för att bara visa listan</small></span><input type="checkbox" class="sw" role="switch" id="canEdit" ${!sh || sh.edit ? 'checked' : ''}></label>`}
      <button type="button" class="btn primary block" id="send">${ui('link', 21)}Skicka länk</button>`
    : st.loggedIn ? '<p class="hint" style="font-size:15px">Delning med länk är inte påslagen än. Databasen behöver uppdateras med filen vardag.sql.</p>'
      : '<p class="hint" style="font-size:15px">Logga in för att dela listan med en länk. Då kan andra bocka av i samma lista, även utan appen.</p><button type="button" class="btn primary block" id="login">Logga in</button>'}
    <button type="button" class="btn block plain" id="text">Skicka som text</button>
    <div class="error" id="err" hidden></div>
    ${sh && !l.link ? '<div class="opt sep"><span><b>Länken är aktiv</b><small>Visar bara den här listan</small></span><button type="button" class="link-btn danger" id="stop">Sluta dela</button></div>' : ''}`, (sheet) => {
    const fail = (e) => { const el = $('#err', sheet); if (el) { el.textContent = e.message || String(e); el.hidden = false; } };
    const on = (sel, fn) => { const el = $(sel, sheet); if (el) el.onclick = fn; };
    on('#login', app.openHousehold);
    on('#text', () => app.sendText(name, listText(l)));
    on('#send', async (e) => {
      const btn = e.currentTarget;
      try {
        let token = sh?.token;
        if (!token) {
          btn.disabled = true;
          const share = await sync.createListLink(id, $('#canEdit', sheet).checked);
          await saveList(id, { share }); token = share.token;
          app.render(); shareSheet(id);
        }
        await app.sendText(name, shared.linkFor(token), true);
      } catch (err) { btn.disabled = false; fail(err); }
    });
    const edit = $('#canEdit', sheet);
    if (edit && sh) edit.onchange = async () => {
      try { await saveList(id, { share: await sync.createListLink(id, edit.checked) }); } catch (err) { edit.checked = !edit.checked; fail(err); }
    };
    on('#stop', async () => {
      try { await sync.deleteListLink(id); await saveList(id, { share: null }); app.render(); shareSheet(id); app.toast('Länken gäller inte längre'); } catch (err) { fail(err); }
    });
  });
}

// ---------- Mottagare utan appen: bara listan, i webbläsaren ----------
export function renderGuest(view, token) {
  const s = shared.get(token);
  if (!s || s.ended) { view.innerHTML = '<div class="empty"><p>Länken gäller inte längre. Be den som delade listan om en ny.</p></div>'; return null; }
  const l = { id: 'guest', link: token };
  renderOpenList(view, l);
  return listInput(l);
}
