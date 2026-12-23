// Shared pieces for the TV scenes. host.js fills in `tv`.
import { h, sizeOf } from '../dom.js';
import { sock, mothFace } from '../sock.js';
import { play, say } from '../sound.js';

export { h, sizeOf, sock, mothFace, play, say };

export const tv = {
  game: null,
  seatOf: () => null,
  online: () => false,
  now: Date.now,
  /** Runs on every change and five times a second while the scene is up. */
  onUpdate: null,
};

export const who = (pid) => tv.seatOf(pid) || { name: 'Lost sock', sock: 11 };
export const sockOf = (pid, cls = 'sock') => {
  const holes = tv.game?.s.holes?.[pid] || 0;
  return holes >= 3 ? mothFace(`${cls} moth`) : sock(who(pid).sock, cls, holes);
};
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

export function intro(title, text) {
  play('round');
  say(`${title}. ${text}`);
  return h('section.scene.intro', null, h('div.burst', null, h('h1', null, title), h('p', null, text)));
}

/** Everybody is busy on their phone: art with a clock on the left, the crew on the right. */
export function busy({ art, title, sub, prompt = false }) {
  const crew = h('div.crew');
  tv.onUpdate = onChange(() => [tv.game.waitingFor(), tv.game.inGame.map((p) => tv.online(tv.seatOf(p)))], () => {
    const waiting = tv.game.waitingFor();
    crew.replaceChildren(...tv.game.inGame.map((p) => h('div' + (!waiting.includes(p) ? '.done' : tv.online(tv.seatOf(p)) ? '' : '.off'), null, who(p).name)));
  });
  return h('section.scene.wash', null, art, h('div', null, h('h1' + (prompt ? '.prompt' : ''), null, title), h('p.sub', null, sub), crew));
}

export function byline(pid, points, extra) {
  return h('div.by', null, sockOf(pid), h('div.tag', null, h('span.name', null, who(pid).name), h('span.pts', null, signed(points)), extra));
}
export const fans = (pids, label = 'votes') => h('div.fans' + (pids.length > 4 ? '.crowd' : ''), { 'aria-label': `${pids.length} ${label}` }, pids.map((p, i) => {
  const el = sockOf(p);
  el.style.setProperty('--d', `${i * 0.08}s`);
  return el;
}));
export const label = (text, small) => h('div.label' + (small ? '.small' : ''), null, h('h2', null, text));
