// TV scenes for every kind of round.
import { TIMES, fill } from '../games/show.js';
import { L, num } from '../lang.js';
import { busy, clock, fans, h, label, left, pint, pintOf, play, say, shrink, signed, sizeOf, tally, tv, who } from './kit.js';

const ROUNDS = {
  quote: [['Wie zei het?', 'Echte berichten uit de groepschat. Tik aan wie het stuurde. Hoe sneller juist, hoe meer punten.'], ["Who said it?", "Real messages from the group chat. Tap who sent it. The faster you're right, the more points."]],
  joke: [['Over wie gaat het?', 'Het moppenboek gaat open. Eén naam is weggelaten. Snel zijn loont.'], ["Who is it about?", "The joke book opens. One name is left out. Speed pays."]],
  fake: [['Echt of nep', 'Je vervalst twee berichten van een ander. Daarna zoekt iedereen het echte ertussenuit.'], ["Real or fake", "You forge two messages by somebody else. Then everyone looks for the real one."]],
  scene: [['In character', 'Je krijgt in het geheim een naam. Schrijf een bericht zoals die persoon. De rest raadt wie je bent.'], ["In character", "You secretly get a name. Write a message the way that person would. The others guess who you are."]],
  court: [['De rechtbank', 'Iedereen wordt beschuldigd. Schrijf je verdediging. De groep velt het oordeel, en gelijkstand is schuldig.'], ["The court", "Everyone is accused. Write your defence. The group decides, and a tie means guilty."]],
  count: [['Hoeveel keer?', 'De chat is geteld. Wie zit het dichtst bij het juiste cijfer?'], ["How many times?", "The chat has been counted. Who gets closest to the right number?"]],
  photo: [['Onderschrift', 'Eén foto uit de groep, en jullie schrijven de tekst eronder. De beste wint.'], ["Caption", "One photo from the group, and you write the text below it. The best one wins."]],
  mole: [['De mol', 'Iedereen doet dezelfde persoon na. Behalve één iemand, en die weet het zelf niet.'], ["The mole", "Everyone imitates the same person. Except one, and they don't know it."]],
};
const g = () => tv.game;
const photoOf = (id) => tv.pack?.photos.find((p) => p.id === id);
const picture = (id) => { const p = photoOf(id); return p ? h('img.shot', { src: p.src, alt: p.alt || L('Foto uit de groepschat', 'Photo from the group chat') }) : h('div.shot.none', null, L('Deze foto zit niet in het spelbestand.', 'This photo is not in the game file.')); };
const pickers = (i) => Object.keys(g().s.picks).filter((p) => g().s.picks[p] === i);

function intro() {
  const [title, text] = L(...ROUNDS[g().mode]);
  play('round');
  say(`${title}. ${text}`);
  return h('section.scene.intro', null, h('div.mat', null,
    h('p.round', null, g().last && g().s.rounds.length > 1 ? L('Laatste ronde', 'Last round') : L(`Ronde ${g().s.round} van ${g().s.rounds.length}`, `Round ${g().s.round} of ${g().s.rounds.length}`)),
    h('h1', null, title), h('p', null, text), g().mult > 1 && h('b.double', null, L('Alles telt dubbel', 'Everything counts double'))));
}

