// The spelbestand ("pack"): who is in the group, and the real quotes, photos and
// numbers. It is private, so it is never part of this public site. The TV reads it from
// a file once and keeps it in this browser. Phones only get the screen they need.
import { L, lang } from './lang.js';
import { CRIMES, MOLES, SCENES, stock } from './stock.js';

const DB = 'fagots';
const STORE = 'pack';

const open = () => new Promise((ok, no) => {
  const r = indexedDB.open(DB, 1);
  r.onupgradeneeded = () => r.result.createObjectStore(STORE);
  r.onsuccess = () => ok(r.result);
  r.onerror = () => no(r.error);
});
async function run(mode, act) {
  const db = await open();
  try {
    return await new Promise((ok, no) => {
      const t = db.transaction(STORE, mode);
      const r = act(t.objectStore(STORE));
      t.oncomplete = () => ok(r.result);
      t.onerror = t.onabort = () => no(t.error);
    });
  } finally { db.close(); }
}

export const loadPack = () => run('readonly', (s) => s.get('pack')).then((p) => p || null).catch(() => null);
export const keepPack = (pack) => run('readwrite', (s) => s.put(pack, 'pack')).catch((e) => console.warn('[pack]', e?.message));
export const dropPack = () => run('readwrite', (s) => s.delete('pack')).catch(() => {});

/** Hands a chosen WhatsApp export from the TV page to the page that reads it. */
export const giveFile = (file) => run('readwrite', (s) => s.put(file, 'export'));
export const takeFile = () => run('readwrite', (s) => { const r = s.get('export'); s.delete('export'); return r; }).catch(() => null);

const text = (x) => typeof x === 'string' && x.trim() !== '';
/** Returns the pack if it is usable, or throws an Error with a readable reason. */
export function checkPack(p) {
  const bad = (why) => { throw new Error(why); };
  if (p?.format !== 'fagots-pack') bad(L('Dit is geen spelbestand.', 'This is not a game file.'));
  if (!Array.isArray(p.people) || p.people.length < 3 || p.people.length > 12) bad(L('Er moeten 3 tot 12 mensen in het bestand staan.', 'The file needs 3 to 12 people.'));
  const ids = new Set(p.people.map((x) => x.id));
  if (ids.size !== p.people.length || !p.people.every((x) => /^[a-z0-9]+$/.test(x.id) && text(x.name))) bad(L('De lijst met mensen klopt niet.', 'The list of people is not right.'));
  const list = (name, min, ok) => {
    if (!Array.isArray(p[name]) || p[name].length < min || !p[name].every(ok)) bad(L(`Het onderdeel "${name}" klopt niet.`, `The part "${name}" is not right.`));
  };
  list('quotes', 14, (x) => ids.has(x.by) && text(x.text));
  list('jokes', 12, (x) => ids.has(x.by) && text(x.text));
  list('fakes', 16, (x) => ids.has(x.by) && text(x.ask) && text(x.real));
  list('scenes', 2, text);
  list('crimes', 12, (x) => (x.by === '*' || ids.has(x.by)) && text(x.text));
  list('counts', 3, (x) => text(x.q) && Number.isInteger(x.a) && x.a >= 0);
  if (p.photos?.length !== 0) list('photos', 3, (x) => text(x.id) && /^data:image\/(jpeg|png|webp|svg\+xml)[;,]/.test(x.src));
  list('moles', 3, text);
  if (p.en && (typeof p.en !== 'object' || !Object.values(p.en).every((x) => typeof x === 'string'))) bad(L('Het onderdeel "en" klopt niet.', 'The part "en" is not right.'));
  return p;
}

const marks = (t) => ['____', '{naam}'].map((m) => t.includes(m)).join();
/**
 * The pack as it is played. In English every written text is looked up in `pack.en`, a plain
 * list of { Flemish: English }. Real messages are never translated. Texts without English are
 * left out as long as enough others remain; if not, texts for any group fill up, or the
 * Flemish one stays.
 */
export function inLanguage(pack) {
  if (lang() === 'nl') return pack;
  const find = (t) => { const en = pack.en?.[t] || stock[t]; return en && marks(en) === marks(t) ? en : null; };
  const some = (list, key, min) => { const ok = list.filter((x) => find(x[key])); return (ok.length >= min ? ok : list).map((x) => ({ ...x, [key]: find(x[key]) || x[key] })); };
  const any = (list, min, spare) => { const ok = list.map(find).filter(Boolean); return ok.length >= min ? ok : [...new Set([...ok, ...spare.map(([, en]) => en)])]; };
  const crimes = pack.crimes.filter((x) => find(x.text)).map((x) => ({ ...x, text: find(x.text) }));
  if (crimes.filter((x) => x.by === '*').length < 12) crimes.push(...CRIMES.filter(([, en]) => !crimes.some((x) => x.text === en)).map(([, text]) => ({ by: '*', text })));
  return {
    ...pack,
    jokes: some(pack.jokes, 'text', 12),
    fakes: some(pack.fakes, 'ask', 16),
    counts: some(pack.counts, 'q', 9).map((x) => ({ ...x, unit: find(x.unit) || x.unit, note: find(x.note) || '' })),
    scenes: any(pack.scenes, 8, SCENES),
    moles: any(pack.moles, 8, MOLES),
    crimes,
  };
}
/** Whether most jokes have an English version. */
export const speaksEnglish = (pack) => pack.jokes.filter((x) => pack.en?.[x.text]).length >= pack.jokes.length / 2;
