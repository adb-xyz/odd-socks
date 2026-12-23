// The TV. It owns the room and runs the game; phones only show what it sends.
import * as net from './net.js';
import qrcode from '../vendor/qrcode.js';
import { h } from './dom.js';
import { sock, SOCKS } from './sock.js';
import { play, music, say, hush, unlock, prefs, setPref } from './sound.js';
import { shuffle } from './games/base.js';
import { GAMES, gameOf, MIN_PLAYERS, MAX_PLAYERS } from './games/index.js';
import { assemble } from './net-pieces.js';
import { tv, who, button, sockOf } from './tv/kit.js';
import sockit from './tv/sockit.js';
import wool from './tv/wool.js';
import moth from './tv/moth.js';
import press from './tv/press.js';

const TV = { sockit, wool, moth, press };

if (matchMedia('(pointer: coarse) and (max-width: 700px)').matches && !location.search.includes('tv')) {
  location.replace('play.html' + location.search);
}

const SAVE = 'oddsocks.room';
const USED = 'oddsocks.used';
const GONE_MS = 15000; // a locked phone gets this long before the game stops waiting for it

const stage = document.getElementById('stage');
const hud = document.getElementById('hud');
const menu = document.getElementById('menu');

let room = null; // network handle
let R = null; // room state that survives a reload: { code, seats, seen, nextPid, gameNo, pick, game }
let game = null; // the running game, wrapping R.game
let up = {}; // latest data from all phones
const offSince = {};

/* ---------- Room state ---------- */

const save = () => localStorage.setItem(SAVE, JSON.stringify({ ...R, savedAt: Date.now() }));
const seatOf = (pid) => R.seats.find((s) => s.pid === pid);
const online = (seat) => up[seat.uid]?.on === true;
const vip = () => R.seats.find(online);
const playing = () => game && game.s.phase !== 'podium';

function join(uid, rawName) {
  const name = String(rawName ?? '').replace(/\s+/g, ' ').trim().slice(0, 12);
  const refuse = (err) => room.send(uid, { k: 'join', err, n: Date.now() });
  if (!name) return refuse('Type a name first.');
  const mine = R.seats.find((s) => s.uid === uid);
  const same = R.seats.find((s) => s !== mine && s.name.toLowerCase() === name.toLowerCase());
  if (same && (mine || online(same))) return refuse('That name is taken. Try another one.');
  if (same) { same.uid = uid; return; } // same person, new browser
  if (mine) { mine.name = name; return; }
  if (R.seats.length >= MAX_PLAYERS) return refuse(`This room is full (${MAX_PLAYERS} players).`);
  const taken = new Set(R.seats.map((s) => s.sock));
  const free = shuffle(SOCKS.map((_, i) => i).filter((i) => !taken.has(i)));
  R.seats.push({ pid: 'p' + R.nextPid++, uid, name, sock: free[0] });
  play('join');
}

function kick(pid) {
  const seat = seatOf(pid);
  R.seats = R.seats.filter((s) => s !== seat);
  game?.removePlayer(pid);
  room.send(seat.uid, { k: 'join', err: 'The TV removed you from the room.', n: Date.now() });
  changed();
}

function command(seat, { c, g }) {
  if (c === 'sock' && !playing()) {
    const taken = new Set(R.seats.map((s) => s.sock));
    for (let i = 1; i < SOCKS.length; i++) {
      const next = (seat.sock + i) % SOCKS.length;
      if (!taken.has(next)) { seat.sock = next; play('pop'); break; }
    }
  }
  if (seat !== vip() || playing()) return;
  if (c === 'start') startGame();
  if (c === 'lobby') toLobby();
  if (c === 'pick' && !game) choose(g);
}

function startGame() {
  const pids = R.seats.filter(online).map((s) => s.pid);
  if (pids.length < MIN_PLAYERS) return;
  let used = JSON.parse(localStorage.getItem(USED) || '[]');
  const deal = (list, need, keyOf = (x) => x) => {
    let fresh = list.filter((x) => !used.includes(keyOf(x)));
    if (fresh.length < need) {
      const keys = list.map(keyOf);
      used = used.filter((k) => !keys.includes(k));
      fresh = list;
    }
    return shuffle(fresh).slice(0, need);
  };
  const { Engine, deck } = GAMES[R.pick];
  const cards = deck(deal);
  localStorage.setItem(USED, JSON.stringify(used));
  R.gameNo++;
  game = Engine.create({ id: 'g' + R.gameNo, pids, ...cards, now: net.now() });
  R.game = game.s;
  changed();
}

