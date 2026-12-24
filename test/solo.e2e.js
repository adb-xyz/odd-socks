// One person tries the game alone: simulated players do the rest. Runs in the emulators.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { serve } from './serve.js';
const { chromium } = createRequire(import.meta.url)('playwright');
const port = Number(process.env.PORT || 8390);
const live = process.env.LIVE;
const shots = process.env.SHOTS;
const bin = process.env.BIN; // link: an encrypted game file, with its key in KEY
const phone = process.env.PHONE; // on a phone instead of a computer
if (shots) mkdirSync(shots, { recursive: true });
const server = await serve(port);
const browser = await chromium.launch();
const errors = [];
try {
  const tv = await browser.newPage({ viewport: phone ? { width: 390, height: 780 } : { width: 1440, height: 810 }, hasTouch: Boolean(phone), isMobile: Boolean(phone) });
  if (bin && !live) await tv.route('**/temporary-pack/pack.bin', (r) => r.fulfill({ path: bin, headers: { 'access-control-allow-origin': '*' } })); // link
  tv.on('pageerror', (e) => errors.push(e.message));
  const shot = async (name) => { if (shots) { await tv.waitForTimeout(500); await tv.screenshot({ path: `${shots}/solo-${name}.png` }); } };
  await tv.goto(live || `http://localhost:${port}/?emu=1${process.env.KEY ? '#g=' + process.env.KEY : ''}`);
  if (process.env.PACK) { await tv.setInputFiles('#pack', process.env.PACK); await tv.waitForSelector('text=Open een kamer'); }
  const go = process.env.KEY ? 'text=Speel alleen' : '.solo-try'; // link
  await tv.waitForSelector(go);
  await shot('title');
  await tv.click(go);
  const me = tv.frameLocator('.solo-phone');
  await me.locator('.opt').first().click({ timeout: 30000 });
  await tv.waitForFunction(() => document.querySelectorAll('.peg').length === 5);
  await shot('lobby');
  if (process.env.GAME) await me.locator('.opt.pick').nth(Number(process.env.GAME)).click();
  await me.locator('text=Iedereen is er').click();
  const state = () => tv.evaluate(() => { const g = JSON.parse(localStorage.getItem('fagots.room')).game; return g && { phase: g.phase, mode: g.rounds[g.round - 1].kind, round: g.round }; });
  const seen = new Set();
  let reloaded = false;
  for (const end = Date.now() + 280000; ;) {
    assert.ok(Date.now() < end, 'took too long');
    const s = await state();
    if (!s) { await tv.waitForTimeout(100); continue; }
    if (s.phase === 'podium') break;
    if (!seen.has(`${s.mode}-${s.phase}`)) { seen.add(`${s.mode}-${s.phase}`); if (/write|guess|result/.test(s.phase)) await shot(`${s.mode}-${s.phase}`); }
    if (!reloaded && s.phase === 'guess' && s.round === 2) { reloaded = true; await tv.reload(); await tv.click('text=Terug naar kamer'); await tv.waitForSelector('.solo-phone'); continue; }
    if (/intro|look|result|scores/.test(s.phase)) { await tv.keyboard.press('ArrowRight'); await tv.waitForTimeout(120); continue; }
    try {
      if (await me.locator('#answer').count()) { await me.locator('#answer').fill(`Ikzelf ${Date.now() % 9999}`, { timeout: 800 }); await me.locator('.big').click({ timeout: 800 }); }
      else if (await me.locator('#guess').count()) { await me.locator('#guess').fill('50', { timeout: 800 }); await me.locator('.big').click({ timeout: 800 }); }
      else if (await me.locator('.opt:not(.pick)').count()) await me.locator('.opt').first().click({ timeout: 800 });
    } catch (e) { if (!/Timeout|detached|attached/.test(e.message)) throw e; }
    await tv.waitForTimeout(150);
  }
  await shot('podium');
  const total = await tv.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('fagots.room')).game.score).length);
  assert.equal(total, 5);
  await tv.click('text=Menu'); await tv.click('text=Sluit deze kamer');
  await tv.waitForSelector(go);
  assert.equal(await tv.locator('.solo-phone').count(), 0);
  assert.deepEqual(errors, []);
  console.log(`ok  solo, ${[...new Set([...seen].map((x) => x.split('-')[0]))].join(', ')}`);
} catch (e) { console.log('FAILED', e.message, errors); process.exitCode = 1; }
await browser.close();
process.exit();
