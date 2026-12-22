// The city is not drawn behind the menu, comes back at once, and a car is one draw call.
// Usage: BASE_URL=http://127.0.0.1:8123 node tests/graphics-budget-browser.cjs   (npm run test:e2e -- graphics-budget-browser)
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

const BASE = (process.env.BASE_URL || 'http://127.0.0.1:8123').replace(/\/$/, '');

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || undefined,
    args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'],
  });
  const errors = [], passed = name => console.log('PASS', name);
  async function open(options, query) {
    const context = await browser.newContext({ serviceWorkers: 'block', ...options });
    const page = await context.newPage();
    page.setDefaultTimeout(120000);
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(`${BASE}/?debug&${query}`);
    await page.waitForFunction(() => window.__nc?.playerVehicles?.ready && !document.querySelector('#startBtn').disabled, null, { timeout: 280000 });
    return page;
  }
  const drawn = page => page.evaluate(() => __nc.renderer.info.render.frame);
  // Waits until the last pictures are through, then the counter must hold for a second while the game loop runs.
  async function still(page, label) {
    let last = -1;
    for (let i = 0; i < 40; i++) {
      const now = await drawn(page);
      if (now === last) break;
      last = now;
      await page.waitForTimeout(700);
    }
    const loops = await page.evaluate(() => new Promise(done => {
      const start = __nc.renderer.info.render.frame, end = performance.now() + 1000;
      let n = 0;
      const step = () => { n++; if (performance.now() < end) requestAnimationFrame(step); else done({ n, drew: __nc.renderer.info.render.frame - start }); };
      requestAnimationFrame(step);
    }));
    assert.equal(loops.drew, 0, `${label}: ${loops.drew} frames drawn behind the menu`);
    assert.ok(loops.n > 3, `${label}: the page itself keeps running`);
  }
  const draws = async page => {
    const before = await drawn(page);
    await page.waitForFunction(n => __nc.renderer.info.render.frame > n + 2, before);
  };

  try {
    const page = await open({ viewport: { width: 480, height: 270 } }, 'quality=low');
    await page.waitForFunction(() => __nc.look.trees.shown > 0);
    await still(page, 'start screen');
    assert.ok(await page.evaluate(() => getComputedStyle(document.querySelector('#start')).backgroundImage !== 'none'), 'the menu is opaque');
    passed('the start screen draws a few frames, trees included, and then none');

    await page.setViewportSize({ width: 500, height: 280 });
    await draws(page);
    await still(page, 'after a resize');
    await page.locator('#startBtn').click();
    await draws(page);
    passed('a resize and PLAY draw again');

    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('#start').hidden);
    await still(page, 'pause');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => document.querySelector('#start').hidden);
    await draws(page);
    passed('pause stops the drawing, going on starts it');

    const cars = await page.evaluate(() => {
      const count = holder => { let n = 0; holder.traverse(o => { if (o.isMesh && o.material.isMeshStandardMaterial) n++; }); return n; };
      return { traffic: __nc.traffic.cars.map(c => count(c.holder)), parked: __nc.playerVehicles.list.map(v => count(v.holder)) };
    });
    assert.ok(cars.traffic.length > 0 && cars.parked.length > 0);
    assert.deepEqual([...cars.traffic, ...cars.parked].filter(n => n !== 1), [], 'every car is one mesh');
    passed('every car is one mesh');

    // A far car goes, a near one stays, and it comes back when the player does.
    const far = await page.evaluate(async () => {
      const { holder } = __nc.playerVehicles.list[0], { x } = holder.position, seen = [];
      const settle = () => new Promise(r => setTimeout(r, 900));
      for (const d of [100, 400, 100]) { holder.position.x = __nc.camera.position.x + d; holder.position.z = __nc.camera.position.z; await settle(); seen.push(holder.visible); }
      holder.position.x = x;
      return seen;
    });
    assert.deepEqual(far, [true, false, true]);
    passed('a car 400 m away is not drawn, one at 100 m is');
    await page.context().close();

    const phone = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, 'quality=low&nogl');
    const blur = await phone.evaluate(() => ['#hud', '.joystick-base'].map(s => getComputedStyle(document.querySelector(s)).backdropFilter));
    assert.deepEqual(blur, ['none', 'none']);
    passed('no blur over the city on a touch screen');
    assert.deepEqual(errors, []);
    console.log('PASS graphics-budget-browser');
  } finally {
    await browser.close();
  }
})().catch(e => { console.error('FAIL graphics-budget-browser:', e.message, e.stack); process.exit(1); });