/** Prompts that were played stay out of the deck until it runs dry. */
function markUsed(prompts) {
  if (!prompts.length) return;
  const used = JSON.parse(localStorage.getItem(USED) || '[]');
  localStorage.setItem(USED, JSON.stringify([...new Set([...used, ...prompts])]));
}

function choose(kind) {
  if (!Object.hasOwn(GAMES, kind) || kind === R.pick) return;
  R.pick = kind;
  play('pop');
  changed();
}

function toLobby() {
  game = null;
  R.game = null;
  changed();
}

/** Handle everything new from the phones, then redraw. */
function sync() {
  for (const [uid, data] of Object.entries(up)) {
    if (data.on === true) delete offSince[uid]; else offSince[uid] ??= Date.now();
    if (data.hello) {
      const { name, n } = parse(data.hello) || {};
      if (n && n !== R.seen[uid]) { R.seen[uid] = n; join(uid, name); }
    }
    const seat = R.seats.find((s) => s.uid === uid);
    for (const [key, { json, parts }] of Object.entries(assemble(data.acts))) {
      const value = parse(json);
      if (seat && value) {
        if (key.startsWith('cmd-')) command(seat, value);
        else if (game?.act(seat.pid, key, value)) play('pop');
      }
      room.clearAct(uid, parts);
    }
  }
  changed();
}
const parse = (json) => { try { return JSON.parse(json); } catch { return null; } };

let queued = false;
function onPhones(data) {
  up = data;
  if (queued) return;
  queued = true;
  queueMicrotask(() => { queued = false; sync(); });
}

function changed() {
  if (game) markUsed(game.played());
  save();
  render();
  for (const seat of R.seats) {
    let view;
    const boss = seat === vip();
    if (!game) view = { k: 'lobby', vip: boss, n: R.seats.filter(online).length, min: MIN_PLAYERS, pick: R.pick, games: Object.entries(GAMES).map(([id, { title, blurb }]) => ({ id, title, blurb })) };
    else if (!game.s.pids.includes(seat.pid)) view = { k: 'wait', title: 'You are in!', sub: playing() ? 'This game is already running, so you join the next one.' : 'The next game starts soon.' };
    else view = { ...game.viewFor(seat.pid), ...(game.s.phase === 'podium' && { vip: boss }) };
    const { holes = 0, ...rest } = view;
    // The game talks about players by id; phones need a name and a face.
    if (rest.options) rest.options = rest.options.map((o) => (o.pid ? { i: o.i, t: who(o.pid).name, sock: who(o.pid).sock } : o));
    room.send(seat.uid, { ...rest, me: { name: seat.name, sock: seat.sock, holes } });
  }
}

setInterval(() => {
  if (!room) return;
  const gone = (pid) => {
    const seat = seatOf(pid);
    return !seat || (offSince[seat.uid] && Date.now() - offSince[seat.uid] > GONE_MS);
  };
  if (game?.tick(net.now(), gone)) changed();
  else if (game) update();
}, 200);

/* ---------- Drawing ---------- */

let drawn = '';
const known = new Set();
Object.assign(tv, { seatOf, online: (seat) => Boolean(seat && online(seat)), now: net.now });

function scene(key, build) {
  if (key !== drawn) {
    drawn = key;
    tv.onUpdate = null;
    stage.replaceChildren(build());
  }
  tv.onUpdate?.();
}

function render() {
  if (!room) return scene('title', titleScene);
  drawHud();
  tv.game = game;
  const kind = game ? game.s.kind || 'sockit' : 'lobby';
  document.body.dataset.game = kind;
  if (!game) { music('lobby'); return scene('lobby', lobbyScene); }
  const { phase } = game.s;
  music(TV[kind].tune(phase) || null);
  if (phase === 'scores') return scene(game.sceneKey, scoreScene);
  if (phase === 'podium') return scene(game.sceneKey, podiumScene);
  return scene(...TV[kind].scene(game.s));
}

let lastTick = null;
function update() {
  tv.onUpdate?.();
  const { until, paused } = game.s;
  const left = paused ?? (until == null ? null : until - net.now());
  const secs = left == null ? null : Math.max(0, Math.ceil(left / 1000));
  for (const el of stage.querySelectorAll('.clock')) {
    el.textContent = secs ?? '';
    el.classList.toggle('low', secs != null && secs <= 10);
  }
  if (stage.querySelector('.clock') && paused == null && secs !== lastTick) {
    if (secs > 0 && secs <= 5) play('tick');
    if (secs === 0) play('buzz');
  }
  lastTick = secs;
  document.querySelector('.paused')?.remove();
  if (paused != null) document.body.append(h('div.paused', null, 'Paused'));
}

