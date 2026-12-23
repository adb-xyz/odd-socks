// "Sock It To 'Em": the funny-answer face-off.
import { BaseGame, SEC, clean, dealBouts, pairsIn, shuffle, to50 } from './base.js';

export { dealBouts };
export const ANSWER_MAX = 80;

export const TIMES = {
  intro: 8 * SEC,
  write: 100 * SEC,
  finalWrite: 70 * SEC,
  showPrompt: 4 * SEC,
  showAnswer: 2.5 * SEC,
  vote: 25 * SEC,
  result: 8 * SEC,
  scores: 9 * SEC,
  medals: 75 * SEC,
  medalResult: 14 * SEC,
};

export class SockIt extends BaseGame {
  static COLLECT = ['write', 'vote', 'medals'];

  /** prompts/finals/lines are already shuffled lists of strings. */
  static create({ id, pids, prompts, finals, lines, now, rng = Math.random }) {
    const game = new SockIt(BaseGame.state('sockit', id, pids, { prompts, finals, lines, bouts: [], bi: 0, met: [] }), rng);
    game.#startRound(1, now);
    return game;
  }

  get bout() { return this.s.bouts[this.s.bi]; }
  get mult() { return this.s.round; }
  get isFinal() { return this.s.round === 3; }
  get sceneKey() { return [super.sceneKey, this.s.bi].join('-'); }

