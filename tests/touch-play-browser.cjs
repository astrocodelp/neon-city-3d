// The first job with thumbs only: walk to a car, drive to the marker, get out and talk. Also: a
// wall met at 20 degrees keeps most of the speed, and turning the phone lets go of every stick.
// Usage: BASE_URL=http://127.0.0.1:8123 node tests/touch-play-browser.cjs
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

const BASE = (process.env.BASE_URL || 'http://127.0.0.1:8123').replace(/\/$/, '');

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || process.env.CHROME_BIN || undefined,
    args: ['--no-sandbox', '--enable-unsafe-swiftshader'],
  });
  const errors = [];
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    page.setDefaultTimeout(60000);
    await page.addInitScript(() => { window.keys = 0; addEventListener('keydown', () => { window.keys++; }, true); });
    await page.goto(`${BASE}/?debug&nogl`);
    await page.waitForFunction(() => !document.querySelector('#startBtn').disabled, null, { timeout: 120000 });
    await page.locator('#startBtn').tap();
    await page.waitForTimeout(600);
    await page.evaluate(() => document.querySelector('.ai-skip')?.click());
    await page.waitForFunction(() => window.__ncGameplay && !document.querySelector('#walking').hidden);

    const cdp = await page.context().newCDPSession(page);
    const fingers = new Map();
    const send = type => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [...fingers.values()] });
    const centre = async selector => {
      const box = await page.locator(selector).boundingBox();
      assert.ok(box, `${selector} should be visible`);
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    };
    // CDP ends every finger at once, so a lift re-places the ones that stay down.
    const press = async (id, selector) => { fingers.set(id, { id, ...await centre(selector) }); await send('touchStart'); };
    const slide = async (id, origin, dx, dy) => { fingers.set(id, { id, x: origin.x + dx, y: origin.y + dy }); await send('touchMove'); };
    const lift = async () => { fingers.clear(); await send('touchEnd'); await page.waitForTimeout(80); };
    const read = () => page.evaluate(() => {
      const { player, vehicleSystem } = window.__ncGameplay;
      const v = vehicleSystem.driving?.vehicle;
      return { x: v?.x ?? player.x, z: v?.z ?? player.z, heading: v?.heading ?? 0, speed: v?.speed ?? 0, driving: !!v,
        yaw: window.__nc.camera.rotation.y, prompt: document.querySelector('#interact-prompt').hidden ? '' : document.querySelector('#interact-prompt').textContent };
    });
    // Walk at `target` with the move stick, as a thumb would: the push is relative to the view.
    const walk = async (target, done) => {
      await press(1, '#stick-move');
      const origin = await centre('#stick-move');
      for (let i = 0; i < 200; i++) {
        const at = await read();
        if (done(at)) return lift();
        const dx = target.x - at.x, dz = target.z - at.z, d = Math.hypot(dx, dz) || 1;
        const ahead = (-dx * Math.sin(at.yaw) - dz * Math.cos(at.yaw)) / d;
        const side = (dx * Math.cos(at.yaw) - dz * Math.sin(at.yaw)) / d;
        await slide(1, origin, side * 34, -ahead * 34);
        await page.waitForTimeout(120);
      }
      assert.fail(`never arrived: ${JSON.stringify(await read())}`);
    };

    const car = await page.evaluate(() => {
      const { player, playerVehicles } = window.__ncGameplay;
      const [c] = [...playerVehicles.list].sort((a, b) => Math.hypot(a.x - player.x, a.z - player.z) - Math.hypot(b.x - player.x, b.z - player.z));
      return { x: c.x, z: c.z };
    });
    await walk(car, at => /enter/.test(at.prompt));
    await page.locator('#interact').tap();
    await page.waitForFunction(() => window.__ncGameplay.vehicleSystem.driving);
    console.log('in the car');

    // Drive: the stick held up, the steering help following the gold route.
    const route = await page.evaluate(() => window.__nc.route());
    const marker = route.at(-1);
    const origin = await centre('#stick-move');
    await press(1, '#stick-move');
    let arrived = false, stuck = 0, back = 0;
    for (let i = 0; i < 500 && !arrived; i++) {
      const at = await read();
      const left = Math.hypot(marker.x - at.x, marker.z - at.z);
      if (left < 9) { arrived = true; break; }
      // Against a kerb or a bumper: back off with the wheel over, as a player would.
      stuck = back === 0 && Math.abs(at.speed) < 0.5 ? stuck + 1 : 0;
      if (stuck > 8) { back = 9; stuck = 0; }
      // Turn by thumb only when the route starts behind or far to the side; else hands off.
      const next = await page.evaluate(() => {
        const path = window.__nc.route(), v = window.__ncGameplay.vehicleSystem.driving.vehicle;
        const p = path.find((q, n) => n && Math.hypot(q.x - v.x, q.z - v.z) > 8) || path.at(-1);
        const off = Math.atan2(p.x - v.x, p.z - v.z) - v.heading;
        return Math.atan2(Math.sin(off), Math.cos(off));
      });
      const wheel = Math.abs(next) > 0.9 ? -Math.sign(next) * 34 : 0;
      if (back > 0) { back--; await slide(1, origin, -wheel, 34); } else await slide(1, origin, wheel, Math.abs(at.speed) < (left < 40 ? 5 : 9) ? -34 : 0);
      await page.waitForTimeout(100);
    }
    await lift();
    assert.ok(arrived, `did not reach the marker: ${JSON.stringify(await read())}`);
    await press(2, '#jump-brake');
    await page.waitForFunction(() => Math.abs(window.__ncGameplay.vehicleSystem.driving.vehicle.speed) < 0.8);
    await lift();
    await page.locator('#interact').tap();
    await page.waitForFunction(() => !window.__ncGameplay.vehicleSystem.driving);
    console.log('parked and out');
    await walk(marker, at => /Mara/.test(at.prompt));
    await page.locator('#interact').tap(); // the talk with Mara takes a few seconds
    await page.waitForFunction(() => window.__ncGameplay.heists.stage().kind !== 'prepare');
    await page.locator('#dialogue-choices button:has-text("Skip the plan")').tap(); // her plan is a talk now
    await page.waitForFunction(() => document.querySelector('#dialogue').hidden);
    assert.equal(await page.evaluate(() => window.keys), 0, 'no keyboard event was used');
    console.log('went over the plan with Mara');

    // Turning the phone with a thumb down releases the keys.
    await press(1, '#stick-move');
    await slide(1, await centre('#stick-move'), 0, -44);
    assert.ok((await page.evaluate(() => window.__nc.held())).includes('KeyW'));
    const thumbAt = await read();
    await page.waitForTimeout(400);
    assert.ok(Math.hypot((await read()).x - thumbAt.x, (await read()).z - thumbAt.z) > 0.3, 'the thumb was walking');
    await page.setViewportSize({ width: 844, height: 390 });
    await page.waitForTimeout(500);
    assert.deepEqual(await page.evaluate(() => window.__nc.held()), [], 'the rotation releases the keys');
    const still = await read();
    await page.waitForTimeout(500);
    const later = await read();
    assert.ok(Math.hypot(later.x - still.x, later.z - still.z) < 0.01, 'still walking after the rotation');
    await lift();
    console.log('rotation releases the stick');

    // A wall at 20 degrees, built far from the city so nothing else is in the way.
    await walk(await page.evaluate(() => {
      const { player, playerVehicles } = window.__ncGameplay;
      const c = playerVehicles.list.reduce((a, b) => (Math.hypot(a.x - player.x, a.z - player.z) < Math.hypot(b.x - player.x, b.z - player.z) ? a : b));
      return { x: c.x, z: c.z };
    }), at => /enter/.test(at.prompt));
    await page.locator('#interact').tap();
    await page.waitForFunction(() => window.__ncGameplay.vehicleSystem.driving);
    // Steering help: nose 0.6 rad off where it aims and no thumb on the wheel. The car comes round by itself.
    // With no wheel at all the heading cannot change otherwise, so any turn back is the help.
    const before = await page.evaluate(async () => {
      // Nothing to bump into here or in the next check: walls and other cars are set aside.
      window.__nc.colliders.splice(0);
      (await import('./js/street-solids.js')).STREET_SOLIDS.splice(0); // benches and planters too
      window.__nc.traffic.sim?.cars.splice(0);
      window.__ncGameplay.playerVehicles.list.splice(0);
      // The drive above can run somebody over. That brings a star, and a hunted driver gets no steering help
      // (that is the rule), and it costs speed. So the sheet is clean here and the car passes people by.
      for (const p of window.__nc.peds.list) p.nonLethal = true;
      window.__nc.wanted.reset('test');
      const { lanePoint } = await import('./js/drive-assist.js');
      const v = window.__ncGameplay.vehicleSystem.driving.vehicle, goal = lanePoint(window.__nc.route(), 9.5);
      v.heading = Math.atan2(goal.x - v.x, goal.z - v.z) + 0.6;
      v.speed = 9;
      return v.heading;
    });
    let turned = 0;
    for (let i = 0; i < 12 && turned > -0.15; i++) {
      await page.waitForTimeout(100);
      const d = await page.evaluate(() => window.__ncGameplay.vehicleSystem.driving.vehicle.heading) - before;
      turned = Math.atan2(Math.sin(d), Math.cos(d));
    }
    const why = await page.evaluate(() => JSON.stringify({ hunted: document.body.classList.contains('hunted'),
      v: ['x', 'z', 'heading', 'speed'].map(k => window.__ncGameplay.vehicleSystem.driving.vehicle[k]), route: window.__nc.route().slice(0, 3) }));
    assert.ok(turned < -0.12, `steering help turned ${turned.toFixed(2)} rad ${why}`);
    console.log(`steering help: turned ${(-turned).toFixed(2)} rad back to the route with the wheel untouched`);

    // A wall of its own on the empty ground, met at 20 degrees with the stick held up.
    await page.evaluate(() => {
      window.__nc.colliders.push({ x: 0, z: 0, hx: 90, hz: 2 });
      window.__nc.touch().set('steerHelp', false); // the wall is on no route
    });
    await press(1, '#stick-move');
    await slide(1, await centre('#stick-move'), 0, -34); // on the gas throughout
    const after = await page.evaluate(async () => {
      const v = window.__ncGameplay.vehicleSystem.driving.vehicle;
      Object.assign(v, { x: -40, z: 8, heading: Math.PI / 2 + 20 * Math.PI / 180, speed: 20 });
      await new Promise(done => setTimeout(done, 1200));
      return { speed: v.speed, x: v.x, z: v.z };
    });
    await lift();
    assert.ok(after.speed > 10 && after.x > -28 && after.z < 4 && after.z > 3, `wall at 20 degrees: ${JSON.stringify(after)}`);
    console.log(`wall at 20 degrees: ${after.speed.toFixed(1)} m/s left of 20`);

    assert.deepEqual(errors, []);
    console.log('TOUCH_PLAY_PASS');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error.message || error); process.exit(1); });
