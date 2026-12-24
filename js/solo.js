// TEMPORARY: try the game alone. Simulated players fill the bar and your phone screen is shown
// next to the TV. To remove it: delete this file, and every line marked "solo" in
// js/host.js, css/tv.css and test/ (test/solo.e2e.js as a whole).
import { h } from './dom.js';
import { L } from './lang.js';

const BOTS = 4;
const PLEAS = [['Dat was mijn tweelingbroer.', 'That was my twin.'], ['Iedereen doet dat. Ik ben gewoon eerlijk.', 'Everyone does it. I am just honest.'], ['Ik was moe en het was donker.', 'I was tired and it was dark.'], ['Bewijs het maar eens.', 'Go on then, prove it.'], ['Het stond niet in de regels.', 'It was not in the rules.'], ['Ik betaal de volgende ronde.', 'I will buy the next round.']];
const CAPTIONS = [['Vijf minuten voor het misging', 'Five minutes before it went wrong'], ['En toen moest de rekening nog komen', 'And then the bill had yet to come'], ['Niemand had de handleiding gelezen', 'Nobody had read the manual'], ['Dit was plan B', 'This was plan B'], ['Exact zoals op de website', 'Exactly like on the website'], ['Wie heeft hiervoor getekend?', 'Who signed off on this?']];
const any = (list) => list[Math.floor(Math.random() * list.length)];

/** Everybody who is still free, up to four, takes a seat once you have chosen who you are. */
export function fill(R, pack, glasses) {
  const free = pack.people.filter((p) => !R.seats.some((s) => s.who === p.id || s.name.toLowerCase() === p.name.toLowerCase())).slice(0, BOTS);
  const left = glasses.filter((i) => !R.seats.some((s) => s.pint === i));
  for (const p of free) R.seats.push({ pid: 'p' + R.nextPid++, uid: 'bot-' + p.id, name: p.name, who: p.id, pint: left.shift(), bot: true });
}

/** Lets the simulated players answer, each after a few seconds. True when somebody did. */
const due = new Map();
export function think(game, seats, pack, now = Date.now()) {
  if (!game || game.s.paused != null) return false;
  const waiting = game.waitingFor();
  let did = false;
  for (const { pid } of seats.filter((s) => s.bot && waiting.includes(s.pid))) {
    const v = game.viewFor(pid);
    if (!v.key) continue;
    const id = `${pid} ${v.key} ${v.nn || 0}`;
    if (!due.has(id)) { due.set(id, now + 1500 + Math.random() * 5000); continue; }
    if (now < due.get(id)) continue;
    due.delete(id);
    did = game.act(pid, v.key, answer(game, v, pack)) || did;
  }
  return did;
}

function answer(game, v, pack) {
  if (v.k === 'vote') return { v: any(v.options).i };
  if (v.k === 'number') return { v: Math.round(game.at.a * (0.3 + Math.random() * 1.6)) };
  const lines = { court: PLEAS, photo: CAPTIONS }[game.mode];
  return { t: lines ? L(...any(lines)) : any(pack.quotes).text };
}

/** Your phone, next to the TV. It is the real phone page with its own identity. */
export function phone(code, extra) {
  document.documentElement.classList.toggle('solo', Boolean(code));
  document.querySelector('.solo-phone')?.remove();
  if (!code) return;
  const frame = h('iframe.solo-phone', { src: `play.html?c=${code}&seat=solo${L('', '&l=en')}${extra}`, title: L('Jouw gsm', 'Your phone') });
  // Keys pressed in the phone still work for the TV: skip, pause, full screen.
  frame.addEventListener('load', () => frame.contentWindow.addEventListener('keydown', (e) => {
    if (['ArrowRight', ' ', 'f'].includes(e.key) && !e.target.closest?.('input, textarea, button')) dispatchEvent(new KeyboardEvent('keydown', { key: e.key }));
  }));
  document.body.append(frame);
}

export const entry = (go) => h('button.solo-try', { type: 'button', onclick: go }, L('Alleen uitproberen', 'Try it solo'));
