// "Pull the Wool": knit a lie, then try to find the one true answer among the others'.
import { BaseGame, SEC, clean, dealBouts, pairsIn, shuffle, to50 } from './base.js';

export const LIE_MAX = 40;
export const CLAIMS_PER_GAME = 6;
export const TIMES = {
  intro: 9 * SEC, write: 100 * SEC, showFact: 4 * SEC, showOption: 1.5 * SEC, pick: 35 * SEC, reveal: 11 * SEC,
  scores: 9 * SEC, claim: 14 * SEC, claimResult: 7 * SEC,
};

const plain = (t) => t.toLowerCase().normalize('NFD').replace(/[^a-z0-9 ]/g, '').replace(/^(a|an|the|their|its) /, '').replace(/\s+/g, ' ').trim();
export function isTruth(lie, fact) {
  const said = plain(lie);
  const truths = [fact.a, ...(fact.also || [])].map(plain);
  return truths.includes(said) || (plain(fact.a).length > 3 && ` ${said} `.includes(` ${plain(fact.a)} `));
}

export class Wool extends BaseGame {
  static COLLECT = ['write', 'pick', 'claim'];

  static create({ id, pids, facts, claims, now, rng = Math.random }) {
    const game = new Wool(BaseGame.state('wool', id, pids, { facts, claims, bouts: [], bi: 0, met: [], notes: {}, picks: {}, streak: {} }), rng);
    game.#startRound(1, now);
    return game;
  }

  get bout() { return this.s.bouts[this.s.bi]; }
  get claim() { return this.s.claims[this.s.bi]; }
  get sceneKey() { return [super.sceneKey, this.s.bi].join('-'); }
  played() { return [...this.s.bouts.map((b) => b.fact.q), ...(this.s.round === 3 ? this.s.claims.map((c) => c.q) : [])]; }

