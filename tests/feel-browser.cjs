// Driving and aiming feel, in the real game: a slide by keys, by thumb and by controller, its
// boost, a chain that pays, aim help that spares a bystander, and the ways round the screen.
// Usage: BASE_URL=http://127.0.0.1:8123 node tests/feel-browser.cjs
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

const BASE = (process.env.BASE_URL || 'http://127.0.0.1:8123').replace(/\/$/, '');
const VIEWS = [
  { name: 'keys', width: 1280, height: 720 },
  { name: 'thumbs', width: 390, height: 844, touch: true },
  { name: 'controller', width: 1280, height: 720, pad: true, reduced: true },
];

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || process.env.CHROME_BIN || undefined,
    args: ['--no-sandbox', '--enable-unsafe-swiftshader'],
  });
  const errors = [];
  try {
    for (const { name, width, height, touch = false, pad = false, reduced = false } of VIEWS) {
      const page = await browser.newPage({ viewport: { width, height }, hasTouch: touch, isMobile: touch, reducedMotion: reduced ? 'reduce' : 'no-preference' });
      page.on('pageerror', error => errors.push(`${name}: ${error.message}`));
      page.on('console', message => { if (message.type() === 'error') errors.push(`${name}: ${message.text()}`); });
      page.setDefaultTimeout(60000);
      await page.addInitScript(withPad => {
        HTMLElement.prototype.requestPointerLock = () => Promise.resolve();
        window.buzzes = [];
        navigator.vibrate = pattern => { window.buzzes.push(pattern); return true; };
        if (!withPad) return;
        window.padState = { connected: true, mapping: 'standard', id: 'test', index: 0, timestamp: 1, axes: [0, 0, 0, 0],
          buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
        window.padPress = (i, on) => { window.padState.buttons[i] = { pressed: on, value: on ? 1 : 0 }; window.padState.timestamp++; };
        navigator.getGamepads = () => [window.padState];
      }, pad);
      await page.goto(`${BASE}/?debug&nogl`);
      await page.waitForFunction(() => !document.querySelector('#startBtn').disabled, null, { timeout: 120000 });
      await page.evaluate(() => { document.querySelector('#startBtn').click(); });
      await page.waitForTimeout(600);
      await page.evaluate(() => document.querySelector('.ai-skip')?.click());
      await page.waitForFunction(() => window.__ncGameplay && document.querySelector('#start').hidden);
      if (pad) {
        await page.evaluate(() => window.padPress(4, true)); await page.waitForTimeout(150);
        await page.evaluate(() => window.padPress(4, false));
        await page.waitForFunction(() => document.body.classList.contains('pad'));
      }

      // A car on an empty stretch of road, already at speed.
      const ready = (speed = 22) => page.evaluate(v0 => {
        const { playerVehicles, vehicleSystem, enterVehicle, player } = window.__ncGameplay, nc = window.__nc;
        let v = vehicleSystem.driving?.vehicle;
        if (!v) {
          v = playerVehicles.list[0];
          v.occupied = false;
          nc.camera.position.set(v.x + 2, 2.1, v.z); player.x = v.x + 2; player.z = v.z;
          enterVehicle(v);
          nc.touch().set('steerHelp', false); // it would brake for the corner; a change lets go of the sticks
        }
        for (const c of playerVehicles.list) if (c !== v) c.x += 400;
        nc.traffic.sim.cars.length = 0; // no one drives into the test
        Object.assign(v, { x: 28, z: 0, heading: 0, speed: v0, health: 100 });
      }, speed);
      await ready();
      await page.waitForTimeout(300); // a button already down when the car is entered waits for its release
      const car = () => page.evaluate(() => { const { slide, slip, charge, boost, speed, heading } = window.__ncGameplay.vehicleSystem.driving.vehicle; return { slide, slip, charge, boost, speed, heading }; });
      let cdp, fingers = [];
      const middle = async selector => { const b = await page.locator(selector).boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
      const hold = async on => {
        if (touch) {
          cdp ??= await page.context().newCDPSession(page);
          if (!on) { fingers = []; return cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); }
          const stick = await middle('#stick-move'), brake = await middle('#jump-brake');
          fingers = [{ id: 1, ...stick }]; await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: fingers });
          fingers = [{ id: 1, x: stick.x - 45, y: stick.y }]; await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: fingers });
          fingers = [...fingers, { id: 2, ...brake }]; await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: fingers });
        } else if (pad) await page.evaluate(down => { window.padState.axes[0] = down ? -1 : 0; window.padPress(4, down); }, on);
        else for (const key of ['a', ' ']) await page.keyboard[on ? 'down' : 'up'](key);
      };
      await page.evaluate(() => {
        window.flowLog = [];
        window.peak = { slide: 0, slip: 0, charge: 0 };
        const watch = () => {
          const v = window.__ncGameplay.vehicleSystem.driving?.vehicle;
          if (v) for (const key of Object.keys(window.peak)) window.peak[key] = Math.max(window.peak[key], v[key] || 0);
          const line = document.querySelector('#fx-flow').textContent;
          if (line && window.flowLog.at(-1) !== line) window.flowLog.push(line);
          requestAnimationFrame(watch);
        };
        watch();
      });
      await hold(true);
      await ready(); // placing two fingers took a second of rolling out
      await page.waitForFunction(() => { const v = window.__ncGameplay.vehicleSystem.driving.vehicle; return v.charge > 0.4 || v.speed < 9; }, null, { polling: 16 });
      await hold(false);
      const peak = await page.evaluate(() => window.peak);
      assert.ok(peak.slide > 0.6 && peak.slip > 0.15 && peak.charge >= 0.35, `${name}: no slide: ${JSON.stringify([peak, await car()])}`);
      await page.waitForFunction(() => window.__ncGameplay.vehicleSystem.driving.vehicle.charge === 0);
      assert.ok((await car()).heading > 0.4, `${name}: turned left`);
      assert.ok(await page.evaluate(() => window.__nc.feel.marks.tyres.count > 0), `${name}: tyre marks`);
      assert.ok((await page.evaluate(() => window.flowLog)).some(line => /Slide|Boost ready/.test(line)), `${name}: the line names the slide`);
      console.log(`${name}: slide ${JSON.stringify(Object.fromEntries(Object.entries(peak).map(([k, v]) => [k, +v.toFixed(2)])))}`);

      // Two close calls in a row pay once, at most $60.
      const paid = await page.evaluate(async () => {
        const nc = window.__nc, { state } = window.__ncGameplay, wait = ms => new Promise(done => setTimeout(done, ms));
        await wait(5000); // the slide's own step runs out
        const before = state.money;
        const v = { x: 28, z: 0, heading: 0, speed: 20 }, passes = [{ x: 30.5, z: 0, hx: 0, hz: -1, v: 10 }, { x: 30.5, z: 0, hx: 0, hz: -1, v: 10 }];
        for (const c of passes) for (const z of [0, -7]) { c.z = z; nc.flow.update(0.001, { car: v, cars: [c] }); }
        const mult = nc.flow.state.mult, text = document.querySelector('#fx-flow').textContent;
        await wait(5000);
        return { mult, text, gain: state.money - before };
      });
      assert.deepEqual(paid, { mult: 2, text: 'Close call · x2', gain: 12 }, name);

      // The prompt stays off the car, which is in the middle of the screen.
      await page.evaluate(() => { window.__ncGameplay.vehicleSystem.driving.vehicle.speed = 0; });
      await page.waitForFunction(() => !document.querySelector('#interact-prompt').hidden);
      const prompt = await page.locator('#interact-prompt').boundingBox();
      assert.ok(prompt.x > width * 0.6 || prompt.y > height * 0.7, `${name}: prompt at ${JSON.stringify(prompt)}`);

      // A bystander in front, someone who fights a little to the side.
      await page.evaluate(() => {
        const nc = window.__nc, g = window.__ncGameplay;
        g.exitVehicle(true, true);
        g.combat.equip(true);
      });
      const shot = await page.evaluate(async () => {
        const nc = window.__nc, { peds, player, combat, fireWeapon } = window.__ncGameplay, wait = ms => new Promise(done => setTimeout(done, ms));
        const [bystander, fighter] = peds.list.filter(p => !p.police && !p.incapacitated);
        const other = [...peds.list, bystander].filter(p => p !== bystander && p !== fighter);
        nc.camera.rotation.set(0, 0, 0, 'YXZ');
        const place = () => {
          player.x = 28; player.z = 20; nc.camera.position.x = 28; nc.camera.position.z = 20; nc.camera.rotation.y = 0;
          for (const p of other) p.holder.position.z = 500;
          bystander.holder.position.set(28, bystander.holder.position.y, 14);
          fighter.holder.position.set(28 - Math.sin(0.22) * 12, fighter.holder.position.y, 20 - Math.cos(0.22) * 12);
        };
        for (const p of [bystander, fighter]) p.health = 100;
        fighter.intent = 'fight'; fighter.remaining = 5;
        let locked = false;
        for (let i = 0; i < 20 && !locked; i++) { place(); await wait(30); locked = document.querySelector('#crosshair').classList.contains('locked'); }
        place(); fighter.intent = 'fight'; combat.tick(2);
        fireWeapon();
        return { locked, bystander: bystander.health, fighter: fighter.health };
      });
      if (touch || pad) assert.deepEqual(shot, { locked: true, bystander: 100, fighter: 66 }, name);
      else assert.deepEqual(shot, { locked: false, bystander: 66, fighter: 100 }, 'a mouse aims by itself');
      console.log(`${name}: ${JSON.stringify(shot)}`);
      const buzzes = await page.evaluate(() => window.buzzes.length);
      assert.equal(buzzes > 0, touch, `${name}: ${buzzes} vibrations`);

      // One press from the pause screen to the graphics settings.
      await page.evaluate(() => window.__nc.session.pause());
      if (pad) {
        const tap = async i => { for (const on of [true, false]) { await page.evaluate(([n, down]) => window.padPress(n, down), [i, on]); await page.waitForTimeout(120); } };
        for (let i = 0; i < 12 && await page.evaluate(() => document.activeElement.id !== 'settings-jump'); i++) await tap(13);
        assert.equal(await page.evaluate(() => document.activeElement.id), 'settings-jump', 'the D-pad reaches Settings');
        await tap(0);
      } else await page.locator('#settings-jump').click();
      await page.waitForFunction(() => {
        const box = document.querySelector('#gfx-quality').getBoundingClientRect();
        return document.activeElement.id === 'gfx-quality' && box.top >= 0 && box.bottom <= innerHeight;
      });
      if (touch) {
        assert.equal(await page.locator('#touch-aim').isChecked(), true);
        assert.equal(await page.locator('#touch-buzz-row').isVisible(), true);
      }
      assert.equal(await page.locator('#pad-aim').isVisible(), pad, `${name}: the controller box`);
      await page.close();
    }

    // Sideways, no map button lies on the map.
    const page = await browser.newPage({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
    page.setDefaultTimeout(60000);
    await page.goto(`${BASE}/?debug&nogl`);
    await page.waitForFunction(() => !document.querySelector('#startBtn').disabled, null, { timeout: 120000 });
    await page.evaluate(() => { document.querySelector('#startBtn').click(); });
    await page.waitForFunction(() => document.querySelector('#start').hidden);
    await page.evaluate(() => { const nc = window.__nc; nc.session.openPhone(); nc.phoneUI.openAt('gps'); nc.mapScreen.full(true); });
    const map = await page.locator('#phone-map').boundingBox();
    for (const id of ['map-in', 'map-out', 'map-you', 'map-close']) {
      const box = await page.locator('#' + id).boundingBox();
      assert.ok(box.x >= map.x + map.width && box.x + box.width <= 844 && box.y + box.height <= 390 && box.height >= 44, `${id}: ${JSON.stringify(box)}`);
    }
    await page.locator('#map-close').tap();
    assert.deepEqual(errors, []);
    console.log('FEEL_PASS');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exit(1); });
