// What every game shares: phases on a clock, scores, pausing and players who leave.
// Games are plain state machines. Everything lives in `this.s`, which is JSON, so
// the TV can reload mid-game and carry on.

import { L } from '../lang.js';

export const SEC = 1000;
export const GRACE = 1.5 * SEC; // time for drafts sent at the buzzer to arrive

export function shuffle(list, rng = Math.random) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
export const to50 = (n) => Math.round(n / 50) * 50;
export const clean = (text, max) => String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

const pairKey = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
export const pairsIn = (group) => group.flatMap((a, i) => group.slice(i + 1).map((b) => pairKey(a, b)));

/**
 * Deal every player into exactly two bouts. Up to 8 players it is one on one;
 * from 9 up most bouts are three-way, which keeps a round to 6-8 bouts.
 * Avoids pairings already in `met` where it can.
 */
export function dealBouts(pids, met = [], rng = Math.random) {
  const slots = pids.length * 2;
  const count = pids.length <= 8 ? pids.length : Math.ceil(slots / 3);
  const big = slots - count * 2; // how many bouts get a third player
  const seen = new Set(met);
  let best = null;
  let bestCost = Infinity;
  for (let i = 0; i < 1500 && bestCost > 0; i++) {
    const order = [...shuffle(pids, rng), ...shuffle(pids, rng)];
    const bouts = [];
    for (let b = 0, at = 0; b < count; b++) {
      const size = b < big ? 3 : 2;
      bouts.push(order.slice(at, at + size));
      at += size;
    }
    let cost = 0;
    const here = new Set();
    for (const bout of bouts) {
      for (let x = 0; x < bout.length; x++) {
        for (let y = x + 1; y < bout.length; y++) {
          if (bout[x] === bout[y]) cost += 1000;
          const k = pairKey(bout[x], bout[y]);
          if (here.has(k)) cost += 10;
          if (seen.has(k)) cost += 1;
          here.add(k);
        }
      }
    }
    if (cost < bestCost) { best = bouts; bestCost = cost; }
  }
  return shuffle(best, rng);
}

export class BaseGame {
  /** Phases that end early once everybody has answered. */
  static COLLECT = [];

  constructor(state, rng = Math.random) {
    this.s = state;
    this.rng = rng;
  }

  static state(kind, id, pids, extra) {
    return {
      kind, id, pids, round: 0, phase: 'intro', until: null, paused: null, out: {}, gained: {},
      score: Object.fromEntries(pids.map((p) => [p, 0])), ...extra,
    };
  }

  get inGame() { return this.s.pids.filter((p) => !this.s.out[p]); }
  get collecting() { return this.constructor.COLLECT.includes(this.s.phase); }
  /** Changes whenever the TV should draw a new scene. */
  get sceneKey() { return [this.s.id, this.s.round, this.s.phase].join('-'); }

  _phase(phase, ms, now) {
    this.s.phase = phase;
    this.s.until = ms == null ? null : now + ms;
  }

  _award(points) {
    for (const [p, n] of Object.entries(points)) {
      const before = this.s.score[p];
      this.s.score[p] = Math.max(0, before + n);
      this.s.gained[p] = (this.s.gained[p] || 0) + this.s.score[p] - before;
    }
  }

  /** Action keys look like g3-1-w-0: game, round, kind, index. Null if it is not for right now. */
  _parse(pid, key, value) {
    const s = this.s;
    if (!s.pids.includes(pid) || s.out[pid] || !value || typeof value !== 'object') return null;
    const [id, round, kind, index] = key.split('-');
    if (id !== s.id || Number(round) !== s.round) return null;
    return { kind, index: Number(index) };
  }
  _key(kind, index = 0) { return [this.s.id, this.s.round, kind, index].join('-'); }
  get _time() { return { until: this.s.until, paused: this.s.paused != null }; }

  waitingFor() { return []; }

  /** Move on when time is up, or when nobody we still expect is left. */
  tick(now, isGone = () => false) {
    const s = this.s;
    if (s.paused != null || s.phase === 'podium') return false;
    const done = this.collecting && !this.waitingFor().some((p) => !isGone(p));
    if (done || (s.until != null && now >= s.until + (this.collecting ? GRACE : 0))) { this.advance(now); return true; }
    return false;
  }

  pause(now) {
    if (this.s.paused != null || this.s.until == null) return;
    this.s.paused = Math.max(0, this.s.until - now);
    this.s.until = null;
  }

  resume(now) {
    if (this.s.paused == null) return;
    this.s.until = now + this.s.paused;
    this.s.paused = null;
  }

  removePlayer(pid) { if (this.s.pids.includes(pid)) this.s.out[pid] = true; }

  advance(now) {
    this.s.paused = null;
    this._next(now);
  }

  ranking() {
    const { score } = this.s;
    const sorted = this.inGame.sort((a, b) => score[b] - score[a]);
    return sorted.map((pid) => ({ pid, score: score[pid], rank: 1 + sorted.filter((q) => score[q] > score[pid]).length }));
  }

  _wait(title, sub = '') { return { k: 'wait', title, sub }; }

  /** What this player's phone should show. */
  viewFor(pid) {
    const { phase, out } = this.s;
    if (out[pid]) return { k: 'out', title: L('Je bent van de toog', 'You left the game'), sub: L('Na dit spel kan je weer meedoen.', 'You can join again when it is over.') };
    if (phase === 'scores' || phase === 'podium') {
      const me = this.ranking().find((r) => r.pid === pid);
      return { k: phase === 'podium' ? 'end' : 'score', rank: me.rank, of: this.inGame.length, score: me.score };
    }
    return this._view(pid);
  }
}
