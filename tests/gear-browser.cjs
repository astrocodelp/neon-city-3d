// The six things of the armory by keys, touch (360 px) and controller: buy, select in the bag, equip, use.
// Usage: npm run test:e2e -- gear-browser   (SHOT_DIR=... adds pictures; the ones in the hand need WebGL)
const { chromium } = require('playwright');
const openTray = require('./lib/tray.cjs');
const assert = require('node:assert/strict');

const ITEMS = [['bat', 'Baseball bat', true], ['pipe', 'Steel pipe', true], ['brass', 'Brass knuckles', true],
  ['courier', 'Courier sidearm'], ['breaker', 'Breaker carbine'], ['longshot', 'Longshot rifle'], ['marshal', 'Marshal revolver'], ['bulwark', 'Bulwark machine gun']];
const NAMES = ['a', 'b', 'x', 'y', 'lb', 'rb', 'lt', 'rt', 'view', 'start', 'l3', 'r3', 'up', 'down', 'left', 'right'];
const fakePad = names => {
  window.__pad = { down: [], axes: [0, 0, 0, 0] };
  navigator.getGamepads = () => [{ index: 0, connected: true, mapping: 'standard', axes: window.__pad.axes,
    buttons: names.map(n => ({ pressed: window.__pad.down.includes(n), value: window.__pad.down.includes(n) ? 1 : 0 })) }];
};

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ['--no-sandbox', '--enable-unsafe-swiftshader'] });
  const base = process.env.BASE_URL || 'http://127.0.0.1:8099', dir = process.env.SHOT_DIR, errors = [];
  const shot = (page, name) => (dir ? page.screenshot({ path: `${dir}/${name}.png` }) : null);
  async function open(way, query, save) {
    const context = await browser.newContext({ serviceWorkers: 'block', hasTouch: way === 'touch', isMobile: way === 'touch',
      viewport: way === 'touch' ? { width: 360, height: 740 } : { width: 1100, height: 720 } });
    if (way === 'pad') await context.addInitScript(fakePad, NAMES);
    await context.addInitScript(value => { if (!localStorage.getItem('neon-city-save-v1')) localStorage.setItem('neon-city-save-v1', JSON.stringify(value)); }, save);
    const page = await context.newPage();
    page.setDefaultTimeout(60000);
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(base + query);
    await page.waitForFunction(() => window.__nc?.venues && window.__nc?.playerVehicles?.ready && !document.querySelector('#startBtn').disabled);
    return page;
  }
  const fresh = { version: 1, state: { money: 4000, health: 100, day: 1, minutes: 720 } };
  // What an earlier build with other names left behind.
  const older = { version: 1, state: { money: 50, health: 100, day: 1, minutes: 720 },
    commerce: { equipment: ['pulse', 'glock', 'sniper'], selected: 'sniper', order: ['sniper', 'water', 'pulse', 'glock', 'ak'] } };

  try {
    for (const way of ['keys', 'touch', 'pad']) {
      const page = await open(way, '/?debug&nogl', fresh);
      const frames = () => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
      const press = async button => {
        await page.evaluate(b => { window.__pad.down = [b]; }, button); await frames();
        await page.evaluate(() => { window.__pad.down = []; }); await frames();
      };
      // Click, tap, or walk there with the D-pad and press A.
      async function choose(locator, step = 'down') {
        if (way === 'touch') return locator.tap();
        if (way === 'keys') return locator.click();
        for (let i = 0; i < 90; i++) {
          if (await locator.evaluate(el => el === document.activeElement)) return press('a');
          await press(step);
        }
        assert.fail('the D-pad never reached ' + locator);
      }
      const act = async (key, id, button) => (way === 'touch' ? (await openTray(page, id), await page.locator(id).tap()) : way === 'keys' ? page.keyboard.press(key) : press(button));
      const fits = selector => page.evaluate(sel => {
        const list = document.querySelector(sel), w = innerWidth;
        return [...list.querySelectorAll('button, strong')].filter(el => { const r = el.getBoundingClientRect(); return r.width && (r.left < 0 || r.right > w + .5 || el.scrollWidth > el.clientWidth + 1 && el.tagName === 'BUTTON'); })
          .map(el => el.textContent).concat(document.documentElement.scrollWidth > w ? ['page'] : [], list.scrollWidth > list.clientWidth + 1 ? ['list'] : []);
      }, selector);

      if (way === 'pad') { await press('down'); await choose(page.locator('#startBtn')); } else await choose(page.locator('#startBtn'));
      await page.waitForFunction(() => document.querySelector('#start').hidden && !__nc.session.blocked);
      await page.evaluate(async () => {
        document.querySelector('.ai-skip')?.click();
        __nc.heists.abandon();
        // No patrol on this street: an officer who sees a weapon speaks first, and rightly so.
        for (const person of __nc.peds.list) person.police = false;
        window.__seen = []; window.__said = [];
        // An officer passing by may talk over a message at once, so every line is kept.
        const line = document.querySelector('#narrative');
        new MutationObserver(() => window.__said.push(line.textContent)).observe(line, { childList: true, characterData: true, subtree: true });
        for (const type of ['weapon:swing', 'weapon:fire']) __nc.gameEvents.on(type, r => window.__seen.push([type, r.ok]));
        const { x, z } = (await import('/js/interiors.js')).doors.find(d => d.file === 'Ionworks_Armory');
        __nc.camera.position.set(x, __nc.camera.position.y, z);
      });
      await page.waitForFunction(() => __nc.venues.near?.file === 'Ionworks_Armory');
      await act('e', '#door', 'a');
      await page.waitForFunction(() => __nc.venues.current?.door.file === 'Ionworks_Armory');
      await page.evaluate(async () => {
        const { x, z } = (await import('/js/commerce.js')).SHOPS.Ionworks_Armory.counter;
        __nc.camera.position.set(x, 1.7, z);
      });
      await page.waitForFunction(() => !document.querySelector('#service').hidden);
      await act('e', '#service', 'a');
      await page.locator('#shop').waitFor();
      await shot(page, `armory-${way}`);
      for (const [, label] of ITEMS) await choose(page.locator('#shop-list article').filter({ hasText: label }).getByRole('button', { name: /Buy for/ }));
      assert.deepEqual(await fits('#shop-list'), [], way + ': the shop list fits');
      await page.locator('#shop-list article').last().scrollIntoViewIfNeeded();
      await shot(page, `armory-${way}-end`);
      assert.equal(await page.evaluate(() => __nc.state.money), 4000 - 90 - 125 - 160 - 260 - 520 - 780 - 340 - 1200);
      if (way === 'pad') await press('b'); else await act('Escape', '#shop-close');
      await page.evaluate(() => __nc.camera.position.copy(__nc.venues.current.spawn));
      await page.waitForFunction(() => !document.querySelector('#door').hidden);
      await act('e', '#door', 'a');
      await page.waitForFunction(() => !__nc.venues.current);

      for (const [id, label, melee] of ITEMS) {
        // calm streets, and the swing before this one is over
        await page.evaluate(id => { __ncGameplay.commerce.carried = ['pulse', id]; __nc.wanted.reset('load'); __nc.state.health = 100; __nc.combat.tick(2); if (__nc.combat.equipped) __ncGameplay.toggleWeapon(); }, id);
        await act('p', '#phone-open', 'view');
        await page.waitForFunction(() => __nc.session.panel === 'phone');
        if (!(await page.locator('#profile-bag').isVisible())) await choose(page.locator('#phone-profile'), 'right'); // icon by icon
        if (id === 'bat') { assert.deepEqual(await fits('#profile-bag'), [], way + ': the bag fits'); await page.locator('#profile-bag').scrollIntoViewIfNeeded(); await shot(page, `bag-${way}`); }
        await choose(page.getByRole('button', { name: 'Select ' + label, exact: true }));
        assert.equal(await page.evaluate(() => __nc.combat.active), id);
        await act('p', '#phone-close', 'view');
        await page.waitForFunction(() => !__nc.session.panel);
        await page.evaluate(() => { window.__said = []; });
        await act('q', '#toggleWeapon', 'y');
        await page.waitForFunction(text => window.__said.some(s => s.startsWith(text + ' equipped.')), label, { timeout: 10000 })
          .catch(async () => assert.fail(way + ' ' + label + ': ' + await page.evaluate(() => [document.querySelector('#narrative').textContent, __nc.combat.equipped, __nc.session.panel, !!__nc.vehicleSystem.driving, document.querySelector('#interact-prompt').textContent].join(' | '))));
        const said = await page.evaluate(text => window.__said.find(s => s.startsWith(text + ' equipped.')), label);
        assert.match(said, melee ? { keys: /click swings/, touch: /tap Swing/, pad: /RT swings/ }[way] : { keys: /R reloads/, touch: /Reload to reload/, pad: /X reloads/ }[way]);
        await page.evaluate(() => { window.__seen = []; });
        await act('f', '#fireWeapon', 'rt');
        await page.waitForFunction(() => window.__seen.length);
        assert.deepEqual(await page.evaluate(() => window.__seen[0]), [melee ? 'weapon:swing' : 'weapon:fire', true], `${way}: ${label}`);
        assert.equal(await page.evaluate(() => __nc.combat.ammo), melee ? null : await page.evaluate(() => __nc.combat.mag) - 1);
        if (way === 'touch') {
          assert.match(await page.locator('#fireWeapon').textContent(), melee ? /^Swing$/ : /^Fire \d+$/);
          await page.locator('#reload').waitFor({ state: melee ? 'hidden' : 'visible' });
          if (id === 'bat' || id === 'courier') await shot(page, `touch-${id}`);
        }
      }
      console.log('PASS', way, 'buys, selects, equips and uses all eight');
      await page.context().close();
    }

    const page = await open('keys', '/?debug&nogl', older);
    await page.locator('#startBtn').click();
    await page.waitForFunction(() => !__nc.session.blocked);
    assert.deepEqual(await page.evaluate(() => [__nc.combat.active, __nc.combat.weapons[__nc.combat.active].label]), ['longshot', 'Longshot rifle']);
    await page.context().close();
    console.log('PASS a save with the older names loads');

    if (dir) {
      const view = await open('keys', '/?debug', fresh);
      await view.locator('#startBtn').click();
      await view.waitForFunction(() => !__nc.session.blocked);
      await view.evaluate(() => { document.querySelector('.ai-skip')?.click(); __nc.heists.abandon(); });
      for (const [id] of ITEMS) {
        await view.evaluate(id => { if (__nc.combat.equipped) __ncGameplay.toggleWeapon(); __nc.combat.select(id); __ncGameplay.toggleWeapon(); }, id);
        await view.waitForTimeout(900);
        await shot(view, 'hand-' + id);
        if (id === 'bat') { // the middle of a swing, held still
          await view.evaluate(() => { const { combat } = __nc; window.__hold = setInterval(() => { combat.tick(2); __ncGameplay.fireWeapon(); }, 120); });
          await view.waitForTimeout(700);
          await shot(view, 'hand-bat-swing');
          await view.evaluate(() => clearInterval(window.__hold));
        }
      }
      await view.context().close();
    }
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
