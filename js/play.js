// The phone. It shows whatever the TV sends and sends back answers and votes.
import * as net from './net.js';
import { h } from './dom.js';
import { sock } from './sock.js';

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
  top.replaceChildren(me ? sock(me.sock) : '', h('span.name', null, me ? me.name : 'Odd Socks'), h('span.clock', { role: 'timer' }));
}

/* ---------- Getting in ---------- */

function askCode(err) {
  leave();
  const input = h('input.code', { id: 'code', maxlength: '4', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', required: true });
  const form = h('form', { style: { display: 'contents' }, onsubmit: (e) => { e.preventDefault(); enter(input.value.trim().toUpperCase()); } },
    h('h1', null, 'Join a room'),
    h('label', { for: 'code' }, 'The four letters on the TV'),
    input, err && h('p.err', { role: 'alert' }, err),
    h('button.big', { type: 'submit' }, 'Next'));
  screen(false, form);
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
  if (!net.isRoomCode(code)) return askCode('A room code is four letters.');
  message('Knocking...');
  try { room = await net.enterRoom(code); } catch (e) {
    console.error(e);
    return message('No connection', 'Check your internet and try again.', big('Try again', () => location.reload()));
  }
  if (!room) return askCode(`There is no room ${code}. Check the letters on the TV.`);
  const url = new URL(location.href);
  url.searchParams.set('c', code);
  history.replaceState(null, '', url);
  let slow;
  stops.push(
    room.presence((on) => {
      clearTimeout(slow);
      if (on) banner('me', null); else slow = setTimeout(() => banner('me', 'You are offline. Reconnecting...'), 2500);
    }),
    room.onTv((tv) => {
      if (tv === null) return askCode('That room has closed.');
      banner('tv', tv ? null : 'The TV lost its connection. Hang on.');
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

function askName(err) {
  const input = h('input', { id: 'name', maxlength: '12', autocomplete: 'nickname', required: true, value: localStorage.getItem('oddsocks.name') || '' });
  const send = h('button.big', { type: 'submit' }, 'Hang me on the line');
  const form = h('form', {
    style: { display: 'contents' },
    onsubmit: (e) => {
      e.preventDefault();
      const name = input.value.trim();
      if (!name) return;
      localStorage.setItem('oddsocks.name', name);
      send.disabled = true;
      send.textContent = 'Joining...';
      room.hello(name).catch(() => askName('That did not work. Try again.'));
    },
  }, h('h1', null, 'Who are you?'), h('label', { for: 'name' }, 'Your name, up to 12 letters'), input, err && h('p.err', { role: 'alert' }, err), send);
  screen(false, form);
}

/* ---------- Screens from the TV ---------- */

const send = (key, value) => room.act(key, value).catch((e) => console.warn('[act]', e.message));
const cmd = (c) => send('cmd-' + Date.now(), { c });

function show(next) {
  view = next;
  header();
  tick();
  const id = view ? JSON.stringify({ ...view, until: 0, paused: 0 }) : 'name';
  if (id === shown) return;
  shown = id;
  atBuzzer = null;
  if (!view) return askName();
  const screens = { join: () => askName(view.err), out: () => message(view.title, view.sub), wait: () => message(view.title, view.sub), lobby, write, vote, medals, score, end };
  screens[view.k]();
  if (['write', 'vote', 'medals'].includes(view.k)) navigator.vibrate?.(60);
}

function lobby() {
  const { vip, n, min, me } = view;
  const start = big('Everybody is in, start!', () => { start.disabled = true; cmd('start'); setTimeout(() => { start.disabled = n < min; }, 3000); });
  start.disabled = n < min;
  screen(true, sock(me.sock, 'sock hero'), h('h1', null, me.name),
    h('p.sub', null, n < min ? `You are on the line. Waiting for more socks (${n} of at least ${min}).` : vip ? 'You are the oldest sock here, so you decide when to start.' : 'You are on the line. The game starts soon.'),
    vip && start,
    h('button.quiet', { type: 'button', onclick: () => cmd('sock') }, 'Wear a different sock'));
}

function sent(text) {
  atBuzzer = null;
  message(text, 'One moment...');
  const stuck = shown;
  // If the TV never picked it up, bring the question back.
  setTimeout(() => { if (shown === stuck && view) { shown = ''; show(view); } }, 6000);
}

function write() {
  const { key, prompt, n, of, max } = view;
  const draft = 'oddsocks.draft.' + room.code + key;
  const box = h('textarea', { id: 'answer', maxlength: String(max), enterkeyhint: 'send', placeholder: 'Your answer', 'aria-label': 'Your answer' });
  box.value = sessionStorage.getItem(draft) || '';
  const left = h('span');
  const submit = () => {
    const t = box.value.trim();
    if (!t) return box.focus();
    send(key, { t });
    sent('Hung up to dry');
  };
  const go = big('Hang it up', submit);
  const typed = () => { left.textContent = `${max - box.value.length} left`; go.disabled = !box.value.trim(); sessionStorage.setItem(draft, box.value); };
  box.addEventListener('input', typed);
  box.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); submit(); } });
  typed();
  atBuzzer = () => { if (box.value.trim()) submit(); };
  screen(false, h('div.count', null, h('span', null, of > 1 ? `Prompt ${n} of ${of}` : 'Final prompt'), left), h('h2', null, prompt), box, go,
    h('button.quiet', { type: 'button', onclick: () => { send(key, { borrow: 1 }); sent('Borrowed'); } }, 'I am stuck, lend me a line (half points)'));
}

function vote() {
  screen(false, h('h2', null, view.prompt), h('p.sub', null, 'Which one is funnier?'),
    ...view.options.map((o) => h('button.opt', { type: 'button', onclick: () => { send(view.key, { v: o.i }); sent('Vote sent'); } }, o.t)));
}

function medals() {
  const { key, prompt, options, picks } = view;
  const names = ['Gold', 'Silver', 'Bronze'];
  const colors = ['#ffc400', '#d5dcef', '#e0995c'];
  let chosen = [];
  const go = big('Send my medals', () => { send(key, { m: chosen }); sent('Medals sent'); });
  const ask = h('p.sub', { role: 'status' });
  const buttons = options.map((o) => h('button.opt', {
    type: 'button',
    onclick: () => {
      if (chosen.includes(o.i)) chosen = chosen.filter((i) => i !== o.i);
      else if (chosen.length < picks) chosen.push(o.i);
      draw();
    },
  }));
  const draw = () => {
    options.forEach((o, i) => {
      const place = chosen.indexOf(o.i);
      buttons[i].classList.toggle('on', place >= 0);
      buttons[i].setAttribute('aria-pressed', String(place >= 0));
      buttons[i].replaceChildren(h('span', null, o.t), place >= 0 ? h('b', { style: { '--m': colors[place] } }, names[place]) : '');
    });
    go.disabled = chosen.length < picks;
    ask.textContent = chosen.length < picks ? `Tap your ${names[chosen.length].toLowerCase()} medal.` : 'Happy? Tap an answer to take a medal back.';
  };
  draw();
  screen(false, h('h2', null, prompt), ask, ...buttons, h('div.sticky', null, go));
}

const place = (n) => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
function score() { message(`${place(view.rank)} of ${view.of}`, `${view.score} points so far.`); }
function end() {
  const again = view.vip && big('Play again', () => { again.disabled = true; cmd('start'); });
  message(view.rank === 1 ? 'You win!' : `${place(view.rank)} of ${view.of}`, `${view.score} points.`, again);
}

/* ---------- Clock ---------- */

function tick() {
  const el = top.querySelector('.clock');
  if (!el) return;
  if (!view?.until) { el.textContent = view?.paused ? 'Paused' : ''; return; }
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
if (!net.configured) message('Not ready yet', 'This copy of the game is not connected to Firebase.');
else {
  message('Hello!');
  net.connect().then(() => {
    const code = (params.get('c') || '').toUpperCase();
    if (code) enter(code); else askCode();
  }).catch((e) => {
    console.error(e);
    message('No connection', 'Check your internet and try again.', big('Try again', () => location.reload()));
  });
}
