// What the lobby offers. Every entry is the same show with other rounds in it.
import { Show, dealCards } from './show.js';

export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 12;

export const GAMES = {
  show: { title: 'De grote show', blurb: 'Alles, zo\'n 25 minuten', rounds: ['quote', 'fake', 'joke', 'scene', 'count', 'court', 'photo', 'mole'] },
  snel: { title: 'Nog rap eentje', blurb: 'Vier rondes, 10 minuten', rounds: ['quote', 'fake', 'count', 'mole'] },
  quote: { title: 'Wie zei het?', blurb: 'Echte chatberichten', rounds: ['quote', 'quote'] },
  fake: { title: 'Echt of nep', blurb: 'Vervals elkaars berichten', rounds: ['fake', 'fake'] },
  scene: { title: 'In character', blurb: 'Kruip in iemands vel', rounds: ['scene', 'scene'] },
  court: { title: 'De rechtbank', blurb: 'Pleit jezelf vrij', rounds: ['court', 'court'] },
  photo: { title: 'Onderschrift', blurb: 'Foto\'s vragen om uitleg', rounds: ['photo', 'photo', 'photo'] },
  mole: { title: 'De mol', blurb: 'Zoek de vreemde eend', rounds: ['mole', 'mole', 'mole'] },
  joke: { title: 'Over wie gaat het?', blurb: 'Moppen en cijfers', rounds: ['joke', 'count', 'joke'] },
};

/** A pack without photos plays without the photo round. */
const fits = (round, pack) => round !== 'photo' || pack.photos.length > 0;
export const gamesFor = (pack) => Object.fromEntries(Object.entries(GAMES).filter(([, g]) => g.rounds.some((r) => fits(r, pack))));

/** `deal(list, count, keyOf)` returns entries this room has not played yet. */
export const startGame = (kind, { id, pids, who, pack, deal, now, rng }) =>
  Show.create({ id, kind, pids, who, people: pack.people, rounds: dealCards(GAMES[kind].rounds.filter((r) => fits(r, pack)), pids, who, pack, deal, rng), now, rng });
export const gameOf = (state, rng) => new Show(state, rng);
