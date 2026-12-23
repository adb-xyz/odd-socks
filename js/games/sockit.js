// "Sock It To 'Em": the funny-answer face-off, as a plain state machine.
// No DOM, no network. The whole game lives in `this.s`, which is JSON, so the TV
// can reload mid-game and carry on.

export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 12;
export const ANSWER_MAX = 80;

const SEC = 1000;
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
  grace: 1.5 * SEC, // time for drafts sent at the buzzer to arrive
};

export function shuffle(list, rng = Math.random) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const pairKey = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
const to50 = (n) => Math.round(n / 50) * 50;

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

export class SockIt {
  constructor(state, rng = Math.random) {
    this.s = state;
    this.rng = rng;
  }

  /** prompts/finals/lines are already shuffled lists of strings. */
  static create({ id, pids, prompts, finals, lines, now, rng = Math.random }) {
    const game = new SockIt({
      id, pids, prompts, finals, lines,
      round: 0, phase: 'intro', until: null, paused: null,
      bouts: [], bi: 0, met: [], out: {},
      score: Object.fromEntries(pids.map((p) => [p, 0])),
      gained: {},
    }, rng);
    game.#startRound(1, now);
    return game;
  }

  get bout() { return this.s.bouts[this.s.bi]; }
  get mult() { return this.s.round; }
  get isFinal() { return this.s.round === 3; }
  /** Changes whenever the TV should draw a new scene. */
  get sceneKey() { return [this.s.id, this.s.round, this.s.phase, this.s.bi].join('-'); }

  #phase(phase, ms, now) {
    this.s.phase = phase;
    this.s.until = ms == null ? null : now + ms;
  }

  #startRound(round, now) {
    const s = this.s;
    s.round = round;
    s.bi = 0;
    s.gained = {};
    const pids = s.pids.filter((p) => !s.out[p]);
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
      for (const g of groups) g.forEach((a, i) => g.slice(i + 1).forEach((b) => s.met.push(pairKey(a, b))));
    }
    this.#phase('intro', TIMES.intro, now);
  }

  todo(pid) {
    return this.s.bouts.map((b, i) => i).filter((i) => {
      const b = this.s.bouts[i];
      return b.pids.includes(pid) && !b.answers[pid];
    });
  }

  /** Everyone the current phase is still waiting for. */
  waitingFor() {
    const { phase, pids, out } = this.s;
    const inGame = pids.filter((p) => !out[p]);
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
    if (!s.pids.includes(pid) || s.out[pid] || !value || typeof value !== 'object') return false;
    const [id, round, kind, index] = key.split('-');
    if (id !== s.id || Number(round) !== s.round) return false;
    const bout = s.bouts[Number(index)];
    if (!bout) return false;

    if (kind === 'w' && s.phase === 'write') {
      if (!bout.pids.includes(pid) || bout.answers[pid]) return false;
      if (value.borrow) {
        bout.answers[pid] = { t: s.lines.shift() || 'A sock. Just the one.', borrowed: true };
        return true;
      }
      const t = String(value.t ?? '').replace(/\s+/g, ' ').trim().slice(0, ANSWER_MAX);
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

  /** Move on when time is up, or when nobody we still expect is left. */
  tick(now, isGone = () => false) {
    const s = this.s;
    if (s.paused != null || s.phase === 'podium') return false;
    const collecting = ['write', 'vote', 'medals'].includes(s.phase);
    if (collecting && !this.waitingFor().some((p) => !isGone(p))) { this.advance(now); return true; }
    if (s.until != null && now >= s.until + (collecting ? TIMES.grace : 0)) { this.advance(now); return true; }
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
    const s = this.s;
    s.paused = null;
    switch (s.phase) {
      case 'intro':
        return this.#phase('write', this.isFinal ? TIMES.finalWrite : TIMES.write, now);
      case 'write':
        if (this.isFinal) {
          if (this.live().length < 2) return this.#phase('podium', null, now);
          return this.#phase('medals', TIMES.medals, now);
        }
        s.bi = -1;
        return this.#nextBout(now);
      case 'show':
        if (this.live().length === 1) return this.#scoreBout(now);
        return this.#phase('vote', TIMES.vote, now);
      case 'vote':
        return this.#scoreBout(now);
      case 'result':
        return this.#nextBout(now);
      case 'scores':
        return this.#startRound(s.round + 1, now);
      case 'medals':
        return this.#scoreMedals(now);
      case 'medalResult':
        return this.#phase('podium', null, now);
    }
  }

  #nextBout(now) {
    const s = this.s;
    do s.bi++; while (s.bi < s.bouts.length && !this.live().length);
    if (s.bi >= s.bouts.length) {
      s.bi = s.bouts.length - 1;
      return this.#phase('scores', TIMES.scores, now);
    }
    this.#phase('show', TIMES.showPrompt + TIMES.showAnswer * this.live().length, now);
  }

  #award(points) {
    for (const [p, n] of Object.entries(points)) {
      this.s.score[p] += n;
      this.s.gained[p] = (this.s.gained[p] || 0) + n;
    }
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
    this.#award(result.points);
    this.#phase('result', TIMES.result, now);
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
    this.#award(points);
    this.#phase('medalResult', TIMES.medalResult, now);
  }

  ranking() {
    const { pids, score, out } = this.s;
    const sorted = pids.filter((p) => !out[p]).sort((a, b) => score[b] - score[a]);
    return sorted.map((pid) => ({ pid, score: score[pid], rank: 1 + sorted.filter((q) => score[q] > score[pid]).length }));
  }

  /** What this player's phone should show. */
  viewFor(pid) {
    const s = this.s;
    const wait = (title, sub = '') => ({ k: 'wait', title, sub });
    const time = { until: s.until, paused: s.paused != null };
    if (s.out[pid]) return { k: 'out', title: 'You left the game', sub: 'You can join again when it is over.' };
    const key = (kind, i) => [s.id, s.round, kind, i].join('-');
    const mine = this.bout?.pids.includes(pid);

    switch (s.phase) {
      case 'intro':
        return wait(this.isFinal ? 'Final round' : `Round ${s.round}`, 'Eyes on the TV.');
      case 'write': {
        const todo = this.todo(pid);
        const total = s.bouts.filter((b) => b.pids.includes(pid)).length;
        if (!todo.length) return wait('Answers on the line', 'Waiting for the slow washers.');
        const i = todo[0];
        return { k: 'write', key: key('w', i), prompt: s.bouts[i].prompt, n: total - todo.length + 1, of: total, max: ANSWER_MAX, ...time };
      }
      case 'show':
        return mine ? wait('This one is yours', 'Look innocent.') : wait('Read them on the TV', 'You vote in a moment.');
      case 'vote':
        if (mine) return wait('This one is yours', 'Look innocent.');
        if (pid in this.bout.votes) return wait('Vote is in', 'Watch the TV.');
        return {
          k: 'vote', key: key('v', s.bi), prompt: this.bout.prompt, ...time,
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
      case 'scores':
      case 'podium': {
        const me = this.ranking().find((r) => r.pid === pid);
        return { k: s.phase === 'podium' ? 'end' : 'score', rank: me.rank, of: s.pids.filter((p) => !s.out[p]).length, score: me.score };
      }
    }
  }
}
