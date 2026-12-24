// Continue, New game, the three slots, autosave and resume, by mouse, touch and controller.
// Usage: BASE_URL=http://127.0.0.1:8099 [CHROME_PATH=...] [SHOT_DIR=...] node tests/saves-browser.cjs
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

const NAMES = ['a', 'b', 'x', 'y', 'lb', 'rb', 'lt', 'rt', 'view', 'start', 'l3', 'r3', 'up', 'down', 'left', 'right'];
const fakePad = names => {
  window.__pad = { down: [] };
  navigator.getGamepads = () => [{ index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0],
    buttons: names.map(n => ({ pressed: window.__pad.down.includes(n), value: window.__pad.down.includes(n) ? 1 : 0 })) }];
};
const LIVE = 'neon-city-save-v1';
// A save from before slots existed: no position, no stars, no run.
const OLD = { version: 1, savedAt: '2026-11-02T10:00:00.000Z',
  state: { money: 1240, health: 90, day: 3, minutes: 860 }, homes: { loft: true },
  heists: { version: 1, activeId: 'harbor-ghost', progress: { 'harbor-ghost': { status: 'active', stage: 1, attempt: 1 } } } };

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined,
    args: ['--no-sandbox', '--enable-unsafe-swiftshader'] });
  const base = (process.env.BASE_URL || 'http://127.0.0.1:8099') + '/?debug&nogl';
  const errors = [], contexts = [];
  const passed = name => console.log('PASS', name);
  const shot = (page, name) => (process.env.SHOT_DIR ? page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png` }) : null);

  async function open({ seed, pad, ...options } = {}) {
    const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 1280, height: 720 }, ...options });
    contexts.push(context);
    if (seed) {
      await context.addInitScript(([key, text]) => {
        if (!sessionStorage.getItem('seeded')) { localStorage.setItem(key, text); sessionStorage.setItem('seeded', '1'); }
      }, [LIVE, JSON.stringify(seed)]);
    }
    if (pad) await context.addInitScript(fakePad, NAMES);
    const page = await context.newPage();
    page.setDefaultTimeout(60000);
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(base);
    await ready(page);
    return page;
  }
  const ready = page => page.waitForFunction(() => window.__nc?.playerVehicles?.ready && !document.querySelector('#startBtn').disabled);
  const stored = (page, key = LIVE) => page.evaluate(k => JSON.parse(localStorage.getItem(k)), key);
  const bytes = page => page.evaluate(() => JSON.stringify(Object.entries(localStorage).sort()));
  const text = (page, selector) => page.locator(selector).textContent();
  const reloaded = async (page, press) => {
    await Promise.all([page.waitForEvent('load'), press()]);
    await ready(page);
  };
  const play = async page => {
    await page.locator('#startBtn').click();
    await page.waitForFunction(() => document.querySelector('#start').hidden);
  };
  const pause = async page => {
    await page.evaluate(() => __nc.session.pause());
    await page.locator('#new-game').waitFor();
  };
  const tall = async (page, selector) => {
    const box = await page.locator(selector).boundingBox();
    assert(box && box.height >= 44, `${selector} is ${box?.height} px`);
    return box;
  };
  const answer = (page, label) => page.locator('#saves-view button', { hasText: label }).first();

  try {
    // ---- a first visit ----
    let page = await open();
    assert.equal(await text(page, '#startBtn'), 'PLAY');
    for (const id of ['#continue-line', '#new-game', '#saves-open']) assert.equal(await page.locator(id).isVisible(), false, id);
    await shot(page, 'title-first');
    passed('a first visit shows PLAY and nothing new');

    // ---- a save from a newer build is left alone ----
    page = await open({ seed: { ...OLD, version: 99 } });
    for (const id of ['#new-game', '#saves-open']) assert.equal(await page.locator(id).isDisabled(), true, id);
    assert.equal(await text(page, '#continue-line'), 'New game and Load are off: this save is from a newer version.');
    await play(page);
    await page.evaluate(() => __nc.saveGame());
    assert.equal((await stored(page)).version, 99);
    passed('a newer save turns New game and Load off and is never written over');

    // ---- an old save ----
    page = await open({ seed: OLD });
    assert.equal(await text(page, '#startBtn'), 'Continue');
    assert.equal(await text(page, '#continue-line'), 'Day 3 · $1,240 · 0 of 5 contracts');
    for (const id of ['#new-game', '#saves-open']) await tall(page, id);
    await page.locator('#saves-open').click();
    assert.equal(await page.locator('#saves .save-card h3', { hasText: 'Empty' }).count(), 3);
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#saves').isVisible(), false);
    assert.equal(await page.locator('#start').isVisible(), true);
    await play(page);
    assert.deepEqual(await page.evaluate(() => [__nc.state.money, __nc.state.day, __nc.heists.active().id,
      __nc.heists.stageIndex?.() ?? __nc.heists.serialize().progress['harbor-ghost'].stage, __nc.wanted.stars]),
    [1240, 3, 'harbor-ghost', 1, 0]);
    assert.equal(await page.evaluate(() => { __nc.saveGame(); return JSON.parse(localStorage.getItem('neon-city-save-v1')).homes.loft; }), true);
    passed('an old save shows Continue with its summary, slots empty, money, home and contract step intact');

    // ---- New game from pause, keeping the old one ----
    await pause(page);
    await tall(page, '#new-game');
    assert.equal(await text(page, '#startBtn'), 'Resume game');
    assert.equal(await text(page, '#saves-open'), 'Save or load');
    assert.equal(await page.locator('#continue-line').isVisible(), false);
    await shot(page, 'pause');
    let before = await bytes(page);
    await page.locator('#new-game').click();
    assert.match(await text(page, '#saves-view .save-ask'), /Day 3, \$1,240\) is only in the autosave\. Keep it in Slot 1\?/);
    assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Keep it and go on');
    await shot(page, 'keep-question');
    await answer(page, 'Cancel').click();
    assert.equal(await page.locator('#saves').isVisible(), false);
    assert.equal(await bytes(page), before, 'Cancel changes no stored byte');
    await page.locator('#new-game').click();
    await reloaded(page, () => answer(page, 'Keep it and go on').click());
    assert.equal((await stored(page, 'neon-city-slot-1')).state.money, 1240);
    assert.equal(await text(page, '#startBtn'), 'PLAY');
    assert.equal(await text(page, '#continue-line'), 'Your new game is ready.');
    await shot(page, 'new-ready');
    await play(page);
    assert.deepEqual(await page.evaluate(() => [__nc.state.money, __nc.state.day, __nc.slots.run.slot, !!__nc.slots.run.claim]), [500, 1, 'slot2', false]);
    assert.equal((await stored(page, 'neon-city-slot-2')).state.money, 500);
    await page.reload(); await ready(page);
    assert.equal(await stored(page, 'neon-city-slot-3'), null, 'a reload does not take a second slot');
    await page.locator('#saves-open').click();
    await shot(page, 'slots');
    await page.locator('[data-save="slot1"] button', { hasText: 'Load' }).click();
    // The new game is in Slot 2 already, so nothing has to be asked.
    await page.waitForFunction(() => document.querySelector('#saves').hidden && __nc.state.money === 1240);
    assert.equal((await stored(page)).state.money, 1240);
    await pause(page);
    await page.locator('#saves-open').click();
    await page.locator('[data-save="slot2"] button', { hasText: 'Load' }).click();
    assert.match(await text(page, '#saves-view .save-ask'), /Load this game\? The city restarts\./);
    await reloaded(page, () => answer(page, /^Load$/).click());
    assert.equal(await page.evaluate(() => __nc.state.money), 500);
    passed('New game keeps the old game in a slot, the new one is $500 on day 1 in another, and both load');

    // ---- three full slots ----
    await page.evaluate(() => {
      const live = JSON.parse(localStorage.getItem('neon-city-save-v1'));
      for (const n of [1, 2, 3]) {
        localStorage.setItem('neon-city-slot-' + n, JSON.stringify({ ...live, run: { id: 'run' + n }, state: { ...live.state, money: n * 1000, day: n + 1 } }));
      }
    });
    await page.reload(); await ready(page);
    before = await bytes(page);
    await page.locator('#new-game').click();
    assert.match(await text(page, '#saves-view .save-ask'), /All slots are full/);
    await shot(page, 'all-full');
    await answer(page, 'Cancel').click();
    assert.equal(await bytes(page), before);
    await page.locator('#new-game').click();
    await answer(page, 'Replace Slot 2').click();
    assert.match(await text(page, '#saves-view .save-ask'), /Replace Slot 2\? This save is lost\./);
    assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Keep it');
    assert.equal(await bytes(page), before, 'nothing before the second press');
    await answer(page, 'Keep it').click();
    await page.keyboard.press('Escape');
    assert.equal(await bytes(page), before);
    // Delete and Save here ask too, and Esc takes the question back first.
    await page.locator('#saves-open').click();
    for (const label of ['Delete', 'Save here']) {
      await page.locator('[data-save="slot1"] button', { hasText: label }).click();
      await page.keyboard.press('Escape');
      assert.equal(await page.locator('#saves').isVisible(), true);
      assert.equal(await page.locator('#saves .save-ask').count(), 0);
    }
    await page.keyboard.press('Escape');
    assert.equal(await bytes(page), before);
    await page.locator('#new-game').click();
    await answer(page, 'Replace Slot 2').click();
    await answer(page, /^Replace$/).click();
    await page.waitForFunction(() => __nc.slots.run.slot === 'slot2' && __nc.state.money === 500);
    assert.deepEqual([(await stored(page, 'neon-city-slot-1')).state.money, (await stored(page, 'neon-city-slot-2')).state.money,
      (await stored(page, 'neon-city-slot-3')).state.money], [1000, 500, 3000]);
    passed('three full slots: nothing changes without a second confirm, and Cancel changes no stored byte');

    // ---- two branches of one game ----
    const point = (money, playtime) => ({ ...OLD, playtime, run: { id: 'one', slot: 'slot1' }, state: { ...OLD.state, money } });
    page = await open({ seed: point(8000, 5000) });
    await page.evaluate(data => localStorage.setItem('neon-city-slot-1', data), JSON.stringify(point(2000, 1000)));
    await page.locator('#saves-open').click();
    await page.locator('[data-save="slot1"] button', { hasText: 'Load' }).click();
    await answer(page, 'Keep it and go on').click();
    await page.waitForFunction(() => document.querySelector('#start').hidden && __nc.state.money === 2000);
    await page.evaluate(() => { __nc.slots.addPlaytime(900); __nc.state.money = 3333; });
    await page.waitForTimeout(300);
    await pause(page);
    await page.locator('#saves-open').click();
    await page.locator('[data-save="slot2"] button', { hasText: 'Load' }).click();
    assert.match(await text(page, '#saves-view .save-ask'), /\$3,333\) is only in the autosave\. Keep it in Slot 1\?/);
    await reloaded(page, () => answer(page, 'Keep it and go on').click());
    assert.deepEqual([(await stored(page)).state.money, (await stored(page, 'neon-city-slot-1')).state.money], [8000, 3333]);
    passed('a game played on from an earlier save is not taken for kept because a later save exists');

    // ---- what is said while the city stands still ----
    await play(page);
    await page.evaluate(() => __nc.story.openDialogue({ def: { name: 'Mara Chen' } }));
    await page.waitForFunction(() => __nc.session.panel === 'dialogue');
    await page.evaluate(() => { __nc.saveGame(); __nc.state.rep.trust = 42; });
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('neon-city-save-v1')).state.rep.trust === 42, null, { timeout: 15000 });
    passed('the autosave goes on during a conversation');

    // ---- resume at the wheel, with stars ----
    page = await open();
    await play(page);
    await page.evaluate(() => {
      const nc = window.__nc, car = nc.playerVehicles.list.find(c => c.id === 'car-2');
      nc.camera.position.set(car.x, 2.1, car.z);
      window.__ncGameplay.enterVehicle(car);
    });
    await page.keyboard.down('w');
    await page.waitForTimeout(900);
    await page.keyboard.up('w');
    await page.waitForFunction(() => Math.abs(__nc.vehicleSystem.driving.vehicle.speed) < 0.05);
    const left = await page.evaluate(() => {
      __nc.wanted.set(45);
      __nc.saveGame();
      const car = __nc.vehicleSystem.driving.vehicle;
      return { id: car.id, x: car.x, z: car.z, stars: __nc.wanted.stars };
    });
    assert.equal(left.stars, 2);
    await page.reload(); await ready(page);
    assert.equal(await text(page, '#startBtn'), 'Continue');
    await page.locator('#saves-open').click();
    assert.equal(await page.locator('[data-save="slot1"] button', { hasText: 'Save here' }).isDisabled(), true);
    assert.equal(await text(page, '#saves-note'), 'Lose the police before you save to a slot.');
    await shot(page, 'slots-chased');
    await page.keyboard.press('Escape');
    await play(page);
    const back = await page.evaluate(() => {
      const driving = __nc.vehicleSystem.driving;
      return { id: driving?.vehicle.id, x: driving?.vehicle.x, z: driving?.vehicle.z, stars: __nc.wanted.stars, stolen: driving?.stolen };
    });
    assert.deepEqual([back.id, back.stars, back.stolen], [left.id, 2, false]);
    assert(Math.hypot(back.x - left.x, back.z - left.z) < 1, 'within a metre');
    await page.waitForTimeout(5000);
    assert.equal(await page.locator('#wanted-screen').isVisible(), false);
    assert.equal(await page.evaluate(() => !!__nc.vehicleSystem.driving && __nc.wanted.stars > 0), true, 'still hunted, not arrested in 5 s');
    passed('a reload keeps the car, the place and two stars, with no arrest within 5 s');

    // A stolen traffic car is gone after a reload: the driver wakes in another one.
    await page.evaluate(() => {
      __nc.wanted.reset('test');
      __nc.vehicleSystem.driving.stolen = true;
      __nc.vehicleSystem.driving.vehicle.speed = 0;
      __nc.saveGame();
      const data = JSON.parse(localStorage.getItem('neon-city-save-v1'));
      data.world.seat = 'traffic-99';
      data.world.cars.find(c => c.id === 'car-2').id = 'traffic-99';
      __nc.slots.makeLive(JSON.stringify(data));
    });
    await page.evaluate(() => { window.addEventListener('beforeunload', e => e.stopImmediatePropagation(), true); });
    await page.evaluate(() => { __nc.slots.writeLive = () => true; });
    await page.reload(); await ready(page);
    await play(page);
    assert.deepEqual(await page.evaluate(() => [!!__nc.vehicleSystem.driving, __nc.vehicleSystem.driving?.stolen, __nc.wanted.stars]), [true, true, 0]);
    passed('a stolen car that no longer exists is replaced, and no new theft is reported');

    // A car you took and parked is not stolen a second time after a reload.
    page = await open();
    await play(page);
    const parked = await page.evaluate(() => {
      const nc = window.__nc, car = nc.playerVehicles.list.find(c => c.occupied && !c.playerOwned);
      nc.camera.position.set(car.x, 2.1, car.z);
      window.__ncGameplay.enterVehicle(car);
      return car.id;
    });
    await page.keyboard.press('e');
    await page.waitForFunction(() => !__nc.vehicleSystem.driving);
    await page.evaluate(() => __nc.saveGame());
    await page.reload(); await ready(page);
    await play(page);
    assert.equal(await page.evaluate(id => __nc.playerVehicles.list.find(c => c.id === id).occupied, parked), false);
    passed('a car you parked is still yours to take after a reload');

    // A save from before the bus, the truck and the others were parked: its cars keep their places, and
    // whichever new vehicle stands there makes room along its kerb.
    page = await open({ seed: { version: 1, state: { money: 700, health: 90, day: 2, minutes: 700 }, commerce: { garage: ['city'] }, world: {
      x: 68, z: 22.4, yaw: 0, place: null, seat: 'car-0', stolen: false, cars: [{ id: 'car-0', model: 'NormalCar1', x: 68, z: 22.4, h: 1.571 },
        { id: 'owned-city', model: 'NormalCar1', x: -56, z: -89.8, h: -1.571 }] } } });
    await play(page);
    const room = await page.evaluate(async () => {
      const { collisionPenalty } = await import('/js/vehicle-system.js'), { list } = __nc.playerVehicles;
      const at = id => { const { x, z } = list.find(c => c.id === id); return [Math.round(x), Math.round(z)]; };
      return { seat: __nc.vehicleSystem.driving?.vehicle.id, car: at('car-0'), owned: at('owned-city'), compact: at('car-14'), bus: at('car-17'), truck: at('car-15'),
        overlap: list.filter(c => collisionPenalty(c, __nc.colliders, list, []) > 1e-9).map(c => c.id) };
    });
    assert.deepEqual([room.seat, room.car, room.owned, room.truck, room.overlap], ['car-0', [68, 22], [-56, -90], [104, -78], []], JSON.stringify(room));
    assert(room.compact[1] === 22 && Math.abs(room.compact[0] - 68) >= 6 && room.bus[1] === -90 && Math.abs(room.bus[0] + 56) >= 12, JSON.stringify(room));
    passed('an old save with cars where new vehicles stand now: the new ones make room');

    // ---- autosave ----
    page = await open();
    await play(page);
    await page.waitForTimeout(10500);
    const [kept, played] = await page.evaluate(() => [JSON.parse(localStorage.getItem('neon-city-save-v1')).playtime, __nc.slots.playtime]);
    assert(played - kept <= 9 && kept >= 8, `played ${played}, kept ${kept}`);
    passed('a game in play is stored every 8 s');

    // Indoors the timer saves too, and Continue stands outside that door.
    const door = await page.evaluate(async () => {
      const { doors } = await import('./js/interiors.js');
      const d = doors.find(x => x.file === 'Police_Station');
      __nc.heists.abandon(__nc.heists.active().id); // an active contract opens only its own room
      __nc.camera.position.set(d.x, 2.1, d.z);
      return { x: d.x, z: d.z };
    });
    await page.waitForFunction(() => __nc.venues.near);
    await page.evaluate(() => __nc.venues.interact());
    await page.waitForFunction(() => __nc.venues.current);
    await page.evaluate(() => { __nc.state.money = 777; });
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('neon-city-save-v1')).state.money === 777, null, { timeout: 15000 });
    const indoors = (await stored(page)).world;
    assert(indoors.place && Math.hypot(indoors.x - door.x, indoors.z - door.z) < 3, JSON.stringify(indoors));
    await page.reload(); await ready(page);
    await play(page);
    assert(await page.evaluate(d => !__nc.venues.current && Math.hypot(__nc.camera.position.x - d.x, __nc.camera.position.z - d.z) < 3, door));
    passed('saving indoors works, and Continue stands outside that door');

    // ---- an old save in a getaway raises the alarm ----
    const getaway = await page.evaluate(() => {
      const h = __nc.heists.HEISTS.find(x => x.stages.some(s => s.kind === 'getaway'));
      return { id: h.id, stage: h.stages.findIndex(s => s.kind === 'getaway') };
    });
    page = await open({ seed: { ...OLD, heists: { version: 1, activeId: getaway.id,
      progress: { [getaway.id]: { status: 'active', stage: getaway.stage, attempt: 1 } } } } });
    await play(page);
    assert(await page.evaluate(() => __nc.wanted.stars > 0));
    passed('an old save in a getaway raises the alarm again');

    // ---- touch, on a small phone ----
    page = await open({ seed: OLD, viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true });
    for (const id of ['#startBtn', '#new-game', '#saves-open']) {
      const box = await tall(page, id);
      assert(box.y + box.height <= 640 && box.x >= 0 && box.x + box.width <= 320, `${id} is on the screen without scrolling`);
    }
    await shot(page, 'touch-title');
    await page.locator('#saves-open').tap();
    await shot(page, 'touch-slots');
    const fits = () => page.evaluate(() => {
      const panel = document.querySelector('#saves');
      return { wide: panel.scrollWidth <= panel.clientWidth,
        small: [...panel.querySelectorAll('button')].filter(b => b.offsetHeight < 44).map(b => b.textContent),
        text: Math.min(...[...panel.querySelectorAll('p, button, h3')].map(e => parseFloat(getComputedStyle(e).fontSize))) };
    });
    let size = await fits();
    assert.deepEqual([size.wide, size.small], [true, []]);
    assert(size.text >= 13);
    await page.locator('#saves-close').tap();
    await page.locator('#new-game').tap();
    size = await fits();
    assert.deepEqual([size.wide, size.small], [true, []]);
    await shot(page, 'touch-keep');
    await answer(page, 'Keep it and go on').tap();
    await page.waitForFunction(() => document.querySelector('#start').hidden && __nc.state.money === 500);
    assert.equal((await stored(page, 'neon-city-slot-1')).state.money, 1240);
    await shot(page, 'touch-new');
    passed('touch only, 320 x 640: no sideways scroll, 44 px buttons, New game keeps the old one');

    // ---- controller ----
    page = await open({ seed: OLD, pad: true });
    const frames = () => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
    const press = async button => {
      await page.evaluate(b => { window.__pad.down = [b]; }, button); await frames();
      await page.evaluate(() => { window.__pad.down = []; }); await frames();
    };
    const pick = async (matches, label) => {
      for (let i = 0; i < 40; i++) {
        if (await page.evaluate(matches)) return;
        await press('down');
      }
      assert.fail('the D-pad never reached ' + label);
    };
    await press('down');
    await pick(() => document.activeElement.id === 'new-game', 'New game');
    await shot(page, 'pad-title');
    await press('a');
    await page.waitForFunction(() => __nc.session.panel === 'saves');
    assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Keep it and go on');
    before = await bytes(page);
    await press('b');
    assert.equal(await page.locator('#saves').isVisible(), false);
    assert.equal(await bytes(page), before);
    await pick(() => document.activeElement.id === 'saves-open', 'Load game');
    await press('a');
    await pick(() => document.activeElement.textContent === 'Save here', 'Save here');
    await press('a');
    await page.waitForFunction(() => localStorage.getItem('neon-city-slot-1'));
    assert.equal(await text(page, '#saves-note'), 'Saved to Slot 1.');
    await pick(() => document.activeElement.textContent === 'Delete', 'Delete');
    await press('a');
    await press('b');
    assert.equal(await page.locator('#saves').isVisible(), true, 'B takes the question back first');
    await press('b');
    assert.equal(await page.locator('#saves').isVisible(), false);
    await pick(() => document.activeElement.id === 'new-game', 'New game');
    await press('a'); // kept in Slot 1 now, so it starts at once
    await page.waitForFunction(() => document.querySelector('#start').hidden && __nc.state.money === 500 && __nc.slots.run.slot === 'slot2');
    passed('the controller alone reaches New game, the slots and every question');

    // ---- storage that fails ----
    await page.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); }; });
    assert.equal(await page.evaluate(() => __nc.saveGame()), false);
    assert.equal(await text(page, '#save-mark'), 'Not saving');
    assert.equal(await page.locator('#save-mark').isVisible(), true);
    await shot(page, 'not-saving');
    passed('a failed write shows Not saving and the game plays on');

    assert.deepEqual(errors, []);
  } finally {
    for (const context of contexts) await context.close().catch(() => {});
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