function drawHud() {
  hud.replaceChildren(
    game ? h('span.code', { title: 'Room code' }, R.code) : '',
    h('button', { type: 'button', onclick: openMenu }, 'Menu'),
  );
}

function titleScene() {
  const saved = parse(localStorage.getItem(SAVE));
  const resumable = saved && Date.now() - saved.savedAt < 6 * 3600e3;
  const status = h('p', { role: 'status' });
  const open = async (resume, ev) => {
    unlock();
    ev.currentTarget.disabled = true;
    status.textContent = 'Opening the laundromat...';
    try { await openRoom(resume ? saved : null); } catch (e) {
      console.error(e);
      drawn = '';
      render();
      stage.querySelector('[role=status]').textContent = 'Could not reach Firebase. Check the internet connection and the setup in README.md.';
    }
  };
  return h('section.scene.title', null,
    h('div', null,
      h('h1.logo', { 'aria-label': 'Odd Socks' }, h('span', null, 'Odd'), h('span', null, 'Socks')),
      h('p', null, 'The party game for 4 to 12 people who lost their other half in the wash. One big screen, everybody\'s phones.'),
      net.configured
        ? h('div.row', null,
          resumable && button(`Back to room ${saved.code}`, (e) => open(true, e)),
          button('Open a new room', (e) => open(false, e), resumable ? 'btn.alt' : 'btn'),
          h('a', { href: 'play.html' + (net.extraQuery ? '?emu=1' : ''), style: { 'align-self': 'center', color: 'inherit' } }, 'Join on this device'))
        : h('div.setup', null, 'Almost there: this copy is not connected to Firebase yet. Follow "Connect Firebase" in README.md, then reload.'),
      status),
    h('div.pile', { 'aria-hidden': 'true' }, sock(0), sock(5), sock(3)));
}

async function openRoom(saved) {
  await net.connect();
  room = saved && await net.openRoom(saved.code);
  if (room) R = saved;
  else {
    room = await net.openRoom();
    R = { code: room.code, seats: [], seen: {}, nextPid: 1, gameNo: 0, pick: 'sockit', game: null };
  }
  R.pick ??= 'sockit';
  game = R.game ? gameOf(R.game) : null;
  // Read every phone's status once before the clock runs, so nobody looks gone.
  room.listen(onPhones);
  room.presence((on) => toast(on ? null : 'Connection lost. Reconnecting...'));
  navigator.wakeLock?.request('screen').catch(() => {});
}

function toast(text) {
  document.querySelector('.toast')?.remove();
  if (text) document.body.append(h('div.toast', { role: 'status' }, text));
}

function lobbyScene() {
  known.clear();
  const url = new URL(`play.html?c=${R.code}${net.extraQuery}`, location.href);
  const qr = qrcode(0, 'M');
  qr.addData(url.href);
  qr.make();
  const code = h('div', { role: 'img', 'aria-label': 'QR code to join' });
  code.innerHTML = qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
  const typed = (location.host + location.pathname).replace(/index\.html$/, '').replace(/\/$/, '');
  const lines = h('div.lines');
  const go = h('div.go');
  const menuCards = h('div.games', { role: 'group', 'aria-label': 'Choose a game' }, Object.entries(GAMES).map(([id, { title, blurb }]) => h('button.game', { type: 'button', 'data-id': id, onclick: () => choose(id) }, h('b', null, title), h('span', null, blurb))));
  const el = h('section.scene.lobby', { 'data-join': url.href },
    h('div.ticket', null, code, h('p.how', null, 'Scan to join, or go to ', h('b', null, typed), ' with code'), h('p.code', null, R.code)),
    h('div', { style: { display: 'flex', 'flex-direction': 'column', 'justify-content': 'center' } }, lines, menuCards, go));

  let last = '';
  tv.onUpdate = () => {
    for (const card of menuCards.children) card.setAttribute('aria-pressed', String(card.dataset.id === R.pick));
    const now = JSON.stringify(R.seats.map((s) => [s.pid, s.name, s.sock, online(s)]));
    if (now === last) return;
    last = now;
    const sag = [1.75, 3, 3.7, 3.7, 3.1, 1.9];
    lines.replaceChildren(...[0, 1].map((row) => {
      const line = h('div.line');
      line.innerHTML = '<svg viewBox="0 0 100 50" preserveAspectRatio="none" aria-hidden="true"><path d="M0 0Q50 76 100 0" fill="none" stroke="#f3f6ff" vector-effect="non-scaling-stroke" style="stroke-width:.45rem"/></svg>';
      R.seats.slice(row * 6, row * 6 + 6).forEach((s, i) => {
        const cls = ['peg', !online(s) && 'off', !known.has(s.pid) && 'new'].filter(Boolean).join('.');
        known.add(s.pid);
        line.append(h('div.' + cls, { style: { '--sag': sag[i] + 'rem', '--d': `${-(i * 0.7 + row)}s` } }, sock(s.sock), h('span.who', null, s.name)));
      });
      return line;
    }));
    const n = R.seats.filter(online).length;
    const start = button('Start', startGame);
    start.disabled = n < MIN_PLAYERS;
    go.replaceChildren(start, h('span', null,
      n < MIN_PLAYERS ? `${n || 'No'} sock${n === 1 ? '' : 's'} on the line. You need at least ${MIN_PLAYERS}, and 4 or more is best.`
        : `${n} socks on the line. Start here, or ${vip().name} can start from their phone.`));
  };
  return el;
}

