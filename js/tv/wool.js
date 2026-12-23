// TV scenes for "Pull the Wool".
import { TIMES } from '../games/wool.js';
import { svg } from '../ink.js';
import { busy, clock, fans, h, intro, label, left, play, say, signed, tv, who } from './kit.js';

const INTROS = {
  1: ['Pull the Wool', 'You get two strange facts with a gap. Knit a lie to fill it. Then find the truth among the lies of the others.'],
  2: ['Thicker wool', 'New facts, new lies, and everything counts twice.'],
  3: ['True or wool?', 'Six claims, no more knitting. The longer your streak, the more you earn.'],
};
const aloud = (q) => q.replace('____', 'something');

function yarn() {
  const threads = Array.from({ length: 7 }, (_, i) => svg('path', { d: `M${40 + i * 20} ${70 - Math.abs(i - 3) * 6}Q${200 - i * 12} 170 ${70 + i * 32} ${330 - Math.abs(i - 3) * 12}`, stroke: i % 2 ? '#ff8fb1' : '#ffd3df' }));
  const cross = Array.from({ length: 5 }, (_, i) => svg('path', { d: `M${36 + i * 8} ${250 - i * 44}Q200 ${300 - i * 64} ${362 - i * 6} ${230 - i * 40}`, stroke: '#ffd3df' }));
  const ball = svg('svg', { viewBox: '0 0 400 400', 'aria-hidden': 'true' },
    svg('path', { d: 'M40 370L330 40M360 370L70 40', stroke: '#0d1340', 'stroke-width': 16, 'stroke-linecap': 'round' }),
    svg('circle', { cx: 200, cy: 200, r: 168, fill: '#ff5a8a', stroke: '#0d1340', 'stroke-width': 12 }),
    svg('clipPath', { id: 'ball' }, svg('circle', { cx: 200, cy: 200, r: 162 })),
    svg('g', { 'clip-path': 'url(#ball)', fill: 'none', 'stroke-width': 9, 'stroke-linecap': 'round' }, ...threads, ...cross));
  return h('div.yarn', null, ball, h('div.clock', { role: 'timer' }));
}

const writeScene = () => busy({ art: yarn(), title: 'Knit your lies', sub: 'Two facts are on your phone. Fill the gap with something false that people will believe.' });

function factScene() {
  const { bout } = tv.game;
  const { q } = bout.fact;
  const cards = bout.options.map((o) => h('div.option.hide', null, h('div.col', null, h('span.said', null, o.t))));
  const hint = h('span');
  const timer = clock();
  let shown = 0;
  let finished = false;
  if (tv.game.s.phase === 'show') say(aloud(q));
  tv.onUpdate = () => {
    const { phase, bi, bouts, round } = tv.game.s;
    const gone = TIMES.showFact + TIMES.showOption * cards.length - left();
    const target = phase === 'show' ? Math.min(cards.length, Math.floor((gone - TIMES.showFact) / TIMES.showOption) + 1) : cards.length;
    for (; shown < target; shown++) {
      cards[shown].classList.replace('hide', 'reveal');
      if (phase === 'show') play('thump');
    }
    timer.style.visibility = phase === 'pick' ? 'visible' : 'hidden';
    if (phase === 'show') hint.textContent = `Fact ${bi + 1} of ${bouts.length}. Lies by ${bout.pids.map((p) => who(p).name).join(', ')}`;
    if (phase === 'pick') hint.textContent = `Which one is true? ${tv.game.waitingFor().length} to go.`;
    if (phase !== 'reveal' || finished) return;
    finished = true;
    play('sweep');
    const truth = bout.options.findIndex((o) => o.by === 'truth');
    bout.options.forEach(({ by }, i) => {
      const fooled = Object.keys(bout.picks).filter((p) => bout.picks[p].i === i);
      cards[i].classList.add(i === truth ? 'truth' : 'lie');
      cards[i].firstChild.append(h('span.from', null, by === 'truth' ? 'The truth' : by === 'house' ? 'A lie by the house' : `A lie by ${who(by).name}, ${signed(bout.result.points[by])}`));
      if (fooled.length) cards[i].append(fans(fooled));
    });
    const sure = Object.entries(bout.picks).filter(([, k]) => k.bet).map(([p, k]) => `${who(p).name} (${signed((k.i === truth ? 1000 : -500) * round)})`);
    hint.textContent = sure.length ? `Bet their other sock: ${sure.join(', ')}` : '';
  };
  return h('section.scene.bout.fact', null, label(q), h('div.options' + (cards.length > 4 ? '.dense' : ''), null, cards), h('div.foot', null, hint, timer));
}

function claimScene() {
  const { s } = tv.game;
  const { claim } = tv.game;
  const sides = [['True', true], ['Wool', false]].map(([text, t]) => ({ t, el: h('div.side', null, h('h2', null, text)) }));
  const hint = h('span');
  const timer = clock();
  let finished = false;
  if (s.phase === 'claim') say(claim.q);
  tv.onUpdate = () => {
    timer.style.visibility = s.phase === 'claim' ? 'visible' : 'hidden';
    if (s.phase === 'claim') hint.textContent = `Claim ${s.bi + 1} of ${s.claims.length}. ${tv.game.waitingFor().length} to go.`;
    if (s.phase !== 'claimResult' || finished) return;
    finished = true;
    play(claim.t ? 'score' : 'thump');
    sides.forEach(({ t, el }, i) => {
      el.classList.add(t === claim.t ? 'right' : 'wrong');
      el.append(fans(tv.game.inGame.filter((p) => s.picks[p] === i)));
    });
    hint.textContent = claim.why;
  };
  return h('section.scene.bout.claim', null, label(claim.q), h('div.sides', null, sides.map((x) => x.el)), h('div.foot', null, hint, timer));
}

export default {
  tune: (phase) => phase === 'write' && 'wool',
  scene({ phase, round, bi, id }) {
    if (['show', 'pick', 'reveal'].includes(phase)) return [`${id}-${round}-fact-${bi}`, factScene];
    if (phase.startsWith('claim')) return [`${id}-${round}-claim-${bi}`, claimScene];
    return [tv.game.sceneKey, phase === 'write' ? writeScene : () => intro(...INTROS[round])];
  },
};