function writing() {
  const { mode, card, at } = g();
  const tap = h('div.tap', { 'aria-hidden': 'true' }, h('i.handle'), h('i.spout'), h('i.stream'), pint(1, 'pint'));
  const what = {
    fake: { title: L('Vervals twee berichten', 'Forge two messages'), sub: L('Op je gsm staat wie je moet nadoen, en waarover het ging.', 'Your phone says who to imitate, and what it was about.') },
    scene: { title: fill(card.scene || '', L('Iemand', 'Somebody')), sub: L('Op je gsm staat wie jij bent. Zeg het tegen niemand.', 'Your phone says who you are. Tell nobody.') },
    court: { title: L('Iedereen heeft iets misdaan', 'Everyone has done something'), sub: L('De aanklacht staat op je gsm. Schrijf een verdediging waar de groep in trapt.', 'The charge is on your phone. Write a defence the group will fall for.') },
    mole: { title: at.ask, sub: L('Op je gsm staat wie je moet nadoen. Eén iemand kreeg een andere naam.', 'Your phone says who to imitate. One of you got a different name.') },
    photo: { title: L('Wat staat hieronder?', 'What goes below this?'), sub: L('Schrijf een onderschrift op je gsm.', 'Write a caption on your phone.'), art: picture(at.photo) },
  }[mode];
  if (mode === 'scene' || mode === 'mole') say(what.title);
  return busy({ art: tap, ...what });
}

/** A phone-style message with a timer below: the heart of the guessing rounds. */
const bubble = (text, small) => h('div.bubble.' + sizeOf(text), null, h('p', null, text), small && h('small', null, small));

function hintFor(done) {
  const n = g().waitingFor().length;
  return done ? '' : n ? L(`Kies op je gsm. Nog ${n} te gaan.`, `Choose on your phone. ${n} to go.`) : L('Iedereen heeft gekozen.', 'Everyone has chosen.');
}

/** Name tiles for everybody in the group, with the voters under their pick. */
function guessWho() {
  const { mode, at, s } = g();
  const text = mode === 'scene' ? at.texts[at.writer] : at.text;
  const tiles = s.people.map((p) => h('div.name', null, h('b', null, p.name)));
  const hint = h('span');
  const timer = clock();
  let finished = false;
  say(text.replaceAll('____', L('iemand', 'somebody')));
  tv.onUpdate = () => {
    const done = s.phase === 'result';
    timer.style.visibility = done ? 'hidden' : 'visible';
    hint.textContent = hintFor(done);
    if (!done || finished) return;
    finished = true;
    const { right, points } = s.result;
    play(pickers(right).length ? 'score' : 'thump');
    tiles.forEach((el, i) => {
      el.classList.add(i === right ? 'right' : 'wrong');
      const f = pickers(i);
      if (f.length) el.append(fans(f));
    });
    const by = mode === 'scene' ? at.writer : g().inGame.find((p) => s.who[p] === at.by);
    hint.textContent = mode === 'scene' ? L(`Geschreven door ${who(by).name}, ${signed(points[by])}`, `Written by ${who(by).name}, ${signed(points[by])}`)
      : by && points[by] ? L(`${who(by).name} hield de lippen op elkaar: ${signed(points[by])}`, `${who(by).name} kept a straight face: ${signed(points[by])}`) : '';
  };
  const small = mode === 'quote' ? at.year && L(`Verstuurd in ${at.year}`, `Sent in ${at.year}`) : mode === 'joke' ? L('Uit het moppenboek', 'From the joke book') : fill(g().card.scene, L('Deze persoon', 'This person'));
  return h('section.scene.guess', null, bubble(text, small), h('div.names', { style: { '--cols': Math.ceil(tiles.length / 2) } }, tiles), h('div.foot', null, hint, timer));
}

