// The case in the real game (?nogl unless SHOT_DIR is set): the first question, the plan talk face to
// face, a skip by button, key and tap, Continue naming the step, and results that fit the answer.
// Usage: BASE_URL=http://127.0.0.1:8099 [CHROME_PATH=...] [SHOT_DIR=...] node tests/story-case-browser.cjs
const { chromium } = require('playwright');
const openTray = require('./lib/tray.cjs');
const assert = require('node:assert/strict');
const base = (process.env.BASE_URL || 'http://127.0.0.1:8123').replace(/\/$/, '');
const shots = process.env.SHOT_DIR;

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || process.env.CHROME_BIN || undefined,
    args: ['--no-sandbox', '--enable-unsafe-swiftshader'] });
  const errors = [];
  try {
    for (const [width, height, touch] of [[1280, 720, false], [320, 640, true], [390, 844, true], [844, 390, true]]) {
      const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch });
      const page = await context.newPage();
      page.setDefaultTimeout(90000);
      page.on('pageerror', e => errors.push(e.message));
      const shot = async name => { if (shots) await page.screenshot({ path: `${shots}/${name}-${width}.png` }); };
      const ready = () => page.waitForFunction(() => window.__nc?.playerVehicles?.ready && !document.querySelector('#startBtn').disabled);
      const press = async selector => (await openTray(page, selector), touch ? page.locator(selector).tap() : page.locator(selector).click());
      const choice = text => press(`#dialogue-choices button:has-text("${text}")`);
      const open = () => page.waitForFunction(() => __nc.session.panel === 'dialogue');
      const shut = () => page.waitForFunction(() => document.querySelector('#dialogue').hidden && !__nc.session.blocked);
      // Every choice is inside the panel's scroll, and the panel is inside the screen.
      const fits = async () => {
        const box = await page.locator('#dialogue').boundingBox();
        assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.width <= width + 1 && box.y + box.height <= height + 1, `dialogue ${JSON.stringify(box)} at ${width}`);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      };

      await page.goto(`${base}/?debug&seed=3${shots ? '&quality=low' : '&nogl'}`);
      await ready();
      await press('#startBtn');
      await page.waitForFunction(() => !!__nc.heists.active());
      assert.equal(await page.locator('#heist-open').getAttribute('data-next'), null, 'a contract is running: Heists is not the next step');
      if (touch && width < 480) assert.match(await page.evaluate(() => getComputedStyle(document.querySelector('#debt-hud'), '::before').content), /DEBT/);

      // The plan, from the ring beside Mara.
      await page.evaluate(() => { const s = __nc.heists.stage(); __nc.camera.position.set(s.x + 0.6, 1.7, s.z + 2.6); });
      await page.waitForTimeout(500);
      if (touch) await press('#interact'); else await page.keyboard.press('e');
      await open();
      await page.waitForTimeout(800);
      assert.match(await page.locator('#dialogue-text').textContent(), /^Mara Chen\. I run Violet Hour/);
      assert.match(await page.locator('#dialogue-speaker').textContent(), /Mara Chen — Club owner/);
      assert.equal(await page.locator('#dialogue-say').isVisible(), false);
      assert.equal(await page.locator('.ai-brief:not(.leaving)').count(), 0, 'no voicemail over her own words');
      await fits();
      await shot('plan');
      await choice('Why does this matter');
      assert.match(await page.locator('#dialogue-text').textContent(), /signed your name/);
      await choice('Walk me through it');
      assert.match(await page.locator('#dialogue-text').textContent(), /guest list/);
      await fits();
      await shot('plan-how');
      if (touch) await choice('Skip the plan'); else await page.keyboard.press('Escape');
      await shut();
      await page.waitForFunction(() => /Next: Photograph the guest list/.test(document.querySelector('#narrative').textContent));
      assert.equal(await page.evaluate(() => __nc.heists.get('after-hours-ledger').stage), 1);
      if (!touch) {
        assert.equal(await page.locator('#goal-line').textContent(), 'Debt $25,000 · owner unknown. Find out who bought it.');
      }
      await shot('after-plan');

      // Continue names the contract and its step, on the title and in the first message.
      await page.evaluate(() => __nc.saveGame());
      await page.reload();
      await ready();
      assert.equal(await page.locator('#continue-step').textContent(), 'The After-Hours Ledger, step 2 of 6: Photograph the guest list.');
      await shot('continue');
      await press('#startBtn');
      await page.waitForFunction(() => /After-Hours Ledger, step 2 of 6/.test(document.querySelector('#narrative').textContent));

      // Her first question is on screen; an answer given before the first task is what counts.
      await page.evaluate(() => __nc.story.openDialogue({ def: { name: 'Mara Chen' } }));
      await open();
      assert.match(await page.locator('#dialogue-question').textContent(), /^Three buyers want my ledger/);
      assert.match(await page.locator('#dialogue-text').textContent(), /^You came back/);
      await fits();
      await shot('question');
      await choice('No civilians get hurt');
      assert.equal(await page.locator('#dialogue-question').isVisible(), false);
      await press('#dialogue-close');
      await shut();

      // Finish the job: the results say what it proved and pay for the promise.
      const before = await page.evaluate(() => __nc.state.money);
      await page.evaluate(async () => {
        const data = __nc.heists.serialize();
        data.progress['after-hours-ledger'].stage = 5;
        data.heat = 0;
        __nc.wanted.reset('test');
        __nc.heists.restore(data);
        const s = __nc.heists.stage();
        __nc.camera.position.set(s.x + 1, 1.7, s.z + 1.5);
      });
      await page.waitForTimeout(500);
      if (touch) await press('#interact'); else await page.keyboard.press('e');
      await page.waitForSelector('.heist-results .heist-found');
      assert.match(await page.locator('.heist-found').textContent(), /the fourth is mine\.You kept it quiet\. Mara added \$250\./);
      assert.equal(await page.evaluate(() => __nc.state.money) - before, 2500 + 500 + 250);
      await page.locator('.heist-found').scrollIntoViewIfNeeded();
      await shot('results');
      assert.equal(await page.locator('#news-headline').textContent(), 'Break-in at Mara Chen’s club');
      await press('#heist-journal .heist-close');
      await page.waitForFunction(() => !__nc.heistUI.isOpen());
      await page.waitForSelector('#heist-open[data-next]'); // nothing running: Heists is next
      if (touch) await press('#heist-open'); else await page.keyboard.press('h'); // the mouse is captured
      await page.waitForSelector('#heist-journal .heist-stake');
      await shot('heists');
      await page.locator('.heist-card button:has-text("Accept contract")').first().click();

      // Taken from the fixer in person, a contract goes straight on to the plan.
      await page.evaluate(() => { __nc.heists.abandon(); const npc = __nc.npcs.find(n => n.def.name === 'Patch'); __nc.camera.position.set(npc.obj.position.x - 2.4, 1.7, npc.obj.position.z + 0.8); });
      await page.waitForTimeout(800); // people near the camera are drawn from the next frames
      await page.evaluate(() => __nc.story.openDialogue({ def: { name: 'Patch' } }));
      await open();
      await choice('Give me the container job');
      await choice('Open Harbor Ghost');
      await page.waitForFunction(() => __nc.heists.stage()?.kind === 'objective' && /^Patch\. /.test(document.querySelector('#dialogue-text').textContent));
      await page.waitForTimeout(800);
      await fits();
      // Face to face even from closer than a step, and the old "check Heists" lead is gone.
      assert.ok(await page.evaluate(() => {
        const c = __nc.camera, n = __nc.npcs.find(n => n.def.name === 'Patch').obj.position;
        const off = Math.atan2(c.position.x - n.x, c.position.z - n.z) - c.rotation.y;
        return Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) < 0.4;
      }), 'the plan talk faces the fixer');
      assert.doesNotMatch(await page.locator('#narrative:visible').allTextContents().then(t => t.join('')), /Check Heists/);
      await shot('patch-plan');
      await choice('I am ready');
      await shut();
      console.log('passed', width, height);
      await context.close();
    }
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exit(1); });
