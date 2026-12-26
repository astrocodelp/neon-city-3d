// Health comes back after a calm minute; an injection is found on the street and keeps harm away for 30 seconds.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:8123';
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ['--no-sandbox', '--enable-unsafe-swiftshader'] });
  const errors = [];
  try {
    for (const touch of [false, true]) {
      const page = await browser.newPage({ serviceWorkers: 'block', ...(touch ? { viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true } : { viewport: { width: 1100, height: 700 } }) });
      page.setDefaultTimeout(60000);
      page.on('pageerror', error => errors.push(error.message));
      page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
      await page.goto(BASE + '/?debug');
      await page.waitForFunction(() => window.__nc?.venues && !document.querySelector('#startBtn').disabled);
      await page[touch ? 'tap' : 'click']('#startBtn');
      await page.waitForFunction(() => window.__ncGameplay && !__nc.session.blocked);
      await page.evaluate(() => { document.querySelector('.ai-skip')?.click(); __nc.heists.abandon(); __nc.state.health = 40; });
      await page.waitForFunction(() => __ncGameplay.injections.views[0].id);
      await page.evaluate(() => { const at = __ncGameplay.injections.views[0]; __nc.camera.position.set(at.x, __nc.camera.position.y, at.z); });
      await page.waitForFunction(() => __ncGameplay.commerce.bag.shot === 1);
      assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('neon-city-save-v1')).commerce.bag.shot), 1, 'saved');
      assert.ok(await page.evaluate(() => __ncGameplay.injections.views[0].gone), 'the place is empty until the restock');
      if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/shot-${touch ? 'phone' : 'desk'}.png` });
      if (touch) { await page.locator('#inject').tap(); } else await page.keyboard.press('j');
      await page.waitForFunction(() => __ncGameplay.vitals.immune);
      const [health, after, note] = await page.evaluate(() => {
        const was = __nc.state.health; __nc.damagePlayer(20, 'Test');
        return [was, __nc.state.health, document.querySelector('#health-note').textContent];
      });
      assert.ok(health >= 65 && health <= 66, String(health));
      assert.equal(after, health);
      assert.match(note, /^\d+ s$/);
      if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/immune-${touch ? 'phone' : 'desk'}.png` });
      // The rest of the half minute, then the calm minute, run by hand.
      const [immune, grown] = await page.evaluate(() => {
        for (let i = 0; i < 310; i++) __ncGameplay.vitalsStep(.1);
        const immune = __ncGameplay.vitals.immune; __nc.damagePlayer(5, 'Test');
        if (__nc.state.health >= 100) throw new Error('harm counts again once it wears off');
        __nc.state.health = 30;
        for (let i = 0; i < 700; i++) __ncGameplay.vitalsStep(.1);
        return [immune, __nc.state.health];
      });
      assert.equal(immune, false);
      assert.ok(grown > 31 && grown < 36, String(grown));
      console.log(`PASS health and injections, ${touch ? 'phone' : 'keyboard'}`);
      await page.close();
    }
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exit(1); });