  #startRound(round, now) {
    const s = this.s;
    s.round = round;
    s.bi = 0;
    s.gained = {};
    const pids = this.inGame;
    const groups = round === 3 ? [pids] : dealBouts(pids, s.met, this.rng);
    s.bouts = groups.map((g) => ({
      prompt: round === 3 ? s.finals.shift() : s.prompts.shift(),
      pids: g,
      order: shuffle(g, this.rng),
      answers: {},
      votes: {},
      result: null,
    }));
    if (round < 3) {
      s.met.push(...groups.flatMap(pairsIn));
    }
    this._phase('intro', TIMES.intro, now);
  }

  /** Deck entries this round used, so they are not dealt again soon. */
  played() { return this.s.bouts.map((b) => b.prompt); }

  todo(pid) {
    return this.s.bouts.map((b, i) => i).filter((i) => {
      const b = this.s.bouts[i];
      return b.pids.includes(pid) && !b.answers[pid];
    });
  }

  /** Everyone the current phase is still waiting for. */
  waitingFor() {
    const { phase } = this.s;
    const { inGame } = this;
    if (phase === 'write') return inGame.filter((p) => this.todo(p).length);
    if (phase === 'vote') return inGame.filter((p) => !this.bout.pids.includes(p) && !(p in this.bout.votes));
    if (phase === 'medals') return inGame.filter((p) => !(p in this.bout.votes) && this.#medalChoices(p) > 0);
    return [];
  }

  live(bout = this.bout) { return bout.order.filter((p) => bout.answers[p]); }
  #medalChoices(pid) { return Math.min(3, this.live().filter((p) => p !== pid).length); }

  /** A phone did something. Returns true if it counted. */
  act(pid, key, value) {
    const s = this.s;
    const { kind, index } = this._parse(pid, key, value) || {};
    const bout = s.bouts[index];
    if (!bout) return false;

    if (kind === 'w' && s.phase === 'write') {
      if (!bout.pids.includes(pid) || bout.answers[pid]) return false;
      if (value.borrow) {
        bout.answers[pid] = { t: s.lines.shift() || 'A sock. Just the one.', borrowed: true };
        return true;
      }
      const t = clean(value.t, ANSWER_MAX);
      if (!t) return false;
      bout.answers[pid] = { t };
      return true;
    }
    if (kind === 'v' && s.phase === 'vote' && bout === this.bout) {
      const pick = bout.order[value.v];
      if (bout.pids.includes(pid) || pid in bout.votes || !pick || !bout.answers[pick]) return false;
      bout.votes[pid] = pick;
      return true;
    }
    if (kind === 'm' && s.phase === 'medals' && Array.isArray(value.m)) {
      const picks = [...new Set(value.m)].map((i) => bout.order[i]).filter((p) => p && p !== pid && bout.answers[p]);
      if (pid in bout.votes || picks.length !== this.#medalChoices(pid)) return false;
      bout.votes[pid] = picks;
      return true;
    }
    return false;
  }

  _next(now) {
    const s = this.s;
    switch (s.phase) {
      case 'intro':
        return this._phase('write', this.isFinal ? TIMES.finalWrite : TIMES.write, now);
      case 'write':
        if (this.isFinal) {
          if (this.live().length < 2) return this._phase('podium', null, now);
          return this._phase('medals', TIMES.medals, now);
        }
        s.bi = -1;
        return this.#nextBout(now);
      case 'show':
        if (this.live().length === 1) return this.#scoreBout(now);
        return this._phase('vote', TIMES.vote, now);
      case 'vote':
        return this.#scoreBout(now);
      case 'result':
        return this.#nextBout(now);
      case 'scores':
        return this.#startRound(s.round + 1, now);
      case 'medals':
        return this.#scoreMedals(now);
      case 'medalResult':
        return this._phase('podium', null, now);
    }
  }

  #nextBout(now) {
    const s = this.s;
    do s.bi++; while (s.bi < s.bouts.length && !this.live().length);
    if (s.bi >= s.bouts.length) {
      s.bi = s.bouts.length - 1;
      return this._phase('scores', TIMES.scores, now);
    }
    this._phase('show', TIMES.showPrompt + TIMES.showAnswer * this.live().length, now);
  }

  #scoreBout(now) {
    const bout = this.bout;
    const live = this.live();
    const voters = Object.keys(bout.votes);
    const result = { points: {}, voters: {}, sweep: null, walkover: live.length === 1 };
    for (const p of live) {
      result.voters[p] = voters.filter((v) => bout.votes[v] === p);
      const share = result.walkover ? 0.5 : voters.length ? result.voters[p].length / voters.length : 0;
      let points = 1000 * this.mult * share;
      if (!result.walkover && voters.length >= 2 && share === 1) {
        result.sweep = p;
        points += 250 * this.mult;
      }
      if (bout.answers[p].borrowed) points /= 2;
      result.points[p] = to50(points);
    }
    bout.result = result;
    this._award(result.points);
    this._phase('result', TIMES.result, now);
  }

  #scoreMedals(now) {
    const bout = this.bout;
    const live = this.live();
    const medals = Object.fromEntries(live.map((p) => [p, [0, 0, 0]]));
    let total = 0;
    for (const picks of Object.values(bout.votes)) {
      picks.forEach((p, i) => { medals[p][i]++; total += 3 - i; });
    }
    const pool = 1500 * Math.min(6, this.s.pids.length);
    const points = {};
    for (const p of live) {
      const weight = medals[p][0] * 3 + medals[p][1] * 2 + medals[p][2];
      points[p] = to50((total ? (weight / total) * pool : 0) / (bout.answers[p].borrowed ? 2 : 1));
    }
    bout.result = { points, medals };
    this._award(points);
    this._phase('medalResult', TIMES.medalResult, now);
  }

  _view(pid) {
    const s = this.s;
    const wait = this._wait;
    const time = this._time;
    const key = (kind, i) => this._key(kind, i);
    const mine = this.bout?.pids.includes(pid);

    switch (s.phase) {
      case 'intro':
        return wait(this.isFinal ? 'Final round' : `Round ${s.round}`, 'Eyes on the TV.');
      case 'write': {
        const todo = this.todo(pid);
        const total = s.bouts.filter((b) => b.pids.includes(pid)).length;
        if (!todo.length) return wait('Answers on the line', 'Waiting for the slow washers.');
        const i = todo[0];
        return { k: 'write', borrow: true, key: key('w', i), prompt: s.bouts[i].prompt, n: total - todo.length + 1, of: total, max: ANSWER_MAX, ...time };
      }
      case 'show':
        return mine ? wait('This one is yours', 'Look innocent.') : wait('Read them on the TV', 'You vote in a moment.');
      case 'vote':
        if (mine) return wait('This one is yours', 'Look innocent.');
        if (pid in this.bout.votes) return wait('Vote is in', 'Watch the TV.');
        return {
          k: 'vote', ask: 'Which one is funnier?', key: key('v', s.bi), prompt: this.bout.prompt, ...time,
          options: this.live().map((p) => ({ i: this.bout.order.indexOf(p), t: this.bout.answers[p].t })),
        };
      case 'medals': {
        const picks = this.#medalChoices(pid);
        if (pid in this.bout.votes || !picks) return wait('Medals handed out', 'Watch the TV.');
        return {
          k: 'medals', key: key('m', 0), prompt: this.bout.prompt, picks, ...time,
          options: this.live().filter((p) => p !== pid).map((p) => ({ i: this.bout.order.indexOf(p), t: this.bout.answers[p].t })),
        };
      }
      case 'result':
      case 'medalResult': {
        const got = this.bout.result.points[pid];
        if (got === undefined) return wait('Watch the TV');
        return wait(got ? `+${got}` : 'No points', got ? 'Nicely aired.' : 'Tough crowd.');
      }
    }
  }
}
