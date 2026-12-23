// The phone. It shows whatever the TV sends and sends back answers and votes.
import * as net from './net.js';
import { h } from './dom.js';
import { sock, mothFace } from './sock.js';
import { BRUSHES, GRID, decode, encode, inkGroup, path, svg, tee } from './ink.js';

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
  const moth = me?.holes >= 3;
  document.body.classList.toggle('night', moth);
  top.replaceChildren(me ? (moth ? mothFace() : sock(me.sock, 'sock', me.holes)) : '', h('span.name', null, me ? me.name : 'Odd Socks'), h('span.clock', { role: 'timer' }));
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
const cmd = (c, more) => send('cmd-' + Date.now(), { c, ...more });

function show(next) {
  view = next;
  header();
  tick();
  const id = view ? JSON.stringify({ ...view, until: 0, paused: 0 }) : 'name';
  if (id === shown) return;
  shown = id;
  atBuzzer = null;
  if (!view) return askName();
  const screens = { join: () => askName(view.err), out: () => message(view.title, view.sub), wait: () => message(view.title, view.sub), lobby, write, vote, bluff, medals, clock: stopwatch, number, draw, market, score, end };
  screens[view.k]();
  if (view.key) navigator.vibrate?.(60);
}

function lobby() {
  const { vip, n, min, me, pick, games } = view;
  const chosen = games.find((g) => g.id === pick);
  const start = big('Everybody is in, start!', () => { start.disabled = true; cmd('start'); setTimeout(() => { start.disabled = n < min; }, 3000); });
  start.disabled = n < min;
  screen(true, sock(me.sock, 'sock hero'), h('h1', null, me.name),
    h('p.sub', null, n < min ? `You are on the line. Waiting for more socks (${n} of at least ${min}).` : vip ? 'You are the oldest sock here, so you decide when to start.' : 'You are on the line. The game starts soon.'),
    vip ? h('div.pick', { role: 'group', 'aria-label': 'Choose a game' }, games.map((g) => h('button.opt' + (g.id === pick ? '.on' : ''), { type: 'button', 'aria-pressed': String(g.id === pick), onclick: () => cmd('pick', { g: g.id }) }, h('span', null, g.title, h('small', null, g.blurb))))) : h('p.sub', null, 'Up next: ', h('b', null, chosen.title)),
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
  const { key, prompt, n, of, max, ask, note, borrow, button = 'Hang it up', label = 'Final prompt', shirt } = view;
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
  const go = big(button, submit);
  const typed = () => { left.textContent = `${max - box.value.length} left`; go.disabled = !box.value.trim(); sessionStorage.setItem(draft, box.value); };
  box.addEventListener('input', typed);
  box.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); submit(); } });
  typed();
  atBuzzer = () => { if (box.value.trim()) submit(); };
  screen(false, h('div.count', null, h('span', null, of > 1 ? `Prompt ${n} of ${of}` : label), left), h('h2', null, prompt), shirt && h('div.preview', null, tee(shirt)), ask && h('p.sub', null, ask), note && h('p.err', { role: 'alert' }, note), box, go,
    borrow && h('button.quiet', { type: 'button', onclick: () => { send(key, { borrow: 1 }); sent('Borrowed'); } }, 'I am stuck, lend me a line (half points)'));
}

function vote() {
  const { key, prompt, ask, options } = view;
  const faces = options[0]?.sock !== undefined;
  screen(false, h('h2', null, prompt), ask && h('p.sub', null, ask),
    h('div.votes' + (faces ? '.faces' : ''), null, options.map((o) => h('button.opt', { type: 'button', onclick: () => { send(key, { v: o.i }); sent('Locked in'); } }, faces && sock(o.sock), o.t))));
}

