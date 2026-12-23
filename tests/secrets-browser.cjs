// City secrets in a real browser: a named set, a clue on time, each kind of find paid once, the
// phone page, a reload, chalk, the fixer's password and a model that writes the clues.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const BASE = (process.env.BASE_URL || 'http://127.0.0.1:8123').replace(/\/$/, '');
const executablePath = process.env.CHROME_PATH || process.env.CHROME_BIN || undefined;

async function play(page, query) {
  await page.goto(`${BASE}/?debug&nogl${query}`);
  await page.waitForFunction(() => window.__nc?.secrets?.run && !document.querySelector('#startBtn').disabled, null, { timeout: 120000 });
  await page.click('#startBtn');
  await page.waitForFunction(() => document.querySelector('#start').hidden, null, { timeout: 30000 });
}
const to = (page, x, z, yaw = 0) => page.evaluate(([x, z, yaw]) => {
  __nc.camera.position.set(x, __nc.camera.position.y, z);
  __nc.camera.rotation.set(0, yaw, 0, 'YXZ');
  __nc.player.x = x; __nc.player.z = z;
}, [x, z, yaw]);
const money = page => page.evaluate(() => __nc.state.money);
const found = (page, n) => page.waitForFunction(n => __nc.secrets.foundCount() === n, n, { timeout: 20000 });
const openSecrets = async page => {
  await page.keyboard.press('p');
  await page.click('#phone-secrets');
  await page.waitForSelector('#phone-secrets-app:not([hidden])');
};
const close = async page => {
  await page.evaluate(() => __nc.session.close());
  await page.waitForFunction(() => !__nc.session.panel);
};

