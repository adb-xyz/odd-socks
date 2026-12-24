// The show: a list of rounds, each of one kind. Every kind asks people to write and/or
// to guess, so they all share the same phases:
//   intro -> [write] -> ([look] -> guess -> result) for every step -> [scores]
import { L } from '../lang.js';
import { BaseGame, SEC, clean, shuffle, to50 } from './base.js';

export const TIMES = {
  intro: 9 * SEC, lookAsk: 5 * SEC, lookOption: 2 * SEC, result: 9 * SEC, scores: 9 * SEC,
  write: { fake: 100 * SEC, scene: 90 * SEC, court: 90 * SEC, photo: 70 * SEC, mole: 80 * SEC },
  guess: { quote: 22 * SEC, joke: 25 * SEC, fake: 35 * SEC, scene: 25 * SEC, court: 30 * SEC, count: 30 * SEC, photo: 45 * SEC, mole: 50 * SEC },
};
export const MAX = { fake: 120, scene: 120, court: 140, photo: 80, mole: 110 };
export const silent = () => L('Beroept zich op het zwijgrecht.', 'Exercises the right to remain silent.');

const plain = (t) => t.toLowerCase().normalize('NFD').replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();
export const same = (a, b) => (plain(a) || a.trim()) === (plain(b) || b.trim());
export const fill = (text, name) => text.replaceAll('{naam}', name);

/** Deal everybody a different person to imitate, and never themselves. */
export function casting(pids, who, people, rng = Math.random) {
  const ids = people.map((p) => p.id);
  for (let i = 0; i < 300; i++) {
    const deck = [...shuffle(ids, rng), ...shuffle(ids, rng)];
    if (pids.every((p, k) => deck[k] !== who[p])) return Object.fromEntries(pids.map((p, k) => [p, deck[k]]));
  }
  return Object.fromEntries(pids.map((p) => [p, shuffle(ids.filter((x) => x !== who[p]), rng)[0]]));
}

/** Pick the cards for every round. Everything a round needs ends up in the saved state. */
export function dealCards(kinds, pids, who, pack, deal, rng = Math.random) {
  const count = (kind) => kinds.filter((k) => k === kind).length;
  const pile = {};
  const draw = (name, key, perRound) => {
    if (count(name)) pile[name] = deal(pack[{ quote: 'quotes', joke: 'jokes', fake: 'fakes', scene: 'scenes', count: 'counts', photo: 'photos', mole: 'moles' }[name]], perRound * count(name), key);
  };
  const byText = (x) => x.text;
  draw('quote', byText, count('quote') > 1 ? 7 : 5);
  draw('joke', byText, count('joke') > 1 ? 6 : 4);
  const tables = Math.ceil(pids.length / 4) * 2;
  draw('fake', (x) => x.real, tables + 2);
  draw('scene', (x) => x, 1);
  draw('count', (x) => x.q, 3);
  draw('photo', (x) => x.id, 1);
  draw('mole', (x) => x, 1);
  const charged = new Set();
  const take = (name, n) => pile[name].splice(0, n);

  return kinds.map((kind) => {
    switch (kind) {
      case 'quote':
      case 'joke':
        return { kind, steps: take(kind, kind === 'quote' ? (count(kind) > 1 ? 7 : 5) : count(kind) > 1 ? 6 : 4).map((x) => ({ text: x.text, by: x.by, year: x.year || null })) };
      case 'fake': {
        // Everybody forges two messages, at tables of at most four.
        const half = tables / 2;
        const groups = [0, 1].flatMap(() => {
          const order = shuffle(pids, rng);
          return Array.from({ length: half }, (_, g) => order.filter((_, i) => i % half === g));
        });
        const cards = take('fake', tables + 2);
        const steps = groups.map((forgers) => {
          // Whoever really wrote it should not have to forge it.
          const i = Math.max(0, cards.findIndex((c) => !forgers.some((p) => who[p] === c.by)));
          const [c] = cards.splice(i, 1);
          return { by: c.by, ask: c.ask, real: c.real, forgers, texts: {} };
        });
        const spare = cards.map((c) => c.real);
        steps.forEach((s, i) => { s.spare = [...spare.slice(i % 2), ...spare.slice(0, i % 2)]; });
        return { kind, steps };
      }
      case 'scene': {
        const cast = casting(pids, who, pack.people, rng);
        return { kind, scene: take('scene', 1)[0], steps: shuffle(pids, rng).map((p) => ({ writer: p, by: cast[p], texts: {} })) };
      }
      case 'court': {
        const steps = shuffle(pids, rng).map((p) => {
          const fits = (c) => !charged.has(c.text);
          const own = pack.crimes.filter((c) => c.by === who[p] && fits(c));
          const any = pack.crimes.filter((c) => c.by === '*' && fits(c));
          const pool = own.length ? own : any.length ? any : pack.crimes.filter((c) => c.by === '*');
          const [c] = deal(pool, 1, byText);
          charged.add(c.text);
          return { writer: p, text: c.text, texts: {} };
        });
        return { kind, steps };
      }
      case 'count':
        return { kind, steps: take('count', 3).map(({ q, a, unit = '', note = '' }) => ({ q, a, unit, note })) };
      case 'photo':
        return { kind, steps: [{ photo: take('photo', 1)[0].id, order: shuffle(pids, rng), texts: {} }] };
      case 'mole': {
        const mole = shuffle(pids, rng)[0];
        const [target, decoy] = shuffle(pack.people.map((p) => p.id), rng);
        return { kind, steps: [{ ask: take('mole', 1)[0], mole, target, decoy, order: shuffle(pids, rng), texts: {} }] };
      }
    }
  });
}

