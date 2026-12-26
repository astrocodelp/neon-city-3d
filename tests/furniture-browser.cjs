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
      const button = async id => { if (touch) await openTray(page, id); await press(page.locator(id)); };
      const action = (id, key) => touch ? button(id) : page.keyboard.press(key);
      const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('neon-city-save-v1')));
      const status = () => page.locator('#phone-status').textContent();
      const boot = async () => {
        await page.goto(process.env.BASE_URL + '/?debug&nogl');
        await page.waitForFunction(() => window.__nc?.venues);
        await press(page.locator('#startBtn'));
        await page.evaluate(() => document.querySelector('.ai-skip')?.click());
      };
      const enter = async (file, x) => {
        await page.evaluate(x => __nc.camera.position.set(x, __nc.camera.position.y, -46), x);
        await page.waitForFunction(file => __nc.venues.near?.file === file, file);
        await action('#door', 'e');
        await page.waitForFunction(file => __nc.venues.current?.door.file === file, file);
      };
      const card = name => page.locator('.phone-listing').filter({has: page.getByRole('heading', {name, exact: true})});
      const place = async (x, z) => {
        await page.locator('#phone-place-x').fill(String(x));
        await page.locator('#phone-place-z').fill(String(z));
        await button('#phone-place-item');
      };
      const checkPiece = (x, z, turn) => page.evaluate(data => {
        const {venues} = __nc;
        const model = venues.pieceModel.getObjectByName('Furniture 1');
        return model.position.x === data.x && model.position.z === data.z && model.rotation.y === -data.turn * Math.PI / 2 &&
          venues.blocked(data.x, data.z);
      }, {x, z, turn});

      await boot();
      await action('#phone-open', 'p');
      await button('#phone-properties');
      const garden = card('Juniper Flat');
      const suite = card('Apex Suite');
      assert.equal(await page.locator('.phone-listing').count(), 4);
      await press(suite.getByRole('button', {name: /Buy/}));
      assert.match(await status(), /costs/);
      await page.evaluate(() => { __nc.state.money = 500; });
      await press(garden.getByRole('button', {name: /Buy/}));
      assert.equal((await saved()).state.money, 75);
      await press(garden.getByRole('button', {name: 'Directions'}));
      assert.match(await page.locator('#phone-directions').textContent(), /Juniper Flat · \d+ m/);
      await button('#phone-properties');
      await press(garden.getByRole('button', {name: 'Furnish'}));
      await page.locator('#phone-catalog').selectOption('table');
      await button('#phone-buy-item');
      assert.equal((await saved()).state.money, 0);
      await place(0, 0);
      assert.match(await status(), /highlighted/);
      await button('#phone-rotate-item');
      await button('#phone-view-plan');
      const plan = page.locator('#phone-floorplan');
      const {width, height} = await plan.boundingBox();
      await plan[touch ? 'tap' : 'click']({position: {x: width * 265 / 380, y: height * 140 / 310}});
      await button('#phone-place-item');
      assert.deepEqual((await saved()).homes.pieces.Garden_Flat[0].pose, {x: 2.5, z: -.5, turn: 1});
      await action('#phone-close', 'p'); // Escape steps back inside the phone first
      await enter('Garden_Flat', -22.6);
      assert(await checkPiece(2.5, -.5, 1));
      assert(await page.evaluate(() => __nc.venues.blocked(-3.15, -1.28) && !__nc.venues.blocked(1.55, -2.85)));

      await action('#venue-phone', 'p');
      await button('#phone-properties'); // the phone opens on its home screen
      await place(3.5, -.5);
      await button('#phone-rotate-item');
      await button('#phone-place-item');
      assert(await checkPiece(3.5, -.5, 2));
      assert(await page.evaluate(() => !__nc.venues.blocked(2.5, -.5)));
      await boot();
      await enter('Garden_Flat', -22.6);
      assert(await checkPiece(3.5, -.5, 2));

      await action('#venue-phone', 'p');
      await button('#phone-properties');
      await page.evaluate(() => { __nc.state.money = 1500; });
      await press(suite.getByRole('button', {name: /Buy/}));
      assert.equal((await saved()).state.money, 100);
      await press(suite.getByRole('button', {name: 'Directions'}));
      assert.match(await page.locator('#phone-directions').textContent(), /Apex Suite.*Step outside/);
      await action('#phone-close', 'p'); // Escape steps back inside the phone first
      await page.evaluate(() => __nc.camera.position.copy(__nc.venues.current.spawn));
      await page.waitForFunction(() => !document.querySelector('#door').hidden);
      await action('#door', 'e');
      await enter('Switchback_Suite', 22.6);
      assert(await page.evaluate(() => __nc.venues.blocked(1.55, -2.85) && !__nc.venues.blocked(-3.15, -1.28)));
      assert.deepEqual(errors, []);
      console.log((touch ? 'Touch' : 'Desktop') + ' property layouts and furniture shopping passed');
      await page.close();
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
