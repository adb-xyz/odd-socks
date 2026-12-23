// "The Moth Hour": a quiz where wrong answers get holes in your sock. Three holes
// and you are moth food. Then you fly for the other side.
import { BaseGame, SEC, shuffle } from './base.js';

export const HOLES = 3;
export const SIGHTS = 6; // socks on the line in the memory game
export const TIMES = {
  intro: 12 * SEC, rules: 7 * SEC, look: 7 * SEC, result: 9 * SEC, dawn: 10 * SEC,
  quiz: 22 * SEC, drawers: 18 * SEC, clock: 30 * SEC, missing: 15 * SEC, number: 30 * SEC,
};
const NEEDS = { quiz: 6, number: 3 };
export const DECK_NEEDS = NEEDS;

export class Moth extends BaseGame {
  static COLLECT = ['play'];

  /** quiz: [question, right, wrong, wrong, wrong]; numbers: [question, answer, unit, low, high] */
  static create({ id, pids, quiz, numbers, now, rng = Math.random }) {
    const dark = shuffle(['drawers', 'clock', 'missing'], rng);
    const steps = [...dark.flatMap((d) => ['quiz', 'quiz', d]), 'number', 'number', 'number'];
    const game = new Moth(BaseGame.state('moth', id, pids, {
      steps, quiz, numbers, step: null, picks: {}, result: null, asked: [],
      holes: Object.fromEntries(pids.map((p) => [p, 0])), prey: [],
    }), rng);
    game.s.round = 0;
    game._phase('intro', TIMES.intro, now);
    return game;
  }

  isMoth(pid) { return this.s.holes[pid] >= HOLES; }
  get socks() { return this.inGame.filter((p) => !this.isMoth(p)); }
  get moths() { return this.inGame.filter((p) => this.isMoth(p)); }
  played() { return this.s.asked; }

