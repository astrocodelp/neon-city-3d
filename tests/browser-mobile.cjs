// Mobile touch playability: start, move, look (including pitch), jump, drive, fight and menus.
// Usage: BASE_URL=http://127.0.0.1:8123 node tests/browser-mobile.cjs
const { chromium } = require('playwright');
const openTray = require('./lib/tray.cjs');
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
    const dragStick = async (selector, dx, dy, ms = 350) => {
      const box = await page.locator(selector).boundingBox();
      assert.ok(box, `${selector} should be visible`);
      const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [center] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: center.x + dx, y: center.y + dy }] });
      await page.waitForTimeout(ms);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await page.waitForTimeout(90);
    };
    const tap = async selector => { await openTray(page, selector); await page.locator(selector).tap(); };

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
    await page.waitForFunction(() => /left stick/i.test(document.querySelector('#hint-line')?.textContent || ''),
      null, { timeout: 10000 });
    assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('#walking')).display !== 'none'), true,
      'touch controls are visible on a coarse-pointer phone');
    assert.equal(await page.locator('#stick-move').isVisible(), true, 'left movement joystick is visible');
    assert.equal(await page.locator('#stick-look').isVisible(), true, 'right look joystick is visible');
    await page.waitForTimeout(700);
    const dialogueOverlays = await page.evaluate(() => {
      const style = selector => {
        const el = document.querySelector(selector);
        return el ? getComputedStyle(el).display : 'none';
      };
      return { subtitle: style('#ai-subtitle'), brief: style('.ai-brief') };
    });
    assert.equal(dialogueOverlays.subtitle, 'none', 'AI voice subtitles do not cover the phone screen');
    assert.equal(dialogueOverlays.brief, 'none', 'incoming voicemail cards do not cover the phone screen');
    const mobileLayout = await page.evaluate(() => {
      const rect = selector => {
        const box = document.querySelector(selector)?.getBoundingClientRect();
        return box ? { left: box.left, top: box.top, right: box.right, bottom: box.bottom, width: box.width, height: box.height } : null;
      };
      const overlaps = (a, b) => a && b && a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
      const heist = rect('#heist-hud.active-phone');
      const hud = rect('#hud');
      const move = rect('#stick-move');
      const look = rect('#stick-look');
      const actions = rect('#actions');
      return {
        heist, hud, move, look, actions,
        heistOverlapsHud: overlaps(heist, hud),
        actionsOverlapSticks: overlaps(actions, move) || overlaps(actions, look),
        sticksInView: move.left >= 0 && look.right <= innerWidth && move.bottom <= innerHeight && look.bottom <= innerHeight,
        heistTooTall: heist ? heist.height > 120 : false,
      };
    });
    assert.equal(mobileLayout.heistOverlapsHud, false, 'contract panel does not cover the HUD');
    assert.equal(mobileLayout.heistTooTall, false, 'contract panel stays compact on a phone');
    assert.equal(mobileLayout.actionsOverlapSticks, false, 'menu buttons stay between the joysticks');
    assert.equal(mobileLayout.sticksInView, true, 'both joysticks stay on screen');
    assert.equal(await page.evaluate(() => __nc.session.blocked), false);
    assert.equal(await page.evaluate(() => __nc.controls.isLocked), false, 'phones do not need pointer lock');

    const start = await page.evaluate(() => __nc.camera.position.toArray());
    await dragStick('#stick-move', 0, -34, 450);
    const moved = await page.evaluate(() => __nc.camera.position.toArray());
    assert.ok(Math.hypot(moved[0] - start[0], moved[2] - start[2]) > 0.2, 'left joystick walks');

    const yaw = await page.evaluate(() => __nc.camera.rotation.y);
    await dragStick('#stick-look', 34, 0, 350);
    assert.notEqual(await page.evaluate(() => __nc.camera.rotation.y), yaw, 'right joystick turns');
    const pitch = await page.evaluate(() => __nc.camera.rotation.x);
    await dragStick('#stick-look', 0, -34, 350);
    assert.notEqual(await page.evaluate(() => __nc.camera.rotation.x), pitch, 'right joystick pitches up/down');

    // A full push runs; a drag on the right half of the view looks around.
    const box = await page.locator('#stick-move').boundingBox();
    const mid = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [mid] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: mid.x, y: mid.y - 60 }] });
    assert.equal(await page.evaluate(() => __nc.session.held.has('ShiftLeft')), true, 'a full push sprints');
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    const before = await page.evaluate(() => __nc.camera.rotation.y);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 300, y: 380 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 340, y: 380 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    const turned = before - await page.evaluate(() => __nc.camera.rotation.y);
    assert.ok(Math.abs(turned - 10 * Math.PI / 180) < 0.01, 'a 40 px drag turns 10 degrees, got ' + turned);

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
    await page.waitForFunction(() => /enter parked sedan/.test(document.querySelector('#interact-prompt').textContent));
    await tap('#interact');
    await page.waitForFunction(() => __nc.vehicleSystem.driving?.vehicle.id === 'car-0');
    await dragStick('#stick-move', 0, -34, 650);
    assert.ok(await page.evaluate(() => __nc.vehicleSystem.driving.vehicle.speed) > 1, 'left joystick accelerates');
    const heading = await page.evaluate(() => __nc.vehicleSystem.driving.vehicle.heading);
    await dragStick('#stick-look', 34, 0, 450);
    assert.notEqual(await page.evaluate(() => __nc.vehicleSystem.driving.vehicle.heading), heading, 'right joystick steers');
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
    // A second finger must reach a button while the thumb stays on the move stick.
    await page.waitForTimeout(800);
    const centre = async selector => {
      const box = await page.locator(selector).boundingBox();
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    };
    const thumb = { ...(await centre('#stick-move')), id: 1 };
    const finger = { ...(await centre('#fireWeapon')), id: 2 };
    const ammo = await page.evaluate(() => __nc.combat.ammo);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [thumb] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [thumb, finger] });
    await page.waitForTimeout(100);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [thumb] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    assert.equal(await page.evaluate(() => __nc.combat.ammo), ammo - 1, 'Fire works while a thumb holds the stick');
    assert.equal(await page.locator('#fireWeapon').textContent(), 'Fire ' + (ammo - 1), 'the button shows the ammo left');
    // The shot may have been seen: while hunted the Heists button is hidden on purpose (touch.css).
    await page.evaluate(() => { __nc.incident.clear(); __nc.wanted.reset('test'); __nc.police.clear(); });
    await tap('#heist-open');
    await page.waitForFunction(() => __nc.session.panel === 'heists');
    // A tap leaves the button in its hover style, which must still be readable.
    await tap('.case-file .choice');
    await page.waitForTimeout(200);
    const contrast = await page.locator('.case-file .choice').evaluate(button => {
      const rgba = text => text.match(/[\d.]+/g).map(Number);
      const over = (top, under) => under.map((c, i) => top[i] * (top[3] ?? 1) + c * (1 - (top[3] ?? 1)));
      const light = colour => colour.map(c => c / 255).map(c => (c <= .03928 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4))
        .reduce((sum, c, i) => sum + c * [.2126, .7152, .0722][i], 0);
      const back = over(rgba(getComputedStyle(button).backgroundColor), rgba(getComputedStyle(button.parentElement).backgroundColor));
      const [a, b] = [light(back), light(rgba(getComputedStyle(button).color).slice(0, 3))];
      return (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
    });
    assert.ok(contrast >= 4.5, 'the street footage button reads at ' + contrast.toFixed(1) + ':1');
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
    const panel = await page.locator('#venue').boundingBox();
    assert.ok(panel.height <= 844 * .18, 'the venue panel stays compact on an upright phone: ' + panel.height);
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('#venue button')].filter(e => e.getClientRects().length)
      .map(e => e.getBoundingClientRect()).filter(box => box.width < 44 || box.height < 44).length), 0, 'venue targets stay 44 px');
    const inside = await page.evaluate(() => __nc.camera.position.toArray());
    await dragStick('#stick-move', 0, -34, 450);
    const insideMoved = await page.evaluate(() => __nc.camera.position.toArray());
    assert.ok(Math.hypot(insideMoved[0] - inside[0], insideMoved[2] - inside[2]) > 0.1, 'left joystick walks inside a venue');
    assert.equal(await page.locator('#interact').isVisible(), false, 'no dead street buttons indoors');
    await tap('#venue-pause');
    await page.waitForFunction(() => !document.querySelector('#start').hidden);
    assert.equal(await page.locator('#pause-save').isVisible(), true, 'the pause screen offers Save');

    assert.deepEqual(errors, [], 'no uncaught browser errors');
    console.log('PASS mobile touch: start, walk, look, jump, drive, brake, menus and interiors');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exit(1); });