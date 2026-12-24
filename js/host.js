// The TV. It owns the room and runs the game; phones only show what it sends.
import * as net from './net.js';
import qrcode from '../vendor/qrcode.js';
import { h } from './dom.js';
import { L, flags, lang } from './lang.js';
import { pint, PINTS } from './pint.js';
import { play, music, say, hush, unlock, prefs, setPref } from './sound.js';
import { shuffle } from './games/base.js';
import { gamesFor, gameOf, startGame as begin, MIN_PLAYERS, MAX_PLAYERS } from './games/index.js';
import { assemble } from './net-pieces.js';
import { checkPack, dropPack, giveFile, keepPack, loadPack, speaksEnglish } from './pack.js';
import { tv, who, button, pintOf } from './tv/kit.js';
import scenes from './tv/show.js';
import * as solo from './solo.js'; // solo
import * as link from './link.js'; // link

if (matchMedia('(pointer: coarse) and (max-width: 700px)').matches && !location.search.includes('tv') && !link.key) { // link: `&& !link.key`
  location.replace('play.html' + location.search);
}

const SAVE = 'fagots.room';
const USED = 'fagots.used';
const GONE_MS = 15000; // a locked phone gets this long before the game stops waiting for it

const stage = document.getElementById('stage');
const hud = document.getElementById('hud');
const menu = document.getElementById('menu');

let room = null; // network handle
let R = null; // room state that survives a reload: { code, seats, seen, nextPid, gameNo, pick, game }
let game = null; // the running game, wrapping R.game
let pack = null; // the group: people, quotes, photos
let up = {}; // latest data from all phones
const offSince = {};

/* ---------- Room state ---------- */

const save = () => localStorage.setItem(SAVE, JSON.stringify({ ...R, savedAt: Date.now() }));
const seatOf = (pid) => R.seats.find((s) => s.pid === pid);
const online = (seat) => up[seat.uid]?.on === true || seat.bot === true; // solo: `|| seat.bot`
const vip = () => R.seats.find((s) => online(s) && !s.bot); // solo: `&& !s.bot`
const playing = () => game && game.s.phase !== 'podium';

const notices = {}; // why somebody has to choose again
/** Before you have a seat, your phone shows who is in the group. */
function askWho(uid, err) {
  if (err) notices[uid] = { err, n: Date.now() };
  const people = pack.people.map(({ id, name }) => {
    const seat = R.seats.find((s) => s.who === id);
    return { id, name, taken: Boolean(seat && seat.uid !== uid && online(seat)) };
  });
  room.send(uid, { k: 'join', lang: lang(), people, ...notices[uid] });
}

function join(uid, { who: id, name: raw }) {
  const person = pack.people.find((p) => p.id === id);
  const name = person ? person.name : String(raw ?? '').replace(/\s+/g, ' ').trim().slice(0, 12);
  if (!name) return askWho(uid, L('Typ eerst een naam.', 'Type a name first.'));
  const mine = R.seats.find((s) => s.uid === uid);
  const same = R.seats.find((s) => s !== mine && s.name.toLowerCase() === name.toLowerCase());
  if (mine) return;
  if ((same && online(same)) || (!person && pack.people.some((p) => p.name.toLowerCase() === name.toLowerCase()))) return askWho(uid, L(`${name} is al bezet. Kies iemand anders.`, `${name} is already taken. Choose somebody else.`));
  if (same) { same.uid = uid; delete notices[uid]; return; } // same person, new browser
  if (R.seats.length >= MAX_PLAYERS) return askWho(uid, L(`De toog is vol (${MAX_PLAYERS} spelers).`, `The bar is full (${MAX_PLAYERS} players).`));
  const taken = new Set(R.seats.map((s) => s.pint));
  const free = shuffle(PINTS.map((_, i) => i).filter((i) => !taken.has(i)));
  R.seats.push({ pid: 'p' + R.nextPid++, uid, name, who: person?.id || null, pint: free[0] });
  delete notices[uid];
  if (R.solo && !R.seats.some((s) => s.bot)) solo.fill(R, pack, shuffle(PINTS.map((_, i) => i))); // solo
  play('join');
}

function kick(pid) {
  const seat = seatOf(pid);
  R.seats = R.seats.filter((s) => s !== seat);
  game?.removePlayer(pid);
  askWho(seat.uid, L('De tv heeft je van de toog gehaald.', 'The TV took you off the bar.'));
  changed();
}

function command(seat, { c, g }) {
  if (c === 'pint' && !playing()) {
    const taken = new Set(R.seats.map((s) => s.pint));
    for (let i = 1; i < PINTS.length; i++) {
      const next = (seat.pint + i) % PINTS.length;
      if (!taken.has(next)) { seat.pint = next; play('pop'); break; }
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
  R.gameNo++;
  const people = Object.fromEntries(R.seats.map((s) => [s.pid, s.who]));
  game = begin(R.pick, { id: 'g' + R.gameNo, pids, who: people, pack, deal, now: net.now() });
  localStorage.setItem(USED, JSON.stringify(used));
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
  if (!Object.hasOwn(gamesFor(pack), kind) || kind === R.pick) return;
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
      const hello = parse(data.hello);
      if (hello?.n && hello.n !== R.seen[uid]) { R.seen[uid] = hello.n; join(uid, hello); }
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
  for (const [uid, data] of Object.entries(up)) if (data.on === true && !R.seats.some((s) => s.uid === uid)) askWho(uid);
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
    if (seat.bot) continue; // solo
    let view;
    const boss = seat === vip();
    if (!game) view = { k: 'lobby', vip: boss, n: R.seats.filter(online).length, min: MIN_PLAYERS, pick: R.pick, games: Object.entries(gamesFor(pack)).map(([id, { title, blurb }]) => ({ id, title, blurb })) };
    else if (!game.s.pids.includes(seat.pid)) view = { k: 'wait', title: L('Je bent erbij!', "You're in!"), sub: playing() ? L('Dit spel is al bezig. Je doet mee vanaf het volgende.', 'This game has already started. You join from the next one.') : L('Het volgende spel begint zo.', 'The next game starts soon.') };
    else view = { ...game.viewFor(seat.pid), ...(game.s.phase === 'podium' && { vip: boss }) };
    const rest = { ...view };
    // The game talks about players by id; phones need a name and a face.
    if (rest.options) rest.options = rest.options.map((o) => (o.pid ? { i: o.i, t: who(o.pid).name, pint: who(o.pid).pint } : o));
    room.send(seat.uid, { ...rest, lang: lang(), me: { name: seat.name, pint: seat.pint } });
  }
}

setInterval(() => {
  if (!room) return;
  if (R.solo && solo.think(game, R.seats, pack)) changed(); // solo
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
  if (!room) { hud.replaceChildren(flags(relabel)); return scene('title', titleScene); }
  drawHud();
  tv.game = game;
  document.body.dataset.game = game && game.s.phase !== 'podium' ? game.mode : 'lobby';
  if (!game) { music('lobby'); return scene('lobby', lobbyScene); }
  const { phase } = game.s;
  music(scenes.tune(phase) || null);
  if (phase === 'scores') return scene(game.sceneKey, scoreScene);
  if (phase === 'podium') return scene(game.sceneKey, podiumScene);
  return scene(...scenes.scene(game.s));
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
  if (paused != null) document.body.append(h('div.paused', null, L('Pauze', 'Paused')));
}

/** Another language: draw everything again, and tell the phones. */
function relabel() {
  drawn = '';
  if (room) sync(); else render();
  hud.querySelector('[aria-pressed=true]')?.focus();
}

function drawHud() {
  hud.replaceChildren(
    game ? h('span.code', { title: L('Kamercode', 'Room code') }, R.code) : flags(relabel),
    h('button', { type: 'button', onclick: openMenu }, 'Menu'),
  );
}

async function usePack(read, status) {
  try {
    pack = checkPack(await read());
    await keepPack(pack);
    drawn = '';
    render();
  } catch (e) {
    console.warn(e);
    status.textContent = e instanceof SyntaxError ? L('Dat bestand kan ik niet lezen.', "I can't read that file.") : e.message;
  }
}
const readFile = async (file) => JSON.parse(await file.text());
/** A spelbestand is used right away. A WhatsApp export first becomes one, on its own page. */
async function useFile(file, status) {
  if (!/\.(zip|txt)$/i.test(file.name)) return usePack(() => readFile(file), status);
  status.textContent = L('De chat wordt opengemaakt...', 'Opening the chat...');
  try { await giveFile(file); } catch (e) { console.warn(e); } // too big to hand over: they pick it again there
  location.href = 'maker.html';
}

function titleScene() {
  const saved = parse(localStorage.getItem(SAVE));
  const resumable = pack && saved && Date.now() - saved.savedAt < 6 * 3600e3 && saved.pack === pack.name;
  const status = h('p.status', { role: 'status' }, pack && lang() === 'en' && !speaksEnglish(pack) && 'The jokes in this file are only in Flemish. Everything else is in English.');
  const open = async (resume, ev, alone = false) => { // solo: `alone`
    unlock();
    ev.currentTarget.disabled = true;
    status.textContent = L('De vaten worden aangesloten...', 'Connecting the kegs...');
    try { await openRoom(resume ? saved : null, alone); } catch (e) {
      console.error(e);
      room = null;
      drawn = '';
      render();
      stage.querySelector('[role=status]').textContent = L('Geen verbinding met Firebase. Kijk het internet na en probeer opnieuw.', 'No connection to Firebase. Check the internet and try again.');
    }
  };
  const input = h('input', { type: 'file', id: 'pack', accept: '.json,.zip,.txt,application/json,application/zip,text/plain', onchange: () => { if (input.files[0]) useFile(input.files[0], status); } });
  const pick = (text) => h('label.filepick', { for: 'pack' }, text, input);
  const demo = () => usePack(async () => (await fetch('demo-pack.json')).json(), status);
  return h('section.scene.title', null,
    h('div', null,
      h('h1.logo', { 'aria-label': 'Les Fagots Jackbox' }, h('span', null, 'Les Fagots'), h('span', null, 'Jackbox')),
      h('p', null, pack ? L(`Eén tv, ieders gsm, en alles wat jullie ooit in de groepschat zetten. Geladen: ${pack.name}.`, `One TV, everyone's phone, and everything you ever put in the group chat. Loaded: ${pack.name}.`) : L('Eén tv, ieders gsm, en alles wat jullie ooit in de groepschat zetten. Kies de WhatsApp-export van jullie groep (zip), of een spelbestand dat je al hebt.', "One TV, everyone's phone, and everything you ever put in the group chat. Choose your group's WhatsApp export (zip), or a game file you already have.")),
      !net.configured ? h('p', null, L('Deze versie is nog niet met Firebase verbonden. Zie README.md.', 'This copy is not connected to Firebase yet. See README.md.'))
        : pack ? h('div.row', null,
          link.key && button(L('Speel alleen', 'Play alone'), (e) => open(false, e, true)), // link
          resumable && button(L(`Terug naar kamer ${saved.code}`, `Back to room ${saved.code}`), (e) => open(true, e)),
          button(L('Open een kamer', 'Open a room'), (e) => open(false, e), resumable || link.key ? 'btn.alt' : 'btn'),
          h('a', { href: 'play.html' + (net.extraQuery ? '?emu=1' : '') }, L('Meespelen op dit toestel', 'Play on this device')))
          : h('div.row', null, h('label.btn', { for: 'pack' }, L('Kies een bestand', 'Choose a file')), button(L('Probeer het voorbeeld', 'Try the example'), demo, 'btn.alt'), h('a', { href: 'play.html' + (net.extraQuery ? '?emu=1' : '') }, L('Meespelen op dit toestel', 'Play on this device'))),
      link.key ? null : pack ? h('p.small', null, pick(L('Andere groep of ander bestand', 'Another group or file')), h('button', { type: 'button', onclick: async () => { await dropPack(); pack = null; drawn = ''; render(); } }, L('Wis het van deze computer', 'Erase it from this computer'))) : h('span.away', null, input),
      status),
    net.configured && !link.key && solo.entry(async (e) => { const ev = { currentTarget: e.currentTarget }; if (!pack) await demo(); if (pack) open(false, ev, true); }), // solo
    h('div.pile', { 'aria-hidden': 'true' }, pint(1), pint(0), pint(3)));
}
addEventListener('dragover', (e) => { if (!room) e.preventDefault(); });
addEventListener('drop', (e) => {
  if (room || !e.dataTransfer?.files[0]) return;
  e.preventDefault();
  useFile(e.dataTransfer.files[0], stage.querySelector('[role=status]'));
});

async function openRoom(saved, alone) { // solo: `alone`
  await net.connect();
  room = saved && await net.openRoom(saved.code);
  if (room) R = saved;
  else {
    room = await net.openRoom();
    R = { code: room.code, seats: [], seen: {}, nextPid: 1, gameNo: 0, pick: 'show', pack: pack.name, game: null };
  }
  if (!Object.hasOwn(gamesFor(pack), R.pick)) R.pick = 'show';
  if (alone) R.solo = true; // solo
  if (R.solo) solo.phone(R.code, net.extraQuery); // solo
  tv.pack = pack;
  game = R.game ? gameOf(R.game) : null;
  // Read every phone's status once before the clock runs, so nobody looks gone.
  room.listen(onPhones);
  room.presence((on) => toast(on ? null : L('Verbinding weg. Even opnieuw proberen...', 'Connection lost. Trying again...')));
  navigator.wakeLock?.request('screen').catch(() => {});
}

function toast(text) {
  document.querySelector('.toast')?.remove();
  if (text) document.body.append(h('div.toast', { role: 'status' }, text));
}

function lobbyScene() {
  known.clear();
  const url = new URL(`play.html?c=${R.code}${lang() === 'en' ? '&l=en' : ''}${net.extraQuery}`, location.href);
  const qr = qrcode(0, 'M');
  qr.addData(url.href);
  qr.make();
  const code = h('div', { role: 'img', 'aria-label': L('QR-code om mee te doen', 'QR code to join') });
  code.innerHTML = qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
  const typed = (location.host + location.pathname).replace(/index\.html$/, '').replace(/\/$/, '');
  const lines = h('div.bar');
  const go = h('div.go');
  const menuCards = h('div.games', { role: 'group', 'aria-label': L('Kies een spel', 'Choose a game') }, Object.entries(gamesFor(pack)).map(([id, { title, blurb }]) => h('button.game', { type: 'button', 'data-id': id, onclick: () => choose(id) }, h('b', null, title), h('span', null, blurb))));
  const el = h('section.scene.lobby', { 'data-join': url.href },
    h('div.ticket', null, code, h('p.how', null, L('Scan, of ga naar ', 'Scan, or go to '), h('b', null, typed), L(' met code', ' with code')), h('p.code', null, R.code)),
    h('div', { style: { display: 'flex', 'flex-direction': 'column', 'justify-content': 'center' } }, lines, menuCards, go));

  let last = '';
  tv.onUpdate = () => {
    for (const card of menuCards.children) card.setAttribute('aria-pressed', String(card.dataset.id === R.pick));
    const now = JSON.stringify(R.seats.map((s) => [s.pid, s.name, s.pint, online(s)]));
    if (now === last) return;
    last = now;
    lines.className = R.seats.length > 8 ? 'bar two' : 'bar';
    lines.style.setProperty('--cols', R.seats.length > 8 ? 6 : Math.max(6, R.seats.length));
    lines.replaceChildren(...R.seats.map((s, i) => {
      const cls = ['peg', !online(s) && 'off', !known.has(s.pid) && 'new'].filter(Boolean).join('.');
      known.add(s.pid);
      return h('div.' + cls, { style: { '--d': `${-i * 0.7}s` } }, pint(s.pint), h('span.who', null, s.name));
    }));
    const n = R.seats.filter(online).length;
    const start = button('Start', startGame);
    start.disabled = n < MIN_PLAYERS;
    go.replaceChildren(start, h('span', null,
      n < MIN_PLAYERS ? `${n || L('Nog niemand', 'Nobody')} ${L(`aan de toog. Je moet minstens met ${MIN_PLAYERS} zijn.`, `at the bar. You need at least ${MIN_PLAYERS}.`)}`
        : L(`${n} aan de toog. Start hier, of laat ${vip().name} het op de gsm doen.`, `${n} at the bar. Start here, or let ${vip().name} do it on their phone.`)));
  };
  return el;
}

function table(cols) {
  const ranks = game.ranking();
  const rows = Math.ceil(ranks.length / cols);
  return h('div.table', { style: { '--cols': cols, '--rows': rows } }, ranks.map(({ pid, score, rank }, i) => h('div' + (rank === 1 && score > 0 ? '.first' : ''), { style: { '--d': `${i * 0.08}s` } },
    h('span.rank', null, `${rank}`), pintOf(pid), h('span', null, who(pid).name),
    h('span.plus', null, game.s.gained[pid] && game.s.phase === 'scores' ? `+${game.s.gained[pid]}` : ''), h('span.pts', null, `${score}`))));
}

function scoreScene() {
  play('score');
  return h('section.scene.board', null, h('h1', null, game.s.round === game.s.rounds.length - 1 ? L('Tussenstand, met nog één ronde', 'Scores, with one round to go') : L(`Tussenstand na ronde ${game.s.round}`, `Scores after round ${game.s.round}`)), table(game.ranking().length > 6 ? 2 : 1));
}

function podiumScene() {
  const ranks = game.ranking();
  const top = ranks.filter((r) => r.rank === 1);
  const names = top.map((r) => who(r.pid).name);
  const draw = top.length > 1;
  play('win');
  say(draw ? L(`Gelijkspel tussen ${names.join(' en ')}!`, `A tie between ${names.join(' and ')}!`) : L(`${names[0]} wint!`, `${names[0]} wins!`));
  const again = button(L('Nog eens', 'Again'), startGame);
  return h('section.scene.podium', null,
    h('div.champ', null, pintOf(top[0].pid), h('h1' + (draw ? '.many' : ''), null, draw ? names.slice(0, 3).join(' & ') : names[0]), h('p', null, draw ? L('delen de eerste plaats', 'share first place') : L('moet geen pinten meer betalen vanavond', "isn't buying any more rounds tonight"))),
    h('div', null, table(1), h('div.row', null, again, button(L('Ander spel', 'Another game'), toLobby, 'btn.alt'))),
    ...Array.from({ length: 12 }, (_, i) => h('i.fizz', { 'aria-hidden': 'true', style: { '--x': `${(i * 37) % 100}%`, '--s': `${2 + (i * 7) % 5}rem`, '--t': `${5 + (i % 5)}s`, '--d': `${-i * 0.9}s` } })));
}

/* ---------- Menu and keys ---------- */

function openMenu() {
  const item = (label, fn) => h('button', { type: 'button', onclick: () => { menu.close(); fn(); } }, label);
  const live = playing();
  menu.replaceChildren(
    h('h2', null, L(`Kamer ${R.code}`, `Room ${R.code}`)),
    h('div.grid', null,
      live && item(game.s.paused != null ? L('Verder (spatie)', 'Resume (space)') : L('Pauze (spatie)', 'Pause (space)'), togglePause),
      live && item(L('Sla over (pijl rechts)', 'Skip (right arrow)'), skip),
      item(prefs.sound ? L('Geluid uit', 'Sound off') : L('Geluid aan', 'Sound on'), () => setPref('sound', !prefs.sound)),
      item(prefs.voice ? L('Verteller uit', 'Narrator off') : L('Verteller aan', 'Narrator on'), () => setPref('voice', !prefs.voice)),
      item(L('Volledig scherm (F)', 'Full screen (F)'), fullscreen),
      game && item(live ? L('Stop dit spel, terug naar de toog', 'Stop this game, back to the bar') : L('Terug naar de toog', 'Back to the bar'), toLobby),
      item(L('Sluit deze kamer', 'Close this room'), () => { room.close(); localStorage.removeItem(SAVE); location.reload(); })),
    R.seats.length ? h('h3', null, L('Speler verwijderen', 'Remove a player')) : '',
    h('div.kick', null, R.seats.map((s) => item(s.name, () => kick(s.pid)))),
    h('h3'), item(L('Menu sluiten', 'Close menu'), () => {}));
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

if (link.key) { // link: the whole block, up to the else
  stage.replaceChildren(h('p.fetching', { role: 'status' }, L('Het spel wordt opgehaald...', 'Fetching the game...')));
  link.fetchPack().then((p) => { pack = checkPack(p); render(); }).catch((e) => {
    console.warn('[link]', e);
    stage.querySelector('.fetching').textContent = L('Deze link werkt niet (meer). Kijk na of je hem helemaal hebt, of ververs de pagina.', 'This link does not work (any more). Check that you have all of it, or refresh the page.');
  });
} else loadPack().then((p) => {
  try { pack = p && checkPack(p); } catch { pack = null; }
  render();
});
