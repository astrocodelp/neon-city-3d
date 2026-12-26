// The outer ring: a car drives the whole of it both ways, the city around the player stays busy,
// work and maps reach it, and the new corners stay inside the draw-call budget on Medium.
// Usage: BASE_URL=http://127.0.0.1:8123 node tests/big-map-browser.cjs   (npm run test:e2e -- big-map-browser)
const { chromium } = require('playwright');
const openTray = require('./lib/tray.cjs');
const assert = require('node:assert/strict');

const BASE = (process.env.BASE_URL || 'http://127.0.0.1:8123').replace(/\/$/, '');
const BUDGET = 350, LANE = 3.2, errors = [];

async function open(browser, query, options = { viewport: { width: 1280, height: 720 } }) {
  const page = await browser.newPage(options);
  page.setDefaultTimeout(120000);
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(BASE + '/?debug' + query);
  await page.waitForFunction(() => window.__nc?.playerVehicles?.list.length && !document.querySelector('#startBtn').disabled, null, { timeout: 280000 });
  await page.click('#startBtn');
  return page;
}
const put = (page, x, z, heading) => page.evaluate(([x, z, heading]) => {
  const v = __nc.vehicleSystem.driving.vehicle;
  Object.assign(v, { x, z, heading, speed: 0 });
}, [x, z, heading]);
const where = page => page.evaluate(() => { const { x, z, speed } = __nc.vehicleSystem.driving.vehicle; return { x, z, speed }; });

