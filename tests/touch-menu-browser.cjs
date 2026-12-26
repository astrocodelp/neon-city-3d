// A quiet phone screen: on a calm walk only the sticks, Jump, the weapon and Menu are there, the rest comes when it can be used.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:8123';
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ['--no-sandbox', '--enable-unsafe-swiftshader'] });
  const errors = [];
  try {
    await Promise.all([[390, 844], [844, 390], [320, 640]].filter(([w]) => !process.env.WIDTH || +process.env.WIDTH === w).map(async ([width, height]) => {
      const page = await browser.newPage({ serviceWorkers: 'block', viewport: { width, height }, hasTouch: true, isMobile: true, deviceScaleFactor: process.env.SHOT_DIR ? 2 : 1 });
      page.setDefaultTimeout(60000);
      page.on('pageerror', error => errors.push(error.message));
      page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
      const shot = name => process.env.SHOT_DIR && page.screenshot({ path: `${process.env.SHOT_DIR}/menu-${width}-${name}.png` });
      const seen = () => page.evaluate(() => [...document.querySelectorAll('#walking .street-buttons button, #actions button')]
        .filter(el => { const r = el.getBoundingClientRect(); return r.width > 1 && getComputedStyle(el).visibility === 'visible'; }).map(el => el.id).sort());
      await page.goto(BASE + '/?debug' + (process.env.SHOT_DIR ? '' : '&nogl'));
      await page.waitForFunction(() => window.__nc?.venues && !document.querySelector('#startBtn').disabled);
      await page.tap('#startBtn');
      await page.waitForFunction(() => window.__ncGameplay && !__nc.session.blocked);
      await page.evaluate(() => {
        document.querySelector('.ai-skip')?.click();
        // Away from people, cars and doors, with nothing pending.
        __nc.camera.position.set(4, __nc.camera.position.y, 60);
      });
      await page.waitForFunction(() => document.querySelector('#interact-prompt').hidden);
      const calm = (await seen()).filter(id => !['heist-open', 'phone-open'].includes(id)); // those two only when they are the next step
      await shot('calm');
      assert.deepEqual(calm, ['jump-brake', 'more-open', 'toggleWeapon']);
      await page.locator('#toggleWeapon').tap();
      await page.waitForFunction(() => document.body.classList.contains('armed'));
      assert.equal(await page.locator('#fireWeapon').isVisible(), true);
      assert.equal(await page.locator('#reload').isVisible(), false, 'a full magazine needs no Reload');
      const at = await page.locator('#fireWeapon').boundingBox();
      await page.locator('#fireWeapon').tap();
      await page.waitForFunction(() => __nc.combat.ammo < __nc.combat.mag);
      await page.locator('#reload').waitFor();
      assert.deepEqual(await page.locator('#fireWeapon').boundingBox(), at, 'nothing moves when Reload comes');
      await shot('armed');

      const menu = page.locator('#more-open');
      await menu.tap();
      assert.equal(await menu.getAttribute('aria-expanded'), 'true');
      for (const id of ['heist-open', 'phone-open', 'photo-open', 'pause-game']) {
        const box = await page.locator('#' + id).boundingBox();
        assert.ok(box.height >= 44 && box.width >= 44 && box.y + box.height <= height, `${id} ${JSON.stringify(box)}`);
      }
      await page.waitForTimeout(250); await shot('open');
      await page.touchscreen.tap(width / 2, height * .45);
      assert.equal(await menu.getAttribute('aria-expanded'), 'false', 'a touch on the city closes it');
      await menu.tap(); await page.locator('#pause-game').tap();
      await page.waitForFunction(() => __nc.session.blocked);
      await page.tap('#startBtn');
      await page.waitForFunction(() => !__nc.session.blocked);
      assert.equal(await menu.getAttribute('aria-expanded'), 'false');
      console.log(`PASS ${width}x${height}: calm ${calm.length} buttons`);
      await page.close();
    }));
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exit(1); });
