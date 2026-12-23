// The spelbestand ("pack"): who is in the group, and the real quotes, photos and
// numbers. It is private, so it is never part of this public site. The TV reads it from
// a file once and keeps it in this browser. Phones only get the screen they need.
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
  if (p?.format !== 'fagots-pack') bad('Dit is geen spelbestand.');
  if (!Array.isArray(p.people) || p.people.length < 3 || p.people.length > 12) bad('Er moeten 3 tot 12 mensen in het bestand staan.');
  const ids = new Set(p.people.map((x) => x.id));
  if (ids.size !== p.people.length || !p.people.every((x) => /^[a-z0-9]+$/.test(x.id) && text(x.name))) bad('De lijst met mensen klopt niet.');
  const list = (name, min, ok) => {
    if (!Array.isArray(p[name]) || p[name].length < min || !p[name].every(ok)) bad(`Het onderdeel "${name}" klopt niet.`);
  };
  list('quotes', 14, (x) => ids.has(x.by) && text(x.text));
  list('jokes', 12, (x) => ids.has(x.by) && text(x.text));
  list('fakes', 16, (x) => ids.has(x.by) && text(x.ask) && text(x.real));
  list('scenes', 2, text);
  list('crimes', 12, (x) => (x.by === '*' || ids.has(x.by)) && text(x.text));
  list('counts', 3, (x) => text(x.q) && Number.isInteger(x.a) && x.a >= 0);
  if (p.photos?.length !== 0) list('photos', 3, (x) => text(x.id) && /^data:image\/(jpeg|png|webp|svg\+xml)[;,]/.test(x.src));
  list('moles', 3, text);
  return p;
}
