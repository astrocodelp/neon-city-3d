// Every vehicle is drawn by js/vehicle-fleet.js: draws, wheels, lamps, dents, theft and photo pictures.
// Usage: BASE_URL=http://127.0.0.1:8123 node tests/browser-fleet.cjs   (npm run test:e2e -- browser-fleet)
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

const BASE = (process.env.BASE_URL || 'http://127.0.0.1:8123').replace(/\/$/, '');
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || undefined,
    args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'],
  });
  const errors = [], passed = name => console.log('PASS', name);
  try {
    const page = await browser.newPage({ viewport: { width: 960, height: 600 }, serviceWorkers: 'block' });
    page.setDefaultTimeout(120000);
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (/THREE\.WebGLProgram|Shader Error/.test(m.text())) errors.push(m.text().slice(0, 600)); });
    await page.goto(`${BASE}/?debug&seed=5&quality=medium`);
    await page.waitForFunction(() => window.__nc?.playerVehicles?.ready && !document.querySelector('#startBtn').disabled, null, { timeout: 280000 });
    await page.evaluate(() => document.querySelector('#startBtn').click());
    await page.waitForFunction(() => __nc.fleet.stats().draws > 0);

    // One of each model joins the traffic, then the crossing is looked at from four sides.
    const views = await page.evaluate(async () => {
      const { MODELS } = await import('./js/vehicle-classes.js');
      const { fleet, traffic, camera, scene, look, renderer } = __nc, models = Object.keys(MODELS), out = [];
      __nc.freeze = true;
      traffic.cars.forEach((v, i) => {
        const c = traffic.sim.cars[i];
        fleet.remove(v.holder.userData.fleet); c.model = models[i % models.length];
        fleet.add(v.holder, c.model, { source: c, kind: 'traffic' });
      });
      const at = camera.position.clone(), facing = camera.quaternion.clone();
      for (const [x, z] of [[at.x, at.z], [28, 28]]) for (let side = 0; side < 4; side++) {
        camera.position.set(x, 2.1, z); camera.rotation.set(0, side * Math.PI / 2, 0, 'YXZ'); camera.updateMatrixWorld(true);
        renderer.info.autoReset = false; renderer.info.reset(); look.render(scene, camera);
        out.push({ ...fleet.stats(), calls: renderer.info.render.calls });
        renderer.info.autoReset = true;
      }
      camera.position.copy(at); camera.quaternion.copy(facing); __nc.freeze = false;
      return out;
    });
    for (const v of views) assert.ok(v.draws <= 18 && v.calls <= 350, JSON.stringify(v));
    passed(`all thirteen models about: at most ${Math.max(...views.map(v => v.draws))} draws for vehicles, ${Math.max(...views.map(v => v.calls))} calls a picture`);

    // Drive one: same shape and paint before and after, wheels that roll, front wheels that steer.
    const drive = await page.evaluate(async () => {
      const { playerVehicles, vehicleSystem, enterVehicle, player } = window.__ncGameplay, { fleet, camera, traffic } = __nc;
      const v = playerVehicles.list[0], e = v.holder.userData.fleet, paint = e.colour.getHex(), parked = { on: e.on, tail: e.tail };
      const wait = ms => new Promise(r => setTimeout(r, ms));
      traffic.sim.cars.length = 0;
      v.occupied = false; camera.position.set(v.x + 2, 2.1, v.z); player.x = v.x + 2; player.z = v.z;
      enterVehicle(v);
      Object.assign(v, { x: 28, z: -20, heading: 0, speed: 12 }); await wait(700);
      Object.assign(v, { x: 28, z: -20, heading: 0, speed: 12 }); await wait(250);
      const spin = e.pose.spin, z = v.z;
      await wait(500); for (let i = 0; i < 40 && v.z - z <= 1.5; i++) await wait(50); // a slow computer draws, and drives, slower
      const rolled = (e.pose.spin - spin) * e.spec.R, went = v.z - z;
      return { parked, driving: !!vehicleSystem.driving, near: e.near, on: e.on, same: e === v.holder.userData.fleet && fleet.entries.includes(e) && paint === e.colour.getHex(), rolled, went };
    });
    assert.deepEqual([drive.parked.on, drive.driving, drive.near, drive.on, drive.same], [false, true, true, true, true]);
    assert.ok(drive.went > 1 && Math.abs(drive.rolled - drive.went) < drive.went * 0.35 + 0.5, JSON.stringify(drive));
    passed('a parked car is dark; the driven one lights up and its wheels roll with the road');

    // A dented nose looks different from a whole one, and a repair takes it away.
    const looks = await page.evaluate(async () => {
      const { fleet, scene, look, camera, renderer } = __nc, v = window.__ncGameplay.vehicleSystem.driving.vehicle, gl = renderer.getContext();
      __nc.freeze = true; await new Promise(r => setTimeout(r, 300));
      const shot = () => {
        fleet.update(1e-4);
        camera.position.set(v.x + 2, 1.6, v.z + 6); camera.lookAt(v.x, 0.6, v.z); camera.updateMatrixWorld(true);
        look.render(scene, camera);
        const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, data = new Uint8Array(w * h * 4);
        gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, data); return data;
      };
      const differ = (a, b) => { let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 40) n++; return n; };
      v.health = 100; v.dent = [0, 0, 0, 0]; shot(); const whole = shot();
      v.health = 30; v.dent = [1, 0, 0, 1]; const hit = shot();
      v.health = 100; const mended = shot();
      __nc.freeze = false;
      return { hit: differ(whole, hit), mended: differ(whole, mended), dent: v.dent };
    });
    assert.ok(looks.hit > 800 && looks.mended < looks.hit / 4, JSON.stringify(looks));
    assert.deepEqual(looks.dent, [0, 0, 0, 0]);
    passed('a crash shows on the body, a repair takes it out');
    assert.deepEqual(errors, []);
  } catch (error) { console.error(error); process.exitCode = 1; }
  finally { await browser.close(); }
})();