  // `round` counts the steps, so it can be part of the action keys.
  #startStep(now) {
    const s = this.s;
    if (s.round >= s.steps.length || !this.socks.length) return this.#dawn(now);
    const kind = s.steps[s.round++];
    s.picks = {};
    s.result = null;
    s.prey = this.socks; // moths point at these by position
    s.step = { kind };
    if (kind === 'quiz') {
      const [q, right, ...wrong] = s.quiz.shift();
      s.asked.push(q);
      const options = shuffle([right, ...wrong], this.rng);
      s.step = { kind, q, options, right: options.indexOf(right) };
    } else if (kind === 'number') {
      const [q, answer, unit, low, high] = s.numbers.shift();
      s.asked.push(q);
      s.step = { kind, q, answer, unit, low, high };
    } else if (kind === 'drawers') {
      s.step.count = this.socks.length <= 4 ? 3 : this.socks.length <= 8 ? 4 : 5;
    } else if (kind === 'clock') {
      s.step.target = 5 + Math.floor(this.rng() * 5);
    } else if (kind === 'missing') {
      const line = shuffle(Array.from({ length: 12 }, (_, i) => i), this.rng).slice(0, SIGHTS);
      const gone = Math.floor(this.rng() * SIGHTS);
      const options = shuffle([line[gone], ...shuffle(Array.from({ length: 12 }, (_, i) => i).filter((i) => !line.includes(i)), this.rng).slice(0, 3)], this.rng);
      Object.assign(s.step, { line, gone, options, right: options.indexOf(line[gone]) });
    }
    const explain = !['quiz', 'number'].includes(kind) || (kind === 'number' && s.steps[s.round - 2] !== 'number');
    if (explain) return this._phase('rules', TIMES.rules, now);
    return this.#play(now);
  }

  #play(now) { this._phase('play', TIMES[this.s.step.kind], now); }

  /** Everybody guesses numbers. In the other games moths bet on a victim, or open a drawer. */
  #hunting(pid) { return this.isMoth(pid) && !['number', 'drawers'].includes(this.s.step.kind); }

  waitingFor() { return this.s.phase === 'play' ? this.inGame.filter((p) => !(p in this.s.picks)) : []; }

  act(pid, key, value) {
    const s = this.s;
    const { kind } = this._parse(pid, key, value) || {};
    if (kind !== 'p' || s.phase !== 'play' || pid in s.picks) return false;
    const { step } = s;
    const v = Number(value.v);
    const max = this.#hunting(pid) ? s.prey.length : { quiz: 4, missing: 4, drawers: step.count }[step.kind];
    if (max !== undefined) {
      if (!Number.isInteger(value.v) || v < 0 || v >= max) return false;
    } else if (value.v == null || value.v === '' || !Number.isFinite(v) || v < 0 || v > 1e6) return false;
    s.picks[pid] = v;
    return true;
  }

  _next(now) {
    switch (this.s.phase) {
      case 'intro':
      case 'result': return this.#startStep(now);
      case 'rules':
        if (this.s.step.kind === 'missing') return this._phase('look', TIMES.look, now);
        return this.#play(now);
      case 'look': return this.#play(now);
      case 'play': return this.#judge(now);
      case 'dawn': return this._phase('podium', null, now);
    }
  }

  #judge(now) {
    const s = this.s;
    const { step, picks } = s;
    const { socks, moths } = this;
    const points = Object.fromEntries(this.inGame.map((p) => [p, 0]));
    const bites = {}; // pid: holes to add
    const result = { points, bites };

    if (step.kind === 'quiz' || step.kind === 'missing') {
      for (const p of socks) if (picks[p] === step.right) points[p] += 500; else bites[p] = 1;
    }
    if (step.kind === 'drawers') {
      const inside = Array.from({ length: step.count }, (_, d) => socks.filter((p) => picks[p] === d));
      const fullest = Math.max(...inside.map((x) => x.length));
      const open = new Set(fullest > 1 ? inside.flatMap((x, d) => (x.length === fullest ? [d] : [])) : []);
      const wings = Array.from({ length: step.count }, (_, d) => moths.filter((p) => picks[p] === d).length);
      const most = Math.max(...wings);
      if (most > 0) open.add(wings.indexOf(most));
      for (const p of socks) if (picks[p] === undefined || open.has(picks[p])) bites[p] = 1; else points[p] += 500;
      for (const p of moths) if (open.has(picks[p])) points[p] += Math.min(3, inside[picks[p]].length) * 200;
      result.open = [...open];
      result.inside = inside;
    }
    if (step.kind === 'clock' || step.kind === 'number') {
      const answer = step.kind === 'clock' ? step.target * 1000 : step.answer;
      const off = (p) => Math.abs(picks[p] - answer);
      const players = (step.kind === 'clock' ? socks : this.inGame).filter((p) => p in picks).sort((a, b) => off(a) - off(b));
      const best = players.length ? off(players[0]) : 0;
      players.forEach((p, i) => { points[p] += off(p) === best ? 1000 : i < players.length / 2 ? 500 : 0; });
      for (const p of socks) if (!(p in picks)) bites[p] = 1;
      const guessed = players.filter((p) => socks.includes(p));
      const worst = guessed.length > 1 ? off(guessed.at(-1)) : 0;
      if (worst > best) for (const p of guessed) if (off(p) === worst) bites[p] = 1;
      if (step.kind === 'clock' && guessed.length >= 7) bites[guessed.at(-2)] = 1;
      if (step.kind === 'number') result.healed = players.filter((p) => socks.includes(p) && off(p) === 0 && s.holes[p] > 0);
      result.order = players;
    }
    // Moths score when their victim gets bitten, and a quiz victim gets an extra hole.
    if (!['number', 'drawers'].includes(step.kind)) {
      const chased = new Set();
      for (const p of moths) {
        const victim = s.prey[picks[p]];
        if (victim && bites[victim]) { points[p] += 400; if (step.kind === 'quiz') chased.add(victim); }
      }
      for (const v of chased) bites[v] = 2;
      result.chased = [...chased];
    }
    for (const p of result.healed || []) s.holes[p]--;
    result.eaten = [];
    for (const [p, n] of Object.entries(bites)) {
      s.holes[p] = Math.min(HOLES, s.holes[p] + n);
      if (this.isMoth(p)) result.eaten.push(p);
    }
    // The night never ends early: if the last socks go down together, they hang on by a thread.
    if (!this.socks.length && s.round < s.steps.length) {
      for (const p of result.eaten) s.holes[p] = HOLES - 1;
      result.eaten = [];
      result.thread = true;
    }
    s.result = result;
    this._award(points);
    this._phase('result', TIMES.result, now);
  }

  #dawn(now) {
    const points = Object.fromEntries(this.socks.map((p) => [p, 500 * (HOLES - this.s.holes[p])]));
    this.s.result = { points };
    this._award(points);
    this._phase('dawn', TIMES.dawn, now);
  }

  _view(pid) {
    const s = this.s;
    const wait = this._wait;
    const { step } = s;
    const moth = this.isMoth(pid);
    const body = { holes: s.holes[pid] };
    switch (s.phase) {
      case 'intro': return { ...wait('The Moth Hour', 'Eyes on the TV. Mind your wool.'), ...body };
      case 'rules': return { ...wait('Lights out', 'Read the rules on the TV.'), ...body };
      case 'look': return { ...wait('Look at the TV!', 'Remember every sock on the line.'), ...body };
      case 'play': {
        if (pid in s.picks) return { ...wait('Locked in', 'Watch the TV.'), ...body };
        const base = { key: this._key('p'), ...this._time, ...body };
        if (this.#hunting(pid)) {
          return { k: 'vote', ...base, prompt: 'You are a moth now', ask: step.kind === 'clock' ? 'Who will be the furthest off?' : 'Who is going to get this wrong?', options: s.prey.map((p, i) => ({ i, pid: p })) };
        }
        if (step.kind === 'quiz') return { k: 'vote', ...base, prompt: step.q, options: step.options.map((t, i) => ({ i, t })) };
        if (step.kind === 'missing') return { k: 'vote', ...base, prompt: 'Which sock is gone?', options: step.options.map((sock, i) => ({ i, sock })) };
        if (step.kind === 'drawers') {
          return { k: 'vote', ...base, prompt: moth ? 'Open a drawer' : 'Hide in a drawer', ask: moth ? 'Where are most of them hiding?' : 'The fullest drawer gets eaten.', options: Array.from({ length: step.count }, (_, i) => ({ i, t: `Drawer ${i + 1}` })) };
        }
        if (step.kind === 'clock') return { k: 'clock', ...base, prompt: `Stop the drum after exactly ${step.target} seconds`, target: step.target };
        return { k: 'number', ...base, prompt: step.q, unit: step.unit };
      }
      case 'result': {
        const { points, bites, eaten, healed = [] } = s.result;
        const got = points[pid] ? `+${points[pid]}` : '';
        if (eaten.includes(pid)) return { ...wait('You are moth food', 'From now on you fly for the other side.'), ...body };
        if (bites[pid]) return { ...wait(bites[pid] > 1 ? 'Two new holes!' : 'A new hole!', [got, `${HOLES - s.holes[pid]} to go before you are moth food.`].filter(Boolean).join('. ')), ...body };
        if (healed.includes(pid)) return { ...wait(got, 'Spot on! One hole got darned.'), ...body };
        return { ...wait(got || 'Nothing', moth ? 'Flap flap.' : 'Still in one piece.'), ...body };
      }
      case 'dawn': return { ...(moth ? wait('The sun is up', 'Moths go to sleep. Points still count.') : wait(`+${s.result.points[pid]}`, 'You made it to the morning!')), ...body };
    }
  }
}
