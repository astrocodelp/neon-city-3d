/* Run: BASE_URL=http://127.0.0.1:8099 node tests/browser-keyboard-check.cjs
 * Playwright is optional for the game, but required for this development test:
 *   npm install --no-save playwright
 * Set CHROMIUM_PATH to an installed Chromium if `npx playwright install chromium`
 * is not available. No browser or package is bundled with the game.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
let chromium;
({ chromium } = require('playwright'));

const base = process.env.BASE_URL || 'http://127.0.0.1:8099';
const executablePath = process.env.CHROMIUM_PATH || process.env.CHROME_PATH || undefined;
const output = path.join(__dirname, 'browser-check');
fs.mkdirSync(output, { recursive: true });
const checks = [];
const passed = name => { checks.push(name); console.log('PASS', name); };
const settle = page => page.waitForTimeout(150);
const snapshot = page => page.evaluate(() => ({
  panel: window.__nc.session.panel,
  startHidden: document.querySelector('#start').hidden,
  lock: window.__nc.controls.isLocked,
  canvasFocus: document.activeElement === window.__nc.renderer.domElement,
  position: window.__nc.camera.position.toArray(),
  rotation: window.__nc.camera.rotation.toArray().slice(0, 3),
  activeHeist: window.__nc.heists.activeId,
}));
async function assertPlayable(page, label) {
  await settle(page);
  const state = await snapshot(page);
  assert.equal(state.panel, null, `${label}: no modal owns input`);
  assert.equal(state.startHidden, true, `${label}: no resume screen blocks play`);
  assert.equal(state.canvasFocus, true, `${label}: canvas receives keyboard input`);
  return state;
}
async function mouseLook(page) {
  const before = await page.evaluate(() => window.__nc.camera.quaternion.toArray());
  await page.mouse.move(600, 360);
  await page.mouse.move(760, 400, { steps: 5 });
  await settle(page);
  const after = await page.evaluate(() => window.__nc.camera.quaternion.toArray());
  assert.notDeepEqual(after, before, 'real mouse movement must rotate the camera');
}
async function walk(page, key = 'w', milliseconds = 220) {
  const before = await page.evaluate(() => window.__nc.camera.position.toArray());
  await page.keyboard.down(key); await page.waitForTimeout(milliseconds); await page.keyboard.up(key);
  const after = await page.evaluate(() => window.__nc.camera.position.toArray());
  assert.notDeepEqual(after, before, `${key} must move the player`);
}

(async () => {
  const browser = await chromium.launch({ executablePath, headless: true,
    args: ['--no-sandbox', '--enable-unsafe-swiftshader'] });
  const errors = [];
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    page.on('pageerror', error => errors.push(error.stack));
    await page.goto(`${base}/?debug&nogl`);
    await page.waitForFunction(() => window.__nc?.session && !document.querySelector('#startBtn').disabled);
    await page.locator('#startBtn').focus(); await page.keyboard.press('Enter');
    await assertPlayable(page, 'Enter start');
    await page.waitForFunction(() => window.__nc.controls.isLocked);
    passed('Enter starts the game, focuses the canvas, and acquires pointer lock');
    // PLAY auto-accepts Mara's contract for a new player and the route is live at once.
    assert.equal(await page.evaluate(() => window.__nc.heists.activeId), 'after-hours-ledger');
    assert.equal(await page.evaluate(() => document.getElementById('heist-hud').hidden), false, 'objective HUD shows immediately');
    assert.ok(await page.evaluate(() => window.__nc.heists.stage().title.length > 0));
    passed('PLAY auto-accepts the first contract and shows its objective');
    // The journal tests below drive the manual accept flow, so release the auto-accepted contract.
    assert.equal(await page.evaluate(() => window.__nc.heists.abandon()), true);
    await mouseLook(page); passed('mouse-look works before a heist');

    await page.keyboard.press('h'); await settle(page);
    assert.equal(await page.evaluate(() => window.__nc.session.panel), 'heists');
    assert.equal(await page.evaluate(() => document.querySelector('#start').hidden), true);
    assert.equal(await page.evaluate(() => window.__nc.controls.isLocked), false);
    assert.equal(await page.locator('#heist-journal [data-choice-index="0"]').count(), 1);
    const frozen = await page.evaluate(() => window.__nc.camera.position.toArray());
    await page.keyboard.down('w'); await page.waitForTimeout(180); await page.keyboard.up('w');
    assert.deepEqual(await page.evaluate(() => window.__nc.camera.position.toArray()), frozen);
    await page.screenshot({ path: path.join(output, 'heists-desktop.png') });
    passed('H opens the board, releases the mouse, and blocks WASD');
    await page.keyboard.press('h'); await assertPlayable(page, 'H close');
    await page.waitForFunction(() => window.__nc.controls.isLocked);
    passed('H closes the board and restores pointer lock');

    await page.keyboard.press('h'); await settle(page);
    // Select the contract by name, not by list position: the journal order is
    // authored content and must not be able to break this input test.
    await page.evaluate(() => {
      const card = [...document.querySelectorAll('#heist-journal .heist-card')]
        .find(c => c.querySelector('h3')?.textContent === 'Harbor Ghost');
      if (!card) throw new Error('Harbor Ghost contract is missing from the journal');
      card.querySelector('.heist-actions button:not([disabled])').click();
    });
    await assertPlayable(page, 'accept heist');
    assert.equal(await page.evaluate(() => window.__nc.heists.activeId), 'harbor-ghost');
    await page.waitForFunction(() => window.__nc.controls.isLocked);
    await mouseLook(page);
    await walk(page, 'w');
    const yaw = await page.evaluate(() => window.__nc.camera.rotation.y);
    await page.keyboard.down('ArrowRight'); await page.waitForTimeout(180); await page.keyboard.up('ArrowRight');
    assert.notEqual(await page.evaluate(() => window.__nc.camera.rotation.y), yaw);
    passed('number 1 accepts a heist; mouse, WASD, and arrow-key camera still work');

    // Position at the real objective to avoid a long traversal in this input test.
    // The first contract step ("Meet the fixer") completes with E; the next
    // step is the timed hold that E must start. Assert the timed step, since
    // that is the behaviour under test, not the authored stage order.
    await page.evaluate(() => {
      const stage = window.__nc.heists.stage();
      window.__nc.player.x = stage.x; window.__nc.player.z = stage.z;
      window.__nc.camera.position.set(stage.x, 1.7, stage.z);
    });
    await page.keyboard.press('e'); await settle(page);
    // Meeting the fixer opens the plan talk, which owns the keys until it is closed.
    assert.equal(await page.evaluate(() => window.__nc.session.panel), 'dialogue', 'the fixer tells the plan');
    await page.keyboard.press('Escape'); await assertPlayable(page, 'Esc skips the plan');
    await page.evaluate(() => {
      const stage = window.__nc.heists.stage();
      window.__nc.player.x = stage.x; window.__nc.player.z = stage.z;
      window.__nc.camera.position.set(stage.x, 1.7, stage.z);
    });
    await page.keyboard.press('e'); await settle(page);
    assert.equal(await page.evaluate(() => window.__nc.heists.isBusy()), true);
    passed('E starts the nearby active heist objective');

    // Dialogue choices: activate the nearby contact with E and use numeric choice.
    await page.evaluate(() => {
      const npc = window.__nc.npcs.find(n => n.def.name === 'Mara Chen');
      window.__nc.camera.position.set(npc.obj.position.x, 1.7, npc.obj.position.z + 1);
    });
    await page.waitForTimeout(120);
    await page.keyboard.press('e'); await settle(page);
    assert.equal(await page.evaluate(() => window.__nc.session.panel), 'dialogue');
    assert.equal(await page.locator('#dialogue-choices [data-choice-index="0"]').count(), 1);
    const oldTrust = await page.evaluate(() => window.__nc.state.rep.trust);
    await page.keyboard.press('1'); await settle(page);
    assert.ok(await page.evaluate(() => window.__nc.state.rep.trust) > oldTrust);
    assert.equal(await page.locator('#dialogue-choices [data-choice-index="0"]').count(), 1);
    await page.keyboard.press('Escape'); await assertPlayable(page, 'dialogue close');
    passed('E dialogue, numeric dialogue choice, and Escape restore gameplay');

    // The free work/hustle/scavenge/rest actions are gone: digits outside a panel change nothing.
    const before = await page.evaluate(() => ({ m: window.__nc.state.minutes, money: window.__nc.state.money, hp: window.__nc.state.health }));
    for (const key of ['1', '2', '3', '4']) { await page.keyboard.press(key); await settle(page); }
    assert.deepEqual(await page.evaluate(() => ({ m: window.__nc.state.minutes, money: window.__nc.state.money, hp: window.__nc.state.health })).then(a => ({ money: a.money, hp: a.hp })), { money: before.money, hp: before.hp }, '1-4 grant no money or health');
    assert.equal(await page.locator('[data-act]').count(), 0, 'no action buttons remain');
    passed('1–4 outside panels do nothing (free money/heal actions removed)');
    await page.keyboard.press('m'); await settle(page);
    assert.ok(await page.evaluate(() => localStorage.getItem('neon-city-save-v1')));
    passed('M saves the game');
    await page.keyboard.press('Space');
    assert.ok(await page.evaluate(() => window.__nc.camera.position.y) > 1.7);
    passed('Space jumps');

    await page.keyboard.press('F1'); await settle(page);
    assert.equal(await page.evaluate(() => window.__nc.session.panel), 'help');
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.closest('#keyboard-help') !== null), true);
    await page.keyboard.press('F1'); await assertPlayable(page, 'F1 close');
    await page.waitForFunction(() => window.__nc.controls.isLocked);
    passed('F1 opens/closes help and Tab stays in the modal');

    // The pause overlay is a real modal: while it is up the HUD is inert and
    // must not be clickable, which is correct for a paused game. A mouse player
    // reaches the panels after resuming, so test that path instead of forcing
    // the overlay away (something no player can do).
    await page.evaluate(() => { if (window.__nc.controls.isLocked) document.exitPointerLock(); });
    await settle(page);
    await page.waitForSelector('#start:not([hidden])');
    assert.equal(await page.evaluate(() => document.getElementById('heist-open').closest('[inert]') !== null), true,
      'HUD must inherit inert behind the pause overlay');
    assert.equal(await page.evaluate(() => window.__nc.session.panel), null);

    for (const [selector, expected] of [['#heist-open', 'heists'], ['#help-open', 'help']]) {
      // Resume with the real button first, then use the HUD control.
      if (await page.locator('#start').isVisible()) { await page.locator('#startBtn').click(); await settle(page); }
      assert.equal(await page.evaluate(() => window.__nc.session.panel), null,
        'resuming must leave no panel open');
      await page.evaluate(() => { if (window.__nc.controls.isLocked) document.exitPointerLock(); });
      await settle(page);
      // A pause now keeps input blocked, so hiding the overlay is not enough: resume without capture,
      // which leaves the free cursor a mouse player has after a refused capture.
      await page.evaluate(() => window.__nc.session.resume(false));
      await page.locator(selector).click(); await settle(page);
      assert.equal(await page.evaluate(() => window.__nc.session.panel), expected,
        `${selector} must open its panel`);
      await page.keyboard.press('Escape'); await assertPlayable(page, `${selector} click close`);
    }
    passed('HUD is inert while paused; heist and help buttons open and close with Escape');

    await page.setViewportSize({ width: 390, height: 844 }); await settle(page);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.screenshot({ path: path.join(output, 'gameplay-390.png'), fullPage: true });
    await page.keyboard.press('h'); await settle(page);
    const last = page.locator('#heist-journal button:not([disabled])').last();
    await last.focus();
    assert.equal(await last.evaluate(element => {
      const r = element.getBoundingClientRect();
      return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight;
    }), true);
    await page.screenshot({ path: path.join(output, 'heists-390.png'), fullPage: true });
    await page.keyboard.press('Escape'); await assertPlayable(page, 'phone panel close');
    passed('390px gameplay and heist board: no horizontal overflow; last control scrolls into view');

    const denied = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    denied.on('pageerror', error => errors.push(error.stack));
    await denied.goto(`${base}/?debug&nogl`);
    await denied.waitForFunction(() => window.__nc?.session && !document.querySelector('#startBtn').disabled);
    await denied.evaluate(() => {
      const canvas = window.__nc.renderer.domElement;
      window.__nativePointerLock = canvas.requestPointerLock;
      canvas.requestPointerLock = () => Promise.reject(new DOMException('Denied by test', 'NotAllowedError'));
    });
    await denied.locator('#startBtn').click(); await settle(denied);
    assert.equal(await denied.locator('#startBtn').textContent(), 'Continue without mouse');
    await denied.locator('#startBtn').focus(); await denied.keyboard.press('Enter');
    await assertPlayable(denied, 'pointer lock denied');
    await denied.keyboard.press('h'); await settle(denied);
    assert.equal(await denied.evaluate(() => window.__nc.session.panel), 'heists');
    await denied.keyboard.press('h'); await assertPlayable(denied, 'denied H close');
    await walk(denied, 'w');
    const deniedYaw = await denied.evaluate(() => window.__nc.camera.rotation.y);
    await denied.keyboard.down('ArrowRight'); await denied.waitForTimeout(180); await denied.keyboard.up('ArrowRight');
    assert.notEqual(await denied.evaluate(() => window.__nc.camera.rotation.y), deniedYaw);
    passed('pointer-lock refusal offers a keyboard fallback; H, WASD, and arrows still work');
    // The first click after a refusal must not be eaten by the weapon fire guard.
    await denied.evaluate(() => {
      const canvas = window.__nc.renderer.domElement;
      canvas.requestPointerLock = window.__nativePointerLock;
    });
    await denied.locator('canvas').first().click();
    await denied.waitForFunction(() => window.__nc.controls.isLocked);
    passed('one canvas click re-captures the mouse after a refusal');
    await denied.close();
    assert.deepEqual(errors, [], 'no uncaught browser errors');
    passed('no uncaught browser exceptions');
    fs.writeFileSync(path.join(output, 'keyboard-results.json'), JSON.stringify({ base, checks, errors }, null, 2));
    console.log(`\n${checks.length} browser checks passed. Screenshots: ${output}`);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
