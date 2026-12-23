import test from 'node:test';
import assert from 'node:assert/strict';
import { GAMES, gameOf } from '../js/games/index.js';
import { isTruth, Wool } from '../js/games/wool.js';
import { encode, decode } from '../js/ink.js';
import { assemble } from '../js/net-pieces.js';
import { FACTS, CLAIMS } from '../js/decks/wool.js';
import { QUIZ, NUMBERS } from '../js/decks/moth.js';
import { CLIENTS } from '../js/decks/press.js';

function seeded(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const ids = (n) => Array.from({ length: n }, (_, i) => 'p' + i);
const start = (kind, n, rng = seeded(n)) => GAMES[kind].Engine.create({ id: 'g1', pids: ids(n), ...GAMES[kind].deck((list, k) => list.slice(0, k)), now: 0, rng });

/** Answer like a phone would, from nothing but the view it was sent. */
function reply(v, p, rng) {
  const pick = (list) => list[Math.floor(rng() * list.length)];
  if (v.k === 'write') return { t: `lie ${p} ${Math.floor(rng() * 1e6)}` };
  if (v.k === 'vote') return { v: pick(v.options).i };
  if (v.k === 'bluff') return { v: pick(v.options).i, bet: rng() < 0.4 };
  if (v.k === 'clock') return { v: Math.floor(v.target * 1000 + rng() * 2000) };
  if (v.k === 'number') return { v: Math.floor(rng() * 300) };
  if (v.k === 'draw') return { d: encode([{ b: 1, p: [[10, 10], [200, 90], [400, 300]] }], v.max) };
  if (v.k === 'market') { const c = []; c[pick(v.shirts).i] = 3; c[pick(v.shirts).i] = 2; return { c: Array.from(c, (n) => n || 0) }; }
  if (v.k === 'medals') return { m: v.options.slice(0, v.picks).map((o) => o.i) };
  return null;
}

for (const kind of ['wool', 'moth', 'press']) {
  for (let n = 3; n <= 12; n++) {
    test(`${kind}, ${n} players: whole game from the phone views, reloading the TV at every step`, () => {
      for (let seed = 1; seed <= 6; seed++) {
        const rng = seeded(seed * 100 + n);
        let g = start(kind, n, rng);
        let now = 0;
        for (let guard = 0; g.s.phase !== 'podium'; guard++) {
          assert.ok(guard < 900, 'stuck in ' + g.s.phase);
          g = gameOf(JSON.parse(JSON.stringify(g.s)), rng);
          for (const p of g.s.pids) {
            const v = g.viewFor(p);
            assert.ok(v?.k, `${g.s.phase} has no view`);
            assert.ok(JSON.stringify(v).length < 20000);
            const answer = reply(v, p, rng);
            if (answer) assert.ok(g.act(p, v.key, answer), `${v.k} refused in ${g.s.phase}: ${JSON.stringify(answer)}`);
          }
          if (!g.tick(now)) now = g.s.until ?? now + 1000;
        }
        assert.ok(g.ranking()[0].score > 0);
        assert.ok(g.ranking().every((r) => Number.isInteger(r.score) && r.score >= 0));
      }
    });
  }
  test(`${kind}: nobody touches their phone, the game still ends`, () => {
    const g = start(kind, 5);
    let now = 0;
    for (let i = 0; g.s.phase !== 'podium'; i++) { assert.ok(i < 200); now += 200000; g.tick(now); }
  });
  test(`${kind}: a player leaves halfway, and junk is refused`, () => {
    const rng = seeded(7);
    const g = start(kind, 5, rng);
    let now = 0;
    for (let i = 0; g.s.phase !== 'podium'; i++) {
      assert.ok(i < 900);
      if (i === 4) g.removePlayer('p2');
      for (const p of g.s.pids) {
        const v = g.viewFor(p);
        if (!v.key) continue;
        for (const junk of [null, 5, {}, { v: -1 }, { v: 'x' }, { v: 1.5e9 }, { t: '' }, { d: '<b>' }, { c: [99] }, { c: 'x' }, { v: null }]) assert.equal(g.act(p, v.key, junk), false, `${v.k} took ${JSON.stringify(junk)}`);
        const answer = reply(v, p, rng);
        if (answer && p !== 'p2') g.act(p, v.key, answer);
      }
      if (!g.tick(now)) now = g.s.until + 2000;
    }
    assert.equal(g.ranking().length, 4);
  });
}

test('wool: the truth is refused as a lie, and scoring adds up', () => {
  const wombat = FACTS[0];
  for (const t of ['cubes', 'Cubes!', 'the CUBE', 'tiny cubes']) assert.ok(isTruth(t, wombat), t);
  assert.ok(!isTruth('cucumbers', wombat));
  const g = start('wool', 5);
  g.advance(0);
  const [bout] = g.s.bouts;
  const [a, b] = bout.pids;
  g.act(a, 'g1-1-w-0', { t: bout.fact.a });
  assert.match(g.viewFor(a).note, /real answer/);
  g.act(a, 'g1-1-w-0', { t: 'fluff' });
  g.act(b, 'g1-1-w-0', { t: 'Fluff' });
  assert.match(g.viewFor(b).note, /already wrote/);
  g.act(b, 'g1-1-w-0', { t: 'gravel' });
  g.advance(0); g.advance(0);
  assert.equal(g.s.phase, 'pick');
  const at = (by) => g.bout.options.findIndex((o) => o.by === by);
  const [x, y, z] = g.waitingFor();
  g.s.score[y] = 2000;
  g.act(x, 'g1-1-v-0', { v: at('truth'), bet: true });
  g.act(y, 'g1-1-v-0', { v: at(a), bet: true });
  g.act(z, 'g1-1-v-0', { v: at(a), bet: false });
  g.advance(0);
  assert.deepEqual(g.bout.result.points, { [a]: 950, [b]: 0, [x]: 1000, [y]: -500, [z]: 0 });
  assert.equal(g.s.score[y], 1500);
});

test('moth: holes, drawers and changing sides', () => {
  const g = start('moth', 5);
  g.advance(0);
  const put = (kind, extra) => { g.s.step = { kind, ...extra }; g.s.phase = 'play'; g.s.picks = {}; g.s.prey = g.socks; };
  put('quiz', { options: ['a', 'b', 'c', 'd'], right: 2 });
  const key = `g1-${g.s.round}-p-0`;
  g.act('p0', key, { v: 2 }); g.act('p1', key, { v: 0 });
  g.advance(0);
  assert.deepEqual(g.s.holes, { p0: 0, p1: 1, p2: 1, p3: 1, p4: 1 });
  g.s.holes.p4 = 3;
  put('quiz', { options: ['a', 'b', 'c', 'd'], right: 2 });
  assert.equal(g.viewFor('p4').options.length, 4, 'moths see the socks, not the answers');
  g.act('p4', key, { v: 1 });
  for (const p of ['p0', 'p2', 'p3']) g.act(p, key, { v: 2 });
  g.advance(0);
  assert.equal(g.s.holes.p1, 3, 'a wrong answer with a moth on your back costs two');
  assert.deepEqual(g.s.result.eaten, ['p1']);
  put('drawers', { count: 3 });
  g.act('p0', key, { v: 0 }); g.act('p2', key, { v: 0 }); g.act('p3', key, { v: 1 });
  g.advance(0);
  assert.deepEqual([g.s.holes.p0, g.s.holes.p2, g.s.holes.p3], [1, 2, 1]);
  put('number', { answer: 100 });
  g.act('p0', key, { v: 100 }); g.act('p2', key, { v: 90 }); g.act('p3', key, { v: 5 });
  g.advance(0);
  assert.deepEqual([g.s.holes.p0, g.s.holes.p2, g.s.holes.p3], [0, 2, 2], 'spot on heals, furthest off gets bitten');
});

test('moth: the last socks hang on until the final question', () => {
  const g = start('moth', 4);
  g.advance(0);
  for (const p of g.s.pids) g.s.holes[p] = 2;
  g.advance(0);
  assert.deepEqual(Object.values(g.s.holes), [2, 2, 2, 2]);
  assert.ok(g.s.result.thread);
});

test('press: six hands, no double jobs, no buying your own', () => {
  for (let n = 3; n <= 12; n++) {
    const g = start('press', n);
    for (const x of g.s.shirts) assert.equal(new Set(x.hands).size, 3);
    for (let turn = 0; turn < 3; turn++) assert.equal(new Set(g.s.shirts.map((x) => x.hands[turn])).size, n);
    for (const p of g.s.pids) assert.ok(g.forSale(p).length >= 2 && g.forSale(p).every((i) => g.s.shirts[i].hands[0] !== p));
  }
});

test('drawings survive the trip and always fit', () => {
  const strokes = [{ b: 0, p: [[0, 0], [511, 511]] }, { b: 2, p: [[5, 7], [100, 300], [511, 0]] }];
  assert.deepEqual(decode(encode(strokes, 4200)), strokes);
  const rng = seeded(3);
  const mess = Array.from({ length: 300 }, () => ({ b: 1, p: Array.from({ length: 120 }, () => [rng() * 511, rng() * 511]) }));
  const text = encode(mess, 4200);
  assert.ok(text.length > 100 && text.length <= 4200);
  const json = JSON.stringify({ d: text });
  const acts = { other: '{}' };
  const count = Math.ceil(json.length / 580);
  for (let i = count - 1; i >= 0; i--) acts[`k~${i}~${count}`] = json.slice(i * 580, (i + 1) * 580);
  assert.equal(assemble(acts).k.json, json);
  assert.equal(assemble(acts).k.parts.length, count);
  delete acts[`k~1~${count}`];
  assert.equal(assemble(acts).k, undefined, 'wait for the missing piece');
});

test('decks: big enough, no duplicates, sane answers', () => {
  const unique = (list) => assert.equal(new Set(list).size, list.length);
  unique(FACTS.map((f) => f.q)); unique(CLAIMS.map((c) => c.q)); unique(QUIZ.map((q) => q[0])); unique(NUMBERS.map((q) => q[0])); unique(CLIENTS);
  assert.ok(FACTS.length >= 32 && CLAIMS.length >= 24 && QUIZ.length >= 48 && NUMBERS.length >= 15 && CLIENTS.length >= 48);
  for (const f of FACTS) {
    assert.ok(f.q.includes('____') && f.fakes.length === 3, f.q);
    for (const fake of f.fakes) assert.ok(!isTruth(fake, f), `${f.q} ${fake}`);
  }
  for (const q of QUIZ) assert.equal(new Set(q).size, 6 - 1, q[0]);
  for (const [q, a, , low, high] of NUMBERS) assert.ok(low < a && a < high, q);
});
