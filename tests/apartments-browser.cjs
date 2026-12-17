const { chromium } = require('playwright');
const { writeFileSync } = require('node:fs');
const assert = require('node:assert/strict');

const saved = page => page.evaluate(() => JSON.parse(localStorage.getItem('neon-city-save-v1')));

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH,
    args: ['--no-sandbox', '--enable-unsafe-swiftshader'],
  });
  try {
    for (const touch of [false, true]) {
      const page = await browser.newPage({ viewport: touch ? {width: 320, height: 640} : {width: 1100, height: 680}, hasTouch: touch });
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      const action = (id, key) => touch ? page.tap(id) : page.keyboard.press(key);
      const boot = async () => {
        await page.goto(process.env.BASE_URL + '/?debug&nogl');
        await page.waitForFunction(() => window.__nc?.venues);
        await page.locator('#startBtn')[touch ? 'tap' : 'click']();
        await page.evaluate(() => document.querySelector('.ai-skip')?.click());
      };
      const enter = async (file, x, z) => {
        await page.evaluate(([x, z]) => __nc.camera.position.set(x, __nc.camera.position.y, z), [x, z]);
        await page.waitForFunction(name => __nc.venues.near?.file === name, file);
        await action('#door', 'e');
        await page.waitForFunction(name => __nc.venues.current?.door.file === name, file);
      };
      const step = async (x, z, id) => {
        assert.equal(await page.evaluate(([x, z]) => __nc.venues.blocked(x, z), [x, z]), false);
        await page.evaluate(([x, z]) => {
          const {camera, venues} = __nc;
          venues.move(-camera.position.x, 0);
          venues.move(0, z - camera.position.z);
          venues.move(x, 0);
        }, [x, z]);
        await page.waitForFunction(name => __nc.venues.station?.id === name, id);
        await page.locator('#service').waitFor();
      };
      const checkStatus = async pattern => assert.match(await page.locator('#venue-status').textContent(), pattern);
      const play = () => action('#service', 'e');

      await boot();
      await enter('Player_Apartment', -22.6, 46);
      const render = () => page.evaluate(() => {
        const {venues, renderer, camera} = __nc;
        renderer.render(venues.current.room, camera);
        return renderer.info.render.calls;
      });
      const calls = await render();
      assert(calls > 0 && calls < 35);
      if (!touch && process.env.APARTMENT_PREVIEW) {
        const frame = await page.evaluate(() => {
          const {venues, renderer, camera} = __nc;
          renderer.render(venues.current.room, camera);
          return renderer.domElement.toDataURL('image/png').split(',')[1];
        });
        writeFileSync(process.env.APARTMENT_PREVIEW, Buffer.from(frame, 'base64'));
      }
      await page.evaluate(() => { __nc.state.health = 25; });
      await step(3.55, -1.28, 'meal');
      await play();
      await checkStatus(/Meal cooked/);
      const meal = await saved(page);
      assert.equal(meal.state.health, 43);
      await play();
      await checkStatus(/already cooked/);
      assert.equal((await saved(page)).state.money, meal.state.money);
      await step(-2.45, -2.75, 'rest');
      const sky = await page.evaluate(() => __nc.scene.background.getHex());
      await play();
      await checkStatus(/Rested 8 hours/);
      assert.equal((await saved(page)).state.health, 83);
      assert.notEqual(await page.evaluate(() => __nc.scene.background.getHex()), sky);
      await step(-2.55, 2.75, 'lights');
      await play();
      await checkStatus(/Cool lighting/);
      assert.equal((await saved(page)).homes.starterCool, true);
      await page.evaluate(() => __nc.venues.move(2.55, 1.4));
      await page.evaluate(() => __nc.camera.position.copy(__nc.venues.current.spawn));
      await page.waitForFunction(() => __nc.venues.canExit && !document.querySelector('#door').hidden);
      await action('#door', 'e');
      await page.waitForFunction(() => !__nc.venues.current);

      await enter('Skyline_Loft', 22.6, 46);
      await step(2.12, 2.55, 'buy');
      await play();
      await checkStatus(/costs \$850/);
      await page.evaluate(() => { __nc.state.money = 1000; });
      await play();
      await checkStatus(/now yours/);
      assert.equal((await saved(page)).state.money, 150);
      await boot();
      await enter('Skyline_Loft', 22.6, 46);
      await step(2.12, 2.55, 'save');
      await play();
      await checkStatus(/Progress saved/);
      assert.equal((await saved(page)).homes.loft, true);
      assert.deepEqual(errors, []);
      console.log((touch ? 'Touch' : 'Desktop') + ' apartments passed · ' + calls + ' starter draw calls');
      await page.close();
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
