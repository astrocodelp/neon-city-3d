const { chromium } = require('playwright');
const assert = require('node:assert/strict');

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH,
    args: ['--no-sandbox', '--enable-unsafe-swiftshader'],
  });
  try {
    for (const touch of [false, true]) {
      const page = await browser.newPage({
        viewport: touch ? {width: 320, height: 640} : {width: 960, height: 540},
        hasTouch: touch,
      });
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      const url = process.env.BASE_URL + '/?debug&nogl';
      const action = (id, key) => touch ? page.tap(id) : page.keyboard.press(key);
      async function openCasino() {
        await page.goto(url);
        await page.waitForFunction(() => window.__nc?.venues);
        await page.locator('#startBtn')[touch ? 'tap' : 'click']();
        await page.evaluate(() => document.querySelector('.ai-skip')?.click());
        await page.evaluate(() => __nc.camera.position.set(-22.6, __nc.camera.position.y, 15));
        await page.waitForFunction(() => __nc.venues.near?.file === 'Neon_Casino');
        await action('#door', 'e');
        await page.waitForFunction(() => __nc.venues.current?.door.file === 'Neon_Casino');
        await action('#service', 'r');
        await page.locator('#casino').waitFor();
      }

      await openCasino();
      assert(await page.evaluate(() => __nc.session.panel === 'casino' && !__nc.venues.blocked(0, 4)));
      assert(await page.evaluate(() => {
        const {renderer, venues, camera} = __nc;
        renderer.render(venues.current.room, camera);
        return renderer.info.render.calls > 0;
      }));
      await page.locator('#casino-play').click();
      assert.equal(await page.locator('#casino-board .casino-card').count(), 3);
      await action('#casino-close', 'Escape');
      await page.evaluate(() => __nc.camera.position.set(-2.7, 1.7, .8));
      await page.waitForFunction(() => document.querySelector('#service').textContent.includes('Blackjack'));
      assert(await page.evaluate(() => !__nc.venues.blocked(-2.7, .8)));
      await action('#service', 'e');
      await page.locator('#casino').waitFor();
      assert.equal(await page.locator('#casino-game').inputValue(), 'blackjack');
      await page.locator('#casino-play').click();
      if (await page.locator('#casino-stand').isVisible()) await page.locator('#casino-stand').click();
      assert.match(await page.locator('#casino-status').textContent(), /returned/);
      await action('#casino-close', 'Escape');
      await page.evaluate(() => __nc.camera.position.set(2.7, 1.7, .8));
      await page.waitForFunction(() => document.querySelector('#service').textContent.includes('Poker'));
      assert(await page.evaluate(() => !__nc.venues.blocked(2.7, .8)));
      await action('#service', 'e');
      await page.locator('#casino').waitFor();
      assert.equal(await page.locator('#casino-game').inputValue(), 'poker');
      await page.locator('#casino-play').click();
      const cards = await page.locator('#casino-board button').allTextContents();
      assert.equal(cards.length, 5);
      await openCasino();
      assert.deepEqual(await page.locator('#casino-board button').allTextContents(), cards);
      await page.locator('#casino-board button').first().click();
      await page.locator('#casino-draw').click();
      assert.equal(await page.locator('#casino-board .casino-card').first().textContent(), cards[0]);
      await action('#casino-close', 'Escape');
      await page.locator('#casino').waitFor({state: 'hidden'});
      await page.evaluate(() => __nc.camera.position.copy(__nc.venues.current.spawn));
      await page.waitForFunction(() => !document.querySelector('#door').hidden);
      await action('#door', 'e');
      await page.waitForFunction(() => !__nc.venues.current);
      assert.deepEqual(errors, []);
      await page.close();
      console.log((touch ? 'Touch' : 'Desktop') + ' casino flow passed');
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
