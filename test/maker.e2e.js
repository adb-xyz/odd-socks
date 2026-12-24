// Makes a spelbestand in a real browser: the simple way on the site up to an open room, and with
// a stand-in for Claude. ZIP=file uses your own export, SHOTS=dir saves screenshots.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { serve } from './serve.js';
import { fakeChat } from './fake-chat.js';
import { checkPack } from '../js/pack.js';
const { chromium } = createRequire(import.meta.url)('playwright');

const shots = process.env.SHOTS;
if (shots) mkdirSync(shots, { recursive: true });
const PORT = Number(process.env.PORT || 8290);
const server = await serve(PORT);
const base = `http://localhost:${PORT}/`;
const browser = await chromium.launch();
const errors = [];

/** An invented export with drawn photos. */
async function madeUpZip() {
  const dir = mkdtempSync(join(tmpdir(), 'maker-'));
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
  for (let i = 7; i < 1200; i += 50) if (i % 9 !== 4) { await page.setContent(`<body style="margin:0;background:hsl(${i} 60% 45%);font:300px serif">${i}`); writeFileSync(join(dir, `IMG-${i}.jpg`), await page.screenshot({ type: 'jpeg', quality: 100 })); }
  await page.close();
  writeFileSync(join(dir, 'WhatsApp Chat with De Bende.txt'), fakeChat());
  execFileSync('python3', ['-I', '-c', 'import zipfile,sys,os\nd=sys.argv[1]\nn=os.listdir(d)\nz=zipfile.ZipFile(d+"/chat.zip","w",zipfile.ZIP_DEFLATED)\nfor f in n: z.write(os.path.join(d,f),f)\nz.close()', dir]);
  return join(dir, 'chat.zip');
}
const zip = process.env.ZIP || await madeUpZip();

async function open(viewport, claude) {
  const page = await (await browser.newContext({ viewport, acceptDownloads: true })).newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  if (claude) await page.addInitScript(claude);
  return page;
}
const shot = (page, name) => shots && page.screenshot({ path: `${shots}/maker-${name}.png`, fullPage: true });
const wide = (page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

try {
  // Without Claude: from the TV page, through the maker, back to a game that is ready.
  const tv = await open({ width: 1280, height: 720 });
  await tv.goto(`${base}?emu=1`);
  await tv.setInputFiles('#pack', zip);
  await tv.waitForSelector('text=Wie speelt er mee?', { timeout: 20000 });
  await tv.waitForSelector('text=Tik op een foto', { timeout: 60000 });
  const people = await tv.locator('.people > div').count();
  assert.ok(people >= 3);
  await tv.fill('#name1', await tv.inputValue('#name0'));
  await tv.click('text=Maak het spelbestand');
  await tv.waitForSelector('text=Twee mensen hebben dezelfde naam');
  await tv.fill('#name1', 'Nonkel');
  await tv.uncheck('#on0');
  await tv.locator('.snaps button').first().click();
  await shot(tv, 'review');
  const photos = await tv.locator('.snaps button').count();
  await tv.click('text=Maak het spelbestand');
  await tv.waitForSelector('text=is klaar om te spelen');
  await shot(tv, 'done');
  const [file] = await Promise.all([tv.waitForEvent('download'), tv.click('text=Bewaar het spelbestand')]);
  const saved = checkPack(JSON.parse(Buffer.concat(await (await file.createReadStream()).toArray())));
  if (process.env.SAVE) writeFileSync(process.env.SAVE, JSON.stringify(saved));
  assert.equal(saved.people.length, people - 1);
  assert.equal(saved.photos.length, photos - 1);
  assert.equal(saved.people[0].name, 'Nonkel');
  await tv.click('text=Speel nu');
  await tv.waitForSelector('text=Open een kamer');
  console.log('ok   from WhatsApp export to a game that is ready, on the site');

  // With a stand-in for Claude, on a phone. The first question fails once.
  const phone = await open({ width: 360, height: 740 }, `
    window.asked = []; window.saved = null;
    window.claude = { use: async (what) => what === 'downloads' ? { save: async (f) => { window.saved = f; } } : { json: async (q, o) => {
      window.asked.push(q); o.onText({ text: 'abc', delta: 'abc' });
      if (window.asked.length === 1) throw Object.assign(new Error('x'), { code: 'rate_limited' });
      const names = q.match(/Spelers: (.*)\\./)?.[1].split(', ');
      if (q.includes('"citaten":')) { const rows = q.split('CHAT\\n')[1].split('\\n').map((l) => l.split('|')); return { citaten: rows.slice(0, 60).map((r) => ({ nr: +r[0] })), nep: rows.slice(60, 120).map((r) => ({ nr: +r[0], over: 'Als het regent' })), dossier: names.map((wie) => ({ wie, feit: 'Komt altijd te laat met de fiets.' })) }; }
      if (q.includes('TEKSTEN\\n')) return q.split('TEKSTEN\\n')[1].split('\\n').map((l) => ({ nr: +l.split('|')[0], en: 'EN ' + l.slice(l.indexOf('|') + 1) }));
      if (q.includes('"mop"')) return names.flatMap((wie) => Array.from({ length: 5 }, (_, i) => ({ wie, mop: '____ komt aan als de afwas al droog is, versie ' + i })));
      return { aanklachten: names.map((wie) => ({ wie, tekst: 'Vond de afwas al gedaan' })), situaties: ['{naam} mist de bus'], opdrachten: ['Een briefje op de frigo'], tellen: [{ wie: null, woord: 'amai', clou: 'Amai.' }] };
    } } };`);
  await phone.goto(`${base}maker.html`);
  await phone.click('.flags [lang=en]');
  await phone.waitForSelector('text=Hand over your group chat');
  await shot(phone, 'phone-start');
  assert.ok(await wide(phone) <= 0, 'start fits a phone');
  await phone.setInputFiles('#export', zip);
  await phone.waitForSelector("text=Let Claude write", { timeout: 20000 });
  await phone.waitForSelector("text=Tap a photo", { timeout: 60000 });
  await shot(phone, 'phone-review');
  assert.ok(await wide(phone) <= 0, 'names and photos fit a phone');
  await phone.click("text=Let Claude write");
  await phone.waitForSelector("text=Claude's limit");
  await shot(phone, 'phone-limit');
  await phone.click("text=Try this part again");
  await phone.waitForSelector("text=is ready to play", { timeout: 20000 });
  await shot(phone, 'phone-done');
  await phone.click("text=Save the game file");
  await phone.waitForFunction(() => window.saved);
  const { made, name, asked } = await phone.evaluate(() => ({ made: window.saved.data, name: window.saved.filename, asked: window.asked }));
  const pack = checkPack(JSON.parse(made));
  assert.match(name, /^spelbestand-.*\.json$/);
  assert.ok(pack.jokes.some((j) => j.text.includes('de afwas al droog is')) && pack.scenes.includes('{naam} mist de bus'));
  assert.ok(pack.jokes.filter((j) => pack.en[j.text]).length === pack.jokes.length && pack.en['{naam} mist de bus'] === 'EN {naam} mist de bus', 'everything got English');
  assert.ok(asked.every((q) => new TextEncoder().encode(q).length < 262144 && !/wachtwoord is|data:image|https?:/.test(q)), 'nothing private in a question');
  assert.deepEqual(errors, []);
  console.log(`ok   with a stand-in for Claude, on a phone (${asked.length} questions)`);
} catch (e) { console.error('FAILED', e); process.exitCode = 1; }
await browser.close();
server.close?.();
process.exit();
