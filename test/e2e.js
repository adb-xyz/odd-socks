// Plays whole games: one TV browser plus N separate phone browsers, against the
// Firebase emulators. SHOTS=dir also saves screenshots. PACK=file plays with your own spelbestand.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync } from 'node:fs';
import { serve } from './serve.js';
import { checkRules } from './rules.js';
import { gamesFor } from '../js/games/index.js';
const { chromium } = createRequire(import.meta.url)('playwright');

const shots = process.env.SHOTS;
if (shots) mkdirSync(shots, { recursive: true });
const packFile = process.env.PACK || new URL('../demo-pack.json', import.meta.url).pathname;
const pack = JSON.parse(readFileSync(packFile));
const { people } = pack;
const GAMES = Object.fromEntries(Object.entries(gamesFor(pack)).map(([k, g]) => [k, { ...g, rounds: g.rounds.filter((r) => r !== 'photo' || pack.photos.length) }]));
const GUESTS = ['WWWWWWWWWWWW', 'Fenna', 'Gust', 'Hanne', 'Ibe', 'Jefke', 'Kaat', 'Lowie', 'Mia', 'Nand', 'Oona', 'Pol'];
const TEXTS = ['Kben onderweg', 'Nee.', 'Iemand een aanhangwagen voor zondag? Ik betaal in pinten en in eeuwige dankbaarheid, maar vooral niet te laat komen', '<b>vet</b> & "citaat"', 'Tzal wel zijn', 'Ik was het niet, het was de hond, en de hond heeft ook een alibi'];
const english = process.env.PLAY_IN === 'en'; // press the British flag first
const T = (nl, en) => `text=${english ? en : nl}`;
const live = process.env.LIVE; // test a deployed copy instead, for example https://you.github.io/odd-socks/
const errors = [];
const watch = (page, who) => {
  page.on('pageerror', (e) => errors.push(`${who}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' || /\[(net|act)\]/.test(m.text())) errors.push(`${who}: ${m.text()}`); });
};
const CHECKED = '.scene > *, .foot > *, .bar > *, .peg, .btn, .game, .game > *, .ticket > *, .mat > *, .busy > div > *, .crew > div, .bubble, .bubble > *, .name, .name > *, .label, .label > *, .option, .option > *, .side, .side > *, .dock > *, .case > *, .middle > *, .guesses > div, .guesses > div > *, .card, .card > *, .table > div, .table > div > *';

async function party(browser, kind, n, port, { reload = false } = {}) {
  const tvCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const tv = await tvCtx.newPage();
  watch(tv, 'tv');
  const shot = async (name, page = tv) => shots && page.screenshot({ path: `${shots}/${kind}-${n}-${name}.png` });
  // Nothing on the TV may fall off the screen or out of its card.
  const fits = async (name) => {
    const bad = await tv.evaluate((sel) => [...document.querySelectorAll(sel)].flatMap((el) => {
      if (el.matches('.fizz, .stamp, .fans, .pile, .away') || el.closest('.fans')) return [];
      const r = el.getBoundingClientRect();
      if (!r.width) return [];
      const box = el.parentElement.closest('.game, .ticket, .mat, .bubble, .name, .label, .option, .side, .card, .guesses > div, .table > div')?.getBoundingClientRect() || { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
      return r.left < box.left - 8 || r.top < box.top - 8 || r.right > box.right + 8 || r.bottom > box.bottom + 8 ? [`${el.tagName}.${el.className}: ${el.textContent.slice(0, 40)}`] : [];
    }), CHECKED);
    // and the blocks of a scene may not lie on top of each other
    const over = await tv.evaluate(() => {
      const kids = [...document.querySelectorAll('.scene > *, .case > *')].filter((el) => !el.matches('.fizz, .hide, .dock'));
      return kids.flatMap((a, i) => kids.slice(i + 1).flatMap((b) => {
        if (a.contains(b) || b.contains(a) || a.parentElement !== b.parentElement) return [];
        const [p, q] = [a.getBoundingClientRect(), b.getBoundingClientRect()];
        const w = Math.min(p.right, q.right) - Math.max(p.left, q.left); const t = Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top);
        return w > 12 && t > 12 ? [`${a.className} over ${b.className}`] : [];
      }));
    });
    if (bad.length || over.length) { await shot(`BAD-${name}`); problems.push(`${kind}, ${n} players, ${name}: ${[...bad, ...over].slice(0, 6).join(' | ')}`); }
  };
  const problems = [];
  await tv.goto(live || `http://localhost:${port}/?emu=1`);
  await tv.waitForSelector('text=Kies een bestand');
  await shot('empty');
  if (english) { await tv.click('.flags [lang=en]'); await tv.waitForSelector('text=Choose a file'); }
  await tv.setInputFiles('#pack', packFile);
  await tv.waitForSelector(T('Open een kamer', "Open a room"));
  await fits('title');
  await shot('title');
  await tv.click(T('Open een kamer', "Open a room"));
  const url = await tv.locator('.lobby').getAttribute('data-join');
  const names = [...people.map((p) => p.name).slice(0, n < 5 ? n - 1 : n), ...GUESTS].slice(0, n); // small games have a guest too
  const isGuest = (name) => !people.some((p) => p.name === name);
  const enter = async (page, name) => {
    await page.goto(url);
    await page.waitForSelector(T('Wie ben jij?', "Who are you?"));
    if (isGuest(name)) {
      await page.click(T('Ik sta er niet bij', "I'm not on the list")); await page.fill('#name', name); await page.click(T('Schuif aan', "Pull up a stool"));
    } else await page.locator('.opt', { hasText: name }).first().click();
  };
  const phones = await Promise.all(names.map(async (name) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true });
    const page = await ctx.newPage();
    watch(page, name);
    return { name, page, ctx };
  }));
  for (const p of phones) { // one by one, so the first is in charge
    if (p === phones[1]) { await p.page.goto(url); await p.page.waitForSelector('.opt:disabled'); await shot('phone-who', p.page); }
    await enter(p.page, p.name);
    await p.page.waitForSelector('.hero');
  }
  await tv.waitForFunction((k) => document.querySelectorAll('.peg').length === k, n);
  const extra = await browser.newContext(); const late = await extra.newPage();
  await late.goto(url); await late.click(T('Ik sta er niet bij', "I'm not on the list"));
  await late.fill('#name', n === 12 ? 'Laat' : names[n - 1].toLowerCase()); await late.click(T('Schuif aan', "Pull up a stool"));
  await late.waitForSelector(n === 12 ? T('De toog is vol', "The bar is full") : T('is al bezet', "is already taken"));
  await extra.close();
  await tv.waitForTimeout(600);
  await fits('lobby');
  await shot('lobby');
  await shot('phone-lobby', phones[0].page);
  await phones[0].page.click(`.opt.pick >> nth=${Object.keys(GAMES).indexOf(kind)}`);
  await tv.waitForSelector(`.game[data-id=${kind}][aria-pressed=true]`);
  await phones[0].page.click(T('Iedereen is er', "Everyone's here"));

  const seen = new Set();
  const where = () => tv.evaluate(() => {
    const g = JSON.parse(localStorage.getItem('fagots.room')).game;
    return g && { phase: g.phase, round: g.round, step: g.step, mode: g.rounds[g.round - 1].kind };
  });
  const phoneShots = new Set();
  const started = Date.now();
  const limit = GAMES[kind].rounds.length * 60000;
  let said = 0; let reloaded = false; let previous = '';
  for (;;) {
    assert.ok(Date.now() - started < limit, `${kind}, ${n}: took too long, stuck at ${previous}`);
    const w = await where();
    if (!w) { await tv.waitForTimeout(50); continue; }
    const name = `${w.mode}-${w.phase}`;
    const at = `${w.round}-${w.step}-${name}`;
    if (at !== previous) {
      previous = at;
      // Every result is checked, because that is when the screen is fullest.
      if (w.phase === 'result' || !seen.has(name)) { await tv.waitForTimeout(w.phase === 'result' || w.phase === 'podium' ? 1000 : 700); await fits(at); }
      if (!seen.has(name)) { seen.add(name); await shot(name); }
    }
    if (w.phase === 'podium') break;
    if (/intro|look|result|scores/.test(w.phase)) { await tv.keyboard.press('ArrowRight'); await tv.waitForTimeout(60); continue; }
    if (reload && !reloaded && name === 'fake-write') {
      reloaded = true;
      // Half the answers in, then the TV and one phone both reload.
      const { page } = phones[0];
      await page.fill('#answer', 'dit overleeft alles'); await page.click('.big');
      await page.waitForSelector(T('Bericht 2 van 2', "Message 2 of 2"));
      await page.fill('#answer', 'een kladje'); await page.reload();
      await page.waitForSelector(T('Bericht 2 van 2', "Message 2 of 2"));
      assert.equal(await page.inputValue('#answer'), 'een kladje', 'drafts survive a reload');
      await tv.reload(); await tv.click(T('Terug naar kamer', "Back to room"));
      await tv.waitForSelector('.busy');
    }
    await Promise.all(phones.map(async ({ page }, i) => {
      const quick = { timeout: 1500 };
      const has = (sel) => page.locator(sel).count();
      const snap = async (what) => { if (!phoneShots.has(what)) { phoneShots.add(what); await shot('phone-' + what, page); } };
      try {
        if (await has('#answer')) {
          if (i === 1) await snap(w.mode + '-write');
          const before = await page.locator('.count').textContent();
          await page.fill('#answer', `${TEXTS[said++ % TEXTS.length]} ${said % 3 ? said : ''}`, quick);
          await page.click('.big', quick);
          await page.waitForFunction((t) => document.querySelector('.count')?.textContent !== t, before, { timeout: 3000 });
        } else if (await has('#guess')) {
          await page.fill('#guess', String(50 + i * 37), quick); if (i === 0) await snap('number');
          await page.click('.big', quick);
        } else if (await has('.opt') && !await has('.pick')) {
          if (i < 2) await snap(w.mode + '-vote');
          const opts = page.locator('.opt');
          await opts.nth((i * 7 + said++) % await opts.count()).click(quick);
        }
      } catch (e) { if (!/Timeout|not attached|detached/.test(e.message)) throw e; }
    }));
    await tv.waitForTimeout(80);
  }
  for (const mode of GAMES[kind].rounds) for (const phase of ['intro', 'guess', 'result']) assert.ok(seen.has(`${mode}-${phase}`), `${kind} ${n}: never saw ${mode} ${phase}`);
  const total = await tv.evaluate(() => Object.values(JSON.parse(localStorage.getItem('fagots.room')).game.score).reduce((a, b) => a + b));
  assert.ok(total > 0, 'points were scored');
  assert.ok(await tv.evaluate(() => JSON.parse(localStorage.getItem('fagots.used')).length) >= GAMES[kind].rounds.length, 'played cards are remembered');
  await phones[0].page.waitForSelector(T('Nog eens', "Again"));
  await shot('phone-end', phones[0].page);

  // A phone that lost its identity gets its seat back by choosing the same person.
  await phones[1].ctx.close();
  const back = await browser.newContext(); const page = await back.newPage(); watch(page, 'returning');
  await page.waitForTimeout(400);
  await enter(page, names[1]);
  await page.waitForSelector(T('punten.', "points."));
  await phones[0].page.click(T('Kies een ander spel', "Choose another game"));
  await tv.waitForSelector('.lobby');
  await phones[0].page.click(T('Iedereen is er', "Everyone's here"));
  await tv.waitForSelector('.intro');
  await tv.click('text=Menu'); await shot('menu'); await tv.click(T('Sluit deze kamer', "Close this room"));
  await page.waitForSelector(T('Die kamer is gesloten', "That room is closed"));
  await tv.waitForSelector(T('Open een kamer', "Open a room")); // the spelbestand is still there after a reload
  await tvCtx.close(); await back.close();
  for (const p of phones) await p.ctx.close().catch(() => {});
  assert.deepEqual(problems, [], 'everything fits on the TV');
  console.log(`ok  ${kind}, ${n} players, full game in ${Math.round((Date.now() - started) / 1000)}s`);
}

const port = Number(process.env.PORT) || 8123;
const server = await serve(port);
const browser = await chromium.launch();
try {
  if (!live && !process.env.NORULES) await checkRules();
  // GAMES=quote,mole PLAYERS=4,12 picks what to play; the games of one size run side by side.
  const kinds = (process.env.GAMES || 'show,scene,photo').split(',');
  const sizes = (process.env.PLAYERS || '3,8,12').split(',').map(Number);
  let failed = 0;
  for (const n of sizes) {
    await Promise.all(kinds.map((kind) => party(browser, kind, n, port, { reload: n < 5 && GAMES[kind].rounds.includes('fake') })
      .catch((e) => { failed++; console.log('FAILED', e.message); })));
  }
  assert.equal(failed, 0);
  assert.deepEqual(errors, [], 'no browser errors');
} finally {
  await browser.close();
  server.close();
}
