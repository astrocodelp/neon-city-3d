// The shop fronts: three draw calls near one and none far away, the budget kept before every front on Medium,
// each door opens at its front, and the crates in the loading spots stop a car.
// SHOTS=/some/folder keeps pictures by day and night. Usage: npm run test:e2e -- fronts-browser
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

const BASE = (process.env.BASE_URL || 'http://127.0.0.1:8123').replace(/\/$/, '');
const SHOTS = process.env.SHOTS, BUDGET = 350, errors = [];

async function open(browser, query) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 }), page = await context.newPage();
  page.setDefaultTimeout(150000);
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(BASE + '/?debug' + query);
  await page.waitForFunction(() => window.__nc?.playerVehicles?.list.length && !document.querySelector('#startBtn').disabled, null, { timeout: 280000 });
  await page.click('#startBtn');
  return page;
}

(async () => {
  const { FRONTS } = await import('../js/places-plan.js');
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || undefined,
    args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'],
  });
  try {
    const page = await open(browser, '&quality=medium');
    await page.evaluate(() => __nc.look.loadTrees());
    for (const [file, { wall, axis, out, along }] of Object.entries(FRONTS)) {
      const at = off => (axis === 'x' ? [wall + out * off, along] : [along, wall + out * off]), calls = [];
      for (const turn of [0, 1, 2, 3]) {
        await page.evaluate(([[x, z], [tx, tz], turn]) => {
          const { camera, world } = __nc;
          window.before = world.want;                      // the tiles for the place before this one
          camera.position.set(x, 2.1, z); camera.rotation.set(0, Math.atan2(x - tx, z - tz) + turn * Math.PI / 2, 0, 'YXZ');
        }, [at(8), at(0), turn]);
        await page.waitForTimeout(turn ? 500 : 1500);
        await page.waitForFunction(() => __nc.world.want !== window.before && [...__nc.world.want].every(k => __nc.world.tiles.has(k)));
        await page.waitForTimeout(500);
        calls.push(await page.evaluate(() => { const { renderer, scene, camera } = __nc; renderer.render(scene, camera); return [renderer.info.render.calls, __nc.fronts.stats().drawn]; }));
      }
      console.log(`${file}, draws before the door and turning left: ${calls.map(c => c[0]).join(', ')}`);
      for (const [all] of calls) assert.ok(all < BUDGET, `${file}: ${all} draws`);
      assert.equal(calls[0][1], 3, `${file} is drawn for who stands before it`);
      if (SHOTS) for (const [when, minutes] of [['day', 780], ['night', 1350]]) {
        await page.evaluate(([[x, z], [tx, tz], minutes]) => {
          const { camera, look, state } = __nc;
          __nc.freeze = true; state.minutes = minutes; look.setLight(minutes, 1); look.forceRain(0);
          camera.position.set(x, 2.1, z); camera.lookAt(tx, 2.6, tz); camera.rotation.reorder('YXZ'); camera.updateMatrixWorld(true); __nc.fronts.update(camera, minutes);
        }, [at(10), at(0), minutes]);
        await page.waitForTimeout(700);
        await page.screenshot({ path: `${SHOTS}/${file}-${when}.png` });
        await page.evaluate(() => { __nc.freeze = false; });
      }
    }
    await page.evaluate(() => __nc.camera.position.set(-175, 2.1, 120));
    await page.waitForFunction(() => __nc.fronts.stats().drawn === 0);
    await page.context().close();

    const play = await open(browser, '&nogl');
    for (const file of Object.keys(FRONTS)) {
      await play.evaluate(file => { const { x, z } = __nc.venues.markers.find(m => m.door.file === file).door; __nc.wanted.reset('load'); __nc.camera.position.set(x, 2.1, z); }, file);
      await play.waitForFunction(file => __nc.venues.near?.file === file, file);
    }
    await play.evaluate(() => { const { x, z } = __nc.playerVehicles.list[0]; __nc.camera.position.set(x, 2.1, z - 2); });
    await play.waitForFunction(() => !document.querySelector('#interact-prompt').hidden);
    await play.keyboard.press('e');
    await play.waitForFunction(() => __nc.vehicleSystem.driving);
    await play.evaluate(() => {
      const { traffic, crowd } = __nc;
      traffic.update = () => {}; crowd().update = () => {};
      for (const c of traffic.sim.cars) Object.assign(c, { x: 0, z: 0, v: 0 });
      for (const v of __nc.playerVehicles.list) if (v !== __nc.vehicleSystem.driving.vehicle) Object.assign(v, { x: 0, z: 0 });
    });
    const forward = async (x, z, heading) => {
      await play.evaluate(at => Object.assign(__nc.vehicleSystem.driving.vehicle, at, { speed: 0 }), { x, z, heading });
      await play.keyboard.down('w'); await play.waitForTimeout(4000); await play.keyboard.up('w');
      return play.evaluate(() => { const { x, z } = __nc.vehicleSystem.driving.vehicle; return { x, z }; });
    };
    for (const file of ['Ionworks_Armory', 'Underground_Fight_Club']) {
      const { loading: [x, z], out } = FRONTS[file], from = x + out * 6.5, heading = out > 0 ? -Math.PI / 2 : Math.PI / 2;
      const held = await forward(from, z, heading);
      assert.ok(Math.abs(held.x - from) > .5 && (held.x - x) * out > .6, `${file}: the crate did not stop the car, ${JSON.stringify(held)}`);
    }
    assert.deepEqual(errors, [], 'page errors: ' + errors.join('; '));
    console.log('PASS fronts-browser');
  } finally {
    await browser.close();
  }
})().catch(e => { console.error('FAIL fronts-browser:', e.message, errors.slice(0, 3)); process.exit(1); });
