// TV scenes for "The Moth Hour".
import { HOLES } from '../games/moth.js';
import { clock, fans, h, intro, label, mothFace, onChange, play, say, sock, sockOf, tv, who } from './kit.js';

const RULES = {
  drawers: ['Hide!', 'Pick a drawer on your phone. The fullest drawer gets eaten, so do not follow the crowd. Moths choose one more to open.'],
  clock: ['Stop the drum', 'Start your clock, count in your head, and stop it at the right moment. Whoever is furthest off gets bitten.'],
  missing: ['Who is missing?', 'Look at the washing line and remember every sock. Then one of them disappears.'],
  number: ['First light', 'Three numbers until sunrise. Guess as close as you can. The furthest sock gets bitten, and spot on darns a hole.'],
};
const LETTERS = ['A', 'B', 'C', 'D'];
const secs = (ms) => (ms / 1000).toFixed(2);

/** Everybody in a row, with their holes, and a tick when they have answered. */
function cast() {
  const row = h('div.cast');
  const draw = onChange(() => [tv.game.s.holes, tv.game.s.phase, tv.game.waitingFor(), tv.game.inGame], () => {
    const { phase, result } = tv.game.s;
    const waiting = tv.game.waitingFor();
    row.replaceChildren(...tv.game.inGame.map((p) => {
      const cls = [phase === 'play' && !waiting.includes(p) && 'in', phase === 'result' && result.bites[p] && 'bitten'].filter(Boolean);
      const points = phase === 'result' && result.points[p];
      return h('div' + cls.map((c) => '.' + c).join(''), null, sockOf(p), h('span.name', null, who(p).name), h('span.plus', null, points ? `+${points}` : ''));
    }));
  });
  return { row, draw };
}

function frame(top, body, begin, finish) {
  const { row, draw } = cast();
  const hint = h('span');
  const timer = clock();
  let finished = false;
  begin?.(hint);
  tv.onUpdate = () => {
    const { phase, result } = tv.game.s;
    draw();
    timer.style.visibility = phase === 'play' ? 'visible' : 'hidden';
    if (phase === 'play') hint.textContent = `${tv.game.waitingFor().length} to go`;
    if (phase !== 'result' || finished) return;
    finished = true;
    hint.textContent = summary(result);
    finish(result);
    play(Object.keys(result.bites).length ? 'bite' : 'score');
    if (result.eaten.length) setTimeout(() => play('flutter'), 500);
  };
  return h('section.scene.bout.night', null, top, body, row, h('div.foot', null, hint, timer));
}

function summary({ bites, eaten, thread, healed = [], chased = [] }) {
  const names = (list) => list.map((p) => who(p).name).join(', ');
  const bitten = Object.keys(bites);
  return [
    thread ? 'Hanging on by a thread! The last socks get one more chance.' : eaten.length ? `Moth food: ${names(eaten)}.` : bitten.length > 6 ? `${bitten.length} socks bitten.` : bitten.length ? `Bitten: ${names(bitten)}.` : 'The moth goes hungry.',
    chased.length ? `The moths saw it coming: ${names(chased)}.` : '',
    healed.length ? `Darned: ${names(healed)}.` : '',
  ].filter(Boolean).join(' ');
}

function quizScene() {
  const { step, picks } = tv.game.s;
  const cards = step.options.map((t, i) => h('div.option', null, h('b', null, LETTERS[i]), h('span.said', null, t)));
  if (tv.game.s.phase === 'play') say(step.q);
  const alive = tv.game.s.prey;
  return frame(label(step.q), h('div.options', null, cards), null, () => cards.forEach((card, i) => {
    card.classList.add(i === step.right ? 'truth' : 'lie');
    card.append(fans(alive.filter((p) => picks[p] === i), 'answers'));
  }));
}

