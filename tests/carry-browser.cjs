// Three weapons at most: the wheel and a swipe change them, and the fourth one found asks before it swaps.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

(async () => {
  const errors = [], browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ['--no-sandbox'] });
  const open = async options => {
    const page = await browser.newPage(options);
    page.setDefaultTimeout(30000);
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(() => localStorage.setItem('neon-city-save-v1', JSON.stringify({ version: 1, state: { money: 500, health: 100, day: 1, minutes: 480 },
      commerce: { equipment: ['pulse', 'nova', 'dusk', 'bat'], carried: ['pulse', 'nova', 'dusk'], selected: 'pulse' } })));
    await page.goto((process.env.BASE_URL || 'http://127.0.0.1:8099') + '/?debug&nogl&seed=901');
    await page.waitForFunction(() => window.__nc?.venues && !document.querySelector('#startBtn').disabled);
    await page.click('#startBtn');
    await page.waitForFunction(() => window.__ncGameplay && !__nc.session.blocked);
    await page.evaluate(() => { document.querySelector('.ai-skip')?.click(); __nc.heists.abandon(); });
    return page;
  };
  const gun = page => page.evaluate(() => [__ncGameplay.combat.equipped, __ncGameplay.combat.active]);
  try {
    const desk = await open({ viewport: { width: 1100, height: 700 } }), heard = [];
    await desk.mouse.move(550, 300);
    for (const d of [100, 100, 100, 100, -100]) { await desk.mouse.wheel(0, d); await desk.waitForTimeout(350); heard.push((await gun(desk)).join(' ')); }
    assert.deepEqual(heard, ['true pulse', 'true nova', 'true dusk', 'true pulse', 'true dusk'], 'the first turn takes the weapon out');
    console.log('PASS the wheel goes round the three weapons');

    await desk.waitForFunction(() => __ncGameplay.gunPickups.views.some(v => v.id === 'marshal'));
    await desk.evaluate(() => {
      const at = __ncGameplay.gunPickups.views.find(v => v.id === 'marshal');
      __nc.camera.position.set(at.x, __nc.camera.position.y, at.z);
    });
    await desk.evaluate(() => {
      window.__said = [];
      new MutationObserver(() => __said.push(document.querySelector('#narrative').textContent)).observe(document.querySelector('#narrative'), { childList: true, characterData: true, subtree: true });
    });
    const prompt = desk.locator('#interact-prompt');
    await prompt.filter({ hasText: 'swap your Dusk pump shotgun for the Marshal revolver' }).waitFor();
    assert.deepEqual(await gun(desk), [true, 'dusk'], 'nothing is taken by itself');
    if (process.env.SHOT_DIR) await desk.screenshot({ path: process.env.SHOT_DIR + '/swap.png' });
    await desk.keyboard.press('e');
    await desk.waitForFunction(() => __ncGameplay.combat.active === 'marshal');
    const saved = await desk.evaluate(() => JSON.parse(localStorage.getItem('neon-city-save-v1')).commerce);
    assert.deepEqual([saved.carried, saved.selected, saved.equipment.includes('dusk')], [['pulse', 'nova', 'marshal'], 'marshal', true]);
    await desk.waitForFunction(() => window.__said.some(text => text.includes('Dusk pump shotgun is kept at'))); // messages take turns
    console.log('PASS with full hands the fourth weapon is swapped only when asked');
    await desk.close();

    const phone = await open({ viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true });
    const button = phone.locator('#toggleWeapon'), cdp = await phone.context().newCDPSession(phone);
    await button.tap(); await phone.waitForTimeout(300);
    assert.deepEqual(await gun(phone), [true, 'pulse']);
    const box = await button.boundingBox(), x = box.x + box.width / 2, y = box.y + box.height / 2;
    if (process.env.SHOT_DIR) await phone.screenshot({ path: process.env.SHOT_DIR + '/swap-phone.png' });
    for (const [dx, id] of [[-50, 'nova'], [-50, 'dusk'], [50, 'nova']]) {
      for (const [type, at] of [['touchStart', 0], ['touchMove', dx], ['touchEnd', null]]) await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: at === null ? [] : [{ x: x + at, y }] });
      await phone.waitForTimeout(300);
      assert.deepEqual(await gun(phone), [true, id]);
    }
    await button.tap(); await phone.waitForTimeout(300);
    assert.equal((await gun(phone))[0], false, 'a tap still holsters');
    console.log('PASS a swipe on the button changes the weapon on a phone');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exit(1); });
