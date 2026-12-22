// Warnings before stars, in the real game (?debug&nogl&seed=7): a drawn weapon in front of a patrol gets
// a look and a warning, holstering ends it with no star, firing on gives one star; a civilian witness has
// to finish a phone call first; and the notice covers no control on a phone held upright or sideways.
// Usage: BASE_URL=http://127.0.0.1:8123 node tests/browser-police.cjs  (npm run test:e2e -- browser-police)
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const BASE = (process.env.BASE_URL || 'http://127.0.0.1:8123').replace(/\/$/, '');

// One patrol 10 m in front of the player, looking at them, with nobody else about.
const stage = () => {
  const { peds, camera, traffic, wanted, police, incident, combat } = __nc;
  for (const c of traffic.sim.cars) Object.assign(c, { x: 95, z: 95 });
  traffic.update = () => {}; peds.update = () => {};
  wanted.reset('test'); police.clear(); incident.clear(); combat.equip(false);
  const officer = window.__officer || peds.list.find(v => v.police); // a step below may have taken him off duty
  for (const [i, v] of peds.list.entries()) if (v !== officer) { v.police = false; v.holder.position.set(90 - i * 0.1, 0.4, -90); }
  Object.assign(officer, { police: true, incapacitated: false, provoked: false, intent: null, duty: false });
  // The pavement north of the start street (z 28, so kerb at 22): the player looks along -x at the officer.
  camera.position.set(8, camera.position.y, 21);
  officer.holder.position.set(-2, 0.4, 21);
  officer.holder.rotation.y = Math.PI / 2;
  camera.rotation.set(0, Math.PI / 2, 0);
  window.__officer = officer;
};
const read = () => ({
  stars: __nc.wanted.stars, phase: __nc.incident.phase, notice: document.querySelector('#notice').hidden ? '' : document.querySelector('#notice-text').textContent,
  narrative: document.querySelector('#narrative').textContent, armed: __nc.combat.equipped,
});

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || process.env.CHROME_BIN || undefined, args: ['--no-sandbox', '--enable-unsafe-swiftshader'] });
  const errors = [];
  const open = async options => {
    const p = await browser.newPage(options);
    p.on('pageerror', e => errors.push(e.message));
    p.setDefaultTimeout(120000);
    await p.goto(BASE + '/?debug&nogl&seed=7');
    await p.waitForFunction(() => !document.querySelector('#startBtn').disabled, null, { timeout: 240000 });
    await p.click('#startBtn');
    await p.waitForFunction(() => document.querySelector('#start').hidden);
    return p;
  };
  try {
    const p = await open({ viewport: { width: 1280, height: 720 } });
    await p.evaluate(stage);
    await p.keyboard.press('q');
    await p.waitForFunction(() => __nc.incident.phase === 'curious');
    assert.equal((await p.evaluate(read)).notice, 'An officer is looking at you');
    await p.waitForFunction(() => __nc.incident.phase === 'warned');
    await p.waitForFunction(() => /Put it away/.test(document.querySelector('#narrative').textContent));
    let now = await p.evaluate(read);
    assert.equal(now.notice, 'Put it away');
    assert.match(now.narrative, /Press Q to holster/);
    assert.equal(now.stars, 0, 'a warning is not a star');
    assert.equal(await p.evaluate(() => __officer.intent), 'duty', 'the officer stops to watch');
    await p.keyboard.press('q');
    await p.waitForFunction(() => /Keep it that way/.test(document.querySelector('#narrative').textContent));
    await p.waitForFunction(() => __nc.incident.phase === 'calm' && __officer.intent !== 'duty');
    assert.equal(await p.evaluate(() => __nc.wanted.stars), 0);
    console.log('warned, holstered, no star');

    // Fire after the warning: one star.
    await p.evaluate(stage);
    await p.keyboard.press('q');
    await p.waitForFunction(() => __nc.incident.phase === 'warned');
    await p.waitForTimeout(1600);
    await p.evaluate(() => __nc.camera.rotation.set(0, -Math.PI / 2, 0)); // fire away from him
    await p.waitForFunction(() => { __nc.incident.phase === 'warned' && document.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyF', key: 'f' })); return __nc.wanted.stars > 0; }, null, { polling: 400 });
    assert.equal(await p.evaluate(() => __nc.wanted.stars), 1);
    console.log('kept shooting: one star');

    // A civilian witness: the call first, stars only when it ends.
    await p.evaluate(stage);
    await p.evaluate(() => {
      __officer.police = false; __officer.holder.position.set(90, 0.4, -90);
      __nc.wantedGame.crime({ type: 'vehicle-theft', report: { seen: false, reported: true }, x: __nc.player.x, z: __nc.player.z });
    });
    await p.waitForFunction(() => /calling the police/.test(document.querySelector('#notice-text').textContent) && !document.querySelector('#notice').hidden);
    assert.equal(await p.evaluate(() => __nc.wanted.stars), 0, 'not before the call ends');
    await p.waitForFunction(() => __nc.wanted.stars === 1);
    await p.waitForFunction(() => __nc.police.cruisers.some(c => c.look));
    assert.equal(await p.evaluate(() => document.querySelector('#notice').hidden), true);
    console.log('phoned in: one star after the call, a car comes to look');
    // The real gun: a shot with nobody near is nothing, and a killing among civilians is one star at most.
    await p.evaluate(stage);
    await p.evaluate(() => { __officer.police = false; __officer.holder.position.set(90, 0.4, -90); });
    await p.evaluate(() => __nc.camera.rotation.set(0, Math.PI, 0)); // across the empty street (story people stand both ways along it)
    await p.keyboard.press('q');
    await p.keyboard.press('f');
    await p.waitForTimeout(2000);
    assert.deepEqual(await p.evaluate(() => [__nc.wanted.stars, __nc.incident.calling, __nc.combat.shots > 0]), [0, false, true]);
    await p.evaluate(() => {
      __nc.camera.rotation.set(0, Math.PI / 2, 0);
      Object.assign(__officer, { health: 100, intent: null }); __officer.holder.position.set(-2, 0.4, 21);
    });
    await p.waitForFunction(() => {
      if (!__officer.incapacitated) {
        __officer.holder.position.set(-2, 0.4, 21); __officer.intent = 'duty'; __officer.duty = true;
        document.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyF', key: 'f' }));
      }
      return __officer.incapacitated;
    }, null, { polling: 500 });
    const after = await p.evaluate(() => [__nc.wanted.stars, __nc.incident.calling]);
    assert.equal(after[0], 0, 'no star on the frame of the killing');
    await p.waitForFunction(() => !__nc.incident.calling, null, { timeout: 30000 });
    const stars = await p.evaluate(() => __nc.wanted.stars);
    assert.ok(stars <= 1, 'phoned in: ' + stars + ' stars');
    console.log('killing with no officer:', after[1] ? 'phoned in, ' + stars + ' star' : 'nobody called');
    await p.close();

    // Phones: the notice covers no button, card or map and stays on the screen.
    for (const [width, height] of [[320, 640], [390, 844], [844, 390]]) {
      const m = await open({ viewport: { width, height }, hasTouch: true, isMobile: true });
      await m.evaluate(stage);
      await m.tap('#toggleWeapon');
      await m.waitForFunction(() => __nc.incident.phase === 'warned');
      await m.waitForFunction(() => /Tap Equip to holster/.test(document.querySelector('#narrative').textContent));
      const bad = await m.evaluate(() => {
        const rect = el => el.getBoundingClientRect(), a = rect(document.querySelector('#notice'));
        const hits = [...document.querySelectorAll('button, #narrative, #minimap, #interact-prompt, #heist-hud, #jobs-hud, #hud, #wanted')]
          .filter(el => el.id !== 'notice' && el.offsetParent !== null || getComputedStyle(el).position === 'fixed')
          .filter(el => { const b = rect(el); return b.width && b.height && getComputedStyle(el).visibility !== 'hidden' && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom; })
          .map(el => el.id || el.textContent.trim().slice(0, 20));
        if (a.left < 0 || a.right > innerWidth) hits.push('off screen');
        return hits;
      });
      assert.deepEqual(bad, [], `${width}x${height}`);
      // The longest line, a running call, still clears the message under it.
      await m.evaluate(() => {
        __nc.combat.equip(false); __officer.police = false; __nc.incident.clear();
        __nc.wantedGame.crime({ type: 'vehicle-theft', report: { seen: false, reported: true }, x: __nc.player.x, z: __nc.player.z });
      });
      await m.waitForFunction(() => /calling/.test(document.querySelector('#notice-text').textContent) && !document.querySelector('#notice').hidden && !document.querySelector('#narrative').hidden);
      assert.ok(await m.evaluate(() => document.querySelector('#notice').getBoundingClientRect().bottom <= document.querySelector('#narrative').getBoundingClientRect().top), `call ${width}x${height}`);
      console.log('notice fits at', width + 'x' + height);
      await m.close();
    }
    assert.deepEqual(errors, []);
    console.log('PASS browser-police');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exit(1); });