  #startRound(round, now) {
    const s = this.s;
    Object.assign(s, { round, bi: 0, gained: {}, bouts: [], picks: {} });
    if (round < 3) {
      const groups = dealBouts(this.inGame, s.met, this.rng);
      s.met.push(...groups.flatMap(pairsIn));
      s.bouts = groups.map((pids) => ({ fact: s.facts.shift(), pids, lies: {}, options: [], picks: {}, result: null }));
    }
    this._phase('intro', TIMES.intro, now);
  }

  todo(pid) { return this.s.bouts.flatMap((b, i) => (b.pids.includes(pid) && !b.lies[pid] ? [i] : [])); }

  waitingFor() {
    const { phase, picks } = this.s;
    if (phase === 'write') return this.inGame.filter((p) => this.todo(p).length);
    if (phase === 'pick') return this.inGame.filter((p) => !this.bout.pids.includes(p) && !this.bout.picks[p]);
    if (phase === 'claim') return this.inGame.filter((p) => !(p in picks));
    return [];
  }

  act(pid, key, value) {
    const s = this.s;
    const { kind, index } = this._parse(pid, key, value) || {};
    if (kind === 'w' && s.phase === 'write') {
      const bout = s.bouts[index];
      if (!bout?.pids.includes(pid) || bout.lies[pid]) return false;
      const lie = clean(value.t, LIE_MAX);
      if (!lie || !plain(lie)) return false;
      const note = (text) => { s.notes[pid] = { text, n: (s.notes[pid]?.n || 0) + 1 }; return true; };
      if (isTruth(lie, bout.fact)) return note('Ha, that is the real answer! Now write a lie.');
      if (Object.values(bout.lies).some((l) => plain(l) === plain(lie))) return note('Somebody already wrote that lie. Try another one.');
      delete s.notes[pid];
      bout.lies[pid] = lie;
      return true;
    }
    if (kind === 'v' && s.phase === 'pick' && index === s.bi) {
      const { bout } = this;
      if (bout.pids.includes(pid) || bout.picks[pid] || !Number.isInteger(value.v) || !bout.options[value.v]) return false;
      bout.picks[pid] = { i: value.v, bet: value.bet === true };
      return true;
    }
    if (kind === 'c' && s.phase === 'claim' && index === s.bi) {
      if (pid in s.picks || (value.v !== 0 && value.v !== 1)) return false;
      s.picks[pid] = value.v;
      return true;
    }
    return false;
  }

  _next(now) {
    const s = this.s;
    switch (s.phase) {
      case 'intro':
        if (s.round === 3) return this._phase('claim', TIMES.claim, now);
        return this._phase('write', TIMES.write, now);
      case 'write':
        s.notes = {};
        return this.#show(now);
      case 'show': return this._phase('pick', TIMES.pick, now);
      case 'pick': return this.#reveal(now);
      case 'reveal':
        if (s.bi === s.bouts.length - 1) return this._phase('scores', TIMES.scores, now);
        s.bi++;
        return this.#show(now);
      case 'scores': return this.#startRound(s.round + 1, now);
      case 'claim': return this.#checkClaim(now);
      case 'claimResult':
        if (s.bi === s.claims.length - 1) return this._phase('podium', null, now);
        s.bi++;
        s.picks = {};
        return this._phase('claim', TIMES.claim, now);
    }
  }

  #show(now) {
    const { bout } = this;
    const { fact } = bout;
    const lies = Object.entries(bout.lies).map(([by, t]) => ({ by, t }));
    const spare = shuffle(fact.fakes, this.rng).filter((f) => !lies.some((l) => plain(l.t) === plain(f)));
    const house = spare.slice(0, Math.max(1, 3 - lies.length)).map((t) => ({ by: 'house', t }));
    bout.options = shuffle([...lies, ...house, { by: 'truth', t: fact.a }], this.rng);
    this._phase('show', TIMES.showFact + TIMES.showOption * bout.options.length, now);
  }

  #reveal(now) {
    const { bout } = this;
    const picks = Object.entries(bout.picks);
    const points = Object.fromEntries([...Object.keys(bout.lies), ...picks.map(([p]) => p)].map((p) => [p, 0]));
    const mult = this.s.round;
    for (const [pid, { i, bet }] of picks) {
      const { by } = bout.options[i];
      if (by === 'truth') { points[pid] += (bet ? 1000 : 500) * mult; continue; }
      if (bet) points[pid] -= 500 * mult;
      // A fooled player pays the liar, and pays more if they were sure.
      if (by !== 'house') points[by] += to50((1000 * mult) / picks.length) + (bet ? 250 * mult : 0);
    }
    bout.result = { points };
    this._award(points);
    this._phase('reveal', TIMES.reveal, now);
  }

  #checkClaim(now) {
    const s = this.s;
    const points = {};
    for (const p of this.inGame) {
      const right = s.picks[p] === (this.claim.t ? 0 : 1);
      s.streak[p] = right ? (s.streak[p] || 0) + 1 : 0;
      points[p] = right ? Math.min(1000, 300 + 200 * s.streak[p]) : 0;
    }
    s.result = { points };
    this._award(points);
    this._phase('claimResult', TIMES.claimResult, now);
  }

  _view(pid) {
    const s = this.s;
    const wait = this._wait;
    const mine = this.bout?.pids.includes(pid);
    const got = (n) => (n > 0 ? wait(`+${n}`, 'Smooth.') : n < 0 ? wait(`${n}`, 'That was too sure.') : wait('No points', 'Baa.'));
    switch (s.phase) {
      case 'intro': return wait(s.round === 3 ? 'Final round' : `Round ${s.round}`, 'Eyes on the TV.');
      case 'write': {
        const todo = this.todo(pid);
        if (!todo.length) return wait('Lies knitted', 'Waiting for the slow knitters.');
        const total = s.bouts.filter((b) => b.pids.includes(pid)).length;
        const note = s.notes[pid];
        return {
          k: 'write', key: this._key('w', todo[0]), prompt: s.bouts[todo[0]].fact.q, n: total - todo.length + 1, of: total, max: LIE_MAX,
          ask: 'Fill the gap with a believable lie.', button: 'Knit this lie', ...(note && { note: note.text, nn: note.n }), ...this._time,
        };
      }
      case 'show': return mine ? wait('You lied about this one', 'Keep a straight face.') : wait('One of these is true', 'You choose in a moment.');
      case 'pick':
        if (mine) return wait('You lied about this one', 'Keep a straight face.');
        if (this.bout.picks[pid]) return wait('Locked in', 'Watch the TV.');
        return { k: 'bluff', key: this._key('v', s.bi), prompt: this.bout.fact.q, mult: s.round, options: this.bout.options.map((o, i) => ({ i, t: o.t })), ...this._time };
      case 'reveal': return pid in this.bout.result.points ? got(this.bout.result.points[pid]) : wait('Watch the TV');
      case 'claim':
        if (pid in s.picks) return wait('Locked in', 'Watch the TV.');
        return { k: 'vote', key: this._key('c', s.bi), prompt: this.claim.q, ask: 'True, or wool?', options: [{ i: 0, t: 'True' }, { i: 1, t: 'Wool' }], ...this._time };
      case 'claimResult': return got(s.result.points[pid] ?? 0);
    }
  }
}
