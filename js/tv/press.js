// TV scenes for "Press Gang".
import { COINS } from '../games/press.js';
import { tee } from '../ink.js';
import { busy, clock, fans, h, intro, label, play, say, sockOf, tv, who } from './kit.js';

const INTROS = {
  1: ['Press Gang', 'Every shirt passes through three pairs of hands. One draws for a client, one adds a colour without knowing who it is for, and one writes the slogan.'],
  2: ['Rush order', 'New clients, new shirts, new colleagues. Every sale counts twice.'],
  3: ['Shirt of the night', 'The bestsellers are back. One vote each, and the makers of the winner cash in.'],
};
const JOBS = {
  draw: ['Draw for your client', 'You have one colour. Your client is on your phone.'],
  layer: ['Swap! Add a colour', 'You got somebody else\'s shirt. Make it better, or at least different.'],
  slogan: ['Swap! Write a slogan', 'You see the finished print, but not who ordered it.'],
};

function jobScene() {
  const { phase, id } = tv.game.s;
  const turn = ['draw', 'layer', 'slogan'].indexOf(phase);
  const blank = tee({ cloth: tv.game.s.shirts[(id.length + turn) % tv.game.s.shirts.length].cloth, d: ['', ''], slogan: '' });
  blank.append(h('div.clock', { role: 'timer' }));
  play('thump');
  return busy({ art: h('div.easel', null, blank, h('div.stage', null, `Hands ${turn + 1} of 3`)), title: JOBS[phase][0], sub: JOBS[phase][1] });
}

const makers = (x) => h('div.makers', null, ['Ink', 'Colour', x.house ? 'Slogan (gave up)' : 'Slogan'].map((job, i) => h('div', null, sockOf(x.hands[i]), h('span', null, h('b', null, who(x.hands[i]).name), job))));

function paradeScene() {
  const { shirt } = tv.game;
  const { bi, shirts } = tv.game.s;
  play('thump');
  say(`For ${shirt.client}: ${shirt.slogan}`);
  return h('section.scene.parade', null, tee(shirt), h('div', null,
    h('p', null, `Shirt ${bi + 1} of ${shirts.length}, made for`), h('h1', null, shirt.client), makers(shirt)));
}

function rackScene() {
  const { phase, shirts, round } = tv.game.s;
  const crown = round === 3;
  const done = phase === 'sold' || phase === 'crowned';
  const best = done ? Math.max(...shirts.map((x) => x.earned)) : 0;
  const hint = h('span');
  play(done ? 'till' : 'round');
  tv.onUpdate = () => {
    const n = tv.game.waitingFor().length;
    hint.textContent = done ? 'Points go to all three makers of a shirt.' : crown ? `One vote each. ${n} to go.` : `You have ${COINS} coins to spend on your phone. ${n} still shopping.`;
  };
  const title = done ? (crown ? 'And the winner is...' : 'Sold!') : crown ? 'Which shirt is the shirt of the night?' : 'The shop is open';
  return h('section.scene.bout.last', null, label(title, true),
    h('div.shop' + (shirts.length > 6 ? '.many' : ''), { style: { '--cols': shirts.length > 6 ? Math.ceil(shirts.length / 2) : Math.max(3, shirts.length) } }, shirts.map((x, i) => h('div' + (done && best && x.earned === best ? '.top' : ''), null,
      h('b.no', null, `${i + 1}`), tee(x),
      done && h('div.sale', null,
        h('b', null, crown ? `${x.votes} vote${x.votes === 1 ? '' : 's'}` : `${tv.game.sales(x)} coin${tv.game.sales(x) === 1 ? '' : 's'}`), h('span', null, `+${x.earned} each`)),
      done && fans(x.hands, 'makers')))),
    h('div.foot', null, hint, done ? '' : clock()));
}

export default {
  tune: (phase) => ['draw', 'layer', 'slogan', 'market'].includes(phase) && 'press',
  scene({ phase, round }) {
    const scenes = { intro: () => intro(...INTROS[round]), draw: jobScene, layer: jobScene, slogan: jobScene, parade: paradeScene };
    return [tv.game.sceneKey, scenes[phase] || rackScene];
  },
};
