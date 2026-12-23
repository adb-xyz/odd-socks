// The phone. It shows whatever the TV sends and sends back answers and guesses.
import * as net from './net.js';
import { h } from './dom.js';
import { pint } from './pint.js';

const app = document.getElementById('app');
const top = document.getElementById('top');
const params = new URLSearchParams(location.search);

let room = null;
let view = null;
let shown = ''; // identity of the screen on display, so typing is never interrupted
let atBuzzer = null; // sends the draft when time runs out
let stops = [];

function screen(mid, ...kids) {
  app.className = mid ? 'mid' : '';
  app.replaceChildren(...kids.filter(Boolean));
  scrollTo(0, 0);
}
const big = (label, onclick) => h('button.big', { type: 'button', onclick }, label);
const message = (title, sub, ...more) => screen(true, h('h1', null, title), sub && h('p.sub', null, sub), ...more);

function header() {
  const me = view?.me;
  top.replaceChildren(me ? pint(me.pint) : '', h('span.me', null, me ? me.name : 'Les Fagots Jackbox'), h('span.clock', { role: 'timer' }));
}

/* ---------- Getting in ---------- */

function askCode(err) {
  leave();
  const input = h('input.code', { id: 'code', maxlength: '4', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', required: true });
  screen(false, h('form', { onsubmit: (e) => { e.preventDefault(); enter(input.value.trim().toUpperCase()); } },
    h('h1', null, 'Doe mee'),
    h('label', { for: 'code' }, 'De vier letters op de tv'),
    input, err && h('p.err', { role: 'alert' }, err),
    h('button.big', { type: 'submit' }, 'Verder')));
  input.focus();
}

function leave() {
  stops.forEach((stop) => stop());
  stops = [];
  room = null;
  view = null;
  shown = '';
  atBuzzer = null;
  header();
}

async function enter(code) {
  if (!net.isRoomCode(code)) return askCode('Een kamercode is vier letters.');
  message('Even aanbellen...');
  try { room = await net.enterRoom(code); } catch (e) {
    console.error(e);
    return message('Geen verbinding', 'Kijk je internet na en probeer opnieuw.', big('Probeer opnieuw', () => location.reload()));
  }
  if (!room) return askCode(`Kamer ${code} bestaat niet. Kijk de letters op de tv na.`);
  const url = new URL(location.href);
  url.searchParams.set('c', code);
  history.replaceState(null, '', url);
  let slow;
  stops.push(
    room.presence((on) => {
      clearTimeout(slow);
      if (on) banner('me', null); else slow = setTimeout(() => banner('me', 'Je bent offline. Even geduld...'), 2500);
    }),
    room.onTv((tv) => {
      if (tv === null) return askCode('Die kamer is gesloten.');
      banner('tv', tv ? null : 'De tv is zijn verbinding kwijt. Blijf even hangen.');
    }),
    room.onScreen(show),
  );
}

const banners = {};
function banner(key, text) {
  banners[key]?.remove();
  delete banners[key];
  if (text) { banners[key] = h('div.net', { role: 'status' }, text); top.after(banners[key]); }
}

/** First screen in a room: which of the group are you? */
function join() {
  const { people, err } = view;
  const go = (hello) => {
    message('Je pint wordt getapt...');
    const stuck = shown;
    room.hello(hello).catch((e) => { console.warn('[act]', e.message); if (shown === stuck) { shown = ''; show(view); } });
  };
  const input = h('input', { id: 'name', maxlength: '12', autocomplete: 'nickname', required: true, 'aria-label': 'Je naam' });
  const other = h('form', { hidden: true, onsubmit: (e) => { e.preventDefault(); if (input.value.trim()) go({ name: input.value.trim() }); } },
    input, h('button.big', { type: 'submit' }, 'Schuif aan'));
  screen(false, h('h1', null, 'Wie ben jij?'), err && h('p.err', { role: 'alert' }, err),
    h('div.choices.grid', null, people.map((p) => h('button.opt', { type: 'button', disabled: p.taken, onclick: () => go({ who: p.id }) }, p.name))),
    h('button.quiet', { type: 'button', onclick: (e) => { other.hidden = false; e.currentTarget.remove(); input.focus(); } }, 'Ik sta er niet bij'), other);
}

/* ---------- Screens from the TV ---------- */

const send = (key, value) => room.act(key, value).catch((e) => console.warn('[act]', e.message));
const cmd = (c, more) => send('cmd-' + Date.now(), { c, ...more });

function show(next) {
  view = next;
  header();
  tick();
  if (!view) return message('Even wachten', 'De tv zoekt een plek aan de toog.');
  const id = JSON.stringify({ ...view, until: 0, paused: 0 });
  if (id === shown) return;
  shown = id;
  atBuzzer = null;
  const screens = { join, out: () => message(view.title, view.sub), wait: () => message(view.title, view.sub), lobby, write, vote, number, score, end };
  screens[view.k]();
  if (view.key) navigator.vibrate?.(60);
}

function lobby() {
  const { vip, n, min, me, pick, games } = view;
  const chosen = games.find((g) => g.id === pick);
  const start = big('Iedereen is er, start!', () => { start.disabled = true; cmd('start'); setTimeout(() => { start.disabled = n < min; }, 3000); });
  start.disabled = n < min;
  screen(true, pint(me.pint, 'pint hero'), h('h1', null, me.name),
    h('p.sub', null, n < min ? `Je zit aan de toog. Nog even wachten op volk (${n} van minstens ${min}).` : vip ? 'Jij was hier eerst, dus jij kiest en start.' : 'Je zit aan de toog. Het begint zo.'),
    vip ? h('div.choices', { role: 'group', 'aria-label': 'Kies een spel' }, games.map((g) => h('button.opt.pick' + (g.id === pick ? '.on' : ''), { type: 'button', 'aria-pressed': String(g.id === pick), onclick: () => cmd('pick', { g: g.id }) }, h('span', null, g.title, h('small', null, g.blurb))))) : h('p.sub', null, 'Straks: ', h('b', null, chosen.title)),
    vip && h('div.sticky', null, start),
    h('button.quiet', { type: 'button', onclick: () => cmd('pint') }, 'Geef mij een ander glas'));
}

function sent(text) {
  atBuzzer = null;
  message(text, 'Momentje...');
  const stuck = shown;
  // If the TV never picked it up, bring the question back.
  setTimeout(() => { if (shown === stuck && view) { shown = ''; show(view); } }, 6000);
}

function write() {
  const { key, secret, prompt, n, of, max, ask, note, button } = view;
  const draft = 'fagots.draft.' + room.code + key;
  const box = h('textarea', { id: 'answer', maxlength: String(max), enterkeyhint: 'send', placeholder: 'Typ hier', 'aria-label': 'Je antwoord' });
  box.value = sessionStorage.getItem(draft) || '';
  const left = h('span');
  const submit = () => {
    const t = box.value.trim();
    if (!t) return box.focus();
    send(key, { t });
    sent('Verstuurd');
  };
  const go = big(button, submit);
  const typed = () => { left.textContent = `nog ${max - box.value.length} tekens`; go.disabled = !box.value.trim(); sessionStorage.setItem(draft, box.value); };
  box.addEventListener('input', typed);
  box.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); submit(); } });
  typed();
  atBuzzer = () => { if (box.value.trim()) submit(); };
  screen(false, h('div.count', null, h('span', null, of > 1 ? `Bericht ${n} van ${of}` : ''), left), secret && h('p.secret', null, secret), h('h2', null, prompt), h('p.sub', null, ask), note && h('p.err', { role: 'alert' }, note), box, go);
}

