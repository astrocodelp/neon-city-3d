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
      const button = async selector => { if (touch) await openTray(page, selector); await press(page.locator(selector)); };
      const action = (selector, key) => touch ? button(selector) : page.keyboard.press(key);
      const save = () => page.evaluate(() => JSON.parse(localStorage.getItem('neon-city-save-v1')));
      const canvas = page.locator('#phone-room-preview');
      const field = name => page.locator('#phone-place-' + name);
      const coordinates = async (x, z) => {
        const point = await page.evaluate(async ({x, z}) => {
          const THREE = await import('/js/three.module.js');
          const camera = new THREE.OrthographicCamera(-9.25, 9.25, 6.5, -6.5, .1, 70);
          camera.position.set(9 * Math.SQRT1_2, 17, 9 * Math.SQRT1_2);
          camera.lookAt(0, 0, 0);
          camera.updateMatrixWorld();
          const projected = new THREE.Vector3(x, 0, z).project(camera);
          return {x: (projected.x + 1) / 2, y: (1 - projected.y) / 2};
        }, {x, z});
        const box = await canvas.boundingBox();
        return {x: point.x * box.width, y: point.y * box.height};
      };
      const setPosition = async (x, z) => {
        await canvas[touch ? 'tap' : 'click']({position: await coordinates(x, z)});
        assert.equal(await field('x').inputValue(), String(x));
        assert.equal(await field('z').inputValue(), String(z));
      };

      await page.goto(process.env.BASE_URL + '/?debug&nogl');
      await page.waitForFunction(() => window.__nc?.venues);
      await button('#startBtn');
      await page.evaluate(() => { document.querySelector('.ai-skip')?.click(); __nc.saveGame(); });
      const previous = await save();
      await action('#phone-open', 'p');
      await button('#phone-properties');
      const home = page.locator('.phone-listing').filter({hasText: 'Beacon Studio'});
      await press(home.getByRole('button', {name: 'Furnish'}));
      await canvas.waitFor();
      const catalog = page.locator('#phone-catalog');
      for (const piece of ['bed', 'sofa', 'tv']) {
        await catalog.selectOption(piece);
        await button('#phone-preview-item');
        assert(await page.locator('#phone-place-item').isDisabled());
      }
      assert.deepEqual((await save()).homes.pieces.Player_Apartment, []);
      assert.equal((await save()).state.money, previous.state.money);
      await button('#phone-orbit-left');
      await button('#phone-orbit-right');
      await setPosition(2, 0);
      if (!touch && process.env.ROOM_PREVIEW_SHOT) await canvas.screenshot({path: process.env.ROOM_PREVIEW_SHOT});
      await button('#phone-buy-item');
      assert.deepEqual((await save()).homes.pieces.Player_Apartment, [{id: 1, type: 'tv', pose: null}]);
      assert.equal(await field('x').inputValue(), '2');
      assert.equal(await field('z').inputValue(), '0');

      if (touch) await setPosition(2, -.75);
      else {
        await canvas.scrollIntoViewIfNeeded();
        const box = await canvas.boundingBox();
        const start = await coordinates(2, 0), end = await coordinates(2, -.75);
        await page.mouse.move(box.x + start.x, box.y + start.y);
        await page.mouse.down();
        await page.mouse.move(box.x + end.x, box.y + end.y, {steps: 4});
        await page.mouse.up();
        assert.equal(await field('z').inputValue(), '-0.75');
      }
      const beforeAngle = await page.locator('#phone-angle').textContent();
      const turn = (parseInt(beforeAngle, 10) / 90 + 1) % 4;
      await button('#phone-rotate-item');
      assert.equal((await save()).homes.pieces.Player_Apartment[0].pose, null);
      await button('#phone-place-item');
      assert.deepEqual((await save()).homes.pieces.Player_Apartment[0].pose, {x: 2, z: -.75, turn});
      await setPosition(2, -1.5);
      await action('#phone-close', 'p'); // Escape steps back inside the phone first
      assert.deepEqual((await save()).homes.pieces.Player_Apartment[0].pose, {x: 2, z: -.75, turn});
      await page.evaluate(() => __nc.camera.position.set(-22.6, __nc.camera.position.y, 46));
      await page.waitForFunction(() => __nc.venues.near?.file === 'Player_Apartment');
      await action('#door', 'e');
      await page.waitForFunction(() => __nc.venues.current?.door.file === 'Player_Apartment');
      const placed = await page.evaluate(() => {
        const unit = __nc.venues.pieceModel.getObjectByName('Furniture 1');
        return [unit.position.x, unit.position.z, unit.rotation.y];
      });
      assert.deepEqual(placed, [2, -.75, -turn * Math.PI / 2]);
      assert.deepEqual(errors, []);
      console.log((touch ? 'Touch' : 'Desktop') + ' 3D catalog preview, placement, and discard passed');
      await page.close();
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