function table(cols) {
  const ranks = game.ranking();
  const rows = Math.ceil(ranks.length / cols);
  return h('div.table', { style: { '--cols': cols, '--rows': rows } }, ranks.map(({ pid, score, rank }, i) => h('div' + (rank === 1 && score > 0 ? '.first' : ''), { style: { '--d': `${i * 0.08}s` } },
    h('span.rank', null, `${rank}`), sockOf(pid), h('span', null, who(pid).name),
    h('span.plus', null, game.s.gained[pid] && game.s.phase === 'scores' ? `+${game.s.gained[pid]}` : ''), h('span.pts', null, `${score}`))));
}

function scoreScene() {
  play('score');
  return h('section.scene.board', null, h('h1', null, game.s.round === 1 ? 'After the first wash' : 'Before the final spin'), table(game.ranking().length > 6 ? 2 : 1));
}

function podiumScene() {
  const ranks = game.ranking();
  const top = ranks.filter((r) => r.rank === 1);
  const names = top.map((r) => who(r.pid).name);
  const draw = top.length > 1;
  play('win');
  say(draw ? `It is a tie between ${names.join(' and ')}!` : `${names[0]} wins!`);
  const again = button('Play again', startGame);
  return h('section.scene.podium', null,
    h('div.champ', null, sock(who(top[0].pid).sock, 'sock', Math.min(2, game.s.holes?.[top[0].pid] || 0)), h('h1' + (draw ? '.many' : ''), null, draw ? names.slice(0, 3).join(' & ') : names[0]), h('p', null, draw ? 'share the top drawer' : 'gets the top drawer')),
    h('div', null, table(1), h('div.row', null, again, button('Back to lobby', toLobby, 'btn.alt'))),
    ...Array.from({ length: 12 }, (_, i) => h('i.bubble', { 'aria-hidden': 'true', style: { '--x': `${(i * 37) % 100}%`, '--s': `${2 + (i * 7) % 5}rem`, '--t': `${5 + (i % 5)}s`, '--d': `${-i * 0.9}s` } })));
}

/* ---------- Menu and keys ---------- */

function openMenu() {
  const item = (label, fn) => h('button', { type: 'button', onclick: () => { menu.close(); fn(); } }, label);
  const live = playing();
  menu.replaceChildren(
    h('h2', null, `Room ${R.code}`),
    h('div.grid', null,
      live && item(game.s.paused != null ? 'Resume (space)' : 'Pause (space)', togglePause),
      live && item('Skip ahead (right arrow)', skip),
      item(prefs.sound ? 'Turn sound off' : 'Turn sound on', () => setPref('sound', !prefs.sound)),
      item(prefs.voice ? 'Turn narrator off' : 'Turn narrator on', () => setPref('voice', !prefs.voice)),
      item('Full screen (F)', fullscreen),
      game && item(live ? 'End this game, back to lobby' : 'Back to lobby', toLobby),
      item('Close this room', () => { room.close(); localStorage.removeItem(SAVE); location.reload(); })),
    R.seats.length ? h('h3', null, 'Remove a player') : '',
    h('div.kick', null, R.seats.map((s) => item(s.name, () => kick(s.pid)))),
    h('h3'), item('Close menu', () => {}));
  menu.showModal();
}
function togglePause() {
  if (!playing()) return;
  if (game.s.paused != null) game.resume(net.now()); else { game.pause(net.now()); hush(); }
  changed();
  update();
}
function skip() {
  if (!playing()) return;
  hush();
  game.advance(net.now());
  changed();
}
const fullscreen = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {});

addEventListener('keydown', (e) => {
  if (!room || menu.open || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === ' ' && e.target.tagName !== 'BUTTON') { e.preventDefault(); togglePause(); }
  if (e.key === 'ArrowRight') skip();
  if (e.key.toLowerCase() === 'f') fullscreen();
});
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && room) navigator.wakeLock?.request('screen').catch(() => {});
});

render();
