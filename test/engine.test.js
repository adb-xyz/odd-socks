import test from 'node:test';
import assert from 'node:assert/strict';
import { SockIt, dealBouts, TIMES } from '../js/games/sockit.js';
import { PROMPTS, FINALS, LINES } from '../js/decks/sockit.js';

function seeded(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const ids = (n) => Array.from({ length: n }, (_, i) => 'p' + i);
const start = (n, rng = seeded(n)) => SockIt.create({
  id: 'g1', pids: ids(n), prompts: [...PROMPTS], finals: [...FINALS], lines: [...LINES], now: 0, rng,
});
const goTo = (g, phase, now = 0) => { for (let i = 0; g.s.phase !== phase; i++) { assert.ok(i < 200, 'never reached ' + phase); g.advance(now); } };
const writeAll = (g, skip = []) => {
  for (const p of g.s.pids) while (!skip.includes(p) && g.todo(p).length) assert.ok(g.act(p, g.viewFor(p).key, { t: 'answer by ' + p }));
};

for (let n = 3; n <= 12; n++) {
  test(`${n} players: everyone gets two bouts, nobody meets themselves`, () => {
    for (let seed = 0; seed < 10; seed++) {
      const bouts = dealBouts(ids(n), [], seeded(seed * 31 + n));
      const seen = {};
      for (const b of bouts) {
        assert.equal(new Set(b).size, b.length);
        assert.ok(b.length === 2 || b.length === 3);
        b.forEach((p) => { seen[p] = (seen[p] || 0) + 1; });
      }
      assert.deepEqual(Object.values(seen), Array(n).fill(2));
      if (n <= 8) assert.equal(bouts.length, n); else assert.ok(bouts.length <= 8);
    }
  });

  test(`${n} players: full game through the phone views, surviving a TV reload at every step`, () => {
    const rng = seeded(100 + n);
    let g = start(n, rng);
    let now = 0;
    const phases = new Set();
    for (let guard = 0; g.s.phase !== 'podium'; guard++) {
      assert.ok(guard < 500);
      phases.add(g.s.phase);
      g = new SockIt(JSON.parse(JSON.stringify(g.s)), rng);
      for (const p of g.s.pids) {
        const v = g.viewFor(p);
        if (v.k === 'write') assert.ok(g.act(p, v.key, { t: 'x' + p }));
        if (v.k === 'vote') assert.ok(g.act(p, v.key, { v: v.options[Math.floor(rng() * v.options.length)].i }));
        if (v.k === 'medals') assert.ok(g.act(p, v.key, { m: v.options.slice(0, v.picks).map((o) => o.i) }));
      }
      if (!g.tick(now)) now = g.s.until ?? now + 1000;
    }
    assert.ok(['intro', 'write', 'show', 'vote', 'result', 'scores', 'medals', 'medalResult'].every((p) => phases.has(p)));
    assert.equal(g.viewFor('p0').k, 'end');
    assert.ok(g.ranking()[0].score > 0);
  });
}

test('points: split vote, clean sweep, borrowed line, walkover', () => {
  const g = start(5);
  goTo(g, 'write');
  const [a, b] = g.s.bouts[0].pids;
  g.act(a, 'g1-1-w-0', { t: 'mine' });
  g.act(b, 'g1-1-w-0', { borrow: 1 });
  const [c] = g.s.bouts[1].pids;
  g.act(c, 'g1-1-w-1', { t: 'alone' });
  goTo(g, 'vote');
  const voters = g.waitingFor();
  assert.equal(voters.length, 3);
  const idx = (p) => g.bout.order.indexOf(p);
  assert.equal(g.act(a, 'g1-1-v-0', { v: idx(a) }), false, 'authors cannot vote');
  g.act(voters[0], 'g1-1-v-0', { v: idx(a) });
  assert.equal(g.act(voters[0], 'g1-1-v-0', { v: idx(b) }), false, 'one vote each');
  g.act(voters[1], 'g1-1-v-0', { v: idx(b) });
  g.advance(0);
  assert.deepEqual(g.bout.result.points, { [a]: 500, [b]: 250 });
  goTo(g, 'show');
  g.advance(0);
  assert.equal(g.s.phase, 'result', 'one answer skips the vote');
  assert.equal(g.bout.result.points[c], 500);
  g.advance(0);
  assert.equal(g.s.phase, 'scores', 'empty bouts are skipped');

  const h = start(5);
  goTo(h, 'write'); writeAll(h); goTo(h, 'vote');
  const win = h.bout.order[0];
  h.waitingFor().forEach((p) => h.act(p, h.viewFor(p).key, { v: 0 }));
  h.advance(0);
  assert.equal(h.bout.result.sweep, win);
  assert.equal(h.bout.result.points[win], 1250);
});

test('late, stale and malformed input is ignored', () => {
  const g = start(4);
  assert.equal(g.act('p0', 'g1-1-w-0', { t: 'early' }), false);
  goTo(g, 'write');
  const key = g.viewFor('p0').key;
  assert.equal(g.act('p0', key.replace('g1', 'g0'), { t: 'old game' }), false);
  assert.equal(g.act('p0', key, { t: '   ' }), false);
  assert.equal(g.act('p0', key, null), false);
  assert.equal(g.act('stranger', key, { t: 'hi' }), false);
  assert.equal(g.act('p0', 'nonsense', { t: 'hi' }), false);
  assert.ok(g.act('p0', key, { t: 'a'.repeat(500) }));
  assert.equal(g.s.bouts[Number(key.split('-')[3])].answers.p0.t.length, 80);
  writeAll(g);
  goTo(g, 'vote');
  const voter = g.waitingFor()[0];
  assert.equal(g.act(voter, g.viewFor(voter).key, { v: 99 }), false);
  assert.equal(g.act(voter, g.viewFor(voter).key, { v: '__proto__' }), false);
});

test('nobody answers anything: the game still reaches the podium', () => {
  const g = start(4);
  let now = 0;
  for (let i = 0; g.s.phase !== 'podium'; i++) { assert.ok(i < 50); now += TIMES.write + 5000; g.tick(now); }
  assert.ok(g.ranking().every((r) => r.score === 0 && r.rank === 1));
});

test('drafts get a grace period, pause freezes the clock, gone players do not block', () => {
  const g = start(4);
  goTo(g, 'write');
  const until = g.s.until;
  assert.equal(g.tick(until + 100), false);
  g.pause(until - 5000);
  assert.equal(g.tick(until + 60000), false);
  g.resume(until + 60000);
  assert.equal(g.s.until, until + 65000);
  writeAll(g, ['p3']);
  assert.equal(g.tick(until + 60001), false);
  assert.equal(g.tick(until + 60001, (p) => p === 'p3'), true);
});

test('a removed player is not dealt into later rounds', () => {
  const g = start(5);
  g.removePlayer('p2');
  goTo(g, 'scores'); g.advance(0);
  assert.ok(g.s.bouts.every((b) => !b.pids.includes('p2')));
  assert.equal(g.viewFor('p2').k, 'out');
});

test('the deck is big enough and has no duplicates', () => {
  for (const list of [PROMPTS, FINALS, LINES]) assert.equal(new Set(list.map((p) => p.toLowerCase())).size, list.length);
  assert.ok(PROMPTS.length >= 100 && FINALS.length >= 15 && LINES.length >= 24 + 12);
});
