// Plays whole games: one TV browser plus N separate phone browsers, against the
// Firebase emulators. SHOTS=dir also saves screenshots.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { serve } from './serve.js';
import { checkRules } from './rules.js';
const { chromium } = createRequire(import.meta.url)('playwright');

const shots = process.env.SHOTS;
if (shots) mkdirSync(shots, { recursive: true });
const NAMES = ['Arlo', 'Bibi', 'Casper', 'Dorien', 'Emile', 'Fenna', 'Gust', 'Hanne', 'Ibe', 'Jefke', 'Kaat', 'WWWWWWWWWWWW'];
const JOKES = ['My ex, but in a kayak', 'No.', 'It smelled like that when I got here', 'Forty wet accountants and absolutely nobody brought a towel, not even Steve, sadly', '<b>bold</b> & "quoted"', 'Cheese, then regret'];
const live = process.env.LIVE; // test a deployed copy instead, for example https://you.github.io/odd-socks/
const errors = [];
const watch = (page, who) => {
  page.on('pageerror', (e) => errors.push(`${who}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' || /\[(net|act)\]/.test(m.text())) errors.push(`${who}: ${m.text()}`); });
};

async function party(browser, kind, n, port, { reload = false } = {}) {
  const tvCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const tv = await tvCtx.newPage();
  watch(tv, 'tv');
  const shot = async (name, page = tv) => shots && page.screenshot({ path: `${shots}/${kind}-${n}-${name}.png` });
  // Nothing on the TV may fall off the screen or out of its card.
  const fits = async (name) => {
    const bad = await tv.evaluate(() => [...document.querySelectorAll('.scene > *, .corner, .corner > *, .table > div, .crew > div, .peg, .btn, .label > *, .game, .game > *, .option, .option > *, .side, .side > *, .cast > div, .drawer, .drawer > *, .guesses > div, .shop > div, .tee > *, .makers > div')].flatMap((el) => {
      if (el.matches('.bubble, .stamp, .mothfly, .sun, .tee > svg')) return [];
      const r = el.getBoundingClientRect();
      const box = el.parentElement.closest('.corner, .label, .option, .game, .side, .drawer, .shop > div')?.getBoundingClientRect() || { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
      return r.left < box.left - 8 || r.top < box.top - 2 || r.right > box.right + 8 || r.bottom > box.bottom + 2 ? [`${el.className}: ${el.textContent.slice(0, 40)}`] : [];
    }));
    assert.deepEqual(bad, [], `${kind}, ${n} players, ${name}: does not fit`);
  };
  await tv.goto(live || `http://localhost:${port}/?emu=1`);
  await shot('title');
  await tv.click('text=Open a new room');
  const url = await tv.locator('.lobby').getAttribute('data-join');
  const phones = await Promise.all(NAMES.slice(0, n).map(async (name) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true });
    const page = await ctx.newPage();
    watch(page, name);
    return { name, page, ctx };
  }));
  for (const p of phones) { // one by one, so the first is in charge
    await p.page.goto(url);
    await p.page.fill('#name', p.name);
    if (p === phones[1]) await shot('phone-name', p.page);
    await p.page.click('.big');
    await p.page.waitForSelector('.hero');
  }
  await tv.waitForFunction((k) => document.querySelectorAll('.peg').length === k, n);
  if (n === 12) {
    const extra = await browser.newContext(); const page = await extra.newPage();
    await page.goto(url); await page.fill('#name', 'Late'); await page.click('.big');
    await page.waitForSelector('text=This room is full');
    await extra.close();
  } else {
    const extra = await browser.newContext(); const page = await extra.newPage();
    await page.goto(url); await page.fill('#name', 'arlo'); await page.click('.big');
    await page.waitForSelector('text=That name is taken');
    await extra.close();
  }
  await tv.waitForTimeout(600);
  await fits('lobby');
  await shot('lobby');
  await shot('phone-lobby', phones[0].page);
  await phones[0].page.click(`.pick .opt >> nth=${['sockit', 'wool', 'moth', 'press'].indexOf(kind)}`);
  await tv.waitForSelector(`.game[data-id=${kind}][aria-pressed=true]`);
  await fits('lobby with game');
  await phones[0].page.click('text=Everybody is in');

  const seen = new Set();
  let joke = 0; let reloaded = false;
  // game phase plus, for the quiz, the kind of step
  const phase = () => tv.evaluate(() => { const g = JSON.parse(localStorage.getItem('oddsocks.room')).game; return g && [g.kind === 'moth' ? g.step?.kind : g.round, g.phase].join('-'); });
  const state = () => tv.evaluate(() => JSON.parse(localStorage.getItem('oddsocks.room')).game);
  const phoneShots = new Set();
  const started = Date.now();
  let previous = '';
  for (;;) {
    assert.ok(Date.now() - started < 150000, `${kind}: game took too long, stuck at ${previous}`);
    const p = await phase();
    if (p && p !== previous) {
      previous = p;
      if (!seen.has(p)) { seen.add(p); await tv.waitForTimeout(/esult|reveal|sold|crowned|dawn|parade|scores|podium/.test(p) ? 1500 : 500); await fits(p); await shot(p); }
    }
    if (!p) { await tv.waitForTimeout(50); continue; }
    if (p.endsWith('podium')) break;
    if (/intro|show|esult|scores|reveal|rules|look|dawn|parade|sold|crowned/.test(p)) { await tv.keyboard.press('ArrowRight'); await tv.waitForTimeout(60); continue; }
    if (reload && !reloaded && p === '1-write') {
      reloaded = true;
      // Half the answers in, then the TV and one phone both reload.
      const page = phones[0].page;
      await page.fill('#answer', 'survives a reload'); await page.click('.big');
      await page.waitForSelector('text=Prompt 2 of 2');
      await page.fill('#answer', 'a draft'); await page.reload();
      await page.waitForSelector('text=Prompt 2 of 2');
      assert.equal(await page.inputValue('#answer'), 'a draft', 'drafts survive a reload');
      await tv.reload(); await tv.click('text=Back to room');
      await tv.waitForSelector('.wash');
    }
    await Promise.all(phones.map(async ({ page }, i) => {
      const quick = { timeout: 1500 };
      const has = (sel) => page.locator(sel).count();
      const snap = async (name) => { if (!phoneShots.has(name)) { phoneShots.add(name); await shot('phone-' + name, page); } };
      try {
        if (await has('#answer')) {
          const before = await page.locator('h2').first().textContent();
          if (i === 1) await snap(await has('.preview') ? 'slogan' : 'write');
          if (i === 2 && await has('text=I am stuck')) await page.click('text=I am stuck', quick);
          else {
            await page.fill('#answer', kind === 'sockit' ? JOKES[joke++ % JOKES.length] : `${JOKES[joke++ % JOKES.length].slice(0, 30)} ${joke}`, quick);
            await page.click('.big', quick);
          }
          await page.waitForFunction((t) => document.querySelector('h2')?.textContent !== t, before, { timeout: 3000 });
        } else if (await has('.pad')) {
          const under = await page.locator('.pad > g').count() > 1;
          const box = await page.locator('.pad').boundingBox();
          const at = (x, y) => [box.x + box.width * x, box.y + box.height * y];
          await page.click(`[aria-label="${under ? 'Thin' : 'Thick'} brush"]`, quick);
          for (let k = 0; k < 3; k++) {
            await page.mouse.move(...at(0.2 + k * 0.1, 0.2 + k * 0.2)); await page.mouse.down();
            for (let t = 1; t <= 14; t++) await page.mouse.move(...at(0.2 + k * 0.1 + t * 0.035, 0.45 + Math.sin(t / 2 + i + k) * (under ? 0.4 : 0.25)));
            await page.mouse.up();
          }
          await page.click('text=Undo', quick);
          if (i === 1) await snap(under ? 'layer' : 'draw');
          await page.click('.big', quick);
        } else if (await has('.dial')) {
          if (i === 0) await snap('clock');
          await page.locator('.dial').dispatchEvent('pointerdown'); await page.waitForTimeout(400 + i * 40);
          await page.locator('.dial').dispatchEvent('pointerdown');
        } else if (await has('#guess')) {
          await page.fill('#guess', String(50 + i * 37), quick); if (i === 0) await snap('number');
          await page.click('.big', quick);
        } else if (await has('.item')) {
          const more = page.locator('[aria-label^="One coin more"]');
          for (let c = 0; c < 5; c++) await more.nth((i + c * c) % await more.count()).click(quick);
          if (i === 0) await snap('market');
          await page.click('.big', quick);
        } else if (await has('.opt') && !await has('.pick')) {
          const opts = page.locator('.opt');
          if (await has('text=Send my medals')) {
            const count = await opts.count(); // a second tap on the same answer takes the medal back
            for (let m = 0; m < Math.min(3, count); m++) await opts.nth((i + m) % count).click(quick);
            if (i === 0) await snap('medals');
            await page.click('.big', quick);
          } else if (await has('.stakes')) {
            await opts.nth(i % await opts.count()).click(quick);
            await snap('bluff');
            await page.click(i % 2 ? 'text=I bet my other sock' : 'text=Just a hunch', quick);
          } else {
            await snap(await has('.faces') ? 'faces' : 'vote');
            await opts.nth((i * 7 + joke++) % await opts.count()).click(quick);
          }
        }
      } catch (e) { if (!/Timeout|not attached|detached/.test(e.message)) throw e; }
    }));
    await tv.waitForTimeout(80);
  }
  const must = {
    sockit: ['1-write', '1-vote', '1-result', '1-scores', '2-vote', '3-medals', '3-medalResult', '3-podium'],
    wool: ['1-write', '1-pick', '1-reveal', '2-reveal', '3-claim', '3-claimResult', '3-podium'],
    moth: ['quiz-play', 'quiz-result'],
    press: ['1-draw', '1-layer', '1-slogan', '1-parade', '1-market', '1-sold', '2-sold', '3-crown', '3-crowned', '3-podium'],
  }[kind];
  for (const r of must) assert.ok(seen.has(r), `${kind} ${n}: never saw ${r}`);
  if (kind === 'press') assert.ok((await state()).best.every((x) => x.d[0] && x.d[1]), 'both drawings arrived');
  const total = await tv.evaluate(() => Object.values(JSON.parse(localStorage.getItem('oddsocks.room')).game.score).reduce((a, b) => a + b));
  assert.ok(total > 100 * n, 'points were scored');
  const used = await tv.evaluate(() => JSON.parse(localStorage.getItem('oddsocks.used')).length);
  if (kind === 'sockit') assert.equal(used, (n <= 8 ? n : Math.ceil(n * 2 / 3)) * 2 + 1, 'played prompts are remembered');
  assert.ok(used > 1);
  await phones[0].page.waitForSelector('text=Play again');
  await shot('phone-end', phones[0].page);

  // A phone that lost its identity gets its seat back by using the same name.
  await phones[1].ctx.close();
  const back = await browser.newContext(); const page = await back.newPage(); watch(page, 'returning');
  await page.waitForTimeout(400);
  await page.goto(url); await page.fill('#name', NAMES[1]); await page.click('.big');
  await page.waitForSelector('text=points.');
  await phones[0].page.click('text=Pick another game');
  await tv.waitForSelector('.lobby');
  await phones[0].page.click('text=Everybody is in');
  await tv.waitForSelector('.intro');
  await tv.click('text=Menu'); await tv.click('text=Close this room');
  await page.waitForSelector('text=That room has closed');
  await tvCtx.close(); await back.close();
  for (const p of phones) await p.ctx.close().catch(() => {});
  console.log(`ok  ${kind}, ${n} players, full game in ${Math.round((Date.now() - started) / 1000)}s`);
}

const port = Number(process.env.PORT) || 8123;
const server = await serve(port);
const browser = await chromium.launch();
try {
  if (!live) await checkRules();
  // GAMES=wool,moth PLAYERS=4,12 picks what to play; one party at a time per game size.
  const kinds = (process.env.GAMES || 'sockit,wool,moth,press').split(',');
  const sizes = (process.env.PLAYERS || '4,12').split(',').map(Number);
  let failed = 0;
  for (const n of sizes) {
    await Promise.all(kinds.map((kind) => party(browser, kind, n, port, { reload: n === 4 && kind === 'sockit' })
      .catch((e) => { failed++; console.log('FAILED', e.message); })));
  }
  assert.equal(failed, 0);
  assert.deepEqual(errors, [], 'no browser errors');
} finally {
  await browser.close();
  server.close();
}
