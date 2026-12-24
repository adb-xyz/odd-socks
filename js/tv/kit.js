// Shared pieces for the TV scenes. host.js fills in `tv`.
import { L } from '../lang.js';
import { h, sizeOf } from '../dom.js';
import { pint } from '../pint.js';
import { play, say } from '../sound.js';

export { h, sizeOf, pint, play, say };

export const tv = {
  game: null,
  pack: null,
  seatOf: () => null,
  online: () => false,
  now: Date.now,
  /** Runs on every change and five times a second while the scene is up. */
  onUpdate: null,
};

export const who = (pid) => tv.seatOf(pid) || { name: L('Vertrokken', 'Gone'), pint: 0 };
export const pintOf = (pid, cls = 'pint') => pint(who(pid).pint, cls);
export const button = (label, onclick, cls = 'btn') => h('button.' + cls, { type: 'button', onclick }, label);
export const clock = () => h('span.clock', { role: 'timer' });
export const left = () => tv.game.s.paused ?? tv.game.s.until - tv.now();
export const signed = (n) => (n >= 0 ? `+${n}` : `${n}`);

/** Only redo expensive work when `value` changed. */
export function onChange(read, act) {
  let last;
  return () => {
    const next = JSON.stringify(read());
    if (next !== last) { last = next; act(); }
  };
}

/** Everybody is busy on their phone: art with a clock on the left, the crew on the right. */
export function busy({ art, title, sub }) {
  const crew = h('div.crew');
  tv.onUpdate = onChange(() => [tv.game.waitingFor(), tv.game.inGame.map((p) => tv.online(tv.seatOf(p)))], () => {
    const waiting = tv.game.waitingFor();
    crew.replaceChildren(...tv.game.inGame.map((p) => h('div' + (!waiting.includes(p) ? '.done' : tv.online(tv.seatOf(p)) ? '' : '.off'), null, pintOf(p), h('span', null, who(p).name))));
  });
  return h('section.scene.busy', null, h('div.art', null, art, h('div.clock', { role: 'timer' })), h('div', null, h('h1' + (title.length > 60 ? '.long' : ''), null, title), h('p.sub', null, sub), crew));
}

export const fans = (pids, label = L('stemmen', 'votes')) => h('div.fans' + (pids.length > 4 ? '.crowd' : ''), { 'aria-label': `${pids.length} ${label}` }, pids.map((p, i) => {
  const el = pintOf(p);
  el.style.setProperty('--d', `${i * 0.08}s`);
  return el;
}));
/** Who picked this, on one line: a few faces, or one face and a number. */
export const tally = (pids, max) => { const el = fans(pids.length > max ? pids.slice(0, 1) : pids); el.classList.add('tally'); if (pids.length > max) el.append(h('b', null, `×${pids.length}`)); return el; };
/** Shrink the text in a block of cards until the block fits its space. */
export function shrink(box) {
  for (let k = 1; k > 0.55; k -= 0.05) {
    box.style.setProperty('--fit', k);
    if (box.scrollHeight <= box.clientHeight + 1) return;
  }
}
export const label = (text, over) => h('div.label' + (text.length > 110 ? '.long' : ''), null, over && h('span', null, over), h('h2', null, text));
