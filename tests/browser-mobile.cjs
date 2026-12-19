// Mobile touch playability: start, move, look (including pitch), jump, drive, fight and menus.
// Usage: BASE_URL=http://127.0.0.1:8123 node tests/browser-mobile.cjs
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
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 3,
    });
    page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(20000);
    const cdp = await page.context().newCDPSession(page);
    const hold = async (selector, ms = 350) => {
      const box = await page.locator(selector).boundingBox();
      assert.ok(box, `${selector} should be visible`);
      const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
      await page.waitForTimeout(ms);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await page.waitForTimeout(90);
    };
    const tap = selector => page.locator(selector).tap();

    await page.goto(`${BASE}/?debug&nogl`);
    await page.waitForFunction(() => !document.querySelector('#startBtn').disabled, null, { timeout: 120000 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true,
      'no horizontal overflow on a phone');
    assert.equal(await page.locator('.tip-line.keyboard-only').isVisible(), false,
      'phone start screen does not show WASD keyboard hints');
    assert.equal(await page.locator('.tip-line.touch-only').isVisible(), true,
      'phone start screen shows touch instructions');
    await tap('#startBtn');
    await page.waitForFunction(() => document.querySelector('#start').hidden);
    await page.waitForFunction(() => /left pad/i.test(document.querySelector('#hint-line')?.textContent || ''),
      null, { timeout: 10000 });
    assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('#walking')).display !== 'none'), true,
      'touch controls are visible on a coarse-pointer phone');
    assert.equal(await page.evaluate(() => __nc.session.blocked), false);
    assert.equal(await page.evaluate(() => __nc.controls.isLocked), false, 'phones do not need pointer lock');

    const start = await page.evaluate(() => __nc.camera.position.toArray());
    await hold('[data-walk=KeyW]', 450);
    const moved = await page.evaluate(() => __nc.camera.position.toArray());
    assert.ok(Math.hypot(moved[0] - start[0], moved[2] - start[2]) > 0.2, 'touch pad walks');

    const yaw = await page.evaluate(() => __nc.camera.rotation.y);
    await hold('[data-walk=ArrowRight]', 350);
    assert.notEqual(await page.evaluate(() => __nc.camera.rotation.y), yaw, 'touch look turns');
    const pitch = await page.evaluate(() => __nc.camera.rotation.x);
    await hold('[data-walk=ArrowUp]', 350);
    assert.notEqual(await page.evaluate(() => __nc.camera.rotation.x), pitch, 'touch look pitches up/down');

    await hold('[data-walk=Space]', 180);
    assert.ok(await page.evaluate(() => __nc.camera.position.y) > 2.1, 'touch Jump leaves the ground');

    // Drive: enter, accelerate, steer and brake using only touch buttons.
    await page.evaluate(() => {
      // A clear straight lane: the car must not hit a kerb or a traffic car during the check.
      for (const car of __nc.traffic.sim.cars) Object.assign(car, { x: 95, z: 95 });
      __nc.traffic.update = () => {};
      const car = __nc.playerVehicles.list[0];
      Object.assign(car, { x: 25, z: 0, heading: 0, speed: 0 });
      __nc.camera.position.set(car.x, 2.1, car.z - 2);
      __nc.player.x = car.x; __nc.player.z = car.z - 2;
    });
    await page.waitForFunction(() => /enter parked vehicle/.test(document.querySelector('#interact-prompt').textContent));
    await tap('#interact');
    await page.waitForFunction(() => __nc.vehicleSystem.driving?.vehicle.id === 'car-0');
    await hold('[data-walk=KeyW]', 650);
    assert.ok(await page.evaluate(() => __nc.vehicleSystem.driving.vehicle.speed) > 1, 'touch accelerates');
    const heading = await page.evaluate(() => __nc.vehicleSystem.driving.vehicle.heading);
    await hold('[data-walk=ArrowRight]', 450);
    assert.notEqual(await page.evaluate(() => __nc.vehicleSystem.driving.vehicle.heading), heading, 'touch steers');
    const fast = await page.evaluate(() => __nc.vehicleSystem.driving.vehicle.speed);
    await hold('[data-walk=Space]', 450);
    assert.ok(await page.evaluate(() => __nc.vehicleSystem.driving.vehicle.speed) < fast, 'touch Brake slows the car');
    await page.evaluate(() => { __nc.vehicleSystem.driving.vehicle.speed = 0; });
    await page.waitForTimeout(100);
    await tap('#interact');
    await page.waitForFunction(() => !__nc.vehicleSystem.driving);

    // Weapon buttons and the phone/contract panels are touch-operable.
    await tap('#toggleWeapon');
    assert.equal(await page.evaluate(() => __nc.combat.equipped), true);
    await tap('#fireWeapon');
    await tap('#heist-open');
    await page.waitForFunction(() => __nc.session.panel === 'heists');
    await tap('.heist-close');
    await page.waitForFunction(() => __nc.session.panel === null);
    await tap('#phone-open');
    await page.waitForFunction(() => __nc.session.panel === 'phone');
    await tap('#phone-close');
    await page.waitForFunction(() => __nc.session.panel === null);

    // Interiors keep the touch pad: walking inside must work too.
    await page.evaluate(() => {
      // Nexus Cafe is a free venue, so it stays open while the starter contract is active.
      const door = { x: 10, z: 22 };
      __nc.camera.position.set(door.x, 2.1, door.z + 1.5);
      __nc.player.x = door.x; __nc.player.z = door.z + 1.5;
    });
    await page.waitForFunction(() => !document.querySelector('#venue').hidden);
    await tap('#door');
    await page.waitForFunction(() => __nc.venues.current?.door.file === 'Nexus_Cafe');
    assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('#walking')).display !== 'none'), true,
      'touch pad remains available indoors');
    const inside = await page.evaluate(() => __nc.camera.position.toArray());
    await hold('[data-walk=KeyW]', 450);
    const insideMoved = await page.evaluate(() => __nc.camera.position.toArray());
    assert.ok(Math.hypot(insideMoved[0] - inside[0], insideMoved[2] - inside[2]) > 0.1, 'touch pad walks inside a venue');

    assert.deepEqual(errors, [], 'no uncaught browser errors');
    console.log('PASS mobile touch: start, walk, look, jump, drive, brake, menus and interiors');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exit(1); });