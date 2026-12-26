// The first minutes of a new game (?prologue=1 with ?nogl unless SHOT_DIR is set): the prologue
// skipped by key, watched to the end by tap, the walk to Mara, her question, a call and the Journal.
// Usage: BASE_URL=http://127.0.0.1:8099 [CHROME_PATH=...] [SHOT_DIR=...] node tests/story-intro-browser.cjs
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const base = (process.env.BASE_URL || 'http://127.0.0.1:8123').replace(/\/$/, '');
const shots = process.env.SHOT_DIR;
const url = `${base}/?debug&seed=3&prologue=1${shots ? '&quality=low' : '&nogl'}`;

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || process.env.CHROME_BIN || undefined,
    args: ['--no-sandbox', '--enable-unsafe-swiftshader'] });
  const errors = [];
  try {
    for (const [width, height, touch] of [[1280, 720, false], [320, 640, true], [390, 844, true], [844, 390, true]]) {
      const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width, height }, hasTouch: touch, isMobile: touch });
      const page = await context.newPage();
      page.setDefaultTimeout(90000);
      page.on('pageerror', e => errors.push(e.message));
      page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
      const shot = async name => { if (shots) await page.screenshot({ path: `${shots}/${name}-${width}.png` }); };
      const ready = () => page.waitForFunction(() => window.__nc?.playerVehicles?.ready && !document.querySelector('#startBtn').disabled);
      const press = async selector => (touch ? page.locator(selector).tap() : page.locator(selector).click());
      const choice = text => press(`#dialogue-choices button:has-text("${text}")`);
      const inside = async selector => {
        const box = await page.locator(selector).boundingBox();
        assert.ok(box && box.x >= -1 && box.y >= -1 && box.x + box.width <= width + 1 && box.y + box.height <= height + 1,
          `${selector} ${JSON.stringify(box)} at ${width}`);
        return box;
      };

      await page.goto(url);
      await ready();
      // The start screen says why, with PLAY first and nothing to scroll for.
      assert.match(await page.locator('#premise').textContent(), /^You owe \$25,000/);
      assert.equal(await page.locator('#prologue-toggle').textContent(), 'Skip the prologue');
      assert.equal(await page.locator('#previously').isVisible(), false);
      await inside('#premise');
      await inside('#startBtn');
      await shot('title');
      await press('#startBtn');
      await page.waitForSelector('#prologue-play');
      assert.equal(await page.evaluate(() => document.activeElement.className), 'prologue-next');
      assert.equal(await page.locator('#walking .joystick:visible').count(), 0, 'no sticks over the film');
      for (const button of ['.prologue-next', '.prologue-play .ai-skip']) assert.ok((await inside(button)).height >= 44);
      await inside('.prologue-caption');
      await shot('prologue-1');

      if (!touch) {
        await page.keyboard.press('F1');
        assert.equal(await page.locator('#keyboard-help').isVisible(), false);
        await page.keyboard.press('Escape');
        await page.waitForFunction(() => !document.querySelector('#prologue-play') && __nc.heists.active()?.id === 'after-hours-ledger');
        assert.equal(await page.evaluate(() => __nc.caseState.data.prologue), 'skipped');
        // Once seen, a new game offers it instead of playing it.
        assert.equal(await page.evaluate(() => localStorage.getItem('neon-city-prologue-seen')), '1');
        console.log('passed skip', width, height);
        await context.close();
        continue;
      }

      const order = ['radio', 'city', 'debt', 'call'];
      for (const name of order.slice(1)) {
        // A beat also moves on by itself once its voice ends: tap only while still behind.
        if (await page.evaluate(([list, id]) => list.indexOf(__nc.cine().beat) < list.indexOf(id), [order, name])) await press('.prologue-next');
        await page.waitForFunction(([list, id]) => list.indexOf(__nc.cine()?.beat) >= list.indexOf(id), [order, name]);
        await page.waitForTimeout(shots ? 1500 : 100);
        await inside('.prologue-next');
        await inside('.prologue-caption');
        await shot('prologue-' + name);
      }
      assert.equal(await page.locator('.prologue-next').textContent(), 'Start');
      await press('.prologue-next');
      await page.waitForFunction(() => !document.querySelector('#prologue-play') && !document.querySelector('#hud').hidden);
      // No contract yet: a route to Mara and one line that says how to get there.
      await page.waitForFunction(() => /follow the blue line to Mara/i.test(document.querySelector('#hint-line').textContent));
      const start = await page.evaluate(() => ({ job: __nc.heists.active()?.id ?? null, to: __nc.waypoint()?.name, data: __nc.caseState.data.prologue }));
      assert.deepEqual(start, { job: null, to: 'Mara Chen', data: 'played' });
      await page.waitForTimeout(shots ? 1500 : 100);
      await inside('#hint-line');
      await shot('walk');

      // A reload before the job is taken leads to her again, and the title says so.
      await page.evaluate(() => __nc.saveGame());
      await page.reload();
      await ready();
      assert.equal(await page.locator('#premise').isVisible(), false);
      assert.match(await page.locator('#previously').textContent(), /Next: talk to Mara Chen/);
      await shot('previously');
      await press('#startBtn');
      assert.equal(await page.locator('#prologue-play').count(), 0, 'a saved run never sees it again');
      await page.waitForFunction(() => __nc.waypoint()?.name === 'Mara Chen' && !__nc.heists.active());

      await page.evaluate(() => { const npc = __nc.npcs.find(n => n.def.name === 'Mara Chen'); __nc.camera.position.set(npc.obj.position.x + 1.6, 1.7, npc.obj.position.z - 1.6); });
      await page.waitForFunction(() => /Tap Use to talk to Mara/.test(document.querySelector('#hint-line').textContent));
      await shot('talk');
      await press('#interact');
      await page.waitForFunction(() => __nc.session.panel === 'dialogue');
      assert.match(await page.locator('#dialogue-question').textContent(), /^Three buyers/);
      await choice('No civilians get hurt');
      await choice('What is my first move');
      await choice('Open The After-Hours Ledger');
      await page.waitForFunction(() => __nc.heists.stage()?.kind === 'objective' && __nc.session.panel === 'dialogue');
      await choice('I am ready');
      await page.waitForFunction(() => !__nc.session.blocked);
      assert.equal(await page.evaluate(() => __nc.waypoint()), null);
      assert.deepEqual(await page.evaluate(() => __nc.caseState.data.lessons.slice(0, 2)), ['walk', 'talk']);

      // A car is worth it now: the hint says so and Rook rings, never with the police on you.
      await page.evaluate(() => { __nc.wanted.addHeat(30, 'test'); __nc.camera.position.set(-70, 1.7, 26); });
      await page.waitForTimeout(3000);
      assert.equal(await page.locator('#story-call').isVisible(), false, 'no call during a chase');
      await page.evaluate(() => __nc.wanted.reset('test'));
      await page.waitForSelector('#story-call:not([hidden])');
      assert.match(await page.locator('#story-call').textContent(), /Rook.*Parked cars are free/s);
      await page.waitForTimeout(300);
      await inside('#story-call');
      assert.equal(await page.locator('#hint-line').isVisible(), false, 'one card at a time');
      await shot('call');
      await press('#story-call-end');
      assert.equal(await page.locator('#story-call').isVisible(), false);
      await page.waitForFunction(() => /Too far to walk/.test(document.querySelector('#hint-line').textContent));
      await shot('drive');

      // The Journal: what has been said, who is who, and the voicemail again.
      await press('#phone-open');
      await page.waitForFunction(() => __nc.session.panel === 'phone');
      // A text that just came in opens its own thread; Home leads to the apps from there too.
      if (!await page.locator('#phone-journal').isVisible()) await press('#phone-home');
      await press('#phone-journal');
      const journal = await page.locator('#phone-journal-app').textContent();
      assert.match(journal, /You told Mara nobody gets hurt\./);
      assert.match(journal, /Who wanted my debt\?/);
      assert.match(journal, /Mara Chen · club owner/);
      assert.doesNotMatch(journal, /Quarto/);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await shot('journal');
      await press('#phone-journal-app button:has-text("voicemail")');
      console.log('passed', width, height);
      await context.close();
    }
    // A controller: A is Next, B skips, D-pad down hangs up. Then an old save, which never sees any of it.
    {
      const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 1280, height: 720 } });
      await context.addInitScript(() => {
        window.__pad = [];
        navigator.getGamepads = () => [{ index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0],
          buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: window.__pad.includes(i), value: +window.__pad.includes(i) })) }];
      });
      const page = await context.newPage();
      page.setDefaultTimeout(90000);
      page.on('pageerror', e => errors.push(e.message));
      const ready = () => page.waitForFunction(() => window.__nc?.playerVehicles?.ready && !document.querySelector('#startBtn').disabled);
      const frames = () => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
      const pad = async button => {
        await page.evaluate(b => { window.__pad = [b]; }, button); await frames();
        await page.evaluate(() => { window.__pad = []; }); await frames();
      };
      await page.goto(`${base}/?debug&seed=3&prologue=1&nogl`);
      await ready();
      await page.locator('#startBtn').click();
      await page.waitForSelector('#prologue-play');
      const beat = await page.evaluate(() => __nc.cine().beat);
      await pad(0);
      await page.waitForFunction(b => __nc.cine() && __nc.cine().beat !== b, beat);
      await pad(1);
      await page.waitForFunction(() => !document.querySelector('#prologue-play') && __nc.heists.active()?.id === 'after-hours-ledger');
      assert.equal(await page.evaluate(() => __nc.caseState.data.prologue), 'skipped');
      await page.evaluate(() => { document.querySelector('#skip-voicemail').click(); __nc.calls().ring('rook-car'); });
      await page.waitForSelector('#story-call:not([hidden])');
      await pad(13);
      await page.waitForFunction(() => document.querySelector('#story-call').hidden);

      // The record of a version that had no prologue: no field for it, but a game that has begun.
      await page.evaluate(() => {
        __nc.saveGame();
        const save = JSON.parse(localStorage.getItem('neon-city-save-v1'));
        const strip = o => { if (o && typeof o === 'object') { delete o.prologue; delete o.lessons; delete o.calls; delete o.read; Object.values(o).forEach(strip); } };
        strip(save.ext ?? save);
        window.addEventListener('pagehide', () => localStorage.setItem('neon-city-save-v1', JSON.stringify(save)));
      });
      await page.reload();
      await ready();
      assert.equal(await page.evaluate(() => __nc.caseState.data.prologue), null);
      assert.equal(await page.locator('#prologue-toggle').isVisible(), false);
      await page.locator('#startBtn').click();
      await page.waitForFunction(() => !document.querySelector('#hud').hidden);
      assert.equal(await page.locator('#prologue-play').count(), 0);
      assert.equal(await page.evaluate(() => __nc.heists.active()?.id), 'after-hours-ledger');
      console.log('passed controller and old save');
      await context.close();
    }
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exit(1); });
