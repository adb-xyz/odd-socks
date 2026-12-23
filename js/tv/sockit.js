// TV scenes for "Sock It To 'Em".
import { TIMES } from '../games/sockit.js';
import { busy, byline, clock, fans, h, intro, label, onChange, play, say, sizeOf, sockOf, tv } from './kit.js';

const INTROS = {
  1: ['Sock It To \'Em', 'You get two silly prompts. Somebody else gets the same ones. The room votes for the funniest answer.'],
  2: ['Double load', 'Same again with new prompts, and every point counts twice.'],
  3: ['Last sock standing', 'One prompt for everybody. Hand out gold, silver and bronze.'],
};

function writeScene() {
  const final = tv.game.isFinal;
  if (final) say(tv.game.bout.prompt);
  const drum = h('div.drum');
  const scene = busy({
    art: h('div.machine', null, h('div.panel', null, h('div.knob'), h('div.clock', { role: 'timer' })), h('div.door', null, drum)),
    title: final ? tv.game.bout.prompt : 'Write something funny',
    prompt: final,
    sub: final ? 'Everybody answers this one, on your phone.' : 'Your two prompts are on your phone. Stuck? Borrow a line from the house for half the points.',
  });
  const crew = tv.onUpdate;
  const spin = onChange(() => tv.game.waitingFor(), () => {
    const waiting = tv.game.waitingFor();
    drum.replaceChildren(...waiting.map((p, i) => {
      const el = sockOf(p);
      el.style.setProperty('--a', `${(360 / waiting.length) * i}deg`);
      el.style.setProperty('--r', waiting.length === 1 ? '0' : `${i % 2 && waiting.length > 6 ? -5.5 : -10}rem`);
      return el;
    }));
  });
  tv.onUpdate = () => { crew(); spin(); };
  return scene;
}

function boutScene() {
  const bout = tv.game.bout;
  const live = tv.game.live();
  const cards = live.map((p) => h('div.corner.hide', null, h('div.said.' + sizeOf(bout.answers[p].t), null, bout.answers[p].t)));
  const hint = h('span');
  const timer = clock();
  const total = TIMES.showPrompt + TIMES.showAnswer * live.length;
  let shown = 0;
  let finished = false;
  if (tv.game.s.phase === 'show') say(bout.prompt);
  tv.onUpdate = () => {
    const { phase, until, paused, bi, bouts } = tv.game.s;
    const elapsed = total - (paused ?? until - tv.now());
    const target = phase === 'show' ? Math.min(live.length, Math.floor((elapsed - TIMES.showPrompt) / TIMES.showAnswer) + 1) : live.length;
    while (shown < target) {
      cards[shown].classList.remove('hide');
      cards[shown].classList.add('reveal');
      if (phase === 'show') play('slap');
      shown++;
    }
    timer.style.visibility = phase === 'vote' ? 'visible' : 'hidden';
    if (phase === 'show') hint.textContent = `Bout ${bi + 1} of ${bouts.length}`;
    if (phase === 'vote') {
      const n = tv.game.waitingFor().length;
      hint.textContent = `Vote on your phone! ${n} to go.`;
    }
    if (phase === 'result' && !finished) {
      finished = true;
      const { points, voters, sweep, walkover } = bout.result;
      const top = Math.max(...live.map((p) => voters[p].length));
      hint.textContent = walkover ? 'No competition, so half the points.' : top === 0 ? 'Nobody voted. Tough laundromat.' : '';
      live.forEach((p, i) => {
        const won = walkover || (top > 0 && voters[p].length === top);
        cards[i].classList.add(won ? 'won' : 'lost');
        cards[i].append(
          fans(voters[p]),
          byline(p, points[p]),
          bout.answers[p].borrowed ? h('div.note', null, 'Borrowed line, half points') : '',
          sweep === p ? h('div.stamp', null, 'Clean sweep!') : '');
      });
      play(sweep ? 'sweep' : 'score');
    }
  };
  return h('section.scene.bout', null, label(bout.prompt), h('div.corners' + (live.length > 2 ? '.three' : ''), null, cards), h('div.foot', null, hint, timer));
}

function finalScene() {
  const bout = tv.game.bout;
  const live = tv.game.live();
  const done = tv.game.s.phase === 'medalResult';
  const result = bout.result;
  const best = done ? Math.max(...Object.values(result.points)) : 0;
  const hint = h('span');
  if (done) play('sweep'); else play('round');
  tv.onUpdate = () => {
    hint.textContent = done ? '' : `Pick your top ${Math.min(3, live.length - 1)} on your phone. ${tv.game.waitingFor().length} to go.`;
  };
  const colors = ['#ffc400', '#d5dcef', '#d98a4b'];
  const few = live.length <= 6;
  return h('section.scene.bout.last', null,
    label(bout.prompt, true),
    h('div.rack' + (few ? '.few' : ''), { style: { '--cols': live.length <= 4 ? 2 : few ? 3 : 4 } }, live.map((p) => {
      const { t } = bout.answers[p];
      return h('div.corner' + (done && best && result.points[p] === best ? '.won' : ''), null,
        h('div.said.' + sizeOf(t), null, t),
        done && byline(p, result.points[p], h('div.medals', null, result.medals[p].map((n, i) => n > 0 && h('span.medal', { style: { '--m': colors[i] } }, `${n}`)))));
    })),
    h('div.foot', null, hint, done ? '' : clock()));
}


export default {
  tune: (phase) => ['write', 'medals'].includes(phase) && 'sockit',
  scene({ phase, round, bi, id }) {
    if (['show', 'vote', 'result'].includes(phase)) return [`${id}-${round}-bout-${bi}`, boutScene];
    return [tv.game.sceneKey, { intro: () => intro(...INTROS[round]), write: writeScene, medals: finalScene, medalResult: finalScene }[phase]];
  },
};
