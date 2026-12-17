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
      const action = (selector, key) => touch ? page.tap(selector) : page.keyboard.press(key);
      const boot = async () => {
        await page.goto(process.env.BASE_URL + '/?debug&nogl');
        await page.waitForFunction(() => window.__nc?.venues);
        await page.locator('#startBtn')[touch ? 'tap' : 'click']();
        await page.evaluate(() => document.querySelector('.ai-skip')?.click());
      };
      const enter = async () => {
        await page.evaluate(() => __nc.camera.position.set(-22.6, __nc.camera.position.y, -46));
        await page.waitForFunction(() => __nc.venues.near?.file === 'Garden_Flat');
        await action('#door', 'e');
        await page.waitForFunction(() => __nc.venues.current?.door.file === 'Garden_Flat');
      };
      const approach = async (x, z, label) => {
        assert.equal(await page.evaluate(([x, z]) => __nc.venues.blocked(x, z), [x, z]), false);
        await page.evaluate(([x, z]) => __nc.camera.position.set(x, 1.7, z), [x, z]);
        try {
          await page.waitForFunction(label => document.querySelector('#service').textContent.includes(label), label, {timeout: 3500});
        } catch (error) {
          console.error(await page.evaluate(() => {
            const {venues, camera} = __nc;
            return {position: camera.position.toArray(), station: venues.station, placed: venues.pieceStations,
              button: document.querySelector('#service').textContent};
          }), errors);
          throw error;
        }
      };
      const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('neon-city-save-v1')));
      const status = () => page.locator('#venue-status').textContent();
      const audioCount = async count => {
        try {
          await page.waitForFunction(count => window.tvTestAudio.playing === count, count, {timeout: 5000});
        } catch (error) {
          console.error(await page.evaluate(() => ({
            audio: window.tvTestAudio, mixer: window.__ncAiMedia?.audio.context?.state,
            visible: !document.hidden, active: __nc.venues.poweredTvs, panel: __nc.session.panel,
          })), errors);
          throw error;
        }
      };
      const screen = () => page.evaluate(() => {
        const tv = __nc.venues.pieceModel.getObjectByName('Furniture 3');
        const panels = tv.children.filter(child => child.userData.tvChannel !== undefined && child.visible);
        return {visible: panels.length > 0, channels: panels.map(panel => panel.userData.tvChannel)};
      });

      await page.addInitScript(() => {
        const generated = new WeakSet();
        const originalBuffer = AudioContext.prototype.createBuffer;
        AudioContext.prototype.createBuffer = function (channels, length, rate) {
          const buffer = originalBuffer.call(this, channels, length, rate);
          if (channels === 1 && rate === 22050) generated.add(buffer);
          return buffer;
        };
        window.tvTestAudio = {playing: 0, starts: 0};
        const originalStart = AudioBufferSourceNode.prototype.start;
        AudioBufferSourceNode.prototype.start = function (...args) {
          if (generated.has(this.buffer) && this.loop) {
            window.tvTestAudio.playing++;
            window.tvTestAudio.starts++;
            this.addEventListener('ended', () => { window.tvTestAudio.playing--; }, {once: true});
          }
          return originalStart.apply(this, args);
        };
        const key = 'neon-city-save-v1';
        if (localStorage.getItem(key)) return;
        localStorage.setItem(key, JSON.stringify({
          version: 1,
          state: {money: 500, health: 25, day: 1, minutes: 480},
          homes: {garden: true, pieces: {Garden_Flat: [
            {id: 1, type: 'bed', pose: {x: 2.25, z: -1, turn: 0}},
            {id: 2, type: 'sofa', pose: {x: 3.75, z: .75, turn: 0}},
            {id: 3, type: 'tv', pose: {x: 4, z: -1.5, turn: 0}},
          ]}},
        }));
      });
      await boot();
      await enter();
      await approach(.95, -.9, 'Sleep 7 hours');
      const before = (await saved()).state.minutes;
      await action('#service', 'e');
      assert.match(await status(), /Rested 7 hours/);
      const after = (await saved()).state;
      assert.equal(after.minutes, (before + 7 * 60) % 1440);
      assert.equal(after.health, 73);

      await approach(3.75, 1.65, 'Sit on sofa');
      const standing = await page.evaluate(() => __nc.camera.position.toArray());
      await action('#service', 'e');
      await page.waitForFunction(() => __nc.venues.seated?.id === 2);
      assert.match(await status(), /Seated/);
      assert(await page.evaluate(() => {
        const before = __nc.camera.position.clone();
        __nc.venues.move(0, 1);
        return before.y < 1.7 && __nc.camera.position.equals(before);
      }));
      await action('#service', 'r');
      assert.match(await status(), /Stood up/);
      assert.deepEqual(await page.evaluate(() => __nc.camera.position.toArray()), standing);

      await approach(4, -.65, 'Turn TV on');
      assert.equal((await screen()).visible, false);
      await action('#service', 'e');
      assert.match(await status(), /Neon City Wire/);
      await page.waitForFunction(() => __nc.venues.pieceModel.getObjectByName('TV broadcast').material.map.version > 1);
      assert.equal((await screen()).visible, true);
      assert.equal((await saved()).homes.pieces.Garden_Flat[2].powered, true);
      await approach(3.75, 1.65, 'Sit on sofa');
      await action('#service', 'e');
      assert(await page.evaluate(() => {
        const {camera, THREE} = __nc;
        const target = new THREE.Vector3(4, .95, -1.5).sub(camera.position).normalize();
        return camera.getWorldDirection(new THREE.Vector3()).dot(target) > .999;
      }));
      await audioCount(1);
      await page.locator('#tv-volume').fill('35');
      assert.equal((await saved()).homes.pieces.Garden_Flat[2].volume, 35);
      assert.equal(await page.locator('#tv-volume-value').textContent(), '35%');
      if (!touch) {
        await page.locator('#tv-mute').focus();
        await page.keyboard.press('=');
        assert.equal((await saved()).homes.pieces.Garden_Flat[2].volume, 45);
      }
      await action('#tv-mute', 'm');
      await audioCount(0);
      assert.equal(await page.locator('#tv-mute').getAttribute('aria-pressed'), 'true');
      assert.equal((await saved()).homes.pieces.Garden_Flat[2].muted, true);
      await action('#tv-mute', 'm');
      await audioCount(1);
      const starts = await page.evaluate(() => window.tvTestAudio.starts);
      const channels = ['Night Drive', 'Pixel Arena', 'Street Traffic'];
      for (const [index, channel] of channels.entries()) {
        await action('[data-tv="next"]', ']');
        assert.match(await page.locator('#tv-channel').textContent(), new RegExp(channel));
        assert.deepEqual((await screen()).channels, [index + 1]);
        assert.equal(await page.evaluate(() => __nc.venues.seated?.id), 2);
        await page.waitForFunction(expected => window.tvTestAudio.starts >= expected, starts + index + 1, {timeout: 5000});
      }
      await action('[data-tv="previous"]', '[');
      assert.deepEqual((await screen()).channels, [2]);
      assert.equal((await saved()).homes.pieces.Garden_Flat[2].channel, 2);
      await boot();
      await enter();
      await approach(4, -.65, 'Turn TV off');
      assert.deepEqual((await screen()).channels, [2]);
      assert.equal(await page.locator('#tv-volume').inputValue(), touch ? '35' : '45');
      await audioCount(1);
      await action('#service', 'r');
      await audioCount(0);
      assert.equal((await screen()).visible, false);
      assert.equal((await saved()).homes.pieces.Garden_Flat[2].powered, undefined);
      assert.equal((await saved()).homes.pieces.Garden_Flat[2].channel, 2);
      assert.deepEqual(errors, []);
      console.log((touch ? 'Touch' : 'Desktop') + ' bed, sofa, and TV interactions passed');
      await page.close();
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
