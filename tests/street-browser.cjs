// The street lane in the real game: the market hold-up by keys and by touch, the alarm and the
// arrest, the caller who can be paid off, and the same on a controller.
// Needs: BASE_URL, CHROME_PATH. SHOT_DIR keeps screenshots; GL=1 draws the city too, for those.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

const NAMES = ['a', 'b', 'x', 'y', 'lb', 'rb', 'lt', 'rt', 'view', 'start', 'l3', 'r3', 'up', 'down', 'left', 'right'];
function fakePad(names) {
  window.__pad = { down: [] };
  navigator.getGamepads = () => [{ index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0],
    buttons: names.map(n => ({ pressed: window.__pad.down.includes(n), value: window.__pad.down.includes(n) ? 1 : 0 })) }];
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH,
    args: ['--no-sandbox', '--enable-unsafe-swiftshader'] });
  const errors = [];
  const passed = name => console.log('PASS', name);
  async function open(width, height, { touch = false, pad = false, gl = !!process.env.GL } = {}) {
    const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width, height }, hasTouch: touch, isMobile: touch });
    if (pad) await context.addInitScript(fakePad, NAMES);
    await context.addInitScript(() => {
      if (!localStorage.getItem('neon-city-save-v1')) localStorage.setItem('neon-city-save-v1',
        JSON.stringify({ version: 1, state: { money: 500, health: 100, day: 2, minutes: 600 } }));
    });
    const page = await context.newPage();
    page.touch = touch;
    page.setDefaultTimeout(60000);
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto(process.env.BASE_URL + (gl ? '/?debug' : '/?debug&nogl'));
    await page.waitForFunction(() => window.__nc?.venues && window.__nc?.street, null, { timeout: 120000 });
    await page.locator('#startBtn')[touch ? 'tap' : 'click']();
    await page.evaluate(() => document.querySelector('.ai-skip')?.click());
    await page.waitForFunction(() => !__nc.session.blocked);
    return page;
  }
  const shot = async (page, name) => {
    if (!process.env.SHOT_DIR) return;
    const { width, height } = page.viewportSize();
    await page.screenshot({ path: `${process.env.SHOT_DIR}/${name}-${width}x${height}.png` });
  };
  const frames = page => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
  const button = async (page, name) => {
    await page.evaluate(b => { window.__pad.down = [b]; }, name); await frames(page);
    await page.evaluate(() => { window.__pad.down = []; }); await frames(page);
  };
  const text = (page, id) => page.locator(id).textContent();

  async function enter(page, file) {
    await page.evaluate(async id => {
      const { x, z } = (await import('/js/interiors.js')).doors.find(d => d.file === id);
      __nc.camera.position.set(x, __nc.camera.position.y, z);
    }, file);
    await page.waitForFunction(id => __nc.venues.near?.file === id, file);
    await page.evaluate(() => __nc.venues.interact());
    await page.waitForFunction(id => __nc.venues.current?.door.file === id, file);
    await page.evaluate(async id => {
      const { x, z } = (await import('/js/commerce.js')).SHOPS[id].counter;
      __nc.camera.position.set(x, 1.7, z);
    }, file);
  }
  // With the mouse captured the page gets no clicks: keys on a desktop, taps on a phone.
  const use = (page, id, key) => (page.touch ? page.locator(id).tap() : page.keyboard.press(key));
  async function walkOut(page) {
    await page.evaluate(() => __nc.camera.position.copy(__nc.venues.current.spawn));
    await page.waitForFunction(() => !document.querySelector('#door').hidden);
    await use(page, '#door', 'e');
    await page.waitForFunction(() => !__nc.venues.current);
  }
  // Taps whenever the needle is low, until the clerk stops packing.
  async function rob(page, push) {
    const until = Date.now() + 60000;
    while (Date.now() < until) {
      const at = await page.evaluate(() => ({ nerve: __nc.street.holdup.nerve, packing: __nc.street.holdup.packing }));
      if (!at.packing) return;
      // The button goes away when the last note is in the bag, maybe under the finger.
      if (at.nerve < 46) await push().catch(async error => {
        if (await page.evaluate(() => __nc.street.holdup.packing)) throw error;
      });
      await page.waitForTimeout(150);
    }
    throw new Error('the till never emptied');
  }

  try {
    for (const touch of [false, true]) {
      const page = await open(touch ? 320 : 960, touch ? 640 : 720, { touch });
      const push = () => (touch ? page.locator('#hold-up').tap({ timeout: 3000 }) : page.keyboard.press('g'));
      await enter(page, 'Daybreak_Market');
      await page.locator('#hold-up').waitFor();
      assert.equal(await text(page, '#hold-up'), touch ? 'Hold up the till' : 'G · Hold up the till');
      await shot(page, 'offer');
      await push();
      await page.locator('#till').waitFor();
      assert.match(await text(page, '#venue-status'), /Rin keeps a level voice/);
      assert.equal(await page.locator('#service').isHidden(), true);
      const box = await page.locator('#hold-up').boundingBox(), panel = await page.locator('#venue').boundingBox();
      assert.ok(box.height >= (touch ? 48 : 44), 'button height ' + box.height);
      assert.ok(panel.y >= 0 && panel.x >= 0 && panel.x + panel.width <= page.viewportSize().width, JSON.stringify(panel));
      await shot(page, 'packing');
      if (touch) {
        const tops = await page.evaluate(() => {
          const status = document.querySelector('#venue-status'), was = status.textContent;
          const top = line => { status.textContent = line; return document.querySelector('#hold-up').getBoundingClientRect().top; };
          const out = [top('Rin is packing. $64'), top('Rin glances under the counter. Go now or risk it.')];
          status.textContent = was;
          return out;
        });
        assert.ok(Math.abs(tops[0] - tops[1]) < 2, 'the button moves under the thumb: ' + tops);
      }
      await rob(page, push);
      assert.equal(await text(page, '#venue-status'), 'The till is empty. Walk to the door.');
      await shot(page, 'full');
      await walkOut(page);
      await page.waitForFunction(() => __nc.state.money > 650);
      assert.equal(await page.evaluate(() => __nc.wanted.stars), 0);
      const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('neon-city-save-v1')));
      assert.equal(saved.ext.street.robbed.Daybreak_Market.day, 2);
      await enter(page, 'Daybreak_Market');
      await page.waitForFunction(() => !document.querySelector('#service').hidden);
      assert.equal(await page.locator('#hold-up').isHidden(), true);
      await use(page, '#service', 'e');
      assert.equal(await text(page, '#venue-status'), 'Rin will not serve you today.');
      assert.equal(await page.locator('#shop').isHidden(), true);
      await walkOut(page);
      passed(`${touch ? 'touch' : 'keys'}: the market till, clean`);

      if (touch) { await page.close(); continue; }

      // The Armory, shouting too hard: the alarm, one star outside, two when you go back in.
      // The city is on guard for five minutes of play after the market.
      await enter(page, 'Ionworks_Armory');
      await page.waitForFunction(() => !document.querySelector('#service').hidden);
      assert.equal(await page.locator('#hold-up').isHidden(), true);
      await page.evaluate(() => __nc.slots.addPlaytime(301));
      await page.locator('#hold-up').waitFor();
      for (let i = 0; i < 12 && await page.evaluate(() => __nc.street.holdup.state !== 'alarm'); i++) {
        await page.keyboard.press('g'); await page.waitForTimeout(220);
      }
      await page.waitForFunction(() => __nc.wanted.stars === 1);
      assert.match(await text(page, '#venue-status'), /That was the alarm/);
      await shot(page, 'alarm');
      await walkOut(page);
      assert.equal(await page.evaluate(() => __nc.wanted.stars), 1);
      await enter(page, 'Ionworks_Armory');
      await page.waitForFunction(() => __nc.wanted.stars === 2);
      assert.equal(await text(page, '#venue-status'), 'Sirens outside. Leave now or be arrested.');
      await shot(page, 'cornered');
      await page.waitForFunction(() => !__nc.venues.current && __nc.wanted.stars === 0, null, { timeout: 90000 });
      const near = await page.evaluate(async () => {
        const d = (await import('/js/interiors.js')).doors.find(d => d.file === 'Police_Station');
        return Math.hypot(__nc.camera.position.x - d.x, __nc.camera.position.z - d.z);
      });
      assert.ok(near < 2, 'released at the precinct ' + near);
      const from = await page.evaluate(() => __nc.camera.position.x + __nc.camera.position.z);
      await page.waitForFunction(() => document.querySelector('#arrest')?.hidden !== false);
      await page.waitForTimeout(3000);
      await page.keyboard.down('s'); await page.waitForTimeout(900); await page.keyboard.up('s');
      assert.ok(Math.abs(await page.evaluate(() => __nc.camera.position.x + __nc.camera.position.z) - from) > 0.5, 'can walk again');
      assert.equal(await page.evaluate(() => __nc.street.holdup.state), 'idle');
      passed('alarm, cornered, arrested, walking again');

      // A witness with a phone: stop them, then let one through.
      const witness = () => page.evaluate(() => {
        const p = __nc.peds.list.find(v => !v.police && !v.intent && Math.abs(v.holder.position.x) < 30 && Math.abs(v.holder.position.z) < 30);
        const at = p.holder.position;
        __nc.camera.position.set(at.x + 1.2, __nc.camera.position.y, at.z + 1.2);
        __nc.camera.lookAt(at.x, 1.4, at.z);
        __nc.player.x = __nc.camera.position.x; __nc.player.z = __nc.camera.position.z;
        __nc.wantedGame.crime({ type: 'vehicle-theft', report: { seen: false, reported: true }, x: __nc.player.x, z: __nc.player.z });
        __nc.gameEvents.emit('crime', { type: 'vehicle-theft', witnessed: false, reported: true });
      });
      await page.evaluate(() => { window.__sent = []; __nc.gameEvents.on('*', (d, name) => window.__sent.push(name)); });
      await witness();
      await page.locator('#street-act').waitFor();
      assert.equal(await text(page, '#street-act'), 'G · Pay $40 to drop the call');
      const clash = await page.evaluate(() => {
        const text = document.querySelector('#ai-subtitle'), was = [text.hidden, text.innerHTML];
        text.hidden = false; text.textContent = 'Get down! Everybody get down!';
        const boxes = ['#street-act', '#ai-subtitle', '#interact-prompt'].map(q => document.querySelector(q).getBoundingClientRect());
        [text.hidden, text.innerHTML] = was;
        const [a, ...rest] = boxes;
        return rest.filter(b => b.height && a.bottom > b.top && a.top < b.bottom).length;
      });
      assert.equal(clash, 0, 'the button is clear of the subtitle and the prompt');
      await shot(page, 'caller');
      const money = await page.evaluate(() => __nc.state.money);
      await page.keyboard.press('g');
      assert.deepEqual(await page.evaluate(() => [__nc.state.money, __nc.incident.calling, __nc.wanted.stars]), [money - 40, false, 0]);
      assert.ok(await page.evaluate(() => window.__sent.includes('call:stopped')));
      await page.locator('#street-act').waitFor({ state: 'hidden' });
      await page.waitForTimeout(500);
      await page.evaluate(() => { __nc.street.caller.reset(); });
      await witness();
      await page.waitForFunction(() => window.__sent.includes('clip:posted'), null, { timeout: 60000 });
      const posted = await page.evaluate(() => { __nc.comms.step(120); return __nc.feed.posts('city'); });
      assert.ok(posted.length > 0);
      passed('the caller: paid off once, and a clip when not');
      await page.close();
    }

    const page = await open(1280, 720, { pad: true });
    await button(page, 'right'); // wakes the controller
    await enter(page, 'Daybreak_Market');
    await page.locator('#hold-up').waitFor();
    await page.waitForFunction(() => /^Y · /.test(document.querySelector('#hold-up').textContent));
    await button(page, 'y');
    await page.locator('#till').waitFor();
    await shot(page, 'pad');
    await rob(page, () => button(page, 'y'));
    await walkOut(page);
    await page.waitForFunction(() => __nc.state.money > 650);
    assert.equal(await page.evaluate(() => __nc.combat.equipped), false, 'Y did not draw the sidearm');
    // At a door panel with nothing else to do, D-pad right still moves the focus.
    await page.waitForFunction(() => !document.querySelector('#venue').hidden && !document.querySelector('#door').hidden);
    await button(page, 'right');
    assert.equal(await page.evaluate(() => !!document.activeElement?.closest('#venue')), true);
    passed('controller: Y holds up the till, D-pad right still moves the focus');
    assert.deepEqual(errors, []);
    passed('no page or console errors');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
