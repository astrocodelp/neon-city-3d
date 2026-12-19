// Hidden secrets: module triggers, HUD effects, and the galaxy ending in a real browser.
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
    await page.goto(`${BASE}/?debug&nogl`);
    await page.waitForFunction(() => window.__nc?.easterEggs && !document.querySelector('#startBtn').disabled, null, { timeout: 120000 });
    await page.click('#startBtn');
    await page.waitForFunction(() => document.querySelector('#start').hidden, null, { timeout: 30000 });

    const initial = await page.evaluate(() => ({ total: __nc.easterEggs.total, money: __nc.state.money }));
    assert.equal(initial.total, 11);

    const rosebud = await page.evaluate(() => {
      for (const [code, key] of [['KeyR', 'r'], ['KeyO', 'o'], ['KeyS', 's'], ['KeyE', 'e'], ['KeyB', 'b'], ['KeyU', 'u'], ['KeyD', 'd']]) {
        __nc.easterEggs.key(code, key);
      }
      return { found: __nc.easterEggs.has('rosebud'), money: __nc.state.money };
    });
    assert.equal(rosebud.found, true);
    assert.equal(rosebud.money, initial.money + 500);

    for (const key of ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'KeyB', 'KeyA']) {
      await page.keyboard.press(key);
    }
    await page.waitForFunction(() => __nc.easterEggs.has('konami'));

    const effects = await page.evaluate(() => {
      __nc.easterEggs.unlock('konami');
      __nc.easterEggs.unlock('iddqd');
      __nc.easterEggs.unlock('pixel-legend');
      return {
        rainbow: __nc.easterEggs.rainbow(),
        god: __nc.easterEggs.godMode(),
        pixel: __nc.easterEggs.pixelParty(),
      };
    });
    assert.deepEqual(effects, { rainbow: true, god: true, pixel: true });
    await page.waitForFunction(() => document.body.classList.contains('easter-rainbow'));

    const jumps = await page.evaluate(() => {
      for (let i = 0; i < 20; i++) __nc.easterEggs.jump();
      return { found: __nc.easterEggs.has('moon-boots'), low: __nc.easterEggs.lowGravity() };
    });
    assert.deepEqual(jumps, { found: true, low: true });

    await page.evaluate(() => {
      __nc.camera.position.set(1000, 2, 1000);
      __nc.player.x = 1000;
      __nc.player.z = 1000;
    });
    await page.waitForFunction(() => __nc.easterEggs.has('interstellar'), null, { timeout: 10000 });
    await page.waitForFunction(() => !document.querySelector('#galaxy-ending').hidden);
    assert.equal(await page.evaluate(() => document.querySelector('#start').hidden), true);
    assert.match(await page.textContent('#galaxy-title'), /INTERSTELLAR/);
    assert.match(await page.textContent('.galaxy-win'), /YOU WIN/);
    await page.waitForTimeout(250);
    const blackHole = await page.evaluate(() => {
      const canvas = document.querySelector('#galaxy-black-hole');
      const ctx = canvas.getContext('2d');
      const center = ctx.getImageData(Math.floor(canvas.width / 2), Math.floor(canvas.height * 0.34), 1, 1).data;
      return {
        width: canvas.width,
        height: canvas.height,
        center: [center[0], center[1], center[2], center[3]],
        dataUrlLength: canvas.toDataURL('image/png').length,
        running: Boolean(__nc.galaxyScene?.running),
      };
    });
    assert.ok(blackHole.width > 200 && blackHole.height > 200, 'black hole canvas has a real size');
    assert.ok(blackHole.dataUrlLength > 5000, 'black hole canvas is not blank');
    assert.ok(blackHole.center[0] + blackHole.center[1] + blackHole.center[2] < 60, 'event horizon center is dark');
    assert.equal(blackHole.running, true, 'black hole animation is running');
    await page.click('#galaxy-return');
    assert.equal(await page.evaluate(() => __nc.galaxyScene?.running), false, 'black hole animation stops when returning');
    await page.waitForFunction(() => document.querySelector('#galaxy-ending').hidden);
    const returned = await page.evaluate(() => ({ blocked: __nc.session.blocked, x: __nc.player.x, z: __nc.player.z }));
    assert.deepEqual(returned, { blocked: false, x: 0, z: 26 });
    assert.deepEqual(errors, []);
    console.log('PASS easter eggs: triggers, effects, persistence hook and galaxy ending');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error('FAIL easter eggs:', error.message); process.exit(1); });