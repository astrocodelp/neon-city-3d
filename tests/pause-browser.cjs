// Pause, panel freeze, the loading-screen cheat guard and the touch Pause button.
// Usage: BASE_URL=http://127.0.0.1:8099 [CHROME_PATH=/path/to/chrome] node tests/pause-browser.cjs
const { chromium } = require('playwright');
const openTray = require('./lib/tray.cjs');
const assert = require('node:assert/strict');

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined,
    args: ['--no-sandbox', '--enable-unsafe-swiftshader'] });
  const errors = [];
  const url = (process.env.BASE_URL || 'http://127.0.0.1:8099') + '/?debug&nogl';
  const passed = name => console.log('PASS', name);
  const save = { version: 1, state: { money: 54321, health: 100, day: 9, minutes: 600 } };
  async function open(options) {
    const context = await browser.newContext({ serviceWorkers: 'block', ...options });
    await context.addInitScript(data => {
      if (!localStorage.getItem('neon-city-save-v1')) localStorage.setItem('neon-city-save-v1', data);
    }, JSON.stringify(save));
    const page = await context.newPage();
    page.setDefaultTimeout(60000);
    page.on('pageerror', e => errors.push(e.message));
    return page;
  }
  const ready = page => page.waitForFunction(() => window.__nc?.playerVehicles?.ready && !document.querySelector('#startBtn').disabled);
  // Everything a pause must hold still.
  const world = page => page.evaluate(() => ({
    minutes: __nc.state.minutes, health: __nc.state.health, money: __nc.state.money, heat: __nc.wanted.heat,
    officer: __nc.peds.list.filter(v => v.police).map(v => [v.holder.position.x, v.holder.position.z]),
    traffic: __nc.traffic.sim.cars.map(c => [c.x, c.z]),
  }));
  // An officer within reach and stars on the clock: anything still running would show.
  const provoke = page => page.evaluate(() => {
    const officer = __nc.peds.list.find(v => v.police);
    officer.holder.position.set(__nc.player.x + 9, 0.4, __nc.player.z);
    if (officer.route) Object.assign(officer.route, { x: __nc.player.x + 9, z: __nc.player.z });
    __nc.wanted.set(60);
  });
  async function held(page, label) {
    await page.waitForTimeout(300);
    const before = await world(page);
    await page.waitForTimeout(2500);
    assert.deepEqual(await world(page), before, label);
  }
  const running = async page => {
    const before = await page.evaluate(() => __nc.state.minutes);
    await page.waitForFunction(m => __nc.state.minutes !== m, before);
  };
  const shown = page => page.evaluate(() => ({ start: !document.querySelector('#start').hidden, blocked: __nc.session.blocked }));

  try {
    const page = await open({ viewport: { width: 1280, height: 800 } });
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    await page.route('**/assets/city/city-manifest.json', async route => { await gate; await route.continue(); });
    const asked = page.waitForRequest('**/assets/city/city-manifest.json');
    await page.goto(url);
    await asked;
    assert.equal(await page.locator('#loading').isVisible(), true);
    await page.keyboard.type('rosebud');
    const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem('neon-city-save-v1')).state);
    assert.deepEqual(await stored(), save.state, 'a code on the loading screen leaves the save alone');
    release();
    await ready(page);
    assert.deepEqual(await page.evaluate(() => [__nc.state.money, __nc.state.day]), [54321, 9]);
    await page.locator('#startBtn').click();
    await page.keyboard.type('rosebud');
    await page.waitForFunction(() => __nc.state.money === 54821);
    passed('a cheat typed while loading keeps the save, and still works once the game is in');

    await provoke(page);
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('#start').hidden);
    assert.deepEqual(await shown(page), { start: true, blocked: true });
    await held(page, 'Esc pause');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => document.querySelector('#start').hidden && !__nc.session.blocked);
    await page.evaluate(() => __nc.wanted.reset('test'));
    await running(page);
    passed('Esc pauses the clock, police and traffic, and Esc resumes');

    await provoke(page);
    await page.keyboard.press('p');
    await page.waitForFunction(() => __nc.session.panel === 'phone');
    await held(page, 'phone panel');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !__nc.session.panel && !__nc.session.blocked);
    await page.evaluate(() => __nc.wanted.reset('test'));
    await running(page);
    passed('the clock, police and traffic hold still behind a panel');

    await page.evaluate(() => Object.assign(__nc.playerVehicles.list[0], { x: -25, z: -60 }));
    await page.evaluate(() => { __nc.camera.position.set(60, 2.1, 92); __nc.camera.rotation.set(0, Math.PI, 0); });
    await page.waitForFunction(() => __nc.playerVehicles.list[0].z === 22.5);
    passed('a car abandoned in a lane goes home when it is far away and out of view');

    await page.evaluate(() => __nc.easterEggs.unlock('interstellar'));
    await page.waitForFunction(() => !document.querySelector('#galaxy-ending').hidden);
    await page.keyboard.press('p');
    assert.equal(await page.locator('#phone').isHidden(), true, 'no panel opens behind the ending');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => document.querySelector('#galaxy-ending').hidden);
    await page.waitForTimeout(300);
    assert.deepEqual(await shown(page), { start: false, blocked: false });
    passed('Esc leaves the ending without opening the pause screen');
    await page.context().close();

    for (const viewport of [{ width: 390, height: 844 }, { width: 320, height: 640 }]) {
      const phone = await open({ viewport, hasTouch: true, isMobile: true });
      await phone.goto(url);
      await ready(phone);
      await phone.tap('#startBtn');
      await phone.evaluate(() => document.querySelector('.ai-skip')?.click());
      await openTray(phone, '#pause-game');
      const layout = await phone.evaluate(() => {
        const box = el => el.getBoundingClientRect();
        const pause = box(document.querySelector('#pause-game'));
        const hit = [...document.querySelectorAll('#walking .street-buttons button, .joystick, #actions button:not(#pause-game)')]
          .filter(el => { const b = box(el); return b.width && b.left < pause.right && b.right > pause.left && b.top < pause.bottom && b.bottom > pause.top; })
          .map(el => el.id);
        return { hit, inside: pause.width > 0 && pause.left >= 0 && pause.right <= innerWidth && pause.bottom <= innerHeight,
          scroll: document.documentElement.scrollWidth <= innerWidth };
      });
      assert.deepEqual(layout, { hit: [], inside: true, scroll: true }, `Pause button at ${viewport.width} px`);
      if (process.env.SHOTS) await phone.screenshot({ path: `${process.env.SHOTS}/hud-${viewport.width}.png` });
      await openTray(phone, '#pause-game'); await phone.tap('#pause-game');
      assert.deepEqual(await shown(phone), { start: true, blocked: true });
      await phone.tap('#settings-jump');
      assert.equal(await phone.locator('#gfx-quality').isVisible(), true, 'the settings are reachable');
      await held(phone, 'touch pause');
      await phone.tap('#startBtn');
      await phone.waitForFunction(() => document.querySelector('#start').hidden && !__nc.session.blocked);
      passed(`touch Pause and Resume at ${viewport.width} px`);
      await phone.context().close();
    }
    assert.deepEqual(errors, []);
    console.log('PAUSE REGRESSION PASS');
  } finally {
    await browser.close();
  }
})().catch(e => { console.error(e); process.exit(1); });