(async () => {
  const browser = await chromium.launch({ executablePath, headless: true, args: ['--no-sandbox', '--enable-unsafe-swiftshader'] });
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    await play(page, '&city=K3F9A');
    assert.equal(await page.evaluate(() => __nc.secrets.run.code), 'K3F9A');
    assert.ok(!page.url().includes('city='), 'the address is used once');

    await openSecrets(page);
    assert.equal(await page.textContent('#secrets-title'), '0 of 5 secrets found');
    assert.equal(await page.textContent('#secrets-code'), 'K3F9A');
    assert.equal(await page.locator('#secrets-list li.hidden').count(), 5);
    assert.match(await page.textContent('#secrets-ai'), /^Clues are scripted/);
    await close(page);

    // The first clue comes by text after its time.
    await page.evaluate(() => { __nc.secrets.run.playSeconds = 44; });
    await page.waitForFunction(() => __nc.secrets.picks.some(p => p.shown), null, { timeout: 20000 });
    await page.waitForFunction(() => document.querySelector('#narrative').textContent.includes('Unknown number: '), null, { timeout: 20000 });

    // The radio tuner: held on the signal, it pays once.
    let before = await money(page);
    await openSecrets(page);
    for (const step of ['-1', '-1', '-1', '-1', '-1', '0.2', '0.2']) await page.click(`[data-tune="${step}"]`);
    assert.equal(await page.textContent('#tuner-value'), '93.5');
    await found(page, 1);
    assert.equal(await money(page), before + 150);
    assert.equal(await page.textContent('#secrets-title'), '1 of 5 secrets found');
    await page.click('[data-tune="0.2"]');
    await page.click('[data-tune="-0.2"]');
    await page.waitForTimeout(2500);
    assert.equal(await money(page), before + 150, 'a found secret does not pay again');
    await close(page);

    // Standing still where the shutters are.
    before = await money(page);
    await to(page, 92, 40);
    await found(page, 2);
    assert.equal(await money(page), before + 150);

    // Coffee to the towers on foot.
    await to(page, 14.5, 21.5);
    await page.waitForTimeout(600);
    await to(page, 0, 0);
    await found(page, 3);

    // A photo of the mural.
    await to(page, -35, 66);
    await page.keyboard.press('F2');
    await page.waitForFunction(() => __nc.session.panel === 'photo');
    await page.waitForTimeout(500);
    await page.click('#photo-capture');
    await found(page, 4);
    await page.waitForFunction(() => document.querySelector('#photo-status').textContent.includes('Secret found'), null, { timeout: 20000 });
    await page.keyboard.press('F2');
    await page.waitForFunction(() => !__nc.session.panel);

    // Fast down the northern straight; the last one carries the bonus.
    before = await money(page);
    await page.evaluate(() => {
      const car = __nc.playerVehicles.list[0];
      Object.assign(car, { x: 0, z: -140, heading: Math.PI / 2, speed: 0 });
      __nc.camera.position.set(0, __nc.camera.position.y, -137.5);
      __nc.player.x = 0; __nc.player.z = -137.5;
    });
    await page.waitForTimeout(500);
    await page.keyboard.press('e');
    await page.waitForFunction(() => __nc.vehicleSystem.driving, null, { timeout: 20000 });
    await page.evaluate(() => {
      const push = () => { const car = __nc.vehicleSystem.driving?.vehicle; if (car && __nc.secrets.foundCount() < 5) { Object.assign(car, { x: 0, z: -140, speed: 24 }); requestAnimationFrame(push); } };
      push();
    });
    await found(page, 5);
    assert.equal(await money(page), before + 150 + 500);
    // Out of the car, or the reload wakes at the wheel.
    await page.evaluate(() => { __nc.vehicleSystem.driving.vehicle.speed = 0; });
    await page.keyboard.press('e');
    await page.waitForFunction(() => !__nc.vehicleSystem.driving, null, { timeout: 20000 });

    // A reload keeps the hunt and pays nothing again.
    const paid = await money(page);
    const set = await page.evaluate(() => { __nc.saveGame(); return __nc.secrets.picks.map(p => p.id); });
    await play(page, '');
    assert.deepEqual(await page.evaluate(() => __nc.secrets.picks.map(p => p.id)), set);
    assert.equal(await page.evaluate(() => __nc.secrets.foundCount()), 5);
    assert.equal(await money(page), paid);

    // Chalk: the act key reads it, and the clue is in the message.
    await page.evaluate(() => {
      __nc.secrets.restore({ v: 1, at: Date.now(), code: 'K3F9A', picks: [{ id: 'old-password', code: 'paper moon', v: 0 }, { id: 'talking-machine', code: '', v: 0 }] }, {});
    });
    await to(page, 0, 15);
    await page.waitForFunction(() => document.querySelector('#interact-prompt').textContent === 'Press E to read the chalk', null, { timeout: 20000 });
    await page.keyboard.press('e');
    await page.waitForFunction(() => __nc.secrets.picks[0].shown && __nc.secrets.picks[0].via === 'chalk', null, { timeout: 20000 });

    // The machine in the middle of the towers is pressed.
    const machine = await page.evaluate(() => { const g = __nc.scene.getObjectByName('vending'); return { x: g.position.x, z: g.position.z }; });
    before = await money(page);
    await to(page, machine.x, machine.z + 1.2);
    await page.waitForFunction(() => document.querySelector('#interact-prompt').textContent === 'Press E to press the button', null, { timeout: 20000 });
    await page.keyboard.press('e');
    await page.waitForFunction(() => __nc.secrets.picks[1].found, null, { timeout: 20000 });
    assert.equal(await money(page), before + 150);

    // Four real jumps beside the bank.
    await page.evaluate(() => {
      __nc.secrets.restore({ v: 1, at: Date.now(), code: 'K3F9A', picks: [{ id: 'old-password', code: 'paper moon', v: 0, shown: true }, { id: 'coin-rain', code: '', v: 0 }] }, {});
    });
    before = await money(page);
    await to(page, 15.5, 36.5);
    for (let i = 0; i < 4; i++) {
      await page.keyboard.press('Space');
      await page.waitForFunction(() => __nc.camera.position.y > 2.2, null, { timeout: 10000 });
      await page.waitForFunction(() => __nc.camera.position.y < 2.12, null, { timeout: 10000 });
    }
    await page.waitForFunction(() => __nc.secrets.picks[1].found, null, { timeout: 20000 });
    assert.equal(await money(page), before + 150);

    // Dex hears the password from one button.
    before = await money(page);
    await to(page, 18, 23.6);
    await page.keyboard.press('t');
    await page.waitForSelector('#dialogue-password:not([hidden])', { timeout: 20000 });
    assert.equal(await page.textContent('#dialogue-password'), 'Say “paper moon”');
    await page.click('#dialogue-password');
    await page.waitForFunction(() => __nc.secrets.picks[0].found, null, { timeout: 20000 });
    assert.equal(await money(page), before + 150);
    await page.click('#dialogue-close');

    // Turning to go, Dex lets the next clue slip.
    await page.evaluate(() => { __nc.secrets.restore({ v: 1, at: Date.now(), code: 'K3F9A', picks: [{ id: 'coin-rain', code: '', v: 0 }] }, {}); });
    await page.waitForTimeout(500);
    await page.evaluate(() => __nc.secrets.tick(21, { active: true, hold: true, onFoot: true, outdoors: true, x: 18, z: 23.6, day: 1, minutes: 600 }));
    await page.keyboard.press('t');
    await page.waitForSelector('#dialogue:not([hidden])', { timeout: 20000 });
    await page.waitForTimeout(500);
    await page.click('#dialogue-close');
    await page.waitForFunction(() => __nc.secrets.picks[0].via === 'fixer', null, { timeout: 20000 });

    // A new game is another set.
    const rolled = await page.evaluate(() => { __nc.secrets.restore(null, { fresh: true }); return __nc.secrets.run.code; });
    assert.notEqual(rolled, 'K3F9A');
    assert.deepEqual(errors, []);
    await context.close();

    // A phone, with a model on the device that writes the clues.
    const small = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    await small.addInitScript(() => {
      const write = async prompt => {
        if (!String(prompt).includes('hidden secret')) return '{}';
        const words = [...String(prompt).matchAll(/must (?:also )?contain one of these words: (\w+)/g)].map(m => m[1]);
        const person = /Who must hear it: (\w+)/.exec(prompt)?.[1] || '';
        return JSON.stringify({ name: 'Night Rumour', clue: `They say ${words.join(' and ')} ${person} still matter here.`, line: 'You took your time getting here.' });
      };
      const session = { prompt: write, clone: async () => session, destroy() {}, append: async () => {} };
      window.LanguageModel = { availability: async () => 'available', create: async () => session };
    });
    const phone = await small.newPage();
    const faults = [];
    phone.on('pageerror', error => faults.push(error.message));
    await play(phone, '&city=K3F9A');
    await phone.waitForFunction(() => __nc.secrets.picks.every(p => p.by === 'device'), null, { timeout: 90000 });
    await phone.evaluate(() => { __nc.secrets.nextClue('text'); __nc.secrets.nextClue('text'); __nc.session.openPhone(); });
    await phone.click('#phone-secrets');
    await phone.waitForSelector('#secrets-list li[data-id]');
    assert.match(await phone.textContent('#secrets-ai'), /^This device wrote 5 of 5 clues/);
    assert.match(await phone.textContent('#secrets-list .secrets-badge'), /^Written on this device by /);
    await phone.click('#secrets-list summary');
    assert.match(await phone.textContent('#secrets-list details'), /The game chose the secret.*Passed every check/s);
    await phone.click('#secrets-list li[data-id] button');
    assert.match(await phone.textContent('#secrets-list .secrets-hint'), /^Hint: /);
    const layout = await phone.evaluate(() => ({
      wide: document.querySelector('#phone-main').scrollWidth - document.querySelector('#phone-main').clientWidth,
      small: [...document.querySelectorAll('#phone-secrets-app :is(button, summary)')].filter(e => e.offsetParent && e.getBoundingClientRect().height < 44).map(e => e.textContent),
    }));
    assert.deepEqual(layout, { wide: 0, small: [] });
    assert.deepEqual(faults, []);
    await small.close();
    console.log('PASS secrets: named set, clue, finds paid once, reload, chalk, password, on-device writer and phone layout');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error('FAIL secrets:', error.stack); process.exit(1); });
