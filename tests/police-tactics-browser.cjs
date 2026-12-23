// The hunt in the real game (?debug&nogl&seed=7): at five stars the cars take different jobs and stay on
// the streets; unseen they search round the last place; both maps mark them and the city map's legend
// says so; an arrest at the wheel of a stolen car costs a share of the cash that grows with the stars and
// the police keep the car; after Continue the cars start a street away.
// Usage: BASE_URL=http://127.0.0.1:8123 node tests/police-tactics-browser.cjs  (npm run test:e2e -- police-tactics-browser)
// SHOTS=dir also draws the world and saves pictures of the map and the arrest card at four sizes.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const BASE = (process.env.BASE_URL || 'http://127.0.0.1:8123').replace(/\/$/, '');
const SHOTS = process.env.SHOTS;

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || process.env.CHROME_BIN || undefined, args: ['--no-sandbox', '--enable-unsafe-swiftshader'] });
  const errors = [];
  const open = async options => {
    const context = await browser.newContext(options);
    const p = await context.newPage();
    p.on('pageerror', e => errors.push(e.message));
    p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    p.setDefaultTimeout(120000);
    await p.goto(BASE + (SHOTS ? '/?debug&seed=7&quality=low' : '/?debug&nogl&seed=7'));
    await p.waitForFunction(() => !document.querySelector('#startBtn').disabled, null, { timeout: 240000 });
    await p.click('#startBtn');
    await p.waitForFunction(() => document.querySelector('#start').hidden);
    await p.evaluate(() => { for (const c of __nc.traffic.sim.cars) Object.assign(c, { x: -140, z: -140 }); __nc.traffic.update = () => {}; });
    return p;
  };
  const shot = async (p, name) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/${name}.png` }); };
  // Drives car 1 east along the start street, so it stays a running car for the cutters.
  const drive = () => {
    const { playerVehicles, vehicleSystem, camera, wanted } = __nc, car = playerVehicles.list[1];
    Object.assign(car, { x: -80, z: 31, heading: Math.PI / 2, speed: 0 }); camera.position.x = -80; camera.position.z = 28;
    if (!vehicleSystem.driving) vehicleSystem.enter(car, { x: -80, z: 29 });
    wanted.set(97);
    window.__drive = setInterval(() => { car.speed = 11; if (car.x > 90) car.x = -80; car.z = 31; car.heading = Math.PI / 2; }, 16);
  };
  try {
    const sizes = SHOTS ? [[1280, 720], [320, 640], [390, 844], [844, 390]] : [[1280, 720]];
    for (const [width, height] of sizes) {
      const touch = width < 900, tag = `${width}x${height}`;
      const p = await open({ viewport: { width, height }, hasTouch: touch, isMobile: touch });
      await p.evaluate(drive);
      await p.evaluate(() => { __nc.police.add(-112, 28, Math.PI / 2); __nc.police.add(28, -28, 0); }); // wherever the others spawn
      await p.waitForFunction(() => __nc.police.cruisers.some(c => c.role === 'cutoff' || c.role === 'block')
        && __nc.police.cruisers.some(c => c.role === 'follow'), null, { polling: 100 })
        .catch(async e => { console.log(await p.evaluate(() => JSON.stringify([__nc.wanted.stars, !!__nc.vehicleSystem.driving, __nc.police.unseenFor, __nc.police.cruisers.map(c => [c.role, Math.round(c.x), Math.round(c.z)])]))); throw e; });
      await p.waitForTimeout(2500);
      const hunt = await p.evaluate(() => ({ roles: __nc.police.cruisers.map(c => c.role), at: __nc.police.cruisers.map(c => [Math.round(c.x), Math.round(c.z)]) }));
      console.log(tag, 'chase', JSON.stringify(hunt));
      await shot(p, `chase-${tag}`);
      await p.evaluate(() => { clearInterval(window.__drive); __nc.vehicleSystem.driving.vehicle.speed = 0; });
      // Out of sight: the cars spread round the last place, and the maps draw it.
      await p.evaluate(() => {
        const car = __nc.vehicleSystem.driving.vehicle;
        for (const v of __nc.peds.list) v.police = false;
        for (const [i, c] of __nc.police.cruisers.entries()) Object.assign(c, { x: [28, -28, 84, -84][i % 4], z: [84, -28, 28, -28][i % 4], speed: 0 });
        __nc.police.officers.clear();
        window.__hide = setInterval(() => { car.x = -140; car.z = 140; }, 16);
      });
      await p.waitForFunction(() => __nc.police.cruisers.filter(c => c.role === 'sector').length >= 2 && __nc.police.unseenFor > 3, null, { polling: 100 });
      await p.evaluate(() => { // next to the search, so the map has something to show
        clearInterval(window.__hide);
        const car = __nc.vehicleSystem.driving.vehicle, at = __nc.police.lastKnown;
        Object.assign(car, { x: at.x, z: at.z });
        Object.assign(__nc.player, { x: at.x, z: at.z });
        const [a, b] = __nc.police.cruisers;
        Object.assign(a, { x: at.x + 22, z: at.z }); if (b) Object.assign(b, { x: at.x - 30, z: at.z + 4 });
      });
      await p.evaluate(() => document.querySelector('#minimap').click());
      await p.waitForFunction(() => document.querySelector('#phone')?.classList.contains('map-full'));
      await p.waitForFunction(() => [...document.querySelectorAll('#phone li, #phone .legend *')].some(e => e.textContent.trim() === 'Police'));
      await p.waitForTimeout(800);
      await shot(p, `map-${tag}`);
      console.log(tag, 'city map open with a Police legend row');
      await p.context().close();
    }

    // Caught at five stars in a stolen car: a quarter of the cash, and the car does not wait outside.
    const p = await open({ viewport: { width: 1280, height: 720 } });
    await p.evaluate(() => {
      const { playerVehicles, vehicleSystem, camera, wanted, police, state, peds } = __nc, car = playerVehicles.list[1];
      for (const v of peds.list) v.police = false;
      window.__home = [car.x, car.z];
      Object.assign(car, { x: 20, z: 28, heading: Math.PI / 2, speed: 0, occupied: true }); camera.position.x = 20; camera.position.z = 25;
      vehicleSystem.enter(car, { x: 20, z: 26 });
      state.money = 1000; wanted.set(97); police.add(11, 28, Math.PI / 2);
    });
    assert.equal(await p.evaluate(() => __nc.vehicleSystem.driving.stolen), true);
    await p.waitForFunction(() => /\$250 fine/.test(document.querySelector('#arrest-text').textContent) && !document.querySelector('#arrest').hidden);
    await shot(p, 'arrest-1280x720');
    await p.waitForFunction(() => __nc.wanted.stars === 0);
    await p.waitForFunction(() => /kept the stolen car/.test(document.querySelector('#narrative').textContent));
    const after = await p.evaluate(() => { const car = __nc.playerVehicles.list[1]; return { money: __nc.state.money, car: [car.x, car.z], home: window.__home, driving: !!__nc.vehicleSystem.driving }; });
    assert.equal(after.money, 750);
    assert.deepEqual(after.car, after.home);
    assert.equal(after.driving, false);
    console.log('arrested at five stars: $250 of $1000, the stolen car is gone from the station');

    // Continue in the middle of a hunt: the cars are a street away, not on top of you.
    await p.evaluate(() => { for (const v of __nc.peds.list) v.police = false; __nc.wanted.set(70); __nc.saveGame(); });
    await p.reload();
    await p.waitForFunction(() => !document.querySelector('#startBtn').disabled, null, { timeout: 240000 });
    await p.click('#startBtn');
    await p.waitForFunction(() => __nc.police.count === 2, null, { polling: 30 });
    const far = await p.evaluate(() => __nc.police.cruisers.map(c => Math.round(Math.hypot(c.x - __nc.player.x, c.z - __nc.player.z))));
    console.log('after Continue the cars are', far.join(' and '), 'm off');
    assert.ok(far.every(d => d > 45), String(far));
    await p.waitForTimeout(5000);
    assert.equal(await p.evaluate(() => __nc.wanted.stars), 3, 'still wanted, not arrested');
    assert.deepEqual(errors, []);
    console.log('PASS police-tactics-browser');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exit(1); });
