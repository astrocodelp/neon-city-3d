// The full-screen map: ways in and out, gestures, waypoint, legend, controller. Software-rendered,
// with ?nogl since only the 2D map matters here.
// Usage: BASE_URL=http://127.0.0.1:8099 [CHROME_PATH=...] [SHOT_DIR=...] node tests/city-map-browser.cjs
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

const NAMES = ['a', 'b', 'x', 'y', 'lb', 'rb', 'lt', 'rt', 'view', 'start', 'l3', 'r3', 'up', 'down', 'left', 'right'];
const fakePad = names => {
  window.__pad = { down: [], axes: [0, 0, 0, 0] };
  navigator.getGamepads = () => [{ index: 0, connected: true, mapping: 'standard', axes: window.__pad.axes,
    buttons: names.map(n => ({ pressed: window.__pad.down.includes(n), value: window.__pad.down.includes(n) ? 1 : 0 })) }];
};
const SIZES = [
  { name: 'small', width: 320, height: 640, touch: true },
  { name: 'phone', width: 390, height: 844, touch: true },
  { name: 'sideways', width: 844, height: 390, touch: true },
  { name: 'desktop', width: 1280, height: 720, touch: false },
];

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined,
    args: ['--no-sandbox', '--enable-unsafe-swiftshader'] });
  const base = process.env.BASE_URL || 'http://127.0.0.1:8099';
  const errors = [];
  const passed = name => console.log('PASS', name);
  const shot = (page, name) => (process.env.SHOT_DIR ? page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png` }) : null);

  async function open({ width, height, touch }, pad = false) {
    const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width, height }, hasTouch: touch, isMobile: touch,
      deviceScaleFactor: touch ? 2 : 1 });
    if (pad) await context.addInitScript(fakePad, NAMES);
    const page = await context.newPage();
    page.setDefaultTimeout(60000);
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error' || /map layer failed/.test(m.text())) errors.push(m.text()); });
    await page.goto(base + '/?debug&nogl');
    await page.waitForFunction(() => window.__nc?.mapScreen && !document.querySelector('#startBtn').disabled);
    await page.locator('#startBtn')[touch ? 'tap' : 'click']();
    await page.evaluate(() => document.querySelector('.ai-skip')?.click());
    await page.waitForFunction(() => !__nc.session.blocked && !document.querySelector('#minimap').hidden);
    return page;
  }
  const state = page => page.evaluate(() => ({
    panel: __nc.session.panel, full: __nc.mapScreen.isFull, scale: __nc.mapScreen.view.scale,
    centre: __nc.mapScreen.view.toWorld(document.querySelector('#phone-map').clientWidth / 2, document.querySelector('#phone-map').clientHeight / 2),
    waypoint: __nc.waypoint() && { name: __nc.waypoint().name, x: __nc.waypoint().x, z: __nc.waypoint().z },
  }));
  const box = (page, id) => page.locator('#' + id).boundingBox();
  // Where a world spot is drawn, in page pixels.
  const screen = (page, x, z) => page.evaluate(([x, z]) => {
    const r = document.querySelector('#phone-map').getBoundingClientRect(), [px, py] = __nc.mapScreen.view.toScreen(x, z);
    return { x: r.left + px, y: r.top + py };
  }, [x, z]);
  const onScreen = async (page, size) => {
    for (const id of ['map-in', 'map-out', 'map-you', 'map-close', 'map-legend']) {
      const b = await box(page, id);
      assert(b, id + ' is shown at ' + size.name);
      assert(b.x >= 0 && b.y >= 0 && b.x + b.width <= size.width + 0.5 && b.y + Math.min(b.height, 44) <= size.height + 0.5, id + ' is on screen at ' + size.name);
      assert(b.height >= 44, id + ' is at least 44 px high at ' + size.name);
    }
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'no sideways scroll');
    const map = await box(page, 'phone-map');
    assert(map.width > size.width * 0.55 && map.height > size.height * 0.5, `the map fills the screen at ${size.name}: ${map.width} x ${map.height}`);
  };

  try {
    for (const size of SIZES) {
      const page = await open(size);
      const tap = selector => page.locator(selector)[size.touch ? 'tap' : 'click']();

      // The minimap opens it, Close map goes straight back to the street. With the mouse captured
      // there is no cursor on a computer, so the click is sent to the minimap itself.
      const minimap = () => (size.touch ? tap('#minimap') : page.evaluate(() => document.querySelector('#minimap').click()));
      await minimap();
      await page.waitForFunction(() => __nc.mapScreen.isFull);
      assert.equal((await state(page)).panel, 'phone');
      await onScreen(page, size);
      assert.match(await page.locator('#phone-directions').textContent(), size.touch ? /^Tap a place/ : /^Click a place/);
      await shot(page, size.name + '-full');
      const canvas = await page.locator('#phone-map').evaluate(c => ({ w: c.width, css: c.clientWidth }));
      assert.equal(canvas.w, canvas.css * (size.touch ? 2 : 1), 'sharp on the screen pixels');
      await tap('#map-close');
      assert.deepEqual([(await state(page)).panel, (await state(page)).full], [null, false]);

      // A thumb on the stick leaves the minimap alive: the browser makes no click for a second finger.
      if (size.touch) {
        const cdp = await page.context().newCDPSession(page);
        const middle = async id => { const b = await box(page, id); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
        const stick = { id: 1, ...await middle('stick-move') }, mini = { id: 2, ...await middle('minimap') };
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [stick] });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [stick, mini] });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await page.waitForFunction(() => __nc.mapScreen.isFull);
        await page.waitForTimeout(600);
        await tap('#map-close');
        assert.equal((await state(page)).panel, null);
      }

      // A spot in a block becomes a waypoint on reachable ground, with metres. No door is within 30 m of it: a tap near one picks that place.
      await minimap();
      await page.waitForFunction(() => __nc.mapScreen.isFull);
      const spot = await screen(page, -56, -20);
      if (size.touch) await page.touchscreen.tap(spot.x, spot.y); else await page.mouse.click(spot.x, spot.y);
      await page.waitForFunction(() => __nc.waypoint());
      const set = await state(page);
      assert.equal(set.waypoint.name, 'Waypoint');
      assert(Math.hypot(set.waypoint.x + 56, set.waypoint.z + 20) < 25, 'near the tapped spot: ' + JSON.stringify(set.waypoint));
      assert.match(await page.locator('#phone-directions').textContent(), /Waypoint · \d+ m/);
      assert.match(await page.locator('#phone-navigation').textContent(), /Waypoint · \d+ m/);
      const legend = await page.locator('#map-legend li').allTextContents();
      for (const label of ['Homes, shops and services', 'People', 'Your route', 'Waypoint', 'You']) assert(legend.includes(label), 'legend has ' + label + ': ' + legend);
      for (const label of ['Ring Run gate', 'Secret hint', 'Witness calling']) assert(!legend.includes(label), 'legend lists only what is drawn: ' + legend);
      await shot(page, size.name + '-waypoint');
      await tap('#phone-clear');
      assert.equal((await state(page)).waypoint, null);
      assert(!(await page.locator('#map-legend li').allTextContents()).includes('Waypoint'));

      // A door keeps its name; picking it again clears it.
      const door = await page.evaluate(() => {
        const mark = __nc.mapScreen.places.find(m => m.kind === 'door'), r = document.querySelector('#phone-map').getBoundingClientRect();
        return { x: r.left + mark.px, y: r.top + mark.py, name: mark.name };
      });
      const press = () => (size.touch ? page.touchscreen.tap(door.x, door.y) : page.mouse.click(door.x, door.y));
      await press();
      await page.waitForFunction(name => __nc.waypoint()?.name === name, door.name);
      assert.equal(await page.locator('#phone-destination').evaluate(s => s.selectedOptions[0].text), door.name);
      await press();
      await page.waitForFunction(() => !__nc.waypoint());

      // Zoom by button, wheel or pinch; pan by drag, which stops at the edge.
      const before = (await state(page)).scale;
      await tap('#map-in');
      await page.waitForFunction(s => __nc.mapScreen.view.scale > s * 1.3, before);
      const zoomed = (await state(page)).scale;
      const map = await box(page, 'phone-map');
      const mid = { x: map.x + map.width / 2, y: map.y + map.height / 2 };
      if (size.touch) {
        const cdp = await page.context().newCDPSession(page);
        const touch = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
        await touch('touchStart', [[mid.x - 30, mid.y], [mid.x + 30, mid.y]]);
        for (let i = 1; i <= 4; i++) await touch('touchMove', [[mid.x - 30 - i * 10, mid.y], [mid.x + 30 + i * 10, mid.y]]);
        await touch('touchEnd', []);
        await page.waitForFunction(s => __nc.mapScreen.view.scale > s * 1.2, zoomed);
        for (let n = 0; n < 8; n++) {
          await touch('touchStart', [[mid.x - 80, mid.y]]);
          for (let i = 1; i <= 4; i++) await touch('touchMove', [[mid.x - 80 + i * 40, mid.y]]);
          await touch('touchEnd', []);
        }
      } else {
        await page.mouse.move(mid.x, mid.y);
        await page.mouse.wheel(0, -200);
        await page.waitForFunction(s => __nc.mapScreen.view.scale > s * 1.2, zoomed);
        for (let n = 0; n < 8; n++) {
          await page.mouse.move(mid.x - 200, mid.y);
          await page.mouse.down();
          await page.mouse.move(mid.x + 300, mid.y, { steps: 4 });
          await page.mouse.up();
        }
      }
      const west = await page.evaluate(async () => (await import('/js/city-layout.js')).MAP_BOUNDS.x0);
      assert(west < -112, 'the map reaches past the old city: ' + west);
      assert(Math.abs((await state(page)).centre.x - west) < 0.5, 'panning stops at the west edge');
      assert.equal((await state(page)).waypoint, null, 'a drag or a pinch picks nothing');
      await tap('#map-you');
      await page.waitForTimeout(600); // a tap straight after a swipe is taken as stopping it
      await tap('#map-you');
      await page.waitForFunction(() => Math.abs(__nc.mapScreen.view.toWorld(document.querySelector('#phone-map').clientWidth / 2, 0).x - __nc.camera.position.x) < 1);
      await shot(page, size.name + '-zoomed');

      // Esc and Back close it; L toggles it; from the Map app it goes back to the Map app.
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => !__nc.session.panel && !__nc.mapScreen.isFull);
      if (!size.touch) {
        await page.keyboard.press('l');
        await page.waitForFunction(() => __nc.mapScreen.isFull);
        await page.keyboard.press('l');
        await page.waitForFunction(() => !__nc.session.panel);
        await page.keyboard.press('l');
        await page.waitForFunction(() => __nc.mapScreen.isFull);
        const at = (await state(page)).centre;
        await page.keyboard.press('+');
        await page.keyboard.press('ArrowRight');
        await page.waitForFunction(x => __nc.mapScreen.view.toWorld(document.querySelector('#phone-map').clientWidth / 2, 0).x > x + 1, at.x);
        await page.keyboard.press('Enter');
        await page.waitForFunction(() => __nc.waypoint());
        await page.evaluate(() => __nc.setWaypoint(null));
        await page.keyboard.press('Escape');
        await page.waitForFunction(() => !__nc.session.panel);
      }
      await page.evaluate(() => __nc.session.openPhone());
      await tap('#phone-gps');
      await shot(page, size.name + '-app');
      await tap('#phone-map-full');
      await page.waitForFunction(() => __nc.mapScreen.isFull);
      if (!size.touch) { // Enter held down on "Full map" repeats on the map: it must not pick
        await tap('#map-close');
        await page.locator('#phone-map-full').focus();
        for (let i = 0; i < 4; i++) await page.keyboard.down('Enter');
        await page.keyboard.up('Enter');
        assert.deepEqual([(await state(page)).full, (await state(page)).waypoint], [true, null], 'one press only opens the map');
      }
      await tap('#map-close');
      assert.deepEqual(await page.evaluate(() => [__nc.session.panel, __nc.mapScreen.isFull, __nc.phoneUI.page]), ['phone', false, 'gps']);
      await page.locator('#phone-map').scrollIntoViewIfNeeded();
      await tap('#phone-map');
      await page.waitForFunction(() => __nc.mapScreen.isFull);
      await page.evaluate(() => __nc.session.back()); // the Android Back button does this
      assert.deepEqual(await page.evaluate(() => [__nc.session.panel, __nc.mapScreen.isFull]), ['phone', false]);
      await page.context().close();
      passed(`${size.name} ${size.width}x${size.height}: ways in and out, pick, gestures, legend`);
    }

    // Phase 1: the same view draws the ring and reaches its streets.
    const big = await open(SIZES[3]);
    await big.evaluate(async () => (await import('/js/city-layout.js')).setPhase(1));
    await big.keyboard.press('l');
    await big.waitForFunction(() => __nc.mapScreen.isFull);
    const wide = await state(big);
    assert(wide.scale < 720 / 300, 'the ring city fits: ' + wide.scale);
    const corner = await screen(big, -140, -140);
    await big.mouse.click(corner.x, corner.y);
    await big.waitForFunction(() => __nc.waypoint());
    await shot(big, 'desktop-ring');
    await big.context().close();
    passed('the ring city of phase 1 draws and takes a waypoint');

    // Controller: View, Map, Full map; stick and triggers move it; A picks, X clears, B closes.
    const page = await open(SIZES[3], true);
    const frames = () => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
    const press = async button => {
      await page.evaluate(b => { window.__pad.down = [b]; }, button); await frames();
      await page.evaluate(() => { window.__pad.down = []; }); await frames();
    };
    await press('view');
    await page.waitForFunction(() => __nc.session.panel === 'phone');
    const focused = () => page.evaluate(() => document.activeElement.id);
    for (let i = 0; i < 20 && await focused() !== 'phone-gps'; i++) await press('right');
    await press('a');
    assert.equal(await focused(), 'phone-map-full', 'Full map is the first control on the Map page');
    await press('a');
    await page.waitForFunction(() => __nc.mapScreen.isFull);
    assert.match(await page.locator('#phone-directions').textContent(), /press A/);
    const start = await state(page);
    await page.evaluate(() => { window.__pad.down = ['rt']; });
    await page.waitForFunction(s => __nc.mapScreen.view.scale > s * 1.4, start.scale);
    await page.evaluate(() => { window.__pad.down = []; window.__pad.axes[0] = 1; });
    await page.waitForFunction(x => __nc.mapScreen.view.toWorld(document.querySelector('#phone-map').clientWidth / 2, 0).x > x + 20, start.centre.x);
    await page.evaluate(() => { window.__pad.axes[0] = 0; });
    await frames();
    await press('a');
    await page.waitForFunction(() => __nc.waypoint());
    await shot(page, 'pad-map');
    await press('x');
    await page.waitForFunction(() => !__nc.waypoint());
    await press('y');
    await press('b');
    assert.deepEqual(await page.evaluate(() => [__nc.session.panel, __nc.mapScreen.isFull]), ['phone', false]);
    await press('b');
    await press('b');
    await page.waitForFunction(() => !__nc.session.panel);
    passed('a controller opens, pans, zooms, picks, clears and closes it');

    // Indoors the contract's guide points at a spot in the room, which is no place in the city.
    assert.equal(await page.evaluate(() => __nc.mapScreen.places.some(m => m.kind === 'goal')), true, 'the contract is on the map outdoors');
    await page.evaluate(() => {
      const { door } = __nc.mapScreen.places.find(m => m.door?.file === 'Player_Apartment');
      __nc.camera.position.set(door.x, __nc.camera.position.y, door.z);
    });
    await page.waitForFunction(() => __nc.venues.near?.file === 'Player_Apartment');
    await press('a');
    await page.waitForFunction(() => __nc.venues.current && !__nc.venues.loading);
    await page.waitForTimeout(500);
    await page.keyboard.press('l');
    await page.waitForFunction(() => __nc.mapScreen.isFull);
    assert.equal(await page.evaluate(() => __nc.mapScreen.places.some(m => m.kind === 'goal')), false, 'no job ring at a room position');
    passed('indoors the map shows no false job ring');

    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})().catch(e => { console.error(e); process.exit(1); });
