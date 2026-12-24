import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GAMES, gameOf, startGame } from '../js/games/index.js';
import { MAX, silent, casting, same } from '../js/games/show.js';
import { checkPack, inLanguage, speaksEnglish } from '../js/pack.js';
import { setLang } from '../js/lang.js';
import { assemble } from '../js/net-pieces.js';

const demo = JSON.parse(readFileSync(new URL('../demo-pack.json', import.meta.url)));
// PACK=/path/to/file also checks a private spelbestand.
const packs = [demo, ...(process.env.PACK ? [JSON.parse(readFileSync(process.env.PACK))] : [])];

function seeded(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const start = (kind, n, rng = seeded(n), pack = demo) => {
  const pids = Array.from({ length: n }, (_, i) => 'p' + i);
  const who = Object.fromEntries(pids.map((p, i) => [p, pack.people[i]?.id || null]));
  const deal = (list, k) => { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a.slice(0, k); };
  return startGame(kind, { id: 'g1', pids, who, pack, deal, now: 0, rng });
};
const goTo = (g, phase) => { for (let i = 0; g.s.phase !== phase; i++) { assert.ok(i < 200, 'never reached ' + phase); g.advance(0); } };
const reply = (v, p, rng) => {
  if (v.k === 'write') return { t: `bericht ${p} ${Math.floor(rng() * 1e6)}` };
  if (v.k === 'vote') return { v: v.options[Math.floor(rng() * v.options.length)].i };
  if (v.k === 'number') return { v: Math.floor(rng() * 300) };
  return null;
};

for (const [i, pack] of packs.entries()) for (const kind of Object.keys(GAMES)) {
  test(`pack ${i}, ${kind}: whole games from the phone views, for 3 to 12, reloading the TV at every step`, () => {
    checkPack(pack);
    let best = 0;
    for (let n = 3; n <= 12; n++) for (let seed = 1; seed <= 4; seed++) {
      const rng = seeded(seed * 100 + n);
      let g = start(kind, n, rng, pack);
      let now = 0;
      const guessed = new Set();
      for (let guard = 0; g.s.phase !== 'podium'; guard++) {
        assert.ok(guard < 900, 'stuck in ' + g.s.phase);
        g = gameOf(JSON.parse(JSON.stringify(g.s)), rng);
        for (const p of g.s.pids) for (let k = 0; k < 3; k++) {
          const v = g.viewFor(p);
          assert.ok(v?.k && !JSON.stringify(v).includes('undefined') && !JSON.stringify(v).includes('{naam}'), JSON.stringify(v));
          assert.ok(JSON.stringify(v).length < 20000);
          const answer = reply(v, p, rng);
          if (!answer) break;
          assert.ok(g.act(p, v.key, answer), `${v.k} refused in ${g.mode} ${g.s.phase}`);
          if (g.s.phase === 'guess') guessed.add(p);
        }
        if (!g.tick(now)) now = g.s.until ?? now + 1000;
      }
      assert.equal(guessed.size, n, 'everybody gets to guess');
      assert.ok(g.ranking().every((r) => Number.isInteger(r.score) && r.score >= 0));
      best = Math.max(best, g.ranking()[0].score); // three random guessers can all miss, so look at all games
    }
    assert.ok(best > 0, 'points were scored');
  });
}

test('nobody touches their phone: every game still ends', () => {
  for (const kind of Object.keys(GAMES)) {
    const g = start(kind, 5);
    let now = 0;
    for (let i = 0; g.s.phase !== 'podium'; i++) { assert.ok(i < 300); now += 300000; g.tick(now); }
  }
});

test('somebody leaves halfway, and junk is refused', () => {
  for (const kind of Object.keys(GAMES)) for (let leaveAt = 0; leaveAt < 30; leaveAt += 3) {
    const rng = seeded(leaveAt + 7);
    const g = start(kind, 5, rng);
    let now = 0;
    for (let i = 0; g.s.phase !== 'podium'; i++) {
      assert.ok(i < 900);
      if (i === leaveAt) g.removePlayer('p2');
      for (const p of g.s.pids) for (let k = 0; k < 2; k++) {
        const v = g.viewFor(p);
        if (!v.key) break;
        for (const junk of [null, 5, {}, { v: -1 }, { v: 'x' }, { v: 1.5 }, { v: 1e9 }, { t: '' }, { t: '  ' }, { v: null }, { v: '__proto__' }]) assert.equal(g.act(p, v.key, junk), false, `${v.k} took ${JSON.stringify(junk)}`);
        assert.equal(g.act(p, v.key.replace('g1', 'g0'), reply(v, p, rng)), false);
        g.act(p, v.key, reply(v, p, rng));
      }
      if (!g.tick(now)) now = g.s.until + 2000;
    }
    if (leaveAt < 10) assert.equal(g.ranking().length, 4);
  }
});

test('wie zei het: the author sits out and earns from wrong guesses, fast is worth more', () => {
  const g = start('quote', 5);
  g.at.by = 'bram';
  goTo(g, 'guess');
  assert.equal(g.viewFor('p0').title, 'Dit was jij');
  assert.equal(g.act('p0', 'g1-1-g-0', { v: 0 }), false);
  g.act('p3', 'g1-1-g-0', { v: 0 }); g.act('p1', 'g1-1-g-0', { v: 0 }); g.act('p2', 'g1-1-g-0', { v: 2 });
  g.advance(0);
  assert.deepEqual(g.s.result.points, { p1: 900, p2: 0, p3: 1000, p0: 150 });
});

test('echt of nep: two forgeries each, never your own message, the real text and copies are refused', () => {
  for (let n = 3; n <= 12; n++) {
    const g = start('fake', n);
    for (const p of g.s.pids) assert.equal(g.card.steps.filter((x) => x.forgers.includes(p)).length, 2);
    for (const x of g.card.steps) assert.ok(x.forgers.length <= 4);
  }
  const g = start('fake', 6);
  assert.ok(g.card.steps.every((x) => x.forgers.every((p) => g.s.who[p] !== x.by)));
  goTo(g, 'write');
  const [a, b] = g.card.steps[0].forgers;
  g.act(a, 'g1-1-w-0', { t: g.card.steps[0].real.toUpperCase() + '!' });
  assert.match(g.s.notes[a].text, /echte bericht/);
  g.act(a, 'g1-1-w-0', { t: 'Zelfde' }); g.act(b, 'g1-1-w-0', { t: 'zelfde.' });
  assert.match(g.s.notes[b].text, /iemand anders/);
  goTo(g, 'guess');
  assert.ok(g.at.options.length >= 3);
  const own = g.at.options.findIndex((o) => o.by === a);
  assert.equal(g.act(a, 'g1-1-g-0', { v: own }), false, 'no voting for your own forgery');
});

test('rechtbank: silence is still tried, a tie is guilty, and all innocent pays extra', () => {
  const g = start('court', 5);
  goTo(g, 'guess');
  const { writer } = g.at;
  assert.equal(g.at.texts[writer], silent());
  const jury = g.waitingFor();
  assert.equal(jury.length, 4);
  jury.forEach((p, i) => g.act(p, 'g1-1-g-0', { v: i % 2 }));
  g.advance(0);
  assert.equal(g.s.result.right, 1);
  assert.equal(g.s.result.points[writer], 500);
  g.advance(0); g.advance(0);
  g.waitingFor().forEach((p) => g.act(p, 'g1-1-g-1', { v: 0 }));
  g.advance(0);
  assert.equal(g.s.result.points[g.at.writer], 1250);
});

test('de mol: one other name, nobody is told they are the mole', () => {
  const g = start('mole', 6);
  goTo(g, 'write');
  const names = g.s.pids.map((p) => g.viewFor(p).secret);
  assert.equal(new Set(names).size, 2);
  assert.equal(names.filter((x) => x === names[g.s.pids.indexOf(g.at.mole)]).length, 1);
  assert.equal(new Set(g.s.pids.map((p) => JSON.stringify({ ...g.viewFor(p), secret: '' }))).size, 1);
});

test('hoeveel keer: closest wins, ties share, spot on pays extra', () => {
  const g = start('joke', 4);
  for (let i = 0; g.mode !== 'count' || g.s.phase !== 'guess'; i++) { assert.ok(i < 50); g.advance(0); }
  const { a } = g.at;
  const key = `g1-2-g-0`;
  g.act('p0', key, { v: a }); g.act('p1', key, { v: a + 5 }); g.act('p2', key, { v: a - 5 }); g.act('p3', key, { v: a + 100 });
  g.advance(0);
  assert.deepEqual(g.s.result.points, { p0: 1500, p1: 600, p2: 600, p3: 300 });
});

test('casting never gives you yourself; matching text ignores case and accents', () => {
  const who = { a: 'bram', b: 'lotte', c: null };
  for (let i = 0; i < 200; i++) { const c = casting(['a', 'b', 'c'], who, demo.people); assert.ok(c.a !== 'bram' && c.b !== 'lotte' && c.c); assert.equal(new Set(Object.values(c)).size, 3); }
  assert.ok(same('Één  pint!', 'een pint') && !same('🍻', '🥳') && same('🍻', '🍻'));
  assert.ok(Object.values(MAX).every((n) => JSON.stringify({ t: '"'.repeat(n) }).length < 580));
});

test('broken packs are refused with a reason', () => {
  for (const change of [{ format: 'x' }, { people: [] }, { quotes: [{ by: 'niemand', text: 'x' }] }, { photos: [{ id: 'x', src: 'https://example.com/x.jpg' }] }, { counts: 'nee' }]) assert.throws(() => checkPack({ ...demo, ...change }), /klopt niet|spelbestand|mensen/);
  assert.throws(() => checkPack(null));
});

test('long answers are put together again, in any order', () => {
  const acts = { 'k~1~2': 'b', 'k~0~2': 'a', other: '{}' };
  assert.equal(assemble(acts).k.json, 'ab');
  assert.equal(assemble({ 'k~1~2': 'b' }).k, undefined);
});

test('in English every written text is English, and real messages stay as they were', () => {
  const strings = (x) => (typeof x === 'string' ? [x] : x && typeof x === 'object' ? Object.values(x).flatMap(strings) : []);
  setLang('en');
  try {
    for (const pack of packs) {
      const en = inLanguage(pack);
      assert.ok(speaksEnglish(pack));
      assert.deepEqual(en.quotes, pack.quotes);
      assert.deepEqual(en.fakes.map((x) => x.real), pack.fakes.map((x) => x.real));
      for (const part of ['jokes', 'crimes', 'fakes', 'counts']) assert.ok(en[part].length >= pack[part].length, `all ${part} have English`);
      assert.ok(en.jokes.every((x) => x.text.includes('____')) && en.scenes.every((x) => x.includes('{naam}')));
      const flemish = new Set(Object.keys(pack.en).filter((k) => pack.en[k] !== k));
      for (const kind of Object.keys(GAMES)) {
        const g = start(kind, 5, seeded(7), pack);
        for (let i = 0; g.s.phase !== 'podium'; i++) {
          assert.ok(i < 300);
          const seen = g.s.pids.flatMap((p) => strings(g.viewFor(p)));
          for (const t of seen) assert.ok(!flemish.has(t) && !/\b(jij|je|gsm|niet|kijk|ronde|schrijf|welk|wie|een)\b/i.test([...pack.quotes.map((q) => q.text), ...pack.fakes.map((f) => f.real)].reduce((s, q) => s.replace(q, ''), t)), t);
          for (const p of g.s.pids) { const v = g.viewFor(p); const a = reply(v, p, () => 0.4); if (a) g.act(p, v.key, a.t ? { t: 'x' + p } : a); }
          g.advance(0);
        }
      }
    }
  } finally { setLang('nl'); }
});

test('a spelbestand without English still plays in English', () => {
  setLang('en');
  try {
    const { en: _, ...old } = demo;
    const pack = inLanguage(old);
    assert.ok(!speaksEnglish(old));
    assert.equal(pack.jokes.length, demo.jokes.length, 'the jokes stay Flemish');
    assert.ok(pack.scenes.length >= 8 && pack.scenes.includes("{naam} lets everyone know they're running late"));
    assert.ok(pack.crimes.filter((c) => c.by === '*').length >= 12 && pack.crimes.every((c) => !/^(Heeft|Zette|Zei) /.test(c.text)));
    checkPack(pack);
    const wrong = inLanguage({ ...demo, en: { ...demo.en, [demo.jokes[0].text]: 'no gap here' } });
    assert.ok(!wrong.jokes.some((j) => j.text === 'no gap here'));
  } finally { setLang('nl'); }
});
