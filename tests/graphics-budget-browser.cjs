// The city is not drawn behind the menu, comes back at once, and cars of one kind share a draw call.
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
  // Counts from before the action: a resize draws only a few frames, and they may be over at once.
  const draws = async (page, action) => {
    const before = await drawn(page);
    await action();
    await page.waitForFunction(n => __nc.renderer.info.render.frame > n + 2, before);
  };

  try {
    const page = await open({ viewport: { width: 480, height: 270 } }, 'quality=low');
    await page.waitForFunction(() => __nc.look.trees.shown > 0);
    await still(page, 'start screen');
    assert.ok(await page.evaluate(() => getComputedStyle(document.querySelector('#start')).backgroundImage !== 'none'), 'the menu is opaque');
    passed('the start screen draws a few frames, trees included, and then none');

    await draws(page, () => page.setViewportSize({ width: 500, height: 280 }));
    await still(page, 'after a resize');
    await draws(page, () => page.locator('#startBtn').click());
    passed('a resize and PLAY draw again');

    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('#start').hidden);
    await still(page, 'pause');
    await draws(page, async () => {
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => document.querySelector('#start').hidden);
    });
    passed('pause stops the drawing, going on starts it');

    // The fleet draws every car: a holder has no mesh of its own, and cars of one kind share a draw.
    const cars = await page.evaluate(() => {
      const { fleet, traffic, playerVehicles, scene } = __nc, holders = [...traffic.cars, ...playerVehicles.list].map(c => c.holder);
      const own = holder => { let n = 0; holder.traverse(o => { if (o.isMesh) n++; }); return n; };
      const meshes = scene.children.filter(o => o.isInstancedMesh && o.userData.fleet), { near, far, wheels, draws } = fleet.stats();
      return { holders: holders.length, bare: holders.filter(h => own(h) === 0).length, known: holders.filter(h => h.userData.fleet && fleet.entries.includes(h.userData.fleet)).length,
        materials: new Set(meshes.map(m => m.material)).size, visible: meshes.filter(m => m.visible).length, near, far, wheels, draws };
    });
    assert.ok(cars.holders >= 20);
    assert.deepEqual([cars.bare, cars.known], [cars.holders, cars.holders], 'every car is drawn by the fleet and by nothing else');
    assert.ok(cars.near + cars.far > 0 && cars.draws === cars.visible && cars.draws <= 18, `cars take ${cars.draws} draws`);
    assert.equal(cars.materials, 1, 'one material');
    passed(`${cars.near + cars.far} cars in view take ${cars.draws} draws`);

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
