// The TV. It owns the room and runs the game; phones only show what it sends.
import * as net from './net.js';
import qrcode from '../vendor/qrcode.js';
import { h, sizeOf } from './dom.js';
import { sock, SOCKS } from './sock.js';
import { play, music, say, hush, unlock, prefs, setPref } from './sound.js';
import { SockIt, shuffle, TIMES, MIN_PLAYERS, MAX_PLAYERS } from './games/sockit.js';
import { PROMPTS, FINALS, LINES } from './prompts.js';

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
let R = null; // room state that survives a reload: { code, seats, seen, nextPid, gameNo, game }
let game = null; // SockIt wrapping R.game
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

function command(seat, c) {
  if (c === 'sock' && !playing()) {
    const taken = new Set(R.seats.map((s) => s.sock));
    for (let i = 1; i < SOCKS.length; i++) {
      const next = (seat.sock + i) % SOCKS.length;
      if (!taken.has(next)) { seat.sock = next; play('pop'); break; }
    }
  }
  if (c === 'start' && seat === vip() && !playing()) startGame();
}

function startGame() {
  const pids = R.seats.filter(online).map((s) => s.pid);
  if (pids.length < MIN_PLAYERS) return;
  let used = JSON.parse(localStorage.getItem(USED) || '[]');
  const fresh = (list, need) => {
    let left = list.filter((p) => !used.includes(p));
    if (left.length < need) { used = used.filter((p) => !list.includes(p)); left = [...list]; }
    return shuffle(left).slice(0, need);
  };
  const prompts = fresh(PROMPTS, 24);
  const finals = fresh(FINALS, 1);
  localStorage.setItem(USED, JSON.stringify(used));
  R.gameNo++;
  game = SockIt.create({ id: 'g' + R.gameNo, pids, prompts, finals, lines: shuffle(LINES), now: net.now() });
  R.game = game.s;
  changed();
}

