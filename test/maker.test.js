import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseChat, readExport } from '../js/whatsapp.js';
import { brew, pickPhotos, prepare, whoIsIn } from '../js/brew.js';
import { addEnglish, askEnglish, askRead, checkDossier, chunks, enrich, untranslated } from '../js/writer.js';
import { checkPack } from '../js/pack.js';
import { NAMES, fakeChat } from './fake-chat.js';
import { gamesFor } from '../js/games/index.js';

const seeded = (s) => () => { s = (s * 16807) % 2147483647; return s / 2147483647; };

test('reads Android, iPhone and American exports', () => {
  for (const ios of [false, true]) {
    const m = parseChat(fakeChat(1200, ios));
    assert.ok(Math.abs(m.length - 1200) <= 1);
    assert.deepEqual(new Set(m.map((x) => x.who)), new Set(NAMES));
    assert.equal(m.at(-1).year, 2021);
    assert.equal(m.filter((x) => x.file).length, 21);
    assert.ok(m.some((x) => x.text.endsWith('\nen nog een tweede regel')));
    assert.ok(!m.some((x) => x.text.includes('versleuteld')));
  }
  const [us] = parseChat('12/31/21, 11:05\u202fPM - Sus: Happy new year: everybody!');
  assert.deepEqual([us.year, us.hour, us.text], [2021, 23, 'Happy new year: everybody!']);
  const [nl] = parseChat('31-12-2021 23:05 - Sus: Dit <Dit bericht is bewerkt>');
  assert.deepEqual([nl.year, nl.hour, nl.text], [2021, 23, 'Dit']);
  const [cap] = parseChat('07/12/20, 15:48 - Sus: <Media weggelaten>\nMet uitleg');
  assert.equal(cap.text, 'Met uitleg');
});

test('reads a real zip, with its photos', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'maker-'));
  writeFileSync(join(dir, 'WhatsApp Chat with De Bende.txt'), fakeChat());
  writeFileSync(join(dir, 'IMG-7.jpg'), Buffer.alloc(20000, 7));
  execFileSync('python3', ['-c', 'import zipfile,sys,os\nz=zipfile.ZipFile("x.zip","w",zipfile.ZIP_DEFLATED)\nfor f in os.listdir("."):\n  if f!="x.zip": z.write(f)\nz.close()'], { cwd: dir });
  const file = new File([readFileSync(join(dir, 'x.zip'))], 'WhatsApp_Chat_with_De_Bende.zip');
  const chat = await readExport(file);
  assert.equal(chat.name, 'De Bende');
  assert.deepEqual([...chat.photos.keys()], ['IMG-7.jpg']);
  assert.equal((await chat.photos.get('IMG-7.jpg')()).size, 20000);
  assert.deepEqual(pickPhotos(chat.messages, chat.photos), ['IMG-7.jpg']);
  await assert.rejects(readExport(new File(['nee'], 'x.zip')), /kan ik niet lezen/);
  await assert.rejects(readExport(new File(['hallo'], 'x.txt')), /te weinig berichten/);
});

const made = () => {
  const messages = parseChat(fakeChat());
  const chat = prepare(messages, whoIsIn(messages), ['ladder', '']);
  return { chat, pack: brew(chat, { name: 'Test', rng: seeded(5) }) };
};

test('the simple version is playable and leaves private things out', () => {
  const { pack } = made();
  checkPack(pack);
  const all = JSON.stringify(pack);
  assert.ok(!/wachtwoord|ladder|undefined|\{n\}|\+32/.test(all));
  assert.ok(!('photo' in gamesFor(pack)) && 'show' in gamesFor(pack));
  for (const p of pack.people) assert.ok(pack.quotes.some((q) => q.by === p.id) && pack.fakes.some((q) => q.by === p.id));
  assert.ok(pack.jokes.every((j) => j.text.includes('____')));
  assert.deepEqual(untranslated(pack), [], 'everything we make up is in English too');
});

