// The phone frame at the sizes that matter: home, apps, Back, hit areas, the banner and the pad.
// Usage: BASE_URL=http://127.0.0.1:8099 [CHROME_PATH=...] [SHOT_DIR=...] node tests/phone-shell-browser.cjs
const { chromium } = require('playwright');
const openTray = require('./lib/tray.cjs');
const assert = require('node:assert/strict');

const NAMES = ['a', 'b', 'x', 'y', 'lb', 'rb', 'lt', 'rt', 'view', 'start', 'l3', 'r3', 'up', 'down', 'left', 'right'];
const fakePad = names => {
  window.__pad = { down: [], axes: [0, 0, 0, 0] };
  navigator.getGamepads = () => [{ index: 0, connected: true, mapping: 'standard', axes: window.__pad.axes,
    buttons: names.map(n => ({ pressed: window.__pad.down.includes(n), value: window.__pad.down.includes(n) ? 1 : 0 })) }];
};
const SIZES = [
  { width: 1280, height: 720, touch: false },
  { width: 390, height: 844, touch: true },
  { width: 320, height: 640, touch: true },
  { width: 844, height: 390, touch: true },
];
const HUD = ['stick-move', 'stick-look', 'actions', 'minimap', 'touch-actions', 'heist-hud', 'interact-prompt', 'phone-navigation', 'fx-speedo', 'story-panel', 'reputation'];

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined,
    args: ['--no-sandbox', '--enable-unsafe-swiftshader'] });
  const errors = [];
  const passed = name => console.log('PASS', name);
  const shot = (page, name) => (process.env.SHOT_DIR ? page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png` }) : null);
  async function open({ width, height, touch }, { pad = false, reducedMotion = 'no-preference' } = {}) {
    const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width, height }, hasTouch: touch, isMobile: touch, reducedMotion });
    if (pad) await context.addInitScript(fakePad, NAMES);
    const page = await context.newPage();
    page.setDefaultTimeout(60000);
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto(process.env.BASE_URL + '/?debug&nogl');
    await page.waitForFunction(() => window.__nc?.phoneUI && window.__nc?.playerVehicles?.ready && !document.querySelector('#startBtn').disabled);
    await page.locator('#startBtn')[touch ? 'tap' : 'click']();
    await page.evaluate(() => document.querySelector('.ai-skip')?.click());
    return page;
  }
  // Traffic passing the spawn puts up the interact prompt, which rightly holds the banner back.
  const parkTraffic = page => page.evaluate(() => {
    for (const car of __nc.traffic.sim.cars) Object.assign(car, { x: 95, z: 95 });
    __nc.traffic.update = () => {};
  });
  const phone = page => page.evaluate(() => __nc.session.panel === 'phone');
  const layout = page => page.evaluate(() => {
    const main = document.querySelector('#phone-main'), root = document.querySelector('#phone');
    const controls = [...root.querySelectorAll('button, select, input')].filter(e => e.getClientRects().length)
      .map(e => ({ name: e.id || e.textContent.trim(), box: e.getBoundingClientRect() }));
    return {
      sideways: Math.max(main.scrollWidth - main.clientWidth, root.scrollWidth - root.clientWidth, document.documentElement.scrollWidth - innerWidth),
      small: controls.filter(c => c.box.width < 43.5 || c.box.height < 43.5).map(c => `${c.name} ${Math.round(c.box.width)}x${Math.round(c.box.height)}`),
    };
  });
  // The banner waits for a free message row, and the game keeps talking: silence it first.
  const banner = async (page, title) => {
    await page.evaluate(title => {
      document.querySelector('.ai-skip')?.click();
      for (const id of ['narrative', 'hint-line', 'story-call', 'notice', 'ai-subtitle']) {
        const e = document.getElementById(id);
        if (!e || e.dataset.quiet) continue;
        e.dataset.quiet = '1';
        e.style.display = 'none';
        Object.defineProperty(e, 'hidden', { get: () => true, set() {} });
      }
      __nc.phoneUI.notify({ app: 'contacts', title, face: 'dex', text: 'Has a contract for you.' });
    }, title);
    try { await page.locator('#phone-banner', { hasText: title }).waitFor({ timeout: 25000 }); }
    catch (e) {
      // Say what held it back: the banner only waits.
      console.log(await page.evaluate(() => ({ panel: __nc.session.panel, blocked: __nc.session.blocked, stars: __nc.wanted.stars,
        prompt: document.querySelector('#interact-prompt').hidden ? '' : document.querySelector('#interact-prompt').textContent,
        brief: document.querySelector('.ai-brief:not([hidden])')?.id ?? '', skip: document.querySelector('#skip-voicemail')?.hidden,
        venue: Boolean(__nc.venues?.current), dialogue: document.querySelector('#dialogue')?.hidden,
        shown: ['narrative', 'hint-line', 'story-call', 'notice', 'ai-subtitle', 'skip-voicemail'].filter(id => document.getElementById(id)?.hidden === false) })));
      throw e;
    }
  };
  const overlaps = (page, ids) => page.evaluate(ids => {
    const a = document.querySelector('#phone-banner').getBoundingClientRect();
    return ids.filter(id => {
      const other = document.getElementById(id);
      if (!other || !other.getClientRects().length || getComputedStyle(other).visibility === 'hidden') return false;
      const b = other.getBoundingClientRect();
      return b.width && a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
    });
  }, ids);

  try {
    for (const size of SIZES) {
      const name = `${size.width}x${size.height}`;
      const page = await open(size);
      const press = selector => page.locator(selector)[size.touch ? 'tap' : 'click']();
      if (size.touch) { await openTray(page, '#phone-open'); await press('#phone-open'); } else await page.keyboard.press('p');
      assert.equal(await phone(page), true);
      assert.equal(await page.locator('#phone-home-app').isVisible(), true, name + ': the phone opens on home');
      assert.equal(await page.locator('#phone-lock').isVisible(), true, 'a glimpse of the lock screen');
      await page.locator('#phone-lock').waitFor({ state: 'hidden' });
      await shot(page, 'home-' + name);
      assert.deepEqual(await layout(page), { sideways: 0, small: [] }, name + ' home');

      const apps = await page.evaluate(() => [...document.querySelectorAll('.phone-app')].map(b => b.dataset.app));
      assert.deepEqual(apps.filter(id => id !== 'camera'), ['gps', 'messages', 'feed', 'journal', 'secrets', 'contacts', 'properties', 'profile', 'progress', 'settings']);
      for (const id of apps.filter(id => id !== 'camera')) {
        await press('#phone-' + id);
        assert.equal(await page.locator(`#phone-${id === 'gps' ? 'map' : id}-app`).isVisible(), true, `${name}: ${id} opens`);
        assert.equal(await page.evaluate(() => document.querySelector('#phone').contains(document.activeElement)), true, 'focus is in the phone');
        assert.notEqual(await page.evaluate(() => document.activeElement.tagName), 'INPUT');
        await shot(page, id + '-' + name);
        assert.deepEqual(await layout(page), { sideways: 0, small: [] }, `${name} ${id}`);
        assert.equal(await page.evaluate(() => { const nav = document.querySelector('.phone-apps'); return nav.scrollWidth - nav.clientWidth; }), 0, name + ': the strip holds every app');
        await press('#phone-back');
        assert.equal(await page.evaluate(() => document.activeElement.id), 'phone-' + id, 'Back returns to the icon');
        assert.equal(await page.locator('#phone-home-app').isVisible(), true);
      }
      // Two pictures of one person each keep their own colours.
      await page.evaluate(() => __nc.phoneUI.openAt('contacts'));
      assert.equal(await page.evaluate(() => {
        const ids = [...document.querySelectorAll('.phone-face radialGradient')].map(g => g.id);
        return ids.length > 1 && new Set(ids).size === ids.length;
      }), true, 'every face has its own gradient');
      if (!size.touch) {
        for (let i = 0; i < 30; i++) {
          await page.keyboard.press(i < 20 ? 'Tab' : 'Shift+Tab');
          assert.equal(await page.evaluate(() => document.querySelector('#phone').contains(document.activeElement)), true, 'Tab stays in the phone');
        }
        await page.keyboard.press('Escape');
        assert.equal(await page.locator('#phone-home-app').isVisible(), true, 'Escape goes to home first');
        assert.equal(await phone(page), true);
        await page.keyboard.press('Escape');
        assert.equal(await phone(page), false, 'Escape closes from home');
      } else {
        await press('#phone-close');
        assert.equal(await phone(page), false);
      }

      // A route sets a label on screen; the banner must clear it and every control.
      await page.evaluate(() => __nc.setWaypoint({ name: 'Somewhere', x: -80, z: -80 }));
      await parkTraffic(page);
      await banner(page, 'Dex Holloway');
      await shot(page, 'banner-' + name);
      assert.deepEqual(await overlaps(page, HUD), [], name + ': banner on foot');
      assert.equal(await page.locator('#phone-news').textContent(), 'Dex Holloway: Has a contract for you.');
      await page.evaluate(() => {
        const car = __nc.playerVehicles.list[0];
        Object.assign(car, { x: 25, z: 0, heading: 0, speed: 0 });
        __nc.camera.position.set(car.x, 2.1, car.z - 2);
        __nc.player.x = car.x; __nc.player.z = car.z - 2;
      });
      await page.waitForFunction(() => / to enter parked sedan$/.test(document.querySelector('#interact-prompt').textContent) && !document.querySelector('#interact-prompt').hidden);
      await page.evaluate(() => __nc.interact());
      await page.waitForFunction(() => __nc.vehicleSystem.driving);
      await banner(page, 'Patch');
      await shot(page, 'banner-car-' + name);
      assert.deepEqual(await overlaps(page, HUD), [], name + ': banner in a car');
      // A tap opens the app it came from; with the mouse captured on a computer, P does.
      if (size.touch) await press('#phone-banner'); else await page.keyboard.press('p');
      assert.equal(await phone(page), true);
      assert.equal(await page.locator('#phone-contacts-app').isVisible(), true);
      assert.equal(await page.locator('#phone-banner').isVisible(), false);
      await page.locator('#phone-close')[size.touch ? 'tap' : 'click']();
      // Not during a chase.
      await page.evaluate(() => { __nc.wanted.addHeat(140); __nc.phoneUI.notify({ app: 'contacts', title: 'Luna Reyes', text: 'Later.' }); });
      assert.ok(await page.evaluate(() => __nc.wanted.stars) >= 2);
      await page.waitForTimeout(2500);
      assert.equal(await page.locator('#phone-banner').isVisible(), false, 'no banner with stars');
      assert.equal(await page.locator('#phone-open').getAttribute('data-unread'), '', 'but the badge is there');
      // The unread notice waits on the home screen as a whole card, and everything still fits.
      await page.evaluate(() => __nc.session.openPhone());
      await page.waitForTimeout(400); // the page has risen into place
      await shot(page, 'glance-' + name);
      assert.ok((await page.locator('#phone-glance').boundingBox()).height >= 60, name + ': the notice card is not squeezed');
      assert.equal(await page.evaluate(() => { const main = document.querySelector('#phone-main'); return main.scrollHeight - main.clientHeight; }), 0, name + ': home needs no scrolling');
      assert.deepEqual(await layout(page), { sideways: 0, small: [] }, name + ' home with a notice');
      passed(name + ': home, apps, Back, hit areas and banner');
      await page.context().close();
    }

    const calm = await open(SIZES[0], { reducedMotion: 'reduce' });
    assert.equal(await calm.evaluate(() => { __nc.session.openPhone(); return document.querySelector('#phone-lock').hidden; }), true, 'no glimpse with reduced motion');
    passed('reduced motion skips the lock glimpse');
    for (const [id, button, wanted] of [['camera', '#phone-camera', 'photo'], ['settings', '#phone-settings-app .phone-wide', null]]) {
      await calm.evaluate(() => { if (!__nc.session.panel) __nc.session.openPhone(); __nc.phoneUI.home(); });
      if (id === 'settings') await calm.locator('#phone-settings').click();
      await calm.locator(button).click();
      await calm.waitForTimeout(500);
      assert.equal(await calm.evaluate(() => Boolean(document.pointerLockElement)), false, id + ' leaves the mouse free');
      assert.equal(await calm.locator('#phone').isVisible(), false);
      if (wanted) assert.equal(await calm.evaluate(() => __nc.session.panel), wanted);
      else assert.equal(await calm.locator('#gfx-quality').isVisible(), true);
      await calm.keyboard.press('Escape');
    }
    passed('Camera and Graphics and sound leave the phone cleanly');

    // One notice is one banner: after its time it goes and does not come back.
    await parkTraffic(calm);
    await banner(calm, 'Luna Reyes');
    await calm.locator('#phone-banner').waitFor({ state: 'hidden' });
    await calm.waitForTimeout(3000);
    assert.equal(await calm.locator('#phone-banner').isVisible(), false);
    passed('a notice shows once');

    // The wallpaper and the banner switch belong to the run, so a reload keeps them.
    // Kerbglow's followers unlock the wallpapers now, so earn enough for the second one first.
    await calm.evaluate(() => { __nc.feed.earn(20); __nc.session.openPhone(); __nc.phoneUI.openAt('settings'); });
    await calm.locator('.phone-thumb[data-wall="ad-noodles"]').click();
    await calm.locator('#phone-settings-app .phone-switch').click();
    await calm.reload();
    await calm.waitForFunction(() => window.__nc?.phonePrefs && !document.querySelector('#startBtn').disabled);
    assert.deepEqual(await calm.evaluate(() => [__nc.phonePrefs.wall, __nc.phonePrefs.banners]), ['ad-noodles', false]);
    passed('wallpaper and banner switch are saved with the game');
    await calm.context().close();

    const pad = await open(SIZES[0], { pad: true });
    const frames = () => pad.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
    const tap = async button => {
      await pad.evaluate(b => { window.__pad.down = [b]; }, button); await frames();
      await pad.evaluate(() => { window.__pad.down = []; }); await frames();
    };
    await tap('view');
    assert.equal(await phone(pad), true);
    const reached = new Set();
    for (let i = 0; i < 40; i++) { reached.add(await pad.evaluate(() => document.activeElement.dataset.app || '')); await tap('right'); }
    const all = await pad.evaluate(() => [...document.querySelectorAll('.phone-app')].map(b => b.dataset.app));
    assert.deepEqual(all.filter(id => !reached.has(id)), [], 'the D-pad reaches every icon');
    // Up and down go by rows: with Journal and Secrets added, Secrets is right under Map, then Progress, then Back.
    for (let i = 0; i < 40 && await pad.evaluate(() => document.activeElement.id) !== 'phone-gps'; i++) await tap('right');
    await tap('down');
    assert.equal(await pad.evaluate(() => document.activeElement.id), 'phone-secrets');
    await tap('down');
    assert.equal(await pad.evaluate(() => document.activeElement.id), 'phone-progress');
    await tap('down');
    assert.equal(await pad.evaluate(() => document.activeElement.id), 'phone-back');
    await pad.evaluate(() => document.querySelector('#phone-progress').focus());
    await tap('a');
    assert.equal(await pad.locator('#phone-progress-app').isVisible(), true);
    await pad.evaluate(() => { window.__pad.axes[3] = 1; });
    await pad.waitForFunction(() => document.querySelector('#phone-main').scrollTop > 40);
    await pad.evaluate(() => { window.__pad.axes[3] = 0; });
    await tap('b');
    assert.equal(await pad.locator('#phone-home-app').isVisible(), true, 'B goes back one step');
    assert.equal(await phone(pad), true);
    await tap('view');
    assert.equal(await phone(pad), false);
    passed('the pad reaches every app and scrolls it');
    await pad.context().close();

    assert.deepEqual(errors, []);
    passed('no console or page error');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