/** Prompts that were played stay out of the deck until it runs dry. */
function markUsed(prompts) {
  const used = JSON.parse(localStorage.getItem(USED) || '[]');
  localStorage.setItem(USED, JSON.stringify([...new Set([...used, ...prompts])]));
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
    for (const [key, json] of Object.entries(data.acts || {})) {
      const value = parse(json);
      if (seat && value) {
        if (key.startsWith('cmd-')) command(seat, value.c);
        else if (game?.act(seat.pid, key, value)) play('pop');
      }
      room.clearAct(uid, key);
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
  if (game?.s.phase === 'write') markUsed(game.s.bouts.map((b) => b.prompt));
  save();
  render();
  for (const seat of R.seats) {
    let view;
    const boss = seat === vip();
    if (!game) view = { k: 'lobby', vip: boss, n: R.seats.filter(online).length, min: MIN_PLAYERS };
    else if (!game.s.pids.includes(seat.pid)) view = { k: 'wait', title: 'You are in!', sub: playing() ? 'This game is already running, so you join the next one.' : 'The next game starts soon.' };
    else view = { ...game.viewFor(seat.pid), ...(game.s.phase === 'podium' && { vip: boss }) };
    room.send(seat.uid, { ...view, me: { name: seat.name, sock: seat.sock } });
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
let onUpdate = null;
const known = new Set();
const who = (pid) => seatOf(pid) || { name: 'Lost sock', sock: 11 };

function scene(key, build) {
  if (key !== drawn) {
    drawn = key;
    onUpdate = null;
    stage.replaceChildren(build());
  }
  onUpdate?.();
}

function render() {
  if (!room) return scene('title', titleScene);
  drawHud();
  if (!game) { music(true); return scene('lobby', lobbyScene); }
  const { phase, round, bi, id } = game.s;
  music(phase === 'write' || phase === 'medals');
  if (phase === 'show' || phase === 'vote' || phase === 'result') return scene(`${id}-${round}-bout-${bi}`, boutScene);
  const scenes = { intro: introScene, write: writeScene, scores: scoreScene, medals: finalScene, medalResult: finalScene, podium: podiumScene };
  scene(game.sceneKey, scenes[phase]);
}

let lastTick = null;
function update() {
  onUpdate?.();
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

const button = (label, onclick, cls = 'btn') => h('button.' + cls, { type: 'button', onclick }, label);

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
    R = { code: room.code, seats: [], seen: {}, nextPid: 1, gameNo: 0, game: null };
  }
  game = R.game ? new SockIt(R.game) : null;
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
  const el = h('section.scene.lobby', { 'data-join': url.href },
    h('div.ticket', null, code, h('p.how', null, 'Scan to join, or go to ', h('b', null, typed), ' with code'), h('p.code', null, R.code)),
    h('div', { style: { display: 'flex', 'flex-direction': 'column', 'justify-content': 'center' } }, lines, go));

  let last = '';
  onUpdate = () => {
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

function introScene() {
  const { round } = game.s;
  const text = {
    1: ['Sock It To \'Em', 'You get two silly prompts. Somebody else gets the same ones. The room votes for the funniest answer.'],
    2: ['Double load', 'Same again with new prompts, and every point counts twice.'],
    3: ['Last sock standing', 'One prompt for everybody. Hand out gold, silver and bronze.'],
  }[round];
  play('round');
  say(`${text[0]}. ${text[1]}`);
  return h('section.scene.intro', null, h('div.burst', null, h('h1', null, text[0]), h('p', null, text[1])));
}

function writeScene() {
  const final = game.isFinal;
  const drum = h('div.drum');
  const crew = h('div.crew');
  if (final) say(game.bout.prompt);
  let last = '';
  onUpdate = () => {
    const busy = game.waitingFor();
    const now = JSON.stringify([busy, R.seats.map(online)]);
    if (now === last) return;
    last = now;
    drum.replaceChildren(...busy.map((p, i) => {
      const el = sock(who(p).sock);
      el.style.setProperty('--a', `${(360 / busy.length) * i}deg`);
      el.style.setProperty('--r', busy.length === 1 ? '0' : `${i % 2 && busy.length > 6 ? -5.5 : -10}rem`);
      return el;
    }));
    crew.replaceChildren(...game.s.pids.filter((p) => !game.s.out[p]).map((p) => {
      const s = seatOf(p);
      return h('div' + (!busy.includes(p) ? '.done' : s && online(s) ? '' : '.off'), null, who(p).name);
    }));
  };
  return h('section.scene.wash', null,
    h('div.machine', null, h('div.panel', null, h('div.knob'), h('div.clock', { role: 'timer' })), h('div.door', null, drum)),
    h('div', null,
      final ? h('h1.prompt', null, game.bout.prompt) : h('h1', null, 'Write something funny'),
      h('p.sub', null, final ? 'Everybody answers this one, on your phone.' : 'Your two prompts are on your phone. Stuck? Borrow a line from the house for half the points.'),
      crew));
}

const corners = (n) => 'div.corners' + (n > 2 ? '.three' : '');
function byline(pid, points, extra) {
  const w = who(pid);
  return h('div.by', null, sock(w.sock), h('div.tag', null, h('span.name', null, w.name), h('span.pts', null, `+${points}`), extra));
}

function boutScene() {
  const bout = game.bout;
  const live = game.live();
  const cards = live.map((p) => h('div.corner.hide', null, h('div.said.' + sizeOf(bout.answers[p].t), null, bout.answers[p].t)));
  const hint = h('span');
  const clock = h('span.clock', { role: 'timer' });
  const total = TIMES.showPrompt + TIMES.showAnswer * live.length;
  let shown = 0;
  let finished = false;
  if (game.s.phase === 'show') say(bout.prompt);
  onUpdate = () => {
    const { phase, until, paused, bi, bouts } = game.s;
    const elapsed = total - (paused ?? until - net.now());
    const target = phase === 'show' ? Math.min(live.length, Math.floor((elapsed - TIMES.showPrompt) / TIMES.showAnswer) + 1) : live.length;
    while (shown < target) {
      cards[shown].classList.remove('hide');
      cards[shown].classList.add('reveal');
      if (phase === 'show') play('slap');
      shown++;
    }
    clock.style.visibility = phase === 'vote' ? 'visible' : 'hidden';
    if (phase === 'show') hint.textContent = `Bout ${bi + 1} of ${bouts.length}`;
    if (phase === 'vote') {
      const n = game.waitingFor().length;
      hint.textContent = `Vote on your phone! ${n} to go.`;
    }
    if (phase === 'result' && !finished) {
      finished = true;
      const { points, voters, sweep, walkover } = bout.result;
      const top = Math.max(...live.map((p) => voters[p].length));
      hint.textContent = walkover ? 'No competition, so half the points.' : top === 0 ? 'Nobody voted. Tough laundromat.' : '';
      live.forEach((p, i) => {
        const won = walkover || (top > 0 && voters[p].length === top);
        cards[i].classList.add(won ? 'won' : 'lost');
        cards[i].append(
          h('div.fans', { 'aria-label': `${voters[p].length} votes` }, voters[p].map((v, j) => { const el = sock(who(v).sock); el.style.setProperty('--d', `${j * 0.08}s`); return el; })),
          byline(p, points[p]),
          bout.answers[p].borrowed ? h('div.note', null, 'Borrowed line, half points') : '',
          sweep === p ? h('div.stamp', null, 'Clean sweep!') : '');
      });
      play(sweep ? 'sweep' : 'score');
    }
  };
  return h('section.scene.bout', null, h('div.label', null, h('h2', null, bout.prompt)), h(corners(live.length), null, cards), h('div.foot', null, hint, clock));
}

function finalScene() {
  const bout = game.bout;
  const live = game.live();
  const done = game.s.phase === 'medalResult';
  const result = bout.result;
  const best = done ? Math.max(...Object.values(result.points)) : 0;
  const hint = h('span');
  if (done) play('sweep'); else play('round');
  onUpdate = () => {
    hint.textContent = done ? '' : `Pick your top ${Math.min(3, live.length - 1)} on your phone. ${game.waitingFor().length} to go.`;
  };
  const colors = ['#ffc400', '#d5dcef', '#d98a4b'];
  const few = live.length <= 6;
  return h('section.scene.bout.last', null,
    h('div.label', null, h('h2', null, bout.prompt)),
    h('div.rack' + (few ? '.few' : ''), { style: { '--cols': live.length <= 4 ? 2 : few ? 3 : 4 } }, live.map((p) => {
      const { t } = bout.answers[p];
      return h('div.corner' + (done && best && result.points[p] === best ? '.won' : ''), null,
        h('div.said.' + sizeOf(t), null, t),
        done && byline(p, result.points[p], h('div.medals', null, result.medals[p].map((n, i) => n > 0 && h('span.medal', { style: { '--m': colors[i] } }, `${n}`)))));
    })),
    h('div.foot', null, hint, done ? '' : h('span.clock', { role: 'timer' })));
}

function table(cols) {
  const ranks = game.ranking();
  const rows = Math.ceil(ranks.length / cols);
  return h('div.table', { style: { '--cols': cols, '--rows': rows } }, ranks.map(({ pid, score, rank }, i) => h('div' + (rank === 1 && score > 0 ? '.first' : ''), { style: { '--d': `${i * 0.08}s` } },
    h('span.rank', null, `${rank}`), sock(who(pid).sock), h('span', null, who(pid).name),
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
    h('div.champ', null, sock(who(top[0].pid).sock), h('h1' + (draw ? '.many' : ''), null, draw ? names.slice(0, 3).join(' & ') : names[0]), h('p', null, draw ? 'share the top drawer' : 'gets the top drawer')),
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
      game && item('End this game, back to lobby', toLobby),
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
