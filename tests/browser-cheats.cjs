// Hidden phone Neon Input: unlock via the build label, masked checklist, repeatable codes and effects.
const assert = require('node:assert/strict');
const openTray = require('./lib/tray.cjs');
const { chromium } = require('playwright');

const BASE = (process.env.BASE_URL || 'http://127.0.0.1:8123').replace(/\/$/, '');
const executablePath = process.env.CHROME_PATH || process.env.CHROME_BIN || undefined;

(async () => {
  const browser = await chromium.launch({ executablePath, headless: true, args: ['--no-sandbox', '--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(120000);
    await page.goto(`${BASE}/?debug&nogl`);
    await page.waitForFunction(() => window.__nc?.cheats && !document.querySelector('#startBtn').disabled, null, { timeout: 180000 });
    await page.click('#startBtn');
    await page.waitForFunction(() => document.querySelector('#start').hidden);
    await page.keyboard.press('p');
    await page.waitForFunction(() => !document.querySelector('#phone').hidden);
    await page.waitForTimeout(600);
    await page.click('#phone-progress');
    assert.equal(await page.locator('#phone-cheats').isVisible(), false, 'Neon Input is hidden before discovery');
    for (let i = 0; i < 6; i++) await page.click('#phone-build');
    assert.equal(await page.locator('#phone-cheats').isVisible(), false, 'six taps are not enough');
    await page.click('#phone-build');
    assert.equal(await page.locator('#phone-cheats').isVisible(), true, 'seven taps reveal Neon Input');
    await page.click('#phone-cheats');
    assert.equal(await page.locator('#phone-cheats-app').isVisible(), true);
    assert.equal(await page.locator('#cheat-list > li').count(), 12);
    assert.match(await page.locator('#cheat-count').textContent(), /0 of 12/);
    const before = await page.locator('#cheat-list').textContent();
    assert.doesNotMatch(before, /HELICOPTER/, 'undiscovered codes stay masked');
    assert.match(before, /rotors|sky has a siren/i, 'hints are shown');

    const submit = async code => {
      await page.fill('#cheat-code', code);
      await page.press('#cheat-code', 'Enter');
      return page.locator('#cheat-status').textContent();
    };

    assert.match(await submit('not-a-code'), /Unknown cheat code/);
    assert.match(await submit('  helicopter  '), /Activated: Air Support/);
    await page.waitForFunction(() => __nc.policeAir?.count >= 1);
    assert.equal(await page.evaluate(() => __nc.cheats.isDiscovered('helicopter')), true);
    assert.match(await page.locator('#cheat-list').textContent(), /HELICOPTER/, 'found code is revealed in the checklist');
    assert.match(await page.locator('#cheat-count').textContent(), /1 of 12/);

    const money0 = await page.evaluate(() => __nc.state.money);
    assert.match(await submit('gimmecash'), /Suspicious Deposit/);
    assert.equal(await page.evaluate(() => __nc.state.money), money0 + 10000);
    assert.match(await submit('GIMMECASH!'), /Suspicious Deposit/);
    assert.equal(await page.evaluate(() => __nc.state.money), money0 + 20000, 'codes are repeatable');

    await page.evaluate(() => { __nc.state.health = 25; });
    await submit('healme');
    assert.equal(await page.evaluate(() => __nc.state.health), 100);

    await submit('fullsend');
    assert.equal(await page.evaluate(() => __nc.wanted.stars), 5);
    assert.equal(await page.evaluate(() => __nc.combat.equipped), true);

    await submit('clearheat');
    assert.equal(await page.evaluate(() => __nc.wanted.stars), 0);

    await submit('ghostmode');
    assert.equal(await page.evaluate(() => __nc.cheatBuffs.active('ghost')), true);
    await submit('moonjump');
    assert.equal(await page.evaluate(() => __nc.cheatBuffs.active('moonjump')), true);
    await submit('timewarp');
    assert.equal(await page.evaluate(() => __nc.cheatBuffs.active('timewarp')), true);
    await submit('rainbowroad');
    await page.waitForFunction(() => document.body.classList.contains('easter-rainbow'));
    assert.match(await page.locator('#cheat-count').textContent(), /9 of 12/);
    assert.deepEqual(errors, []);

    // The hidden panel also works with touch controls on a phone viewport.
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
    const phone = await context.newPage();
    const phoneErrors = [];
    phone.on('pageerror', error => phoneErrors.push(error.message));
    phone.setDefaultTimeout(120000);
    await phone.goto(`${BASE}/?debug&nogl`);
    await phone.waitForFunction(() => window.__nc?.cheats && !document.querySelector('#startBtn').disabled, null, { timeout: 180000 });
    await phone.locator('#startBtn').tap();
    await phone.waitForFunction(() => document.querySelector('#start').hidden);
    await openTray(phone, '#phone-open'); await phone.locator('#phone-open').tap();
    await phone.waitForFunction(() => !document.querySelector('#phone').hidden);
    await phone.waitForTimeout(600);
    await phone.locator('#phone-progress').tap();
    for (let i = 0; i < 7; i++) await phone.locator('#phone-build').tap();
    assert.equal(await phone.locator('#phone-cheats').isVisible(), true);
    await phone.locator('#phone-cheats').tap();
    await phone.fill('#cheat-code', 'HELICOPTER');
    await phone.press('#cheat-code', 'Enter');
    await phone.waitForFunction(() => __nc.policeAir?.count >= 1, null, { timeout: 10000 });
    assert.deepEqual(phoneErrors, []);
    await context.close();
    console.log('PASS hidden phone cheats: unlock, checklist, repeatable effects and helicopter summon (desktop + touch)');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error('FAIL hidden phone cheats:', error); process.exit(1); });
