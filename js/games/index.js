// The four games in the pack: what the lobby shows and how each one starts.
import { shuffle } from './base.js';
import { SockIt } from './sockit.js';
import { Wool, CLAIMS_PER_GAME } from './wool.js';
import { Moth, DECK_NEEDS } from './moth.js';
import { Press } from './press.js';
import { PROMPTS, FINALS, LINES } from '../decks/sockit.js';
import { FACTS, CLAIMS } from '../decks/wool.js';
import { QUIZ, NUMBERS } from '../decks/moth.js';
import { CLIENTS, SLOGANS } from '../decks/press.js';

export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 12;

/** `deal(list, count, keyOf)` returns entries this room has not played yet. */
export const GAMES = {
  sockit: {
    title: 'Sock It To \'Em', blurb: 'Funny answers, head to head', Engine: SockIt,
    deck: (deal) => ({ prompts: deal(PROMPTS, 24), finals: deal(FINALS, 1), lines: shuffle(LINES) }),
  },
  wool: {
    title: 'Pull the Wool', blurb: 'Lie well, spot the truth', Engine: Wool,
    // As many true claims as false ones, give or take one.
    deck: (deal) => {
      const half = CLAIMS_PER_GAME / 2;
      return {
        facts: deal(FACTS, 16, (f) => f.q),
        claims: shuffle([true, false].flatMap((t) => deal(CLAIMS.filter((c) => c.t === t), half, (c) => c.q))),
      };
    },
  },
  moth: {
    title: 'The Moth Hour', blurb: 'A quiz that eats you alive', Engine: Moth,
    deck: (deal) => ({ quiz: deal(QUIZ, DECK_NEEDS.quiz, (q) => q[0]), numbers: deal(NUMBERS, DECK_NEEDS.number, (q) => q[0]) }),
  },
  press: {
    title: 'Press Gang', blurb: 'Six hands, one T-shirt', Engine: Press,
    deck: (deal) => ({ clients: deal(CLIENTS, 24), slogans: shuffle(SLOGANS) }),
  },
};
export const gameOf = (state, rng) => new GAMES[state.kind || 'sockit'].Engine(state, rng);