// Holds W until the car is past done = [axis, metres]; fails when the car stands still on the way.
async function drive(page, from, done, name) {
  await put(page, ...from);
  await page.keyboard.down('w');
  try {
    await page.waitForFunction(([axis, to]) => __nc.vehicleSystem.driving.vehicle[axis] * Math.sign(to) > Math.abs(to), done, { timeout: 60000, polling: 100 });
  } catch {
    assert.fail(`${name}: the car stopped at ${JSON.stringify(await where(page))}`);
  } finally { await page.keyboard.up('w'); }
}

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || undefined,
    args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'],
  });
  try {
    // ---- a minute at the spawn: the crowd stays where the player is ----
    const page = await open(browser, '&nogl');
    const near = at => page.evaluate(([x, z]) => __nc.traffic.sim.cars.filter(c => Math.hypot(c.x - x, c.z - z) < 100).length, at);
    await page.waitForTimeout(60000);
    const total = await page.evaluate(() => __nc.traffic.sim.cars.length), busy = await near([0, 26]);
    console.log(`after a minute: ${busy} of ${total} cars within 100 m of the spawn`);
    assert.ok(busy >= 11, `only ${busy} of ${total} cars near the spawn after a minute`);

    // ---- the streets are open ----
    const outer = await page.evaluate(async () => {
      const { NODES } = await import('/js/city-layout.js');
      return { crossings: NODES.size, ring: [...NODES.values()].filter(n => Math.max(Math.abs(n.x), Math.abs(n.z)) > 130).length };
    });
    assert.deepEqual(outer, { crossings: 36, ring: 20 });

    // ---- the drive ----
    await page.evaluate(() => {
      const { x, z } = __nc.playerVehicles.list[0];
      __nc.camera.position.set(x, 2.1, z - 2);
    });
    await page.waitForFunction(() => !document.querySelector('#interact-prompt').hidden);
    await page.keyboard.press('e');
    await page.waitForFunction(() => __nc.vehicleSystem.driving);
    // First with the traffic running: it has to come along.
    await put(page, 140 - LANE, -40, 0);
    await page.waitForTimeout(20000);
    const along = await near([140, -40]);
    console.log(`on the ring: ${along} cars within 100 m after 20 s`);
    assert.ok(along >= 3, `the ring is empty: ${along} cars`);
    // Then on a clear road, so that only a wall can stop the car.
    await page.evaluate(() => {
      const { traffic, crowd } = __nc;
      traffic.update = () => {}; crowd().update = () => {};
      for (const c of traffic.sim.cars) Object.assign(c, { x: 0, z: 0, v: 0 });
      for (const v of __nc.playerVehicles.list) if (v !== __nc.vehicleSystem.driving.vehicle) Object.assign(v, { x: 0, z: 0 });
    });
    const S = 0, N = Math.PI, E = Math.PI / 2, W = -Math.PI / 2, far = 140 + LANE, in_ = 140 - LANE;
    await drive(page, [84 - LANE, 100, S], ['z', 125], 'out of the old edge, south');
    await drive(page, [-100, 84 - LANE, W], ['x', -125], 'out of the old edge, west');
    for (const [from, done, name] of [
      [[far, 138, N], ['z', -138], 'east side north'], [[138, -far, W], ['x', -138], 'north side west'],
      [[-far, -138, S], ['z', 138], 'west side south'], [[-138, far, E], ['x', 138], 'south side east'],
      [[in_, -138, S], ['z', 138], 'east side south'], [[138, in_, W], ['x', -138], 'south side west'],
      [[-in_, 138, N], ['z', -138], 'west side north'], [[-138, -in_, E], ['x', 138], 'north side east'],
    ]) await drive(page, from, done, name);
    await drive(page, [84 - LANE, 135, S], ['z', 144], 'up to the bollards');
    await page.keyboard.down('w'); await page.waitForTimeout(3000); await page.keyboard.up('w');
    const end = await where(page);
    assert.ok(end.z < 150, `the car left the city: ${JSON.stringify(end)}`);
    console.log('the ring both ways: no wall, and the bollards hold at z', end.z.toFixed(1));

    // ---- the round map shows streets in the ring ----
    await put(page, in_, 0, S);
    await page.waitForTimeout(1500);
    const colours = await page.evaluate(() => {
      const c = document.querySelector('#minimap'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, seen = new Set();
      for (let i = 0; i < d.length; i += 4) seen.add((d[i] >> 5) + ',' + (d[i + 1] >> 5) + ',' + (d[i + 2] >> 5));
      return seen.size;
    });
    assert.ok(colours > 4, 'the round map is empty on the ring');
    await page.close();

    // ---- draw calls ----
    const seen = await open(browser, '&quality=medium');
    await seen.evaluate(() => __nc.look.loadTrees());
    for (const [x, z] of [[0, 26], [112, 112], [112, -112], [140, 134], [84, -112]]) {
      const calls = [];
      for (const yaw of [0, 1, 2, 3]) {
        await seen.evaluate(([x, z, yaw]) => { __nc.camera.position.set(x, 2.1, z); __nc.camera.rotation.set(0, yaw * Math.PI / 2, 0, 'YXZ'); }, [x, z, yaw]);
        if (!yaw) {
          await seen.waitForTimeout(1500);
          await seen.waitForFunction(() => [...__nc.world.want].every(k => __nc.world.tiles.has(k)));
          await seen.waitForTimeout(1500); // window frames and the like join the picture four times a second
        }
        await seen.waitForTimeout(700);
        calls.push(await seen.evaluate(() => { const { renderer, scene, camera } = __nc; renderer.render(scene, camera); return renderer.info.render.calls; }));
      }
      console.log(`draw calls at ${x}, ${z}: ${calls.join(', ')} (budget ${BUDGET})`);
      assert.ok(Math.max(...calls) <= BUDGET, `${Math.max(...calls)} draw calls at ${x}, ${z}`);
    }
    await seen.close();

    // ---- a phone in the ring: the phone and its map open ----
    const phone = await open(browser, '&nogl', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    await phone.evaluate(() => __nc.camera.position.set(0, 2.1, -137));
    await phone.waitForTimeout(500);
    await openTray(phone, '#phone-open'); await phone.tap('#phone-open');
    await phone.locator('#phone-lock').waitFor({ state: 'hidden' });
    await phone.tap('#phone-gps');
    await phone.locator('#phone-map-app').waitFor();
    await phone.close();

    assert.deepEqual(errors, []);
    console.log('PASS big-map-browser');
  } finally {
    await browser.close();
  }
})().catch(e => { console.error('FAIL big-map-browser:', e.message, errors); process.exit(1); });
