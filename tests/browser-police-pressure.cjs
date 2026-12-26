// Police pressure in the real game (?debug&nogl): ranged officer fire hurts at 3 stars,
// police helicopters arrive at 4 stars and a second joins at 5 stars.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const BASE = (process.env.BASE_URL || 'http://127.0.0.1:8123').replace(/\/$/, '');
const executablePath = process.env.CHROME_PATH || process.env.CHROME_BIN || undefined;

(async () => {
  const browser = await chromium.launch({ executablePath, headless: true, args: ['--no-sandbox', '--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(120000);
    await page.goto(`${BASE}/?debug&nogl`);
    await page.waitForFunction(() => window.__nc?.policeAir && window.__nc?.policeCombat && !document.querySelector('#startBtn').disabled, null, { timeout: 180000 });
    await page.click('#startBtn');
    await page.waitForFunction(() => document.querySelector('#start').hidden);

    // Keep traffic out of the way and stage an armed player beside a patrol officer facing them.
    await page.evaluate(() => {
      const { traffic, peds, player, wanted, state } = __nc;
      for (const car of traffic.sim.cars) Object.assign(car, { x: 95, z: 95 });
      traffic.update = () => {};
      peds.update = () => {};
      wanted.set(60); // 3 stars
      state.health = 100;
      __nc.combat.equip(true);
      const cop = peds.list.find(view => view.police && !view.incapacitated) || peds.list[0];
      cop.police = true; cop.incapacitated = false;
      cop.holder.position.set(player.x + 8, 0, player.z);
      cop.holder.rotation.y = Math.atan2(player.x - cop.holder.position.x, player.z - cop.holder.position.z);
      window.__shots = [];
      __nc.gameEvents.on('police:shot', shot => window.__shots.push({ ...shot, seen: __nc.policeFx.activeShots })); // a bullet is gone in a few frames
    });
    await page.waitForFunction(() => window.__shots?.some(shot => shot.source === 'officer'), null, { timeout: 15000 });
    await page.waitForFunction(() => __nc.state.health < 100, null, { timeout: 15000 });
    const fire = await page.evaluate(() => ({
      health: __nc.state.health,
      officerShots: window.__shots.filter(shot => shot.source === 'officer').length,
      hits: window.__shots.filter(shot => shot.source === 'officer' && shot.hit).length,
      tracers: Math.min(...window.__shots.filter(shot => shot.source === 'officer').map(shot => shot.seen)),
    }));
    assert.ok(fire.officerShots >= 2, 'officers fire a burst at 3 stars');
    assert.ok(fire.health < 100, 'ranged police fire damages the player');
    assert.ok(fire.tracers > 0, 'every shot is seen');

    // 4 stars: one helicopter; 5 stars: two.
    await page.evaluate(() => { __nc.state.health = 100; __nc.wanted.set(80); });
    await page.waitForFunction(() => __nc.policeAir.count === 1, null, { timeout: 15000 });
    const heli4 = await page.evaluate(() => {
      const h = __nc.policeAir.helicopters[0];
      return { y: h.y, mode: h.mode, view: Boolean(h.view) };
    });
    assert.equal(heli4.mode, 'orbit');
    assert.ok(heli4.y > 15, 'helicopter flies above the rooftops');
    assert.equal(heli4.view, true, 'helicopter has a rendered view');
    await page.evaluate(() => { __nc.wanted.set(100); });
    await page.waitForFunction(() => __nc.policeAir.count === 2, null, { timeout: 15000 });
    assert.equal(await page.evaluate(() => __nc.policeAir.helicopters.every(h => h.y > 15)), true);

    // Drop the heat: air units leave and the scene clears.
    await page.evaluate(() => { __nc.wanted.reset('reset'); __nc.police.clear(); __nc.policeAir.clear(); });
    await page.waitForFunction(() => __nc.policeAir.count === 0, null, { timeout: 10000 });
    assert.deepEqual(errors, []);
    console.log('PASS police pressure: ranged officer fire and 4/5-star helicopter response');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error('FAIL police pressure:', error); process.exit(1); });
