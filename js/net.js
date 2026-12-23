// Everything that talks to Firebase. The TV ("host") owns the room; phones only
// write under up/<their uid> and only read down/<their uid>.
//
// rooms/CODE/meta            who hosts, when it opened, whether the TV is online
// rooms/CODE/up/UID          on (presence), hello (join request), acts/KEY (answers, votes)
// rooms/CODE/down/UID        the screen that phone should show, as a JSON string
import * as fb from '../vendor/firebase.js';
import { firebaseConfig } from '../config.js';
import { PIECE } from './net-pieces.js';

const params = new URLSearchParams(location.search);
const emulated = ['localhost', '127.0.0.1'].includes(location.hostname) && params.has('emu');
const ALPHABET = 'BCDFGHJKLMNPQRSTVWXZ'; // no vowels, so codes never spell words

export const configured = emulated || !!firebaseConfig;
export const extraQuery = emulated ? '&emu=1' : '';

let db, uid, skew = 0;
export const now = () => Date.now() + skew;
export const isRoomCode = (c) => /^[A-Z]{4}$/.test(c);

export async function connect() {
  const config = emulated
    ? { apiKey: 'demo', projectId: 'demo-odd-socks', databaseURL: 'http://127.0.0.1:9000?ns=demo-odd-socks-default-rtdb' }
    : firebaseConfig;
  // ?seat=2 gives a tab its own identity, handy for trying the game on one computer.
  const app = fb.initializeApp(config, 'seat-' + (params.get('seat') || '1'));
  const auth = fb.getAuth(app);
  db = fb.getDatabase(app);
  if (emulated) {
    fb.connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    fb.connectDatabaseEmulator(db, '127.0.0.1', 9000);
  }
  uid = (await fb.signInAnonymously(auth)).user.uid;
  fb.onValue(fb.ref(db, '.info/serverTimeOffset'), (s) => { skew = s.val() || 0; });
  return uid;
}

const at = (...path) => fb.ref(db, ['rooms', ...path].join('/'));
const quiet = (p) => p.catch((e) => console.warn('[net]', e.message));

function keepPresence(node, onChange) {
  return fb.onValue(fb.ref(db, '.info/connected'), (s) => {
    const online = s.val() === true;
    if (online) {
      quiet(fb.onDisconnect(node).set(false));
      quiet(fb.set(node, true));
    }
    onChange?.(online);
  });
}

/* ---------- TV ---------- */

export async function openRoom(resumeCode) {
  if (resumeCode) {
    const meta = (await fb.get(at(resumeCode, 'meta'))).val();
    if (meta?.host === uid) return hostRoom(resumeCode);
    return null;
  }
  for (let i = 0; i < 12; i++) {
    const code = Array.from({ length: 4 }, () => ALPHABET[Math.floor(Math.random() * ALPHABET.length)]).join('');
    try {
      // The rules refuse this when somebody else has the code in use.
      await fb.set(at(code), { meta: { host: uid, at: fb.serverTimestamp(), tv: true } });
      return hostRoom(code);
    } catch (e) {
      if (!/permission/i.test(e.message)) throw e;
    }
  }
  throw new Error('Could not find a free room code');
}

function hostRoom(code) {
  const sent = new Map();
  return {
    code,
    /** cb({ uid: {on, hello, acts} }) on every change from any phone. */
    listen: (cb) => fb.onValue(at(code, 'up'), (s) => cb(s.val() || {})),
    presence: (cb) => keepPresence(at(code, 'meta', 'tv'), cb),
    /** Send a phone its screen, skipping screens it already has. */
    send(to, view) {
      const json = JSON.stringify(view);
      if (sent.get(to) === json) return;
      sent.set(to, json);
      quiet(fb.set(at(code, 'down', to), json));
    },
    clearAct: (from, parts) => quiet(fb.update(at(code, 'up', from, 'acts'), Object.fromEntries(parts.map((k) => [k, null])))),
    close: () => quiet(fb.remove(at(code))),
  };
}

/* ---------- Phone ---------- */

export async function enterRoom(code) {
  const meta = (await fb.get(at(code, 'meta'))).val();
  if (!meta) return null;
  return {
    code,
    onScreen: (cb) => fb.onValue(at(code, 'down', uid), (s) => cb(s.exists() ? JSON.parse(s.val()) : null)),
    onTv: (cb) => fb.onValue(at(code, 'meta', 'tv'), (s) => cb(s.val())),
    presence: (cb) => keepPresence(at(code, 'up', uid, 'on'), cb),
    hello: (who) => fb.set(at(code, 'up', uid, 'hello'), JSON.stringify({ ...who, n: Date.now() })),
    act(key, value) {
      const json = JSON.stringify(value);
      if (json.length <= PIECE) return fb.set(at(code, 'up', uid, 'acts', key), json);
      // The rules cap one value at 600 characters, so a drawing goes up in pieces, all at once.
      const count = Math.ceil(json.length / PIECE);
      const pieces = {};
      for (let i = 0; i < count; i++) pieces[`${key}~${i}~${count}`] = json.slice(i * PIECE, (i + 1) * PIECE);
      return fb.update(at(code, 'up', uid, 'acts'), pieces);
    },
  };
}
