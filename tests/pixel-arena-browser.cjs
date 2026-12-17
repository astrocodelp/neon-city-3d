const { chromium } = require('playwright');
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
      const click = selector => page.locator(selector)[touch ? 'tap' : 'click']();
      const action = (selector, key) => touch ? click(selector) : page.keyboard.press(key);
      const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('neon-city-save-v1')));
      const cdp = touch ? await page.context().newCDPSession(page) : null;
      await page.addInitScript(() => {
        const key = 'neon-city-save-v1';
        if (localStorage.getItem(key)) return;
        localStorage.setItem(key, JSON.stringify({
          version: 1, state: {money: 500}, homes: {garden: true, pieces: {Garden_Flat: [
            {id: 1, type: 'sofa', pose: {x: 3.75, z: .75, turn: 0}},
            {id: 2, type: 'tv', pose: {x: 4, z: -1.5, turn: 0}, powered: true, channel: 2},
          ]}},
        }));
      });
      async function bootAndSit() {
        await page.goto(process.env.BASE_URL + '/?debug&nogl');
        await page.waitForFunction(() => window.__nc?.venues);
        await click('#startBtn');
        await page.evaluate(() => document.querySelector('.ai-skip')?.click());
        await page.evaluate(() => __nc.camera.position.set(-22.6, __nc.camera.position.y, -46));
        await page.waitForFunction(() => __nc.venues.near?.file === 'Garden_Flat');
        await action('#door', 'e');
        await page.waitForFunction(() => __nc.venues.current?.door.file === 'Garden_Flat');
        assert(await page.locator('#pixel-arena').isHidden());
        await page.evaluate(() => __nc.camera.position.set(3.75, 1.7, 1.65));
        await page.waitForFunction(() => document.querySelector('#service').textContent.includes('Sit on sofa'));
        await action('#service', 'e');
        await page.locator('#pixel-play').waitFor();
      }
      async function hold(direction, key) {
        if (!touch) {
          await page.keyboard.down(key);
          await page.waitForTimeout(185);
          await page.keyboard.up(key);
          return;
        }
        const target = page.locator('[data-pixel="' + direction + '"]');
        await target.scrollIntoViewIfNeeded();
        const box = await target.boundingBox();
        const touchPoints = [{x: box.x + box.width / 2, y: box.y + box.height / 2}];
        await cdp.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints});
        await target.locator('xpath=self::*[@data-held]').waitFor();
        await page.waitForTimeout(150);
        await cdp.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []});
      }
      const layer = () => page.evaluate(() => __nc.venues.pieceModel.getObjectByName('Pixel Arena screen').visible);

      await bootAndSit();
      const normalFov = await page.evaluate(() => __nc.camera.fov);
      await action('#pixel-play', 'g');
      await page.locator('#pixel-pad').waitFor();
      assert(await layer());
      assert(await page.evaluate(fov => __nc.camera.fov < fov, normalFov));
      assert(await page.evaluate(() => {
        const {camera, venues, THREE} = __nc;
        const screen = venues.pieceModel.getObjectByName('Pixel Arena screen');
        screen.updateWorldMatrix(true, false);
        camera.updateMatrixWorld(true);
        return [-1, 1].every(side => {
          const point = new THREE.Vector3(.537 * side, .295 * side, 0).applyMatrix4(screen.matrixWorld).project(camera);
          return Math.abs(point.x) < 1 && Math.abs(point.y) < 1;
        });
      }));
      const initial = await page.evaluate(() => __nc.camera.position.toArray());
      await hold('left', 'a');
      await hold('right', 'd');
      await hold('fire', 'Space');
      assert.deepEqual(await page.evaluate(() => __nc.camera.position.toArray()), initial);
      await page.waitForFunction(() => Number(document.querySelector('#pixel-best').textContent.match(/\d+/)?.[0]) >= 50, null, {timeout: 12000});
      await action('#pixel-stop', 'Escape');
      await page.locator('#pixel-play').waitFor();
      assert.equal(await layer(), false);
      assert.equal(await page.evaluate(() => __nc.camera.fov), normalFov);
      const best = (await saved()).pixelBest;
      assert.ok(best >= 50);
      await bootAndSit();
      assert.equal(await page.locator('#pixel-best').textContent(), 'Best ' + best);
      await action('#pixel-play', 'g');
      await page.locator('#pixel-pad').waitFor();
      await action('[data-tv="next"]', ']');
      await page.locator('#pixel-arena').waitFor({state: 'hidden'});
      assert.equal(await layer(), false);
      assert.deepEqual(errors, []);
      console.log((touch ? 'Touch' : 'Desktop') + ' Pixel Arena controls, scoring, and saved best passed');
      await page.close();
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
