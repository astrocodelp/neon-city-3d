const { chromium } = require('playwright');
const openTray = require('./lib/tray.cjs');
const assert = require('node:assert/strict');

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH,
    args: ['--no-sandbox', '--enable-unsafe-swiftshader'],
  });
  try {
    for (const touch of [false, true]) {
      const page = await browser.newPage({
        viewport: touch ? {width: 320, height: 640} : {width: 1000, height: 750},
        hasTouch: touch,
      });
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      const click = async selector => { await openTray(page, selector); await page.locator(selector)[touch ? 'tap' : 'click'](); };
      const action = (id, key) => touch ? click(id) : page.keyboard.press(key);
      const boot = async () => {
        await page.goto(process.env.BASE_URL + '/?debug&nogl');
        await page.waitForFunction(() => window.__nc?.venues);
        await click('#startBtn');
        await page.evaluate(() => document.querySelector('.ai-skip')?.click());
      };
      async function enterLoft() {
        await page.evaluate(() => __nc.camera.position.set(22.6, __nc.camera.position.y, 46));
        await page.waitForFunction(() => __nc.venues.near?.file === 'Skyline_Loft');
        await action('#door', 'e');
        await page.waitForFunction(() => __nc.venues.current?.door.file === 'Skyline_Loft');
      }
      const sofaColor = () => page.evaluate(() => {
        let color;
        __nc.venues.current.model.traverse(object => {
          if (object.material?.name === 'Sofa fabric') color = object.material.color.getHex();
        });
        return color;
      });
      const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('neon-city-save-v1')));

      await boot();
      await action('#phone-open', 'p');
      assert(await page.locator('#phone').isVisible());
      await click('#phone-gps'); // the phone opens on its home screen
      if (!touch) { // Escape goes app, home, closed
        await page.keyboard.press('Escape');
        assert(await page.locator('#phone-home-app').isVisible());
        await page.keyboard.press('Escape');
        assert.equal(await page.locator('#phone').isVisible(), false);
        await page.keyboard.press('p');
        await click('#phone-gps');
      }
      const before = await page.locator('#phone-map').evaluate(canvas => canvas.toDataURL());
      await page.locator('#phone-destination').selectOption('Skyline_Loft');
      await click('#phone-route');
      assert.match(await page.locator('#phone-directions').textContent(), /Glassline Loft · \d+ m/);
      assert.notEqual(await page.locator('#phone-map').evaluate(canvas => canvas.toDataURL()), before);
      await click('#phone-clear');
      assert.match(await page.locator('#phone-directions').textContent(), /Select a home/);
      await click('#phone-properties');
      const loft = page.locator('.phone-listing').filter({hasText: 'Glassline Loft'});
      const buy = loft.getByRole('button', {name: /Buy/});
      await buy[touch ? 'tap' : 'click']();
      assert.match(await page.locator('#phone-status').textContent(), /costs/);
      await page.evaluate(() => { __nc.state.money = 1000; });
      await buy[touch ? 'tap' : 'click']();
      assert.equal((await saved()).state.money, 150);
      assert.equal((await saved()).homes.loft, true);

      await loft.getByRole('button', {name: 'Directions'})[touch ? 'tap' : 'click']();
      await action('#phone-close', 'p'); // Escape now steps back to the home screen first
      assert.match(await page.locator('#phone-navigation').textContent(), /Glassline Loft/);
      await enterLoft();
      const original = await sofaColor();
      assert.equal(typeof original, 'number');
      await action('#venue-phone', 'p');
      await click('#phone-properties');
      await loft.getByRole('button', {name: 'Customize'})[touch ? 'tap' : 'click']();
      await page.locator('#phone-furniture select[name="sofa"]').selectOption('rose');
      await page.locator('#phone-furniture select[name="rug"]').selectOption('sage');
      await click('#phone-furniture button[type="submit"]');
      assert.match(await page.locator('#phone-status').textContent(), /Furniture saved/);
      assert.equal(await sofaColor(), 0xb05e74);
      await boot();
      await enterLoft();
      assert.equal(await sofaColor(), 0xb05e74);
      assert.equal((await saved()).homes.furniture.Skyline_Loft.rug, 'sage');
      assert.deepEqual(errors, []);
      console.log((touch ? 'Touch' : 'Desktop') + ' phone GPS, purchases and furniture passed');
      await page.close();
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
