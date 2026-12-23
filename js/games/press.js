// "Press Gang": a print shop where every T-shirt passes through three pairs of hands.
// The first draws for the client, the second adds a colour without knowing the client,
// the third writes the slogan. Then everybody goes shopping.
import { BaseGame, SEC, clean, shuffle, to50 } from './base.js';

export const SLOGAN_MAX = 40;
export const COINS = 5;
export const DRAWING_MAX = 4200; // characters, see js/ink.js
export const TIMES = {
  intro: 11 * SEC, draw: 90 * SEC, layer: 75 * SEC, slogan: 60 * SEC, parade: 7 * SEC, market: 75 * SEC,
  sold: 12 * SEC, scores: 9 * SEC, crown: 40 * SEC, crowned: 12 * SEC,
};
/** [shirt, first ink, second ink] */
export const CLOTH = [
  ['#ffffff', '#1b2fd0', '#ff3b30'], ['#0d1340', '#ffd21f', '#2fd6a3'], ['#ffd21f', '#0d1340', '#d8232a'],
  ['#ff5a8a', '#ffffff', '#0d1340'], ['#2fd6a3', '#0d1340', '#ffffff'], ['#d8232a', '#ffffff', '#ffd21f'],
  ['#c3c9dc', '#0d1340', '#d8450a'], ['#6a3fe0', '#ffd21f', '#ffffff'],
];
const isDrawing = (d) => typeof d === 'string' && d.length > 0 && d.length <= DRAWING_MAX && /^[A-Za-z0-9_\- ]+$/.test(d);

export class Press extends BaseGame {
  static COLLECT = ['draw', 'layer', 'slogan', 'market', 'crown'];

  static create({ id, pids, clients, slogans, now, rng = Math.random }) {
    const game = new Press(BaseGame.state('press', id, pids, { clients, slogans, shirts: [], best: [], bi: 0, votes: {} }), rng);
    game.#startRound(1, now);
    return game;
  }

  get shirt() { return this.s.shirts[this.s.bi]; }
  get sceneKey() { return [super.sceneKey, this.s.phase === 'parade' ? this.s.bi : 0].join('-'); }
  played() { return this.s.shirts.map((x) => x.client).filter(Boolean); }