function forgery() {
  const { at, s } = g();
  const name = g().nameOf(at.by);
  const cards = at.options.map((o) => h('div.option.hide', null, h('div.col', null, h('span.said' + (o.t.length > 70 ? '.long' : ''), null, o.t))));
  const hint = h('span');
  const timer = clock();
  const box = h('div.options' + (cards.length > 4 ? '.dense' : ''), null, cards);
  let shown = 0;
  let finished = false;
  if (s.phase === 'look') say(`${name}. ${at.ask}`);
  tv.onUpdate = () => {
    const gone = TIMES.lookAsk + TIMES.lookOption * cards.length - left();
    const target = s.phase === 'look' ? Math.min(cards.length, Math.floor((gone - TIMES.lookAsk) / TIMES.lookOption) + 1) : cards.length;
    if (!shown) shrink(box);
    for (; shown < target; shown++) {
      cards[shown].classList.replace('hide', 'reveal');
      if (s.phase === 'look') play('slap');
    }
    const done = s.phase === 'result';
    timer.style.visibility = s.phase === 'guess' ? 'visible' : 'hidden';
    hint.textContent = s.phase === 'look' ? L(`Vervalst door ${at.forgers.map((p) => who(p).name).join(', ')}`, `Forged by ${at.forgers.map((p) => who(p).name).join(', ')}`) : hintFor(done);
    if (!done || finished) return;
    finished = true;
    play('sweep');
    at.options.forEach(({ by }, i) => {
      const f = pickers(i);
      cards[i].classList.add(i === s.result.right ? 'right' : 'wrong');
      cards[i].firstChild.append(h('span.from', null, by === 'real' ? L(`Echt van ${name}`, `Really from ${name}`) : by === 'house' ? L('Van het huis', 'On the house') : `${L('Nep, door', 'Fake, by')} ${who(by).name}${f.length ? ` (${signed(400 * f.length * g().mult)})` : ''}`));
      if (f.length) cards[i].append(fans(f));
    });
    shrink(box);
    say(L('Het echte bericht: ', 'The real message: ') + at.real);
  };
  return h('section.scene.forgery', null, label(at.ask, name), box, h('div.foot', null, hint, timer));
}

function trial() {
  const { at, s } = g();
  const name = who(at.writer).name;
  const plea = h('div.plea.hide', null, bubble(at.texts[at.writer], L(`${name} verdedigt zich`, `${name} for the defence`)));
  const sides = L(['Onschuldig', 'Schuldig'], ['Not guilty', 'Guilty']).map((t) => h('div.side', null, h('h2', null, t)));
  const dock = h('div.dock', null, pintOf(at.writer), h('b', null, name));
  const hint = h('span');
  const timer = clock();
  let spoken = s.phase !== 'look';
  let finished = false;
  if (!spoken) say(`${name}. ${at.text}`);
  tv.onUpdate = () => {
    const gone = TIMES.lookAsk + 3000 - left();
    if ((s.phase !== 'look' || gone > TIMES.lookAsk) && plea.classList.contains('hide')) {
      plea.classList.replace('hide', 'reveal');
      play('slap');
    }
    if (s.phase === 'guess' && !spoken) { spoken = true; say(at.texts[at.writer]); }
    const done = s.phase === 'result';
    timer.style.visibility = s.phase === 'guess' ? 'visible' : 'hidden';
    hint.textContent = s.phase === 'look' ? L(`Zaak ${s.step + 1} van ${g().card.steps.length}`, `Case ${s.step + 1} of ${g().card.steps.length}`) : hintFor(done);
    if (!done || finished) return;
    finished = true;
    const { right, points } = s.result;
    sides.forEach((el, i) => { el.classList.add(i === right ? 'right' : 'wrong'); el.append(fans(pickers(i))); });
    dock.append(h('div.stamp' + (right ? '' : '.free'), null, L(right ? 'Schuldig' : 'Vrij', right ? 'Guilty' : 'Free')));
    play(right ? 'thump' : 'sweep');
    say(L(right ? 'Schuldig!' : 'Vrijgesproken!', right ? 'Guilty!' : 'Not guilty!'));
    hint.textContent = `${name}: ${signed(points[at.writer] || 0)}`;
  };
  return h('section.scene.trial', null, dock, h('div.case', null, label(at.text, L('De aanklacht', 'The charge')), plea), h('div.sides', null, sides), h('div.foot', null, hint, timer));
}