function bluff() {
  const { key, prompt, options, mult } = view;
  let pick = null;
  const ask = h('p.sub', { role: 'status' }, 'Which one is true?');
  const place = (bet) => { send(key, { v: pick, bet }); sent('Locked in'); };
  const stakes = h('div.stakes.sticky', { hidden: true },
    h('button.big', { type: 'button', onclick: () => place(false) }, 'Just a hunch', h('small', null, `Right: +${500 * mult}. Wrong: nothing lost.`)),
    h('button.big.bold', { type: 'button', onclick: () => place(true) }, 'I bet my other sock', h('small', null, `Right: +${1000 * mult}. Wrong: -${500 * mult}.`)));
  const buttons = options.map((o) => h('button.opt', {
    type: 'button', 'aria-pressed': 'false',
    onclick: () => {
      pick = o.i;
      buttons.forEach((b, i) => { b.classList.toggle('on', options[i].i === pick); b.setAttribute('aria-pressed', String(options[i].i === pick)); });
      ask.textContent = 'How sure are you?';
      stakes.hidden = false;
    },
  }, o.t));
  atBuzzer = () => { if (pick !== null) place(false); };
  screen(false, h('h2', null, prompt), ask, ...buttons, stakes);
}

function stopwatch() {
  const { key, target, prompt } = view;
  let begun = null;
  const press = h('button.dial', { type: 'button' }, 'Start');
  press.addEventListener('pointerdown', (e) => { e.preventDefault(); hit(); });
  press.addEventListener('keydown', (e) => { if (!e.repeat && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); hit(); } });
  const hit = () => {
    if (begun === null) {
      begun = performance.now();
      press.textContent = 'Stop';
      press.classList.add('on');
      return;
    }
    const ms = Math.round(performance.now() - begun);
    if (ms < 300) return; // a double tap, not an answer
    send(key, { v: ms });
    sent(`${(ms / 1000).toFixed(2)} seconds`);
  };
  screen(true, h('h2', null, prompt), h('p.sub', null, `Tap to start, count to ${target} in your head, tap to stop.`), press);
}

function number() {
  const { key, prompt, unit } = view;
  const input = h('input', { id: 'guess', inputmode: 'numeric', autocomplete: 'off', maxlength: '7', required: true, 'aria-label': 'Your guess' });
  const submit = () => {
    const v = input.value.replace(/[^0-9]/g, '');
    if (!v) return input.focus();
    send(key, { v: Math.min(1e6, Number(v)) });
    sent('Locked in');
  };
  input.addEventListener('input', () => { input.value = input.value.replace(/[^0-9]/g, ''); });
  atBuzzer = () => { if (input.value) submit(); };
  screen(false, h('form', { style: { display: 'contents' }, onsubmit: (e) => { e.preventDefault(); submit(); } },
    h('h2', null, prompt), h('p.sub', null, 'As close as you can.'), input, unit && h('p.sub', null, unit), h('button.big', { type: 'submit' }, 'That is my guess')));
}

