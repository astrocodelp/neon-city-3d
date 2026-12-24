// Riverside Park: on foot through the gate, to the court, the lake and the river; by car into the lot
// and out again; the posts, the walls and the water hold; the map, the district and the GPS know it;
// four draw calls at most and the budget kept on Medium; and it is drawn and lit on Low and on a phone.
// SHOTS=/some/folder keeps pictures. Usage: npm run test:e2e -- park-browser
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

const BASE = (process.env.BASE_URL || 'http://127.0.0.1:8123').replace(/\/$/, '');
const SHOTS = process.env.SHOTS, BUDGET = 350, errors = [];
const S = 0, N = Math.PI, E = Math.PI / 2, W = -Math.PI / 2;

async function open(browser, query, options = { viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 }) {
  const context = await browser.newContext(options), page = await context.newPage();
  page.setDefaultTimeout(150000);
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(BASE + '/?debug' + query);
  await page.waitForFunction(() => window.__nc?.playerVehicles?.list.length && !document.querySelector('#startBtn').disabled, null, { timeout: 280000 });
  return page;
}

// ---- pictures ----
// From, at, for the eye of somebody who stands there.
const VIEWS = {
  gate: [[-143, 2.1, 88], [-160, 2.4, 83]], court: [[-184.5, 2.1, 74], [-174, 1.4, 55]], lake: [[-164.5, 2.1, 98], [-190, 0.6, 111]],
  lot: [[-142, 2.6, 58], [-162, 0.8, 55]], river: [[-199, 2.1, 87], [-240, 2, 70]], above: [[-140, 34, 140], [-182, 0, 82]],
  south: [[-176, 2.1, 124], [-200, 2, 160]], north: [[-190, 2.1, 48], [-196, 2, 10]],
  deck: [[-184, 2.1, 87.4], [-183, 0.6, 104]],
};
async function look(page, [from, at], minutes) {
  await page.evaluate(([from, at, minutes]) => {
    const { camera, look } = __nc;
    __nc.freeze = true; __nc.state.minutes = minutes; look.setLight(minutes, 1); look.forceRain(0);
    camera.position.set(...from); camera.lookAt(...at); camera.rotation.reorder('YXZ'); camera.updateMatrixWorld(true);
  }, [from, at, minutes]);
}
// Brightness of the picture below the horizon and in all, drawn by the game's own renderer.
const brightness = page => page.evaluate(() => {
  const { renderer, scene, camera, gfx } = __nc, gl = renderer.getContext();
  gfx.render(scene, camera, { playing: false });
  const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, px = new Uint8Array(w * h * 4);
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
  let low = 0, all = 0; const half = (h >> 1) * w * 4;
  for (let i = 0; i < px.length; i += 4) { const v = (px[i] + px[i + 1] + px[i + 2]) / 3; all += v; if (i < half) low += v; }
  return { ground: low / (half / 4), all: all / (w * h) };
});
async function pictures(page, prefix, names = Object.keys(VIEWS)) {
  await page.evaluate(() => __nc.look.ready);
  for (const [when, minutes] of [['day', 13 * 60], ['night', 23 * 60]]) for (const name of names) {
    await look(page, VIEWS[name], minutes);
    await page.waitForFunction(() => [...__nc.world.want].every(k => __nc.world.tiles.has(k)));
    await page.waitForTimeout(700);
    const seen = await brightness(page);
    console.log(`${prefix} ${name} ${when}: ground ${seen.ground.toFixed(0)}, all ${seen.all.toFixed(0)}`);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${prefix}-${name}-${when}.png` });
    assert.ok(seen.ground > (when === 'day' ? 45 : 9), `${prefix} ${name} ${when}: the ground is black, ${seen.ground}`);
  }
}

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || undefined,
    args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'],
  });
  try {
    if (process.env.ONLY !== 'play') {
      // ---- draw calls on Medium ----
      const page = await open(browser, '&quality=medium');
      await page.evaluate(() => __nc.look.loadTrees());
      await page.click('#startBtn');                       // the running game hides what is far away
      for (const [name, x, z] of [['gate', -147.5, 84], ['court', -175, 58]]) {
        const calls = [];
        for (const yaw of [0, 1, 2, 3]) {
          await page.evaluate(([x, z, yaw]) => { __nc.camera.position.set(x, 2.1, z); __nc.camera.rotation.set(0, yaw * Math.PI / 2, 0, 'YXZ'); }, [x, z, yaw]);
          await page.waitForTimeout(1500);
          await page.waitForFunction(() => [...__nc.world.want].every(k => __nc.world.tiles.has(k)));
          await page.waitForTimeout(900);
          // As the game counts them, shadows and all; then once more without the park. Cars and people
          // come and go between frames, so the two counts are taken in one go.
          calls.push(await page.evaluate(() => {
            const { renderer, scene, camera } = __nc, group = scene.getObjectByName('park'), shown = group.visible;
            const count = () => { renderer.render(scene, camera); return renderer.info.render.calls; };
            const shadows = renderer.shadowMap.enabled ? renderer.shadowMap.needsUpdate : null, all = count(), again = count();
            group.visible = false; const without = count(); group.visible = shown;
            return [all, again - without, shadows];
          }));
        }
        console.log(`${name}, draws north/west/south/east (of the park): ${calls.map(([a, b]) => `${a} (${b})`).join(', ')}`);
        for (const [all, park] of calls) {
          assert.ok(all < BUDGET, `${name}: ${all} draws`);
          assert.ok(park <= 4, `${name}: the park takes ${park} draws`);
        }
      }
      await pictures(page, 'medium');
      await page.context().close();

      const low = await open(browser, '&quality=low');
      await low.click('#startBtn');
      await pictures(low, 'low', ['gate', 'court', 'lake', 'lot']);
      await low.context().close();
      const phone = await open(browser, '&quality=low', { viewport: { width: 844, height: 390 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
      await phone.click('#startBtn');
      await pictures(phone, 'phone', ['gate', 'court', 'lake']);
      await phone.context().close();
    }

    // ---- on foot ----
    const page = await open(browser, '&nogl');
    await page.click('#startBtn');
    const stand = (x, z, yaw) => page.evaluate(([x, z, yaw]) => { __nc.camera.position.set(x, 2.1, z); __nc.camera.rotation.set(0, yaw, 0, 'YXZ'); }, [x, z, yaw]);
    const me = () => page.evaluate(() => { const { x, y, z } = __nc.camera.position; return { x, y, z }; });
    const walk = async (from, yaw, done, name) => {
      await stand(...from, yaw);
      await page.waitForTimeout(200);
      await page.keyboard.down('w');
      try { await page.waitForFunction(([axis, way, to]) => __nc.camera.position[axis] * way > to * way, done, { timeout: 60000, polling: 50 }); }
      catch { assert.fail(`${name}: stopped at ${JSON.stringify(await me())}`); }
      finally { await page.keyboard.up('w'); }
      const p = await me();
      assert.ok(p.y > 1.5 && p.y < 2.8, `${name}: at height ${p.y}`);
    };
    // looking along -z is yaw 0, along -x is yaw 90 degrees
    await walk([-143, 84], Math.PI / 2, ['x', -1, -200], 'from the road through the gate to the river');
    await walk([-173.4, 82], 0, ['z', -1, 50], 'to the court');
    await walk([-165, 90], Math.PI, ['z', 1, 124], 'along the lake');
    await walk([-160, 58], Math.PI / 2, ['x', -1, -170], 'from the lot to the court');
    const pushes = async (from, yaw, name, inside) => {
      await stand(...from, yaw);
      await page.waitForTimeout(200);
      await page.keyboard.down('w'); await page.waitForTimeout(6000); await page.keyboard.up('w');
      const p = await me();
      assert.ok(inside(p), `${name}: at ${JSON.stringify(p)}`);
    };
    const dry = p => ((p.x + 184) / 15) ** 2 + ((p.z - 108) / 18) ** 2 > 1 && p.x > -206 && p.y > 1.5;
    await pushes([-165, 108], Math.PI / 2, 'into the lake', dry);
    await pushes([-184, 87.5], Math.PI, 'off the deck', dry);
    await pushes([-200, 84], Math.PI / 2, 'into the river', dry);
    // the name of the place
    await stand(-175, 58, 0);
    await page.waitForFunction(() => /westgate/i.test(document.body.textContent));

    // ---- the map and the GPS ----
    await page.keyboard.press('l');
    await page.waitForFunction(() => { const c = document.querySelector('#phone-map'); return c && c.getClientRects().length; });
    await page.waitForTimeout(600);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/map.png` });
    const known = await page.evaluate(async () => {
      const { LANDMARKS, MAP_BOUNDS } = await import('/js/city-layout.js');
      return { name: LANDMARKS.find(l => l.id === 'park')?.name, wide: MAP_BOUNDS.x0 < -206 };
    });
    assert.deepEqual(known, { name: 'Riverside Park', wide: true });
    await page.keyboard.press('l');
    await page.waitForFunction(() => !document.querySelector('#phone-map').getClientRects().length);

    // ---- by car ----
    await page.evaluate(() => { const { x, z } = __nc.playerVehicles.list[0]; __nc.camera.position.set(x, 2.1, z - 2); });
    await page.waitForFunction(() => !document.querySelector('#interact-prompt').hidden);
    await page.keyboard.press('e');
    await page.waitForFunction(() => __nc.vehicleSystem.driving);
    await page.evaluate(() => {
      const { traffic, crowd } = __nc;
      traffic.update = () => {}; crowd().update = () => {};
      for (const c of traffic.sim.cars) Object.assign(c, { x: 0, z: 0, v: 0 });
      for (const v of __nc.playerVehicles.list) if (v !== __nc.vehicleSystem.driving.vehicle) Object.assign(v, { x: 0, z: 0 });
    });
    const put = (x, z, heading) => page.evaluate(([x, z, heading]) => Object.assign(__nc.vehicleSystem.driving.vehicle, { x, z, heading, speed: 0 }), [x, z, heading]);
    const car = () => page.evaluate(() => { const { x, z, speed } = __nc.vehicleSystem.driving.vehicle; return { x, z, speed }; });
    const drive = async (from, [axis, way, to], name) => {
      await put(...from);
      await page.keyboard.down('w');
      try { await page.waitForFunction(([axis, way, to]) => __nc.vehicleSystem.driving.vehicle[axis] * way > to * way, [axis, way, to], { timeout: 60000, polling: 50 }); }
      catch { assert.fail(`${name}: the car stopped at ${JSON.stringify(await car())}`); }
      finally { await page.keyboard.up('w'); }
    };
    const stops = async (from, name, inside) => {
      await put(...from);
      await page.keyboard.down('w'); await page.waitForTimeout(5000); await page.keyboard.up('w');
      const c = await car();
      assert.ok(inside(c), `${name}: the car is at ${JSON.stringify(c)}`);
    };
    await drive([-140, 47, W], ['x', -1, -155], 'into the lot, north');
    await drive([-140, 65, W], ['x', -1, -155], 'into the lot, south');
    await drive([-155, 42, S], ['z', 1, 70], 'along the lot');
    await drive([-157, 65, W], ['x', -1, -161.5], 'into a bay');
    await drive([-158, 47, E], ['x', 1, -141], 'out of the lot');
    await stops([-140, 84, W], 'at the gate', c => c.x > -151);
    await stops([-140, 110, W], 'at the wall', c => c.x > -151);
    await stops([-155, 58, W], 'from the lot into the park', c => c.x > -165);
    await stops([-155, 50, S], 'over the end of the lot', c => c.z < 76);
    await stops([-155, 66, N], 'over the hedge', c => c.z > 35);
    console.log('on foot, by car, on the map: fine');
    assert.deepEqual(errors, [], 'page errors: ' + errors.join('; '));
    console.log('PASS park-browser');
  } finally {
    await browser.close();
  }
})().catch(e => { console.error('FAIL park-browser:', e.message, errors.slice(0, 3)); process.exit(1); });
