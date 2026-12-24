// The rooms behind the new doors in the real game: every counter can be walked to, nothing traps you, a room is
// at most 40 draw calls, an hour at the gym and a bout at The Pit by keys, by touch and on a controller.
// Needs: BASE_URL, CHROME_PATH. SHOT_DIR keeps screenshots.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

const NAMES = ['a', 'b', 'x', 'y', 'lb', 'rb', 'lt', 'rt', 'view', 'start', 'l3', 'r3', 'up', 'down', 'left', 'right'];
function fakePad(names) {
  window.__pad = { down: [] };
  navigator.getGamepads = () => [{ index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0],
    buttons: names.map(n => ({ pressed: window.__pad.down.includes(n), value: window.__pad.down.includes(n) ? 1 : 0 })) }];
}
const ROOMS = ['Neon_Gym', 'Underground_Fight_Club', 'Meridian_Bank', 'Sunburst_Market', 'Daybreak_Market'];

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--no-sandbox', '--enable-unsafe-swiftshader'] });
  const errors = [], passed = name => console.log('PASS', name);
  async function open(width, height, { touch = false, pad = false, gl = false } = {}) {
    const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width, height }, hasTouch: touch, isMobile: touch });
    if (pad) await context.addInitScript(fakePad, NAMES);
    await context.addInitScript(() => {
      if (!localStorage.getItem('neon-city-save-v1')) localStorage.setItem('neon-city-save-v1',
        JSON.stringify({ version: 1, state: { money: 500, health: 60, day: 2, minutes: 600 } }));
    });
    const page = await context.newPage();
    page.touch = touch; page.pad = pad;
    page.setDefaultTimeout(60000);
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto(process.env.BASE_URL + (gl ? '/?debug&quality=medium' : '/?debug&nogl'));
    await page.waitForFunction(() => window.__nc?.venues && window.__nc?.street, null, { timeout: 120000 });
    await page.locator('#startBtn')[touch ? 'tap' : 'click']();
    await page.evaluate(() => document.querySelector('.ai-skip')?.click());
    await page.waitForFunction(() => !__nc.session.blocked);
    return page;
  }
  const shot = async (page, name) => {
    if (!process.env.SHOT_DIR) return;
    const { width, height } = page.viewportSize();
    await page.screenshot({ path: `${process.env.SHOT_DIR}/rooms-${name}-${width}x${height}.png` });
  };
  const frames = page => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
  const button = async (page, name) => {
    await page.evaluate(b => { window.__pad.down = [b]; }, name); await frames(page);
    await page.evaluate(() => { window.__pad.down = []; }); await frames(page);
  };
  const press = page => (page.touch ? page.locator('#service').tap() : page.pad ? button(page, 'x') : page.keyboard.press('r'));
  async function enter(page, file, toCounter = true) {
    await page.evaluate(async id => {
      const { x, z } = (await import('/js/interiors.js')).doors.find(d => d.file === id);
      __nc.camera.position.set(x, __nc.camera.position.y, z);
    }, file);
    await page.waitForFunction(id => __nc.venues.near?.file === id, file);
    await page.evaluate(() => __nc.venues.interact());
    await page.waitForFunction(id => __nc.venues.current?.door.file === id, file);
    if (toCounter) await page.evaluate(async id => {
      const { x, z } = (await import('/js/services.js')).SERVICES[id].counter;
      __nc.camera.position.set(x, 1.7, z);
    }, file);
  }
  const leave = async page => { await page.evaluate(() => __nc.venues.exit()); await page.waitForFunction(() => !__nc.venues.current); };
  // Everything that can be reached on foot from the door, in steps of ten centimetres.
  const walk = page => page.evaluate(async () => {
    const v = __nc.venues, step = .1, key = (i, k) => i + ',' + k, start = v.current.spawn;
    const { SERVICES } = await import('/js/services.js'), { SHOPS } = await import('/js/commerce.js');
    const seen = new Set([key(0, 0)]), queue = [[0, 0]], file = v.current.door.file, goal = (SERVICES[file] ?? SHOPS[file]).counter;
    let near = Infinity, free = 0;
    while (queue.length) {
      const [i, k] = queue.pop(), x = start.x + i * step, z = start.z + k * step;
      near = Math.min(near, Math.hypot(x - goal.x, z - goal.z)); free++;
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const n = key(i + a, k + b);
        if (!seen.has(n) && !v.blocked(x + a * step, z + b * step)) { seen.add(n); queue.push([i + a, k + b]); }
      }
    }
    return { near, area: free * step * step, spawn: v.blocked(start.x, start.z), counter: v.blocked(goal.x, goal.z) };
  });
  const state = page => page.evaluate(() => { const { money, health, minutes, day } = __nc.state; return { money, health, minutes, day }; });

  async function gym(page, how) {
    await enter(page, 'Neon_Gym');
    await page.waitForFunction(() => /Train/i.test(document.querySelector('#service').textContent) && !document.querySelector('#service').hidden);
    const was = await state(page);
    await press(page);
    await page.waitForFunction(money => __nc.state.money === money, was.money - 20);
    const is = await state(page);
    assert.equal(is.health, was.health + 15);
    assert.ok(is.minutes - was.minutes >= 60 && is.minutes - was.minutes < 63, 'an hour goes by: ' + (is.minutes - was.minutes));
    assert.match(await page.locator('#venue-status').textContent(), /^Good hour/);
    await press(page);
    assert.equal((await state(page)).money, was.money - 20, 'once a day');
    assert.match(await page.locator('#venue-status').textContent(), /done for today/);
    await leave(page);
    passed(how + ': an hour at the gym');
  }
  // Strikes in the frame in which the marker is in the bright part, with the real button or key.
  const strike = page => page.evaluate(how => new Promise((done, fail) => {
    const [band, marker] = document.querySelector('#bout').children, until = performance.now() + 20000;
    (function look() {
      const at = parseFloat(marker.style.left), from = parseFloat(band.style.left), wide = parseFloat(band.style.width);
      if (performance.now() > until) return fail(new Error('never in the bright part'));
      if (at < from + wide * .2 || at > from + wide * .8) return requestAnimationFrame(look);
      if (how === 'pad') { window.__pad.down = ['a']; requestAnimationFrame(() => requestAnimationFrame(() => { window.__pad.down = []; requestAnimationFrame(() => requestAnimationFrame(done)); })); }
      else if (how === 'touch') { document.querySelector('#service').click(); requestAnimationFrame(done); }
      else { for (const type of ['keydown', 'keyup']) document.dispatchEvent(new KeyboardEvent(type, { key: 'e', code: 'KeyE', bubbles: true })); requestAnimationFrame(done); }
    }());
  }), page.touch ? 'touch' : page.pad ? 'pad' : 'keys');
  async function bout(page, how) {
    await enter(page, 'Underground_Fight_Club');
    await page.waitForFunction(() => /Fight/.test(document.querySelector('#service').textContent) && !document.querySelector('#service').hidden);
    const was = await state(page), stood = await page.evaluate(() => __nc.camera.position.toArray());
    await press(page);
    await page.locator('#bout').waitFor();
    assert.equal((await state(page)).money, was.money - 25);
    assert.ok(await page.evaluate(() => __nc.camera.position.y > 2 && __nc.venues.seated?.id === 'ring'), 'you stand in the ring');
    assert.match(await page.locator('#service').textContent(), /Strike/);
    const clear = await page.evaluate(() => ['#bout', '#service'].map(q => document.querySelector(q).getBoundingClientRect()).every(b => b.left >= 0 && b.right <= innerWidth && b.top >= 0 && b.bottom <= innerHeight));
    assert.ok(clear, 'the bar and the button are on the screen');
    await page.waitForTimeout(300);
    await shot(page, 'bout-' + how);
    let now = 0; // a slow machine can miss a frame: only the count of rounds is fixed
    while (await page.locator('#bout').isVisible() && now++ < 3) await strike(page);
    await page.locator('#bout').waitFor({ state: 'hidden' });
    assert.equal(now, 3, 'three rounds');
    const is = await state(page);
    assert.ok(is.money === was.money + 35 || (is.money === was.money - 25 && is.health === was.health - 10), JSON.stringify([was, is]));
    await shot(page, 'after-' + how);
    await page.waitForFunction(() => !__nc.venues.seated);
    const back = await page.evaluate(() => __nc.camera.position.toArray());
    assert.ok(Math.hypot(back[0] - stood[0], back[2] - stood[2]) < .4, 'back where you stood');
    await press(page);
    await page.waitForFunction(() => /One bout a day/.test(document.querySelector('#venue-status').textContent));
    await leave(page);
    passed(`${how}: three rounds at The Pit, ${is.money > was.money ? 'won' : 'lost'}`);
    return is.money > was.money;
  }

  try {
    let page = await open(1280, 720, { gl: true });
    for (const file of ROOMS) {
      await enter(page, file, false);
      const on = await walk(page);
      assert.ok(!on.spawn && !on.counter && on.near < .1, `${file}: ${JSON.stringify(on)}`);
      assert.ok(on.area > 18, `${file}: room to walk, ${on.area.toFixed(1)} m²`);
      const most = await page.evaluate(() => {
        const { venues: v, renderer: r, camera } = __nc, eye = camera.clone();
        let calls = 0;
        for (const [x, z] of [[0, 4.2], [4.8, 3.9], [-4.8, 3.9], [0, 0]]) for (let i = 0; i < 8; i++) {
          eye.position.set(x, 1.7, z); eye.rotation.set(0, i * Math.PI / 4, 0, 'YXZ'); eye.updateMatrixWorld();
          r.render(v.current.room, eye); calls = Math.max(calls, r.info.render.calls);
        }
        return calls;
      });
      assert.ok(most <= 40, `${file}: ${most} draws`);
      await shot(page, file);
      console.log(`  ${file}: ${most} draws, ${on.area.toFixed(1)} m² to walk`);
      await leave(page);
    }
    passed('five rooms: the counter is reached on foot, 40 draws at most');
    await page.close();

    let wins = 0;
    page = await open(1280, 720);
    await gym(page, 'keys');
    wins += await bout(page, 'keys');
    // Nobody is held in the ring: doing nothing loses the bout, and an arrest ends it.
    await page.evaluate(() => { __nc.state.day++; });
    await enter(page, 'Underground_Fight_Club');
    await press(page);
    await page.locator('#bout').waitFor();
    await page.waitForFunction(() => !__nc.venues.seated, null, { timeout: 60000 });
    assert.equal(await page.evaluate(() => __nc.venues.blocked(__nc.camera.position.x, __nc.camera.position.z)), false);
    await page.evaluate(() => { __nc.state.day++; });
    await press(page);
    await page.waitForFunction(() => __nc.venues.seated);
    await leave(page);
    await enter(page, 'Underground_Fight_Club');
    await frames(page);
    assert.equal(await page.locator('#bout').isHidden(), true);
    assert.equal(await page.evaluate(() => __nc.venues.seated), null);
    await leave(page);
    passed('the ring lets everybody go');
    await page.close();
    page = await open(390, 844, { touch: true, gl: !!process.env.SHOT_DIR });
    await gym(page, 'touch');
    wins += await bout(page, 'touch');
    await page.close();
    page = await open(1280, 720, { pad: true, gl: !!process.env.SHOT_DIR });
    await button(page, 'right');
    await gym(page, 'controller');
    wins += await bout(page, 'controller');
    await page.close();
    assert.ok(wins >= 2, 'good timing wins: ' + wins);
    assert.deepEqual(errors, []);
    passed('no page or console errors');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
