const { chromium } = require('playwright');
const openTray = require('./lib/tray.cjs');
const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH,
    args: ['--no-sandbox', '--enable-unsafe-swiftshader'],
  });
  try {
    for (const touch of [false, true]) {
      const page = await browser.newPage({viewport: touch ? {width: 320, height: 640} : {width: 800, height: 560}, hasTouch: touch});
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      const click = async selector => { await openTray(page, selector); await page.locator(selector)[touch ? 'tap' : 'click'](); };
      const action = (selector, key) => touch ? click(selector) : page.keyboard.press(key);
      await page.goto(process.env.BASE_URL + '/?debug&nogl');
      await page.waitForFunction(() => window.__nc?.venues);
      await click('#startBtn');
      await page.evaluate(() => document.querySelector('.ai-skip')?.click());
      const gameplay = await page.evaluate(() => ({
        position: __nc.camera.position.toArray(),
        fov: __nc.camera.fov,
        minutes: __nc.state.minutes,
        sky: __nc.scene.background.getHex(),
      }));
      await action('#photo-open', 'F2');
      await page.locator('#photo').waitFor();
      assert(await page.evaluate(() => document.body.classList.contains('photo-clean')));
      assert.equal(await page.evaluate(() => __nc.session.panel), 'photo');
      const position = await page.evaluate(() => __ncPhoto.camera.position.toArray());
      if (touch) {
        const move = page.locator('[data-photo-move="forward"]');
        await move.scrollIntoViewIfNeeded();
        const box = await move.boundingBox();
        const cdp = await page.context().newCDPSession(page);
        await cdp.send('Input.dispatchTouchEvent', {
          type: 'touchStart', touchPoints: [{x: box.x + box.width / 2, y: box.y + box.height / 2}],
        });
        await page.waitForTimeout(350);
        await cdp.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []});
      } else {
        await page.keyboard.down('w');
        await page.waitForTimeout(350);
        await page.keyboard.up('w');
      }
      await page.waitForFunction(position => __ncPhoto.camera.position.toArray().some((v, i) => v !== position[i]), position);
      assert.deepEqual(await page.evaluate(() => __nc.camera.position.toArray()), gameplay.position);
      await page.locator('#photo-fov').fill('52');
      await page.waitForFunction(() => __ncPhoto.camera.fov === 52);
      const oldSky = await page.evaluate(() => __nc.scene.background.getHex());
      await page.locator('#photo-time').fill('60');
      await page.waitForFunction(old => __nc.scene.background.getHex() !== old, oldSky);
      assert.equal(await page.evaluate(() => __nc.state.minutes), gameplay.minutes);
      const download = page.waitForEvent('download');
      await click('#photo-capture');
      const file = await download;
      const png = await readFile(await file.path());
      assert.equal(png.subarray(1, 4).toString(), 'PNG');
      assert(png.readUInt32BE(16) >= 160 && png.readUInt32BE(20) >= 200);
      const metrics = await page.evaluate(() => __ncPhoto.lastCapture);
      assert(metrics.calls > 0 && metrics.triangles > 0 && metrics.bytes > 3000);
      await action('#photo-close', 'Escape');
      await page.locator('#photo').waitFor({state: 'hidden'});
      const restored = await page.evaluate(() => ({position: __nc.camera.position.toArray(), fov: __nc.camera.fov, sky: __nc.scene.background.getHex()}));
      assert.deepEqual(restored, {position: gameplay.position, fov: gameplay.fov, sky: gameplay.sky});
      assert.deepEqual(errors, []);
      console.log((touch ? 'Touch' : 'Desktop') + ' photo mode passed · ' +
        png.readUInt32BE(16) + '×' + png.readUInt32BE(20) + ' · ' + metrics.calls +
        ' draw calls · ' + metrics.triangles + ' triangles · ' + metrics.ms + ' ms PNG capture');
      await page.close();
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
