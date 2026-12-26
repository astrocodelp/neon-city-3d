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
      const page = await browser.newPage({viewport: touch ? {width: 320, height: 640} : {width: 1000, height: 750}, hasTouch: touch});
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      const press = locator => locator[touch ? 'tap' : 'click']();
      const click = async selector => { if (touch) await openTray(page, selector); await press(page.locator(selector)); };
      const action = (selector, key) => touch ? click(selector) : page.keyboard.press(key);
      const currentSave = () => page.evaluate(() => JSON.parse(localStorage.getItem('neon-city-save-v1')));
      await page.addInitScript(() => {
        const key = 'neon-city-save-v1';
        if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({version: 1, state: {money: 500, health: 25, day: 1, minutes: 480}}));
      });
      async function boot() {
        await page.goto(process.env.BASE_URL + '/?debug&nogl');
        await page.waitForFunction(() => window.__nc?.venues);
        await click('#startBtn');
        await page.evaluate(() => document.querySelector('.ai-skip')?.click());
      }

      await boot();
      for (const {x, z, name} of await page.evaluate(async () => (await import('/js/districts.js')).DISTRICTS)) {
        await page.evaluate(([x,z]) => __nc.camera.position.set(x, __nc.camera.position.y, z), [x,z]);
        await page.waitForFunction(name => JSON.parse(localStorage.getItem('neon-city-save-v1') || '{}').progression?.districts.includes(name), name);
      }
      await action('#phone-open', 'p');
      await click('#phone-properties');
      const flat = page.locator('.phone-listing').filter({hasText: 'Juniper Flat'});
      await press(flat.getByRole('button', {name: /Buy/}));
      await click('#phone-progress');
      assert.equal(await page.locator('#progress-level').textContent(), 'Level 3');
      const entry = name => page.locator('#progress-achievements li').filter({hasText: name});
      assert.match(await entry('City Explorer').textContent(), /Completed on Day/);
      assert.match(await entry('Homeowner').textContent(), /Completed on Day/);
      const perk = title => page.getByRole('button', {name: 'Unlock ' + title});
      assert(await perk('Recovery').isHidden());
      await press(perk('Conditioning'));
      await press(perk('Recovery'));
      assert.deepEqual((await currentSave()).progression.perks, ['conditioning', 'recovery']);
      assert.match(await page.locator('#progress-summary').textContent(), /0 skill points/);
      await boot();
      await page.evaluate(() => __nc.camera.position.set(-22.6, __nc.camera.position.y, 46));
      await page.waitForFunction(() => __nc.venues.near?.file === 'Player_Apartment');
      await action('#door', 'e');
      await page.waitForFunction(() => __nc.venues.current?.door.file === 'Player_Apartment');
      await page.evaluate(() => __nc.camera.position.set(-2.45, 1.7, -2.75));
      await page.waitForFunction(() => document.querySelector('#service').textContent.includes('Sleep'));
      await action('#service', 'r');
      assert.equal((await currentSave()).state.health, 75);
      assert.deepEqual(errors, []);
      console.log((touch ? 'Touch' : 'Desktop') + ' exploration, phone achievements, and skill bonuses passed');
      await page.close();
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