function vote() {
  const { key, prompt, ask, options, grid } = view;
  const faces = options[0]?.pint !== undefined;
  screen(false, h('h2', null, prompt), ask && h('p.sub', null, ask),
    h('div.choices' + (faces || grid ? '.grid' : '') + (faces ? '.faces' : ''), null, options.map((o) => h('button.opt', { type: 'button', onclick: () => { send(key, { v: o.i }); sent('Genoteerd'); } }, faces && pint(o.pint), h('span', null, o.t)))));
}

function number() {
  const { key, prompt, unit } = view;
  const input = h('input', { id: 'guess', inputmode: 'numeric', autocomplete: 'off', maxlength: '7', required: true, 'aria-label': 'Je gok' });
  const submit = () => {
    const v = input.value.replace(/[^0-9]/g, '');
    if (!v) return input.focus();
    send(key, { v: Math.min(1e6, Number(v)) });
    sent('Genoteerd');
  };
  input.addEventListener('input', () => { input.value = input.value.replace(/[^0-9]/g, ''); });
  atBuzzer = () => { if (input.value) submit(); };
  screen(false, h('form', { onsubmit: (e) => { e.preventDefault(); submit(); } },
    h('h2', null, prompt), input, unit && h('p.sub', null, unit), h('button.big', { type: 'submit' }, 'Dat is mijn gok')));
}

const place = (n) => (n === 1 ? '1ste' : `${n}de`);
function score() { message(`${place(view.rank)} van ${view.of}`, `Je hebt ${view.score} punten.`); }
function end() {
  const again = view.vip && big('Nog eens', () => { again.disabled = true; cmd('start'); });
  message(view.rank === 1 ? 'Gewonnen!' : `${place(view.rank)} van ${view.of}`, `${view.score} punten.`, again,
    view.vip && h('button.quiet', { type: 'button', onclick: () => cmd('lobby') }, 'Kies een ander spel'));
}

/* ---------- Clock ---------- */

function tick() {
  const el = top.querySelector('.clock');
  if (!el) return;
  if (!view?.until) { el.textContent = view?.paused ? 'Pauze' : ''; return; }
  const left = view.until - net.now();
  el.textContent = Math.max(0, Math.ceil(left / 1000));
  el.classList.toggle('low', left < 10000);
  if (left <= 100 && atBuzzer) { const fire = atBuzzer; atBuzzer = null; fire(); }
}
setInterval(tick, 200);

const stayAwake = () => { if (!document.hidden) navigator.wakeLock?.request('screen').catch(() => {}); };
document.addEventListener('visibilitychange', stayAwake);
document.addEventListener('click', stayAwake, { once: true });

/* ---------- Start ---------- */

header();
if (!net.configured) message('Nog niet klaar', 'Deze versie is niet met Firebase verbonden.');
else {
  message('Hallo!');
  net.connect().then(() => {
    const code = (params.get('c') || '').toUpperCase();
    if (code) enter(code); else askCode();
  }).catch((e) => {
    console.error(e);
    message('Geen verbinding', 'Kijk je internet na en probeer opnieuw.', big('Probeer opnieuw', () => location.reload()));
  });
}