function counting() {
  const { at, s } = g();
  const big = h('div.big', null, '?');
  const unit = h('p.unit', null, at.unit);
  const list = h('div.guesses');
  const hint = h('span');
  const timer = clock();
  let finished = false;
  say(at.q);
  tv.onUpdate = () => {
    const done = s.phase === 'result';
    timer.style.visibility = done ? 'hidden' : 'visible';
    hint.textContent = hintFor(done);
    if (!done || finished) return;
    finished = true;
    play('sweep');
    big.textContent = num(at.a);
    big.classList.add('known');
    const order = Object.entries(s.picks).sort((a, b) => Math.abs(a[1] - at.a) - Math.abs(b[1] - at.a));
    list.replaceChildren(...order.map(([p, v]) => h('div' + (s.result.points[p] >= 1000 * g().mult ? '.won' : ''), null, pintOf(p), h('span', null, who(p).name), h('b', null, num(v)))));
    hint.textContent = at.note;
    say(`${at.a} ${at.unit}`);
  };
  return h('section.scene.count', null, label(at.q), h('div.middle', null, big, unit, list), h('div.foot', null, hint, timer));
}

/** Everybody's texts next to each other: captions under a photo, or the suspects of De mol. */
function wall() {
  const { mode, at, s } = g();
  const mole = mode === 'mole';
  const live = mole ? at.order.filter((p) => !s.out[p]) : g().live();
  const cards = live.map((p) => {
    const t = at.texts[p] || L('Schreef niets. Verdacht.', 'Wrote nothing. Suspicious.');
    return h('div.card.' + sizeOf(t), null, h('div.said', null, t), mole && h('div.by', null, pintOf(p), h('span', null, who(p).name)));
  });
  const hint = h('span');
  const timer = clock();
  let finished = false;
  let fitted = false;
  play('round');
  if (mole) say(L('Wie is de mol?', 'Who is the mole?'));
  tv.onUpdate = () => {
    const done = s.phase === 'result';
    timer.style.visibility = done ? 'hidden' : 'visible';
    hint.textContent = hintFor(done);
    if (!fitted) { fitted = true; shrink(rack); }
    if (!done || finished) return;
    finished = true;
    play('sweep');
    const { points } = s.result;
    const best = Math.max(...live.map((p) => pickers(at.order.indexOf(p)).length));
    live.forEach((p, i) => {
      const f = pickers(at.order.indexOf(p));
      const hit = mole ? p === at.mole : best > 0 && f.length === best;
      cards[i].classList.add(hit ? 'right' : 'wrong');
      if (!mole) cards[i].append(h('div.by', null, pintOf(p), h('span', null, who(p).name), h('b', null, signed(points[p] || 0))));
      if (f.length) cards[i].querySelector('.by').append(tally(f, mole ? 4 : 2));
    });
    shrink(rack);
    if (mole) {
      hint.textContent = L(`${who(at.mole).name} deed ${g().nameOf(at.decoy)} na. De rest deed ${g().nameOf(at.target)}.`, `${who(at.mole).name} imitated ${g().nameOf(at.decoy)}. The others did ${g().nameOf(at.target)}.`);
      say(L(`${who(at.mole).name} was de mol!`, `${who(at.mole).name} was the mole!`));
    }
  };
  const rack = h('div.rack', { style: { '--cols': mole ? (live.length > 9 ? 4 : live.length > 4 ? 3 : 2) : live.length > 6 ? 2 : 1 } }, cards);
  return h('section.scene.wall' + (mole ? '' : '.photo'), null, mole ? label(at.ask) : picture(at.photo), rack, h('div.foot', null, hint, timer));
}

const GUESS = { quote: guessWho, joke: guessWho, scene: guessWho, fake: forgery, court: trial, count: counting, photo: wall, mole: wall };

export default {
  tune: (phase) => (phase === 'write' ? 'write' : null),
  /** One scene covers look, guess and result, so nothing jumps between them. */
  scene({ phase, round, step, id }) {
    if (phase === 'intro') return [`${id}-${round}-intro`, intro];
    if (phase === 'write') return [`${id}-${round}-write`, writing];
    return [`${id}-${round}-step-${step}`, GUESS[g().mode]];
  },
};