function lineScene() {
  const { step, phase } = tv.game.s;
  const pegs = step.line.map((i) => h('div', null, sock(i)));
  const looking = phase === 'look';
  if (!looking) pegs[step.gone].replaceChildren(h('span.gap', null, '?'));
  return frame(label(looking ? 'Remember these socks' : 'Which sock is missing?'), h('div.lineup', null, pegs), () => play(looking ? 'pop' : 'dark'), () => {
    pegs[step.gone].replaceChildren(sock(step.line[step.gone]));
    pegs[step.gone].className = 'found';
  });
}

function drawerScene() {
  const { step } = tv.game.s;
  const drawers = Array.from({ length: step.count }, (_, i) => h('div.drawer', null, h('b', null, `${i + 1}`)));
  return frame(label('Hide in a drawer'), h('div.drawers', null, drawers), null, ({ inside, open }) => drawers.forEach((d, i) => {
    d.classList.add(open.includes(i) ? 'eaten' : 'safe');
    d.append(fans(inside[i], 'socks'), h('span', null, open.includes(i) ? 'Eaten!' : inside[i].length ? 'Safe' : 'Empty'));
  }));
}

/** Guesses from best to worst, for the clock and the numbers. */
function guesses(result, show) {
  return h('div.guesses', null, result.order.map((p) => h('div' + (result.bites[p] ? '.bitten' : ''), null, sockOf(p), h('span.name', null, who(p).name), h('b', null, show(tv.game.s.picks[p])))));
}

function clockScene() {
  const { step } = tv.game.s;
  const body = h('div.center', null, h('div.drumclock', null, h('b', null, `${step.target}`), h('span', null, 'seconds')));
  return frame(label(`Stop the drum after exactly ${step.target} seconds`), body, null, (result) => body.replaceChildren(guesses(result, (ms) => secs(ms))));
}

function numberScene() {
  const { step } = tv.game.s;
  const body = h('div.center', null, h('div.big', null, '?'));
  if (tv.game.s.phase === 'play') say(step.q);
  const plain = (n) => (step.unit ? n.toLocaleString('en-GB') : `${n}`);
  return frame(label(step.q), body, null, (result) => body.replaceChildren(h('div.big', null, `${plain(step.answer)} ${step.unit}`.trim()), guesses(result, plain)));
}

function rulesScene() {
  const [title, text] = RULES[tv.game.s.step.kind];
  play('dark');
  say(`${title} ${text}`);
  return h('section.scene.rules', null, mothFace('mothbig'), h('div', null, h('h1', null, title), h('p', null, text)));
}

function introScene() {
  const el = intro('The Moth Hour', `A quiz in the dark. Every wrong answer costs you a bite. With ${HOLES} holes you are moth food, and then you hunt your friends. Stay whole until sunrise.`);
  el.append(mothFace('mothfly'));
  return el;
}

function dawnScene() {
  const { socks, moths } = tv.game;
  const { points } = tv.game.s.result;
  play('win');
  const title = socks.length ? 'Sunrise!' : 'The moths ate everybody';
  say(title);
  return h('section.scene.rules.dawn', null, h('div.sun'), h('div', null,
    h('h1', null, title),
    h('p', null, socks.length ? 'Survivors earn 500 points for every bite they did not get.' : `${moths.length} fat moths go to bed.`),
    h('div.guesses', null, socks.map((p) => h('div', null, sockOf(p), h('span.name', null, who(p).name), h('b', null, `+${points[p]}`))))));
}

export default {
  tune: (phase) => ['play', 'look'].includes(phase) && 'moth',
  scene({ phase, round, step, id }) {
    if (phase === 'intro') return [`${id}-intro`, introScene];
    if (phase === 'dawn') return [`${id}-dawn`, dawnScene];
    if (phase === 'rules') return [`${id}-${round}-rules`, rulesScene];
    if (phase === 'look') return [`${id}-${round}-look`, lineScene];
    return [`${id}-${round}`, { quiz: quizScene, missing: lineScene, drawers: drawerScene, clock: clockScene, number: numberScene }[step.kind]];
  },
};