test('people get short, different names', () => {
  const names = whoIsIn(Array.from({ length: 40 }, (_, i) => ({ who: ['Jan Smet', 'Jan Claes', '+32 1', 'Maximilianus'][i % 4] }))).map((p) => p.name);
  assert.deepEqual(names, ['Jan S', 'Jan C', 'Nummer 3', 'Maximilianus']);
});

test('answers from Claude are checked: real messages only, no names in jokes, junk ignored', () => {
  const { chat, pack } = made();
  const real = chat.list.find((m) => m.ok && m.text.length > 20 && !m.text.includes('\n'));
  const secret = chat.list.find((m) => /wachtwoord/.test(m.text));
  const [a, b] = chat.people;
  const read = [{ citaten: [{ nr: real.i }, { nr: real.i }, { nr: secret.i }, { nr: 999999 }, null], nep: [{ nr: real.i + 1 }, 7], dossier: 'x' }];
  const jokes = [...Array.from({ length: 12 }, (_, i) => ({ wie: a.name, mop: `____ heeft plan ${i}.` })), { wie: a.name, mop: `${a.name} is ____` }, { wie: 'Niemand', mop: '____' }, { wie: b.name, mop: '____ heeft kanker' }];
  const rest = { aanklachten: [{ wie: b.name, tekst: 'Leende alles' }, {}], situaties: ['geen naam'], opdrachten: null, tellen: [{ wie: null, woord: 'amai', clou: 'Zo is dat.' }, { wie: 'Niemand', woord: 'amai' }] };
  const out = checkPack(enrich(pack, chat, { read, jokes, rest }));
  assert.equal(out.quotes.filter((q) => q.text === real.text).length, 1);
  assert.ok(!/wachtwoord|kanker/.test(JSON.stringify(out)));
  assert.equal(out.jokes.filter((j) => j.by === a.id).length, 12);
  assert.ok(out.jokes.some((j) => j.by === b.id), 'the others are topped up');
  assert.equal(out.counts[0].a, chat.list.filter((m) => /amai/i.test(m.text)).length);
  for (const junk of [{}, { read: [null, 5, {}], jokes: {}, rest: [] }]) checkPack(enrich(pack, chat, junk));
  assert.deepEqual(checkDossier(chat.people, { dossier: [{ wie: a.name.toUpperCase(), feit: 'x' }, { wie: 'Niemand', feit: 'y' }] }), [{ wie: a.name, feit: 'x' }]);
});

test('a very long chat still fits in Claude’s questions', () => {
  const list = Array.from({ length: 60000 }, (_, i) => ({ i, by: 'v1', ok: true, laughs: i % 9 ? 0 : 1, text: `Bericht ${i} é 😂 met genoeg tekst om door te tellen` }));
  const { parts, sent, all } = chunks({ people: [{ id: 'v1', name: 'Sus' }], list });
  assert.ok(sent < all && parts.length <= 5);
  for (const p of parts) assert.ok(new TextEncoder().encode(askRead([{ name: 'Sus' }], p, 1, 5)).length < 262144);
});

test('English from Claude is matched by number, and a lost gap is refused', () => {
  const { chat, pack } = made();
  const mine = enrich(pack, chat, { jokes: Array.from({ length: 12 }, (_, i) => ({ wie: chat.people[0].name, mop: `____ heeft plan ${i}.` })) });
  const texts = untranslated(mine);
  assert.equal(texts.length, 12);
  assert.ok(askEnglish(texts).endsWith('11|____ heeft plan 11.'));
  const out = checkPack(addEnglish(mine, texts, [{ nr: 0, en: '____ has plan 0.' }, { nr: 1, en: 'Nobody has a plan.' }, { nr: 99, en: 'x' }, null]));
  assert.equal(out.en[texts[0]], '____ has plan 0.');
  assert.ok(!out.en[texts[1]]);
  checkPack(addEnglish(mine, texts, 'junk'));
});
