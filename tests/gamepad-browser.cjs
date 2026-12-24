// Controller play with a fake standard-mapping pad, and the desktop shell's buttons and save.
// Usage: BASE_URL=http://127.0.0.1:8099 [CHROME_PATH=...] [SHOT_DIR=...] node tests/gamepad-browser.cjs
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

const NAMES = ['a', 'b', 'x', 'y', 'lb', 'rb', 'lt', 'rt', 'view', 'start', 'l3', 'r3', 'up', 'down', 'left', 'right'];
const fakePad = names => {
  window.__pad = { down: [], axes: [0, 0, 0, 0] };
  navigator.getGamepads = () => [{ index: 0, connected: true, mapping: 'standard', axes: window.__pad.axes,
    buttons: names.map(n => ({ pressed: window.__pad.down.includes(n), value: window.__pad.down.includes(n) ? 1 : 0 })) }];
};

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined,
    args: ['--no-sandbox', '--enable-unsafe-swiftshader'] });
  const base = process.env.BASE_URL || 'http://127.0.0.1:8099';
  const errors = [];
  const passed = name => console.log('PASS', name);
  const shot = (page, name) => (process.env.SHOT_DIR ? page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png` }) : null);
  async function open(query, setup, arg) {
    const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 1280, height: 800 } });
    await context.addInitScript(fakePad, NAMES);
    if (setup) await context.addInitScript(setup, arg);
    const page = await context.newPage();
    page.setDefaultTimeout(60000);
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(base + query);
    return page;
  }
  // Two frames down and two up, so the press is seen once.
  const frames = page => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
  const press = async (page, button) => {
    await page.evaluate(b => { window.__pad.down = [b]; }, button); await frames(page);
    await page.evaluate(() => { window.__pad.down = []; }); await frames(page);
  };
  const sticks = (page, axes, down = []) => page.evaluate(v => { window.__pad.axes = v.axes; window.__pad.down = v.down; }, { axes, down });
  const rest = page => sticks(page, [0, 0, 0, 0]);
  const focused = page => page.evaluate(() => document.activeElement?.id || document.activeElement?.textContent.trim());
  const panel = page => page.evaluate(() => __nc.session.panel);
  const ready = page => page.waitForFunction(() => window.__nc?.playerVehicles?.ready && !document.querySelector('#startBtn').disabled);
  // Walk the D-pad until the wanted control has the ring.
  async function pick(page, matches, label) {
    for (let i = 0; i < 40; i++) {
      if (await page.evaluate(matches)) return;
      await press(page, 'down');
    }
    assert.fail('the D-pad never reached ' + label);
  }

  try {
    const page = await open('/?debug&nogl');
    await ready(page);
    assert.equal(await page.evaluate(() => document.body.classList.contains('pad')), false, 'no pad wording before a button');
    await press(page, 'down');
    await page.waitForFunction(() => document.body.classList.contains('pad'));
    assert.equal(await page.locator('#start .tip-line.pad-only').isVisible(), true);
    assert.equal(await page.locator('#start .tip-line.keyboard-only').isVisible(), false);
    assert.notEqual(await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle), 'none', 'the focus ring shows');
    await shot(page, 'pad-title');
    await pick(page, () => document.activeElement.id === 'startBtn', 'PLAY');
    await press(page, 'a');
    await page.waitForFunction(() => document.querySelector('#start').hidden && !__nc.session.blocked);
    passed('the title screen starts with the pad');

    const from = await page.evaluate(() => [__nc.camera.position.x, __nc.camera.position.z, __nc.camera.rotation.y]);
    await sticks(page, [0, -1, 0, 0]);
    await page.waitForFunction(([x, z]) => Math.hypot(__nc.camera.position.x - x, __nc.camera.position.z - z) > 1, from);
    await sticks(page, [0, 0, 1, 0]);
    await page.waitForFunction(yaw => Math.abs(__nc.camera.rotation.y - yaw) > 0.3, from[2]);
    await rest(page);
    await shot(page, 'pad-street');
    passed('left stick walks, right stick looks');

    await press(page, 'start');
    assert.equal(await page.locator('#start').isVisible(), true);
    await press(page, 'start');
    await page.waitForFunction(() => document.querySelector('#start').hidden);
    await press(page, 'b');
    assert.equal(await page.locator('#start').isVisible(), true, 'B is Escape');
    await press(page, 'b');
    await page.waitForFunction(() => document.querySelector('#start').hidden);
    await press(page, 'up');
    assert.equal(await panel(page), 'heists');
    await press(page, 'down');
    assert.equal(await page.evaluate(() => document.querySelector('#heist-journal').contains(document.activeElement)), true);
    await shot(page, 'pad-heists');
    await press(page, 'b');
    assert.equal(await panel(page), null);
    await press(page, 'view');
    assert.equal(await panel(page), 'phone');
    await press(page, 'down'); await press(page, 'down');
    await shot(page, 'pad-phone');
    await press(page, 'view');
    assert.equal(await panel(page), null);
    passed('pause, contracts and phone open, move and close');

    // Talk: stand in front of a fixer, A opens, the D-pad picks a line.
    // Mara's ring is the accepted contract's first step; release it so A means talk.
    await page.evaluate(() => {
      __nc.heists.abandon();
      const npc = __nc.npcs.find(n => n.def.name === 'Mara Chen');
      __nc.camera.position.set(npc.obj.position.x, __nc.camera.position.y, npc.obj.position.z + 1.4);
    });
    await page.waitForFunction(() => /Press A to talk/.test(document.querySelector('#interact-prompt').textContent));
    await press(page, 'a');
    assert.equal(await panel(page), 'dialogue');
    await shot(page, 'pad-dialogue');
    await press(page, 'a');
    await press(page, 'b');
    assert.equal(await panel(page), null);
    passed('dialogue with the pad');

    // Drive: get in, triggers are the pedals, LB brakes, A gets out.
    await page.evaluate(() => {
      const car = __nc.playerVehicles.list[0];
      __nc.camera.position.set(car.x, __nc.camera.position.y, car.z - 2);
    });
    await press(page, 'a');
    await page.waitForFunction(() => __nc.vehicleSystem.driving);
    await sticks(page, [0, 0, 0, 0], ['rt']);
    await page.waitForFunction(() => Math.abs(__nc.vehicleSystem.driving.vehicle.speed) > 2);
    assert.equal(await page.evaluate(() => __nc.session.held.has('KeyW')), true);
    await sticks(page, [0, 0, 0, 0], ['lb']);
    await page.waitForFunction(() => Math.abs(__nc.vehicleSystem.driving.vehicle.speed) < 0.5);
    await rest(page); await frames(page);
    await press(page, 'a');
    await page.waitForFunction(() => !__nc.vehicleSystem.driving);
    passed('getting in, driving, braking and getting out');

    // A contract message still on screen would replace the weapon line before it is read.
    await page.waitForFunction(() => document.querySelector('#narrative').hidden);
    await press(page, 'y');
    await page.waitForFunction(() => /RT fires/.test(document.querySelector('#narrative').textContent));
    await press(page, 'y');

    // A door: the venue panel is worked with the D-pad and A.
    // While a contract is active only its task room opens, so release it.
    await page.evaluate(() => { __nc.wanted.reset('load'); __nc.heists.abandon(); });
    const door = await page.evaluate(async () => (await import('/js/interiors.js')).doors.find(d => d.file === 'Neon_Bank'));
    await page.evaluate(d => __nc.camera.position.set(d.x, __nc.camera.position.y, d.z), door);
    await page.waitForFunction(file => __nc.venues.near?.file === file, door.file);
    await press(page, 'a');
    await page.waitForFunction(() => __nc.venues.current && !__nc.venues.loading);
    // The first D-pad down may be spent skipping the voicemail that is still playing.
    await pick(page, () => document.querySelector('#venue').contains(document.activeElement), 'the venue panel');
    await shot(page, 'pad-venue');
    await pick(page, () => document.activeElement.id === 'venue-phone', 'the venue Phone button');
    await press(page, 'a');
    assert.equal(await panel(page), 'phone');
    await press(page, 'b');
    await pick(page, () => /Exit/.test(document.activeElement.textContent) && document.querySelector('#venue').contains(document.activeElement), 'Exit');
    await press(page, 'a');
    await page.waitForFunction(() => !__nc.venues.current);
    passed('entering a venue, using its panel and leaving');

    // The casino, with the pad alone: each table, a bet, a round, and out again.
    await page.evaluate(() => { __nc.wanted.reset('load'); const spot = __nc.venues.markers.find(m => m.door.file === 'Neon_Casino').door; __nc.camera.position.set(spot.x, __nc.camera.position.y, spot.z); });
    await page.waitForFunction(() => __nc.venues.near?.file === 'Neon_Casino');
    await press(page, 'a');
    await page.waitForFunction(() => __nc.venues.current?.door.file === 'Neon_Casino' && !__nc.venues.loading);
    const reach = id => pick(page, `document.activeElement.id === '${id}'`, id);
    const resting = () => page.waitForFunction(() => !document.querySelector('#casino').classList.contains('busy'));
    const onScreen = () => page.evaluate(() => {
      const element = document.activeElement, box = element.getBoundingClientRect();
      return document.querySelector('#casino').contains(element) && !element.disabled && box.width > 0 && box.top >= 0 && box.bottom <= innerHeight
        && getComputedStyle(element).outlineStyle !== 'none';
    });
    for (const [game, x, z, first] of [['slots', null, null, 'casino-play'], ['blackjack', -2.7, .8, 'casino-play'], ['roulette', 2.7, .8, 'casino-play']]) {
      if (x === null) await pick(page, () => document.activeElement.id === 'service', 'Casino games');
      else await page.evaluate(([x, z]) => __nc.camera.position.set(x, 1.7, z), [x, z]);
      if (x !== null) await page.waitForFunction(name => document.querySelector('#service').textContent.toLowerCase().includes(name), game);
      await press(page, 'a');
      await page.waitForFunction(() => __nc.session.panel === 'casino');
      await frames(page);
      assert.equal(await focused(page), first, game + ' opens on its main button');
      const clipped = await page.evaluate(() => [...document.querySelectorAll('#casino header :is(button, select)')].filter(e => e.getBoundingClientRect().top < 0).length);
      assert.equal(clipped, 0, 'the casino header is on screen');
      if (game === 'roulette') {
        assert.doesNotMatch(await page.textContent('#casino-board'), /tap the felt/, 'a pad is not told to touch the felt');
        await reach('casino-spot'); await press(page, 'right');
        await reach('casino-place'); await press(page, 'a');
        assert.match(await page.textContent('#casino-status'), /^\$\d+ on /);
        await reach('casino-undo'); await press(page, 'a');
        assert.equal(await onScreen(), true, 'a button that switches itself off hands the ring on');
        await reach('casino-place'); await press(page, 'a');
        await reach('casino-play');
      } else { await reach('casino-chip-10'); await press(page, 'a'); await reach('casino-play'); }
      const before = await page.textContent('#casino-status');
      await press(page, 'a');
      await resting();
      assert.notEqual(await page.textContent('#casino-status'), before, game + ' played a round');
      assert.equal(await onScreen(), true, game + ' keeps the ring after a round starts');
      if (game === 'blackjack' && await page.locator('#casino-stand').isVisible()) {
        await reach('casino-stand'); await press(page, 'a'); await resting();
        assert.equal(await onScreen(), true, 'the ring returns when the hand ends');
      }
      await shot(page, 'pad-casino-' + game);
      await press(page, 'b');
      assert.equal(await panel(page), null, 'B closes the casino');
    }
    await page.evaluate(() => __nc.camera.position.copy(__nc.venues.current.spawn));
    await page.waitForFunction(() => __nc.venues.canExit);
    await press(page, 'a');
    await page.waitForFunction(() => !__nc.venues.current);
    passed('the casino, all three games, with the pad alone');

    await press(page, 'r3');
    assert.equal(await panel(page), 'photo');
    await press(page, 'b');
    assert.equal(await panel(page), null);
    await page.keyboard.press('Shift');
    await page.waitForFunction(() => !document.body.classList.contains('pad'));
    passed('photo mode, and a key takes the keyboard wording back');
    await page.context().close();

    // The desktop shell, faked: newer file save, buttons, wording.
    const desktop = await open('/?debug&nogl', save => {
      window.__native = { quit: 0, full: 0, writes: [] };
      window.neonDesktop = {
        app: { quit: () => window.__native.quit++, toggleFullscreen: () => window.__native.full++ },
        save: { read: () => save.file, write: json => window.__native.writes.push(json) },
      };
      localStorage.setItem('neon-city-save-v1', save.local);
    }, {
      local: JSON.stringify({ version: 1, savedAt: '2026-01-01T00:00:00Z', state: { money: 111 } }),
      file: JSON.stringify({ version: 1, savedAt: '2026-06-01T00:00:00Z', state: { money: 222 } }),
    });
    await ready(desktop);
    assert.equal(await desktop.evaluate(() => __nc.state.money), 222, 'the newer save wins');
    assert.match(await desktop.textContent('#start-hint'), /saves on this computer/);
    assert.equal(await desktop.locator('#desktop-quit').isVisible(), true);
    const wide = await desktop.evaluate(() => document.querySelector('#start').scrollWidth <= innerWidth);
    assert.equal(wide, true);
    await shot(desktop, 'desktop-title');
    await desktop.click('#desktop-fullscreen');
    await desktop.click('#startBtn');
    await desktop.waitForFunction(() => document.querySelector('#start').hidden);
    await desktop.evaluate(() => __nc.session.pause());
    await shot(desktop, 'desktop-pause');
    await desktop.click('#desktop-quit');
    const native = await desktop.evaluate(() => window.__native);
    assert.equal(native.full, 1);
    assert.equal(native.quit, 1);
    assert.equal(JSON.parse(native.writes.at(-1)).state.money >= 222, true, 'saved to the file before quitting');
    await desktop.context().close();

    const later = await open('/?debug&nogl', file => {
      window.__writes = 0;
      window.neonDesktop = { save: { read: () => file, write: () => window.__writes++ } };
    }, JSON.stringify({ version: 2, savedAt: '2027-01-01T00:00:00Z' }));
    await ready(later);
    assert.match(await later.textContent('#start-hint'), /newer version/);
    assert.equal(await later.evaluate(() => __nc.saveGame()), false);
    assert.equal(await later.evaluate(() => window.__writes), 0);
    await later.context().close();
    passed('desktop buttons, file save and newer-save guard');

    const bench = await open('/?bench=2&nogl');
    await bench.waitForSelector('#bench-result', { timeout: 200000 });
    await shot(bench, 'bench-result');
    await bench.evaluate(() => { window.__pad.down = ['b']; });
    await bench.waitForURL(url => !url.search);
    passed('the benchmark has a way back');
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error('FAIL gamepad-browser:', error.message); process.exit(1); });