const WRITES = ['fake', 'scene', 'court', 'photo', 'mole'];

export class Show extends BaseGame {
  static COLLECT = ['write', 'guess'];

  static create({ id, kind, pids, who, people, rounds, now, rng = Math.random }) {
    const game = new Show(BaseGame.state(kind, id, pids, { who, people: people.map(({ id: i, name }) => ({ id: i, name })), rounds, step: 0, picks: {}, notes: {}, result: null }), rng);
    game.#startRound(1, now);
    return game;
  }

  get card() { return this.s.rounds[this.s.round - 1]; }
  get mode() { return this.card.kind; }
  get at() { return this.card.steps[this.s.step]; }
  get last() { return this.s.round === this.s.rounds.length; }
  /** The final round of a longer game counts double. */
  get mult() { return this.last && this.s.rounds.length > 2 ? 2 : 1; }
  get sceneKey() { return [super.sceneKey, this.s.step].join('-'); }
  nameOf(id) { return this.s.people.find((p) => p.id === id)?.name || '?'; }

  /** Cards used so far, so they are not dealt again soon. */
  played() {
    return this.s.rounds.slice(0, this.s.round).flatMap((r) => [r.scene, ...r.steps.map((x) => x.real || x.q || x.photo || x.text || x.ask)]).filter(Boolean);
  }