function draw() {
  const { key, prompt, ask, cloth, ink, under, max } = view;
  const draft = 'oddsocks.draft.' + room.code + key;
  const strokes = decode(sessionStorage.getItem(draft));
  let brush = 1;
  let live = null; // the stroke under the finger
  const mine = svg('g', { fill: 'none', stroke: ink, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
  const pad = svg('svg', { viewBox: `0 0 ${GRID} ${GRID}`, class: 'pad', role: 'img', 'aria-label': 'Drawing area' });
  pad.style.background = cloth;
  if (under) pad.append(inkGroup(under.d, under.ink));
  pad.append(mine);

  const line = ({ b, p }) => svg('path', { d: path(p), 'stroke-width': BRUSHES[b] });
  const changed = () => {
    go.disabled = undo.disabled = clear.disabled = !strokes.length;
    sessionStorage.setItem(draft, strokes.length ? encode(strokes, max) : '');
  };
  const at = (e) => {
    const r = pad.getBoundingClientRect();
    return [Math.round(((e.clientX - r.left) / r.width) * (GRID - 1)), Math.round(((e.clientY - r.top) / r.height) * (GRID - 1))].map((v) => Math.max(0, Math.min(GRID - 1, v)));
  };
  const finish = (e) => {
    if (!live || e.pointerId !== live.id) return;
    if (live.p.length === 1) live.p.push([live.p[0][0] + 1, live.p[0][1]]); // a dot
    strokes.push({ b: live.b, p: live.p });
    live.el.setAttribute('d', path(live.p));
    live = null;
    changed();
  };
  pad.addEventListener('pointerdown', (e) => {
    if (live || (e.pointerType === 'mouse' && e.button)) return;
    e.preventDefault();
    pad.setPointerCapture(e.pointerId);
    live = { id: e.pointerId, b: brush, p: [at(e)] };
    live.el = line(live);
    mine.append(live.el);
  });
  pad.addEventListener('pointermove', (e) => {
    if (!live || e.pointerId !== live.id) return;
    for (const step of e.getCoalescedEvents?.() || [e]) {
      const q = at(step);
      const last = live.p.at(-1);
      if (Math.hypot(q[0] - last[0], q[1] - last[1]) >= 2) live.p.push(q);
    }
    live.el.setAttribute('d', path(live.p));
  });
  pad.addEventListener('pointerup', finish);
  pad.addEventListener('pointercancel', finish);

  const submit = () => { if (strokes.length) { send(key, { d: encode(strokes, max) }); sent('Off to the press'); } };
  const go = big('Print it', submit);
  const undo = h('button.tool', { type: 'button', onclick: () => { strokes.pop(); mine.lastChild?.remove(); changed(); } }, 'Undo');
  const clear = h('button.tool', { type: 'button', onclick: () => { strokes.length = 0; mine.replaceChildren(); changed(); } }, 'Clear');
  const sizes = ['Thin', 'Medium', 'Thick'].map((name, i) => h('button.tool.size', { type: 'button', 'aria-label': `${name} brush`, 'aria-pressed': String(i === brush), onclick: () => { brush = i; sizes.forEach((b, j) => b.setAttribute('aria-pressed', String(j === i))); } }, h('i', { style: { '--size': `${6 + i * 8}px` } })));
  mine.append(...strokes.map(line));
  changed();
  atBuzzer = () => { if (live) finish({ pointerId: live.id }); submit(); };
  screen(false, ask && h('p.sub', null, ask), h('h2', null, prompt), pad, h('div.tools', null, ...sizes, undo, clear), go);
}

function market() {
  const { key, coins, shirts } = view;
  const basket = {};
  const spent = () => Object.values(basket).reduce((a, b) => a + b, 0);
  const status = h('p.sub', { role: 'status' });
  const pay = () => {
    const c = Array(Math.max(...shirts.map((x) => x.i)) + 1).fill(0);
    for (const [i, n] of Object.entries(basket)) c[i] = n;
    send(key, { c });
    sent('Thanks for shopping');
  };
  const go = big('Pay', pay);
  const rows = shirts.map((x) => {
    const count = h('b');
    const less = h('button.step', { type: 'button', 'aria-label': `One coin less for shirt ${x.i + 1}`, onclick: () => { basket[x.i]--; refresh(); } }, '−');
    const more = h('button.step', { type: 'button', 'aria-label': `One coin more for shirt ${x.i + 1}`, onclick: () => { basket[x.i] = (basket[x.i] || 0) + 1; refresh(); } }, '+');
    return { x, less, more, count, el: h('div.item', null, h('i.swatch', { style: { '--c': x.cloth } }, `${x.i + 1}`), h('span', null, x.slogan), less, count, more) };
  });
  const refresh = () => {
    const rest = coins - spent();
    status.textContent = rest ? `You have ${rest} coin${rest === 1 ? '' : 's'} left. Look at the TV to see the shirts.` : 'All your coins are spent.';
    for (const { x, less, more, count } of rows) {
      count.textContent = basket[x.i] || 0;
      less.disabled = !basket[x.i];
      more.disabled = !rest;
    }
    go.disabled = !spent();
  };
  refresh();
  atBuzzer = () => { if (spent()) pay(); };
  screen(false, h('h2', null, 'Go shopping'), status, ...rows.map((r) => r.el), h('div.sticky', null, go));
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
  message(view.rank === 1 ? 'You win!' : `${place(view.rank)} of ${view.of}`, `${view.score} points.`, again,
    view.vip && h('button.quiet', { type: 'button', onclick: () => cmd('lobby') }, 'Pick another game'));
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