  #startRound(round, now) {
    const s = this.s;
    Object.assign(s, { round, bi: 0, gained: {}, votes: {} });
    if (round === 3) {
      s.shirts = s.best;
    } else {
      const line = shuffle(this.inGame, this.rng);
      const n = line.length;
      // Round 2 passes the shirts the other way, so you work with other people.
      const step = round === 1 ? 1 : n - 1;
      const cloth = shuffle(CLOTH, this.rng);
      s.shirts = line.map((p, i) => ({
        client: s.clients.shift(), cloth: cloth[i % cloth.length],
        hands: [p, line[(i + step) % n], line[(i + 2 * step) % n]], d: ['', ''], slogan: '', coins: {},
      }));
    }
    this._phase('intro', TIMES.intro, now);
  }

  #job(pid) {
    const turn = { draw: 0, layer: 1, slogan: 2 }[this.s.phase];
    const i = this.s.shirts.findIndex((x) => x.hands[turn] === pid);
    const x = this.s.shirts[i];
    return { turn, i, done: !x || Boolean(turn === 2 ? x.slogan : x.d[turn]) };
  }

  /** Shirts this player may buy: other people's, or at least not the one they started. */
  forSale(pid) {
    const all = this.s.shirts.map((x, i) => i);
    const strangers = all.filter((i) => !this.s.shirts[i].hands.includes(pid));
    return strangers.length >= 3 ? strangers : all.filter((i) => this.s.shirts[i].hands[0] !== pid);
  }

  waitingFor() {
    const { phase, votes } = this.s;
    if (['draw', 'layer', 'slogan'].includes(phase)) return this.inGame.filter((p) => !this.#job(p).done);
    if (phase === 'market') return this.inGame.filter((p) => !votes[p] && this.forSale(p).length);
    if (phase === 'crown') return this.inGame.filter((p) => !(p in votes));
    return [];
  }

  act(pid, key, value) {
    const s = this.s;
    const { kind, index } = this._parse(pid, key, value) || {};
    if (kind === 'd' || kind === 't') {
      if (!['draw', 'layer', 'slogan'].includes(s.phase)) return false;
      const { turn, i, done } = this.#job(pid);
      if (done || i !== index || (turn === 2) !== (kind === 't')) return false;
      if (kind === 't') {
        const slogan = clean(value.t, SLOGAN_MAX);
        if (slogan) s.shirts[i].slogan = slogan;
        return Boolean(slogan);
      }
      if (!isDrawing(value.d)) return false;
      s.shirts[i].d[turn] = value.d;
      return true;
    }
    if (kind === 'b' && s.phase === 'market' && Array.isArray(value.c)) {
      const ok = this.forSale(pid);
      const total = value.c.reduce((sum, n) => sum + (Number.isInteger(n) && n >= 0 ? n : NaN), 0);
      if (s.votes[pid] || !(total > 0 && total <= COINS) || value.c.length > s.shirts.length) return false;
      if (value.c.some((n, i) => n > 0 && !ok.includes(i))) return false;
      s.votes[pid] = true;
      value.c.forEach((n, i) => { if (n) s.shirts[i].coins[pid] = n; });
      return true;
    }
    if (kind === 'x' && s.phase === 'crown') {
      if (pid in s.votes || !Number.isInteger(value.v) || !s.shirts[value.v]) return false;
      s.votes[pid] = value.v;
      return true;
    }
    return false;
  }

  _next(now) {
    const s = this.s;
    switch (s.phase) {
      case 'intro':
        if (s.round === 3) return this._phase('crown', TIMES.crown, now);
        return this._phase('draw', TIMES.draw, now);
      case 'draw': return this._phase('layer', TIMES.layer, now);
      case 'layer': return this._phase('slogan', TIMES.slogan, now);
      case 'slogan':
        s.shirts = s.shirts.filter((x) => x.d[0] || x.d[1] || x.slogan);
        for (const x of s.shirts) if (!x.slogan) { x.slogan = s.slogans.shift() || 'No comment'; x.house = true; }
        if (!s.shirts.length) return this._phase('scores', TIMES.scores, now);
        return this._phase('parade', TIMES.parade, now);
      case 'parade':
        if (s.bi < s.shirts.length - 1) { s.bi++; return this._phase('parade', TIMES.parade, now); }
        return this._phase('market', TIMES.market, now);
      case 'market': return this.#sell(now);
      case 'sold': return this._phase('scores', TIMES.scores, now);
      case 'scores':
        if (s.round === 2 && s.best.length < 2) return this._phase('podium', null, now);
        return this.#startRound(s.round + 1, now);
      case 'crown': return this.#crown(now);
      case 'crowned': return this._phase('podium', null, now);
    }
  }

  sales(x) { return Object.values(x.coins).reduce((a, b) => a + b, 0); }

  #pay(shares) {
    const points = {};
    this.s.shirts.forEach((x, i) => {
      x.earned = to50(shares[i]);
      for (const p of x.hands) points[p] = (points[p] || 0) + x.earned;
    });
    this._award(points);
    this.s.result = { points };
  }

  #sell(now) {
    const s = this.s;
    const total = s.shirts.reduce((sum, x) => sum + this.sales(x), 0);
    // On average every shirt brings each of its makers 400 points per round.
    this.#pay(s.shirts.map((x) => (total ? (this.sales(x) / total) * s.shirts.length * 400 * s.round : 0)));
    const top = [...s.shirts].sort((a, b) => this.sales(b) - this.sales(a)).slice(0, 2);
    s.best.push(...top.map((x) => ({ ...x, coins: {}, earned: 0 })));
    this._phase('sold', TIMES.sold, now);
  }

  #crown(now) {
    const { votes, shirts } = this.s;
    const all = Object.values(votes);
    shirts.forEach((x, i) => { x.votes = all.filter((v) => v === i).length; });
    this.#pay(shirts.map((x) => (all.length ? (x.votes / all.length) * 2500 : 0)));
    this._phase('crowned', TIMES.crowned, now);
  }

  _view(pid) {
    const s = this.s;
    const wait = this._wait;
    const look = (x) => ({ cloth: x.cloth, d: x.d, slogan: x.slogan });
    switch (s.phase) {
      case 'intro': return wait(s.round === 3 ? 'Shirt of the night' : `Round ${s.round}`, 'Eyes on the TV.');
      case 'draw':
      case 'layer':
      case 'slogan': {
        const { turn, i, done } = this.#job(pid);
        if (done) return wait('Ready for the press', 'Waiting for the slow printers.');
        const x = s.shirts[i];
        if (turn === 2) return { k: 'write', key: this._key('t', i), prompt: 'Give this shirt a slogan', shirt: { ...look(x), slogan: '' }, n: 1, of: 1, label: 'Slogan', max: SLOGAN_MAX, button: 'Print it', ...this._time };
        return {
          k: 'draw', key: this._key('d', i), max: DRAWING_MAX, ...this._time,
          prompt: turn === 0 ? x.client : 'Somebody started this shirt. Finish it.',
          ask: turn === 0 ? 'Your client. Draw something for the shirt.' : 'You do not get to know who it is for.',
          cloth: x.cloth[0], ink: x.cloth[turn + 1], under: turn ? { d: x.d[0], ink: x.cloth[1] } : null,
        };
      }
      case 'parade': return this.shirt.hands.includes(pid) ? wait('You helped make this one', 'Look proud.') : wait('Fresh from the press', 'Decide what you want to buy.');
      case 'market': {
        const ok = this.forSale(pid);
        if (s.votes[pid] || !ok.length) return wait('Shopping done', 'Watch the TV.');
        return { k: 'market', key: this._key('b'), coins: COINS, shirts: ok.map((i) => ({ i, slogan: s.shirts[i].slogan, cloth: s.shirts[i].cloth[0] })), ...this._time };
      }
      case 'crown':
        if (pid in s.votes) return wait('Vote is in', 'Watch the TV.');
        return { k: 'vote', key: this._key('x'), prompt: 'Which shirt is the shirt of the night?', options: s.shirts.map((x, i) => ({ i, t: `${i + 1}. ${x.slogan}` })), ...this._time };
      case 'sold':
      case 'crowned': {
        const got = s.result.points[pid];
        return wait(got ? `+${got}` : 'No points', got ? 'Money in the till.' : 'Nobody bought it.');
      }
    }
  }
}