  #startRound(round, now) {
    Object.assign(this.s, { round, step: 0, picks: {}, notes: {}, result: null, gained: {} });
    // People who left are not put on trial or imitated for.
    if (['scene', 'court'].includes(this.mode)) this.card.steps = this.card.steps.filter((x) => !this.s.out[x.writer]);
    if (this.mode === 'mole' && this.s.out[this.at.mole]) this.at.mole = shuffle(this.inGame, this.rng)[0];
    this._phase('intro', TIMES.intro, now);
  }

  /* ---------- Who has to do what ---------- */

  todo(pid) {
    if (!WRITES.includes(this.mode)) return [];
    return this.card.steps.flatMap((x, i) => ((x.forgers || (x.writer ? [x.writer] : this.s.pids)).includes(pid) && !x.texts[pid] ? [i] : []));
  }
  /** Players whose text is in the current step, in the order the TV shows them. */
  live(x = this.at) { return (x.order || []).filter((p) => x.texts[p]); }

  /** Why this player sits the current question out, or null. */
  excused(pid) {
    const x = this.at;
    const me = this.s.who[pid];
    switch (this.mode) {
      case 'quote': return me === x.by ? L(['Dit was jij', 'Pokerface. Je krijgt punten voor wie mis gokt.'], ['This was you', 'Poker face. You score for everyone who guesses wrong.']) : null;
      case 'joke': return me === x.by ? L(['Dit gaat over jou', 'Niet lachen. Je krijgt punten voor wie mis gokt.'], ['This one is about you', "Don't laugh. You score for everyone who guesses wrong."]) : null;
      case 'fake': return me === x.by ? L(['Dit heb jij echt gestuurd', 'Verraad niets. Je krijgt punten voor wie erin trapt.'], ['You really sent this', 'Give nothing away. You score for everyone who falls for a fake.']) : null;
      case 'scene': return pid === x.writer ? L(['Deze is van jou', 'Kijk onschuldig.'], ['This one is yours', 'Look innocent.']) : null;
      case 'court': return pid === x.writer ? L(['Jij staat terecht', 'Kijk zo onschuldig mogelijk.'], ['You are on trial', 'Look as innocent as you can.']) : null;
      case 'photo': return this.live().some((p) => p !== pid) ? null : L(['Even geduld', L('Kijk naar de tv.', 'Look at the TV.')], ['One moment', 'Look at the TV.']);
      default: return null;
    }
  }

  waitingFor() {
    const { phase, picks } = this.s;
    if (phase === 'write') return this.inGame.filter((p) => this.todo(p).length);
    if (phase === 'guess') return this.inGame.filter((p) => !(p in picks) && !this.excused(p));
    return [];
  }

  /** What a guess may be: a list of { v, t }. Null for a number. */
  choices(pid) {
    const x = this.at;
    switch (this.mode) {
      case 'fake': return x.options.flatMap((o, i) => (o.by === pid ? [] : [{ i, t: o.t }]));
      case 'court': return [{ i: 0, t: L('Onschuldig', 'Not guilty') }, { i: 1, t: L('Schuldig', 'Guilty') }];
      case 'photo': return this.live().flatMap((p) => (p === pid ? [] : [{ i: x.order.indexOf(p), t: x.texts[p] }]));
      case 'mole': return x.order.flatMap((p, i) => (p === pid || this.s.out[p] ? [] : [{ i, pid: p }]));
      case 'count': return null;
      default: return this.s.people.map((p, i) => ({ i, t: p.name }));
    }
  }

  /* ---------- Phones ---------- */

  act(pid, key, value) {
    const s = this.s;
    const { kind, index } = this._parse(pid, key, value) || {};
    if (kind === 'w' && s.phase === 'write' && this.todo(pid).includes(index)) {
      const x = this.card.steps[index];
      const t = clean(value.t, MAX[this.mode]);
      if (!t) return false;
      if (this.mode === 'fake') {
        const note = (text) => { s.notes[pid] = { text, n: (s.notes[pid]?.n || 0) + 1 }; return true; };
        if (same(t, x.real)) return note(L('Hola, dat is het echte bericht! Verzin iets anders.', "Whoa, that's the real message! Make up something else."));
        if (Object.values(x.texts).some((o) => same(o, t))) return note(L('Dat heeft iemand anders al geschreven. Probeer iets anders.', 'Somebody else already wrote that. Try something different.'));
        delete s.notes[pid];
      }
      x.texts[pid] = t;
      return true;
    }
    if (kind === 'g' && s.phase === 'guess' && index === s.step) {
      if (pid in s.picks || this.excused(pid) || !Number.isInteger(value.v)) return false;
      const list = this.choices(pid);
      if (list ? !list.some((o) => o.i === value.v) : value.v < 0 || value.v > 1e6) return false;
      s.picks[pid] = value.v;
      return true;
    }
    return false;
  }

  /* ---------- The clock moves on ---------- */

  _next(now) {
    const s = this.s;
    switch (s.phase) {
      case 'intro':
        if (WRITES.includes(this.mode)) return this._phase('write', TIMES.write[this.mode], now);
        return this.#open(0, now);
      case 'write':
        s.notes = {};
        return this.#open(0, now);
      case 'look': return this._phase('guess', TIMES.guess[this.mode], now);
      case 'guess': return this.#settle(now);
      case 'result': return this.#open(s.step + 1, now);
      case 'scores': return this.#startRound(s.round + 1, now);
    }
  }

  /** Show the next step that has something to show, or finish the round. */
  #open(from, now) {
    const s = this.s;
    let i = from;
    while (i < this.card.steps.length && !this.#worthIt(this.card.steps[i])) i++;
    if (i >= this.card.steps.length) {
      if (this.last) return this._phase('podium', null, now);
      return this._phase('scores', TIMES.scores, now);
    }
    Object.assign(s, { step: i, picks: {}, result: null });
    const x = this.at;
    if (this.mode === 'fake') {
      const lies = Object.entries(x.texts).map(([by, t]) => ({ by, t }));
      const house = x.spare.filter((t) => !same(t, x.real) && !lies.some((l) => same(l.t, t))).slice(0, Math.max(0, 2 - lies.length)).map((t) => ({ by: 'house', t }));
      x.options = shuffle([...lies, ...house, { by: 'real', t: x.real }], this.rng);
      return this._phase('look', TIMES.lookAsk + TIMES.lookOption * x.options.length, now);
    }
    if (this.mode === 'court') {
      x.texts[x.writer] ??= silent();
      return this._phase('look', TIMES.lookAsk + 3 * SEC, now);
    }
    this._phase('guess', TIMES.guess[this.mode], now);
  }
  #worthIt(x) {
    if (this.s.out[x.writer]) return false;
    if (this.mode === 'scene') return Boolean(x.texts[x.writer]);
    if (this.mode === 'photo') return this.live(x).length > 1;
    if (this.mode === 'mole') return this.live(x).length > 1 && Boolean(x.texts[x.mole]) && !this.s.out[x.mole];
    return true;
  }

  #settle(now) {
    const s = this.s;
    const x = this.at;
    const picks = Object.entries(s.picks); // in the order they came in
    const points = {};
    const add = (p, n) => { if (this.s.pids.includes(p)) points[p] = (points[p] || 0) + n; };
    for (const p of this.inGame) if (p in s.picks) points[p] = 0;
    let right = null;

    switch (this.mode) {
      case 'quote':
      case 'joke': {
        right = s.people.findIndex((q) => q.id === x.by);
        let place = 0;
        let fooled = 0;
        for (const [p, v] of picks) { if (v === right) add(p, Math.max(500, 1000 - 100 * place++)); else fooled++; }
        for (const p of this.inGame) if (s.who[p] === x.by) add(p, 150 * fooled);
        break;
      }
      case 'fake':
        right = x.options.findIndex((o) => o.by === 'real');
        for (const [p, v] of picks) {
          if (v === right) { add(p, 750); continue; }
          add(x.options[v].by, 400);
          for (const q of this.inGame) if (s.who[q] === x.by) add(q, 150);
        }
        break;
      case 'scene':
        right = s.people.findIndex((q) => q.id === x.by);
        add(x.writer, 0);
        for (const [p, v] of picks) if (v === right) { add(p, 500); add(x.writer, 200); }
        break;
      case 'court': {
        const free = picks.filter(([, v]) => v === 0).length;
        const guilty = picks.length - free;
        right = guilty >= free && picks.length ? 1 : 0; // a tie is not good enough
        add(x.writer, picks.length ? to50((1000 * free) / picks.length) + (free === picks.length ? 250 : 0) : 0);
        for (const [p, v] of picks) if (v === right && free !== guilty) add(p, 200);
        break;
      }
      case 'count': {
        const off = [...new Set(picks.map(([, v]) => Math.abs(v - x.a)))].sort((a, b) => a - b);
        for (const [p, v] of picks) add(p, ([1000, 600, 300][off.indexOf(Math.abs(v - x.a))] || 0) + (v === x.a ? 500 : 0));
        break;
      }
      case 'photo': {
        const pool = 500 * Math.min(6, picks.length);
        for (const p of this.live()) add(p, 0);
        for (const [, v] of picks) add(x.order[v], pool / picks.length);
        break;
      }
      case 'mole': {
        right = x.order.indexOf(x.mole);
        add(x.mole, 0);
        for (const [p, v] of picks) {
          if (p === x.mole) continue; // the mole only finds out now, so their own vote is worth nothing
          if (v === right) add(p, 750); else add(x.mole, 250);
        }
        break;
      }
    }
    for (const p of Object.keys(points)) points[p] = to50(points[p] * this.mult);
    s.result = { points, right };
    this._award(points);
    this._phase('result', TIMES.result, now);
  }

  /* ---------- What a phone shows ---------- */

  _view(pid) {
    const s = this.s;
    const x = this.at;
    const wait = this._wait;
    switch (s.phase) {
      case 'intro': return wait(this.last ? L('Laatste ronde', 'Last round') : L(`Ronde ${s.round}`, `Round ${s.round}`), L('Kijk naar de tv.', 'Look at the TV.'));
      case 'write': {
        const todo = this.todo(pid);
        if (!todo.length) return wait(L('Binnen', 'Got it'), L('Wachten op de trage typers.', 'Waiting for the slow typists.'));
        const i = todo[0];
        const mine = this.card.steps.filter((y) => y.forgers?.includes(pid)).length || 1;
        const note = s.notes[pid];
        return { k: 'write', key: this._key('w', i), n: mine - todo.length + 1, of: mine, max: MAX[this.mode], ...this.#assignment(pid, this.card.steps[i]), ...(note && { note: note.text, nn: note.n }), ...this._time };
      }
      case 'look': {
        const [title, sub] = this.excused(pid) || L(['Lees mee op de tv', 'Je mag zo meteen kiezen.'], ['Read along on the TV', 'You can choose in a moment.']);
        return wait(title, sub);
      }
      case 'guess': {
        const off = this.excused(pid);
        if (off) return wait(...off);
        if (pid in s.picks) return wait(L('Genoteerd', 'Noted'), L('Kijk naar de tv.', 'Look at the TV.'));
        const base = { key: this._key('g', s.step), ...this._time };
        const options = this.choices(pid);
        switch (this.mode) {
          case 'count': return { k: 'number', prompt: x.q, unit: x.unit, ...base };
          case 'fake': return { k: 'vote', prompt: `${this.nameOf(x.by)}: ${x.ask}`, ask: L('Welk bericht is echt?', 'Which message is real?'), options, ...base };
          case 'court': return { k: 'vote', prompt: x.text, ask: L('Uw oordeel?', 'Your verdict?'), grid: true, options, ...base };
          case 'photo': return { k: 'vote', prompt: L('Welk onderschrift wint?', 'Which caption wins?'), options, ...base };
          case 'mole': return { k: 'vote', prompt: L('Wie is de mol?', 'Who is the mole?'), ask: L('Eén iemand deed iemand anders na.', 'One of you was imitating somebody else.'), options, ...base };
          case 'scene': return { k: 'vote', prompt: L('Wie wordt hier nagedaan?', 'Who is being imitated?'), ask: `“${x.texts[x.writer]}”`, grid: true, options, ...base };
          case 'joke': return { k: 'vote', prompt: L('Over wie gaat dit?', 'Who is this about?'), grid: true, options, ...base };
          default: return { k: 'vote', prompt: L('Wie zei het?', 'Who said it?'), ask: `“${x.text}”`, grid: true, options, ...base };
        }
      }
      case 'result': {
        const got = s.result.points[pid];
        if (got === undefined) return wait(L('Kijk naar de tv', 'Look at the TV'));
        return wait(got ? `+${got}` : L('Geen punten', 'No points'), got ? L('Santé.', 'Cheers.') : L('Volgende keer beter.', 'Better luck next time.'));
      }
    }
  }

  #assignment(pid, x) {
    switch (this.mode) {
      case 'fake': return { prompt: `${this.nameOf(x.by)}: ${x.ask}`, ask: L(`Verzin wat ${this.nameOf(x.by)} toen stuurde. Zo echt mogelijk.`, `Make up what ${this.nameOf(x.by)} sent. As real as you can.`), button: L('Verstuur als echt', 'Send as real') };
      case 'scene': return { secret: L(`Jij bent ${this.nameOf(x.by)}`, `You are ${this.nameOf(x.by)}`), prompt: fill(this.card.scene, this.nameOf(x.by)), ask: L('Schrijf het bericht zoals die persoon het zou doen. Noem geen namen.', 'Write the message the way that person would. No names.'), button: L('Verstuur', 'Send') };
      case 'court': return { secret: L('Je staat terecht', 'You are on trial'), prompt: x.text, ask: L('Schrijf je verdediging.', 'Write your defence.'), button: L('Ik pleit onschuldig', 'I plead not guilty') };
      case 'photo': return { prompt: L('Welk onderschrift hoort bij deze foto?', 'What is the caption for this photo?'), ask: L('De foto staat op de tv.', 'The photo is on the TV.'), button: L('Verstuur', 'Send') };
      case 'mole': return { secret: L(`Doe ${this.nameOf(pid === x.mole ? x.decoy : x.target)} na`, `Imitate ${this.nameOf(pid === x.mole ? x.decoy : x.target)}`), prompt: x.ask, ask: L('Bijna iedereen doet dezelfde persoon na. Misschien ben jij de mol. Noem geen namen.', 'Almost everyone imitates the same person. Maybe you are the mole. No names.'), button: L('Verstuur', 'Send') };
    }
  }
}
