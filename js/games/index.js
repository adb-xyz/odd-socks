// What the lobby offers. Every entry is the same show with other rounds in it.
import { L } from '../lang.js';
import { inLanguage } from '../pack.js';
import { Show, dealCards } from './show.js';

export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 12;

export const GAMES = {
  show: { title: ['De grote show', 'The big show'], blurb: ['Alles, zo\'n 25 minuten', 'Everything, about 25 minutes'], rounds: ['quote', 'fake', 'joke', 'scene', 'count', 'court', 'photo', 'mole'] },
  snel: { title: ['Nog rap eentje', 'A quick one'], blurb: ['Vier rondes, 10 minuten', 'Four rounds, 10 minutes'], rounds: ['quote', 'fake', 'count', 'mole'] },
  quote: { title: ['Wie zei het?', 'Who said it?'], blurb: ['Echte chatberichten', 'Real chat messages'], rounds: ['quote', 'quote'] },
  fake: { title: ['Echt of nep', 'Real or fake'], blurb: ['Vervals elkaars berichten', "Forge each other's messages"], rounds: ['fake', 'fake'] },
  scene: { title: ['In character', 'In character'], blurb: ['Kruip in iemands vel', "Get under somebody's skin"], rounds: ['scene', 'scene'] },
  court: { title: ['De rechtbank', 'The court'], blurb: ['Pleit jezelf vrij', 'Talk your way out'], rounds: ['court', 'court'] },
  photo: { title: ['Onderschrift', 'Caption'], blurb: ['Foto\'s vragen om uitleg', 'Photos that need explaining'], rounds: ['photo', 'photo', 'photo'] },
  mole: { title: ['De mol', 'The mole'], blurb: ['Zoek de vreemde eend', 'Spot the odd one out'], rounds: ['mole', 'mole', 'mole'] },
  joke: { title: ['Over wie gaat het?', 'Who is it about?'], blurb: ['Moppen en cijfers', 'Jokes and numbers'], rounds: ['joke', 'count', 'joke'] },
};

/** A pack without photos plays without the photo round. */
const fits = (round, pack) => round !== 'photo' || pack.photos.length > 0;
export const gamesFor = (pack) => Object.fromEntries(Object.entries(GAMES).filter(([, g]) => g.rounds.some((r) => fits(r, pack))).map(([id, g]) => [id, { ...g, title: L(...g.title), blurb: L(...g.blurb) }]));

/** `deal(list, count, keyOf)` returns entries this room has not played yet. */
export const startGame = (kind, { id, pids, who, pack, deal, now, rng }) =>
  Show.create({ id, kind, pids, who, people: pack.people, rounds: dealCards(GAMES[kind].rounds.filter((r) => fits(r, pack)), pids, who, inLanguage(pack), deal, rng), now, rng });
export const gameOf = (state, rng) => new Show(state, rng);
