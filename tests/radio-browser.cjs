// The car radio: the mouse wheel on a computer, a swipe or a tap on the button on a phone.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

(async () => {
  const errors = [], browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ['--no-sandbox'] });
  const open = async options => {
    const page = await browser.newPage(options);
    page.setDefaultTimeout(60000);
    page.on('pageerror', error => errors.push(error.message));
    await page.goto((process.env.BASE_URL || 'http://127.0.0.1:8099') + '/?debug&nogl&seed=901');
    await page.waitForFunction(() => window.__nc?.playerVehicles?.ready && !document.querySelector('#startBtn').disabled);
    await page.click('#startBtn');
    await page.waitForFunction(() => window.__ncGameplay && !__nc.session.blocked && __ncAiMedia?.radio);
    await page.evaluate(() => { document.querySelector('.ai-skip')?.click(); __nc.heists.abandon(); });
    return page;
  };
  const drive = page => page.evaluate(() => {
    const car = __nc.playerVehicles.list.find(v => v.id.startsWith('car-'));
    __nc.camera.position.set(car.x + 1.5, __nc.camera.position.y, car.z);
    __ncGameplay.enterVehicle(car);
  }).then(() => page.waitForFunction(() => __nc.vehicleSystem.driving && document.body.classList.contains('driving') && __ncAiMedia.radio.on)); // the radio comes on with the engine
  const station = page => page.evaluate(() => __ncAiMedia.radio.station.id);
  try {
    const desk = await open({ viewport: { width: 1100, height: 700 } });
    const first = await station(desk);
    await desk.mouse.move(550, 300);
    await desk.mouse.wheel(0, 100); await desk.waitForTimeout(400);
    assert.equal(await station(desk), first, 'on foot the wheel leaves the radio alone');
    await drive(desk);
    const order = await desk.evaluate(() => __ncAiMedia.radio.stations.map(s => s.id)), heard = [];
    for (const d of [100, 100, -100]) { await desk.mouse.wheel(0, d); await desk.waitForTimeout(400); heard.push(await station(desk)); }
    assert.deepEqual(heard, [order[1], order[2], order[1]]);
    console.log('PASS the wheel changes the station in a car');
    await desk.close();

    const phone = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    await drive(phone);
    const box = await phone.locator('#radio-toggle').boundingBox(), x = box.x + box.width / 2, y = box.y + box.height / 2;
    assert.ok(box.x >= 0 && box.x + box.width <= 390, 'the button is on the screen');
    if (process.env.SHOT_DIR) await phone.screenshot({ path: process.env.SHOT_DIR + '/radio-phone.png' });
    const cdp = await phone.context().newCDPSession(phone);
    const swipe = async dx => {
      const touch = (type, at) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: at === null ? [] : [{ x: x + at, y }] });
      await touch('touchStart', 0); await touch('touchMove', dx / 2); await touch('touchMove', dx); await touch('touchEnd', null);
      await phone.waitForTimeout(400);
      return station(phone);
    };
    const start = await station(phone);
    assert.equal(start, order[0]);
    assert.deepEqual([await swipe(-60), await swipe(-60), await swipe(60)], [order[1], order[2], order[1]]);
    await phone.locator('#radio-toggle').tap(); await phone.waitForTimeout(400);
    assert.equal(await station(phone), order[2], 'a tap goes on as before');
    assert.equal(await phone.evaluate(() => !!__nc.vehicleSystem.driving), true);
    console.log('PASS a swipe or a tap on the phone changes the station');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exit(1); });
