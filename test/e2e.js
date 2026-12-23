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

async function party(browser, n, port, { reload = false } = {}) {
  const tvCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const tv = await tvCtx.newPage();
  watch(tv, 'tv');
  const shot = async (name, page = tv) => shots && page.screenshot({ path: `${shots}/${n}-${name}.png` });
  // Nothing on the TV may fall off the screen or out of its card.
  const fits = async (name) => {
    const bad = await tv.evaluate(() => [...document.querySelectorAll('.scene > *, .corner, .corner > *, .table > div, .crew > div, .peg, .btn, .label > *')].flatMap((el) => {
      if (el.matches('.bubble, .stamp')) return [];
      const r = el.getBoundingClientRect();
      const box = el.parentElement.closest('.corner, .label')?.getBoundingClientRect() || { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
      return r.left < box.left - 8 || r.top < box.top - 2 || r.right > box.right + 8 || r.bottom > box.bottom + 2 ? [`${el.className}: ${el.textContent.slice(0, 40)}`] : [];
    }));
    assert.deepEqual(bad, [], `${n} players, ${name}: does not fit`);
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
  await phones[0].page.click('text=Everybody is in');

  const seen = new Set();
  let joke = 0; let reloaded = false;
  const phase = () => tv.evaluate(() => { const g = JSON.parse(localStorage.getItem('oddsocks.room')).game; return g && `${g.round}-${g.phase}`; });
  const started = Date.now();
  let previous = '';
  for (;;) {
    assert.ok(Date.now() - started < 150000, 'game took too long, stuck at ' + previous);
    const p = await phase();
    if (p && p !== previous) {
      previous = p;
      if (!seen.has(p)) { seen.add(p); await tv.waitForTimeout(p.endsWith('result') || p.endsWith('Result') ? 1500 : p.endsWith('scores') || p.endsWith('podium') ? 1600 : 500); await fits(p); await shot(p); }
    }
    if (!p) { await tv.waitForTimeout(50); continue; }
    if (p.endsWith('podium')) break;
    if (/intro|show|result|Result|scores/.test(p)) { await tv.keyboard.press('ArrowRight'); await tv.waitForTimeout(60); continue; }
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
    await Promise.all(phones.map(async ({ name, page }, i) => {
      if (await page.locator('#answer').count()) {
        const label = await page.locator('.count span').first().textContent();
        const k = `${p}-${name}`;
        if (i === 1 && !seen.has('w' + p)) { seen.add('w' + p); await shot('phone-write', page); }
        try {
          if (i === 2 && !seen.has(k)) { seen.add(k); await page.click('text=I am stuck', { timeout: 1500 }); } else {
            await page.fill('#answer', JOKES[joke++ % JOKES.length], { timeout: 1500 });
            await page.click('.big', { timeout: 1500 });
          }
          await page.waitForFunction((l) => document.querySelector('.count span')?.textContent !== l, label, { timeout: 3000 });
        } catch (e) { if (!/Timeout/.test(e.message)) throw e; }
      } else if (await page.locator('.opt').count()) {
        const opts = page.locator('.opt');
        const medals = await page.locator('.sticky').count();
        try {
          if (medals) {
            for (let m = 0; m < 3; m++) await opts.nth((i + m) % await opts.count()).click({ timeout: 1500 });
            if (i === 0) await shot('phone-medals', page);
            await page.click('.big', { timeout: 1500 });
          } else {
            if (!seen.has('vote')) { seen.add('vote'); await shot('phone-vote', page); }
            await opts.nth(i % await opts.count()).click({ timeout: 1500 });
          }
        } catch (e) { if (!/Timeout/.test(e.message)) throw e; }
      }
    }));
    await tv.waitForTimeout(80);
  }
  for (const r of ['1-write', '1-vote', '1-result', '1-scores', '2-vote', '3-medals', '3-medalResult', '3-podium']) assert.ok(seen.has(r), `${n}: never saw ${r}`);
  const total = await tv.evaluate(() => Object.values(JSON.parse(localStorage.getItem('oddsocks.room')).game.score).reduce((a, b) => a + b));
  assert.ok(total > 1000 * n, 'points were scored');
  const used = await tv.evaluate(() => JSON.parse(localStorage.getItem('oddsocks.used')).length);
  assert.equal(used, (n <= 8 ? n : Math.ceil(n * 2 / 3)) * 2 + 1, 'played prompts are remembered');
  await phones[0].page.waitForSelector('text=Play again');
  await shot('phone-end', phones[0].page);

  // A phone that lost its identity gets its seat back by using the same name.
  await phones[1].ctx.close();
  const back = await browser.newContext(); const page = await back.newPage(); watch(page, 'returning');
  await page.waitForTimeout(400);
  await page.goto(url); await page.fill('#name', NAMES[1]); await page.click('.big');
  await page.waitForSelector('text=points.');
  await phones[0].page.click('text=Play again');
  await tv.waitForSelector('.intro');
  await tv.click('text=Menu'); await tv.click('text=Close this room');
  await page.waitForSelector('text=That room has closed');
  await tvCtx.close(); await back.close();
  for (const p of phones) await p.ctx.close().catch(() => {});
  console.log(`ok  ${n} players, full game in ${Math.round((Date.now() - started) / 1000)}s`);
}

const port = 8123;
const server = await serve(port);
const browser = await chromium.launch();
try {
  if (!live) await checkRules();
  const sizes = (process.env.PLAYERS || '4,12').split(',').map(Number);
  await Promise.all(sizes.map((n) => party(browser, n, port, { reload: n === 4 })));
  assert.deepEqual(errors, [], 'no browser errors');
} finally {
  await browser.close();
  server.close();
}
