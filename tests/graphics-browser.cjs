// Auto quality in the real game: the device test behind the menu, PLAY in the middle of it, the
// stored result, a lost context, the Graphics box, and the lowest and highest picture.
// Usage: BASE_URL=http://127.0.0.1:8123 node tests/graphics-browser.cjs   (npm run test:e2e -- graphics-browser)
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

const BASE = (process.env.BASE_URL || 'http://127.0.0.1:8123').replace(/\/$/, '');
const CHIPS = {
  cheap: ['ANGLE (ARM, Mali-G57 MC2, OpenGL ES 3.2)', 'Mali-G57', 'very-low'],
  good: ['ANGLE (Qualcomm, Adreno (TM) 740, OpenGL ES 3.2)', 'Adreno 740', 'medium'],
  laptop: ['ANGLE (Intel, Intel(R) Iris(R) Xe Graphics (0x00009A49) Direct3D11 vs_5_0 ps_5_0, D3D11)', 'Intel Iris Xe Graphics', 'medium'],
  desktop: ['ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 (0x00002504) Direct3D11 vs_5_0 ps_5_0, D3D11)', 'GeForce RTX 3060', 'high'],
};
const AUTO = 'neon-city-graphics-auto-v1';

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || undefined,
    args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'],
  });
  const errors = [], passed = name => console.log('PASS', name);
  async function context(chip, options = {}) {
    const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 480, height: 270 }, ...options });
    await ctx.addInitScript(name => {
      const real = WebGL2RenderingContext.prototype.getParameter;
      WebGL2RenderingContext.prototype.getParameter = function (p) { return p === 37446 ? name : real.call(this, p); };
    }, CHIPS[chip][0]);
    return ctx;
  }
  async function open(ctx, query, ready = true) {
    const page = await ctx.newPage();
    page.setDefaultTimeout(150000);
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(`${BASE}/?debug&${query}`);
    await page.waitForFunction(all => window.__nc?.gfx && (!all || (__nc.playerVehicles?.ready && !document.querySelector('#startBtn').disabled)), ready, { timeout: 280000 });
    return page;
  }
  const status = page => page.evaluate(() => {
    const { gfx, renderer } = __nc, s = gfx.status;
    return { probing: s.probing, measured: s.measured, waiting: s.waiting, preset: gfx.preset.id, choice: s.choice, ratio: renderer.getPixelRatio(), note: document.querySelector('#gfx-note').textContent, last: gfx.lastProbe ?? null };
  });
  const stored = page => page.evaluate(key => JSON.parse(localStorage.getItem(key)), AUTO);
  const tested = page => page.waitForFunction(() => __nc.gfx.status.measured && !__nc.gfx.status.probing);
  // How bright and how varied the next city picture is.
  const picture = page => page.evaluate(() => {
    const { gfx, scene, camera, renderer } = __nc, gl = renderer.getContext(), n = [];
    for (let i = 0; i < 2; i++) gfx.look.render(scene, camera, { playing: false });
    const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, px = new Uint8Array(w * h * 4);
    renderer.setRenderTarget(null);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    for (let i = 0; i < px.length; i += 4 * 37) n.push(px[i] + px[i + 1] + px[i + 2]);
    return { mean: n.reduce((a, b) => a + b, 0) / n.length / 3, tones: new Set(n).size };
  });
  const visible = (p, label) => assert.ok(p.mean > 3 && p.tones > 40, `${label}: not a picture (${JSON.stringify(p)})`);

  try {
    // ---- the name of the chip gives the start ------------------------------------------------
    for (const chip of Object.keys(CHIPS)) {
      const touch = chip === 'cheap' || chip === 'good', ctx = await context(chip, touch ? { hasTouch: true, isMobile: true } : {});
      const page = await open(ctx, 'quality=auto&nogl', false), s = await status(page);
      const name = await page.evaluate(() => __nc.gfx.status.name);
      assert.deepEqual([name, s.preset], CHIPS[chip].slice(1));
      await ctx.close();
    }
    passed('a cheap phone, a good phone, a laptop and a desktop card start on their own preset');

    // ---- the test, and PLAY in the middle of it ------------------------------------------------
    const ctx = await context('laptop');
    let page = await open(ctx, 'quality=auto&probe=1');
    await page.waitForFunction(() => __nc.gfx.status.probing);
    const during = await status(page);
    assert.equal(during.note, 'Testing your device. You can play now.');
    const afterPlay = await page.evaluate(() => new Promise(done => {
      document.querySelector('#startBtn').click();
      requestAnimationFrame(() => { const { gfx, renderer } = __nc; done({ hidden: document.querySelector('#start').hidden, preset: gfx.preset.id, probing: gfx.status.probing, ratio: renderer.getPixelRatio() }); });
    }));
    assert.deepEqual(afterPlay, { hidden: true, preset: 'medium', probing: false, ratio: 1 });
    passed('PLAY works during the test, with the same preset and the full resolution on the next frame');

    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('#start').hidden);
    await tested(page);
    await page.waitForFunction(() => __nc.gfx.preset.id === __nc.gfx.lastProbe.preset);
    const done = await status(page), record = await stored(page);
    assert.deepEqual([record.preset, record.fps, record.gpu], [done.preset, done.last.fps, CHIPS.laptop[0]]);
    assert.equal(done.last.guess, 'medium');
    assert.match(done.note, /^Detected: Intel Iris Xe Graphics\. Picked .+, (30|60) fps\./);
    passed(`the pause finishes it: ${done.note}`);

    await page.close();
    page = await open(ctx, 'quality=auto&probe=1');
    await page.waitForTimeout(4000);
    const again = await status(page);
    assert.deepEqual([again.preset, again.last, again.waiting], [record.preset, null, null]);
    await page.locator('#settings-jump').click();
    await page.locator('#gfx-test').click();
    await page.waitForFunction(() => __nc.gfx.status.probing);
    await tested(page);
    assert.ok((await status(page)).last.samples >= 3);
    passed('a reload keeps the result, and "Test my device again" measures anew');
    await page.close();

    // ---- the graphics are taken away in play ------------------------------------------------------
    page = await ctx.newPage();
    await page.goto(`${BASE}/robots.txt`);
    await page.evaluate(([key, value]) => localStorage.setItem(key, JSON.stringify(value)), [AUTO, { ...record, preset: 'medium', drops: 0 }]);
    await page.close();
    page = await open(ctx, 'quality=auto&probe=1');
    assert.equal((await status(page)).preset, 'medium');
    await page.waitForFunction(() => performance.now() > 9000);
    await page.locator('#startBtn').click();
    await page.waitForFunction(() => document.querySelector('#start').hidden);
    await page.evaluate(() => { localStorage.removeItem('neon-city-save-v1'); window.__lose = __nc.renderer.getContext().getExtension('WEBGL_lose_context'); __lose.loseContext(); });
    await page.waitForFunction(() => /Graphics paused by the device/.test(document.querySelector('#start-hint').textContent));
    assert.ok(await page.evaluate(() => localStorage.getItem('neon-city-save-v1')), 'the game was saved');
    // Resumed too early: no frozen city, but back to the menu with the message and a way out.
    await page.locator('#startBtn').click();
    await page.waitForFunction(() => /did not give the graphics back\. Your progress is saved/.test(document.querySelector('#start-hint').textContent));
    assert.ok(await page.locator('#startBtn').isVisible() && await page.locator('#graphics-reload').isVisible());
    await page.evaluate(() => __lose.restoreContext());
    await page.waitForFunction(() => /Graphics are back/.test(document.querySelector('#start-hint').textContent));
    const back = await status(page);
    assert.equal(back.preset, 'low');
    assert.match(await page.textContent('#start-hint'), /a little lighter/);
    assert.equal((await stored(page)).drops, 1);
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => document.querySelector('#start').hidden);
    visible(await picture(page), 'after the context came back');
    passed('a context lost in play comes back on Low, with the game saved');

    // ---- the ends of the range ----------------------------------------------------------------------
    await page.keyboard.press('Escape');
    await page.locator('#settings-jump').click();
    for (const id of ['very-low', 'ultra']) {
      await page.selectOption('#gfx-quality', id);
      visible(await picture(page), id);
      assert.equal((await status(page)).preset, id);
    }
    assert.match((await status(page)).note, /^Ultra: 64 people, 32 cars, 400 m view\. Traffic and people change after a reload\./);
    assert.equal(await page.textContent('#gfx-reload'), 'Save and reload');
    passed('Very low and Ultra draw');
    await ctx.close();

    // ---- the box, by keyboard and by touch ------------------------------------------------------------
    const keys = await context('laptop', { viewport: { width: 1280, height: 720 } });
    page = await open(keys, 'nogl');
    await page.locator('#settings-jump').press('Enter');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'gfx-quality');
    const order = ['gfx-quality'];
    for (let i = 0; i < 3; i++) { await page.keyboard.press('Tab'); order.push(await page.evaluate(() => document.activeElement.id || document.activeElement.parentElement.id)); }
    assert.deepEqual(order, ['gfx-quality', 'gfx-fps', 'gfx-test', 'gfx-more']);
    await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'gfx-scale');
    await page.keyboard.press('5');
    await page.waitForFunction(() => __nc.gfx.status.overrides.scale === '50');
    assert.equal(await page.evaluate(() => __nc.renderer.getPixelRatio()), 0.5);
    await page.locator('#gfx-reset').press('Enter');
    assert.deepEqual(await page.evaluate(() => [__nc.gfx.status.overrides, __nc.renderer.getPixelRatio()]), [{}, 1]);
    await keys.close();

    const phone = await context('good', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    page = await open(phone, 'nogl&quality=auto');
    await page.locator('#settings-jump').tap();
    await page.locator('#gfx-more summary').tap();
    await page.selectOption('#gfx-shadow', 'on');
    assert.equal(await page.evaluate(() => __nc.gfx.preset.look.shadowRange), 46);
    const box = await page.evaluate(() => {
      const start = document.querySelector('#start'), items = [...document.querySelectorAll('#gfx-box :is(select, button, summary, .gfx-check)')].filter(e => e.offsetParent);
      return { sideways: start.scrollWidth - start.clientWidth, small: items.filter(e => e.getBoundingClientRect().height < 44).map(e => e.id || e.className || e.tagName) };
    });
    assert.deepEqual(box, { sideways: 0, small: [] });
    await phone.close();
    passed('the Graphics box works by keyboard and by touch');

    assert.deepEqual(errors, []);
    console.log('PASS graphics-browser');
  } finally {
    await browser.close();
  }
})().catch(e => { console.error('FAIL graphics-browser:', e.message, e.stack); process.exit(1); });
