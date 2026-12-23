// Wanted + police loop in the real game (?debug&nogl): steal an occupied car -> 2 stars -> cruisers
// spawn 60-90 m out and chase -> the player is lost (cruisers moved out of range) -> stars clear and
// cruisers leave; then DETAINED (fine, South Precinct door, stars reset) and the HUD star row.
// Usage: BASE_URL=http://127.0.0.1:8123 node tests/browser-wanted.cjs  (npm run test:e2e -- browser-wanted)
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const BASE = (process.env.BASE_URL || 'http://127.0.0.1:8123').replace(/\/$/, '');

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || process.env.CHROME_BIN || undefined, args: ['--no-sandbox', '--enable-unsafe-swiftshader'] });
  const errors = [];
  try {
    const p = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    p.on('pageerror', e => errors.push(e.message));
    p.setDefaultTimeout(120000);
    await p.goto(BASE + '/?debug&nogl');
    await p.waitForFunction(() => !document.querySelector('#startBtn').disabled, null, { timeout: 240000 });
    await p.click('#startBtn');
    await p.waitForFunction(() => document.querySelector('#start').hidden);
    // Park the AI traffic so the scene is deterministic, then walk up to an occupied player-pool car.
    await p.evaluate(() => {
      const { traffic, playerVehicles, camera } = __nc;
      for (const c of traffic.sim.cars) Object.assign(c, { x: 95, z: 95 });
      traffic.update = () => {};
      const car = playerVehicles.list[1]; // occupied curbside car
      camera.position.set(car.x, 2.1, car.z - 2);
      // Witnessing is random now. Make this scenario deterministic: an officer is standing
      // beside the car and the next random roll is zero, so the theft is officially seen.
      const officer = __nc.peds.list.find(view => view.police) || __nc.peds.list[0];
      officer.police = true; officer.incapacitated = false;
      officer.holder.position.set(car.x + 2, 0, car.z);
      window.__restoreRandom = Math.random;
      Math.random = () => 0;
    });
    assert.equal(await p.evaluate(() => __nc.wanted.stars), 0);
    await p.waitForFunction(() => /steal occupied/.test(document.querySelector('#interact-prompt').textContent));
    await p.keyboard.press('e');
    await p.waitForFunction(() => __nc.vehicleSystem.driving);
    await p.evaluate(() => { if (window.__restoreRandom) Math.random = window.__restoreRandom; });
    assert.equal(await p.evaluate(() => __nc.wanted.stars), 2, 'an officer witnessed the theft: 2 stars');
    assert.equal(await p.evaluate(() => document.querySelectorAll('#wanted .star.on').length), 2, 'HUD shows 2 lit stars');
    // A cruiser appears 60-90 m away (checked on the first frame we see it).
    const first = await p.waitForFunction(() => {
      const c = __nc.police.cruisers[0], pl = __nc.player;
      return c ? { d: Math.hypot(c.x - pl.x, c.z - pl.z), n: __nc.police.cruisers.length } : null;
    }, null, { polling: 50 }).then(h => h.jsonValue());
    console.log('first cruiser', JSON.stringify(first));
    assert.ok(first.d > 35 && first.d < 95, 'spawned out of close range: ' + first.d);
    assert.ok(await p.evaluate(() => __nc.police.cruisers.every(c => c.view && c.view.sync)), 'cruisers have views');
    // Lose them: put every cruiser far away so nobody has line of sight, then wait out the search.
    // Patrols are eyes too now, and one was put beside the car above: take them off duty.
    await p.evaluate(() => { for (const v of __nc.peds.list) v.police = false; });
    await p.evaluate(() => { __nc.vehicleSystem.driving.vehicle.speed = 0; for (const c of __nc.police.cruisers) { c.x = 400; c.z = 400; c.speed = 0; } });
    await p.waitForFunction(() => __nc.wanted.state === 'search', null, { timeout: 120000 });
    await p.waitForFunction(() => __nc.wanted.stars === 0, null, { timeout: 240000 });
    await p.waitForFunction(() => __nc.police.count === 0, null, { timeout: 240000 });
    assert.equal(await p.evaluate(() => document.querySelectorAll('#wanted .star.on').length), 0);
    console.log('stars cleared and cruisers left');

    // DETAINED: on foot, low HP, cruiser within 4 m at 3 stars.
    await p.evaluate(() => {
      const { vehicleSystem, camera, state, wanted, police } = __nc;
      vehicleSystem.driving.vehicle.speed = 0;
      state.money = 1000; state.health = 20;
      wanted.addHeat(70);
    });
    await p.keyboard.press('e').catch(() => {});
    await p.evaluate(() => { const { police, player } = __nc; police.add(player.x + 2, player.z, 0); });
    await p.waitForFunction(() => __nc.wanted.stars === 0 && __nc.state.money < 1000, null, { timeout: 60000 });
    const out = await p.evaluate(() => ({ money: __nc.state.money, x: __nc.camera.position.x, z: __nc.camera.position.z, screen: document.querySelector('#wanted-screen-title').textContent, cruisers: __nc.police.count }));
    console.log('detained', JSON.stringify(out));
    assert.equal(out.money, 850, 'at three stars the fine is 15% of $1000 (it was 10% at every level)');
    assert.ok(Math.hypot(out.x + 36, out.z - 10) < 3, 'released at the South Precinct door');
    assert.equal(out.screen, 'DETAINED');
    assert.equal(out.cruisers, 0);
    assert.deepEqual(errors, []);
    console.log('PASS browser-wanted');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exit(1); });
