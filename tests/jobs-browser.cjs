// Street jobs, results screen, garage upgrades and the debt goal in the real game (?nogl).
// Drives the whole "one more run" loop: board -> start -> finish -> results -> Enter for the next job.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

const BASE = (process.env.BASE_URL || 'http://127.0.0.1:8123').replace(/\/$/, '');
const passed = text => console.log('PASS', text);

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ['--no-sandbox', '--enable-unsafe-swiftshader'] });
  const errors = [];
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    page.on('pageerror', e => { errors.push(e.message); console.error(e.message); });
    page.setDefaultTimeout(20000);
    await page.goto(BASE + '/?debug&nogl');
    await page.waitForFunction(() => window.__nc?.jobs && !document.querySelector('#startBtn').disabled, null, { timeout: 240000 });
    await page.locator('#startBtn').click();
    await page.waitForFunction(() => document.querySelector('#start').hidden);
    // PLAY auto-accepts Mara's contract on a new save; street jobs need no active contract.
    await page.evaluate(() => { document.querySelector('.ai-skip')?.click(); if (__nc.heists.active()) __nc.heists.abandon(); });
    const waitFrames = n => page.evaluate(n => new Promise(r => { let k = 0; const f = () => (++k >= n ? r() : requestAnimationFrame(f)); f(); }), n);
    const teleport = (x, z) => page.evaluate(({ x, z }) => { __nc.camera.position.set(x, 2.1, z); }, { x, z });
    const reload = async () => {
      await page.reload();
      await page.waitForFunction(() => window.__nc?.jobs && !document.querySelector('#startBtn').disabled, null, { timeout: 240000 });
      await page.locator('#startBtn').click();
      await page.waitForFunction(() => document.querySelector('#start').hidden);
      await page.evaluate(() => { document.querySelector('.ai-skip')?.click(); if (__nc.heists.active()) __nc.heists.abandon(); });
    };
    assert.match(await page.textContent('#debt-hud'), /\$25,000 \/ \$25,000/);
    passed('debt goal "$25,000 / $25,000" is on the HUD from the start');

    // ---- the board inside the contracts panel (H) ----
    await page.keyboard.press('h');
    await page.waitForFunction(() => !document.querySelector('#heist-journal').hidden);
    assert.equal(await page.locator('#heist-journal .job-card').count(), 3);
    assert.match(await page.textContent('#heist-journal'), /STREET JOBS/);
    assert.deepEqual(await page.evaluate(() => {
      const seen = new Map();
      for (const b of document.querySelectorAll('#heist-journal [data-choice-index]')) seen.set(b.dataset.choiceIndex, (seen.get(b.dataset.choiceIndex) || 0) + 1);
      return [...seen].filter(([, n]) => n > 1).map(([k]) => k);
    }), [], 'board: no two buttons share a digit');
    assert.equal(await page.locator('#heist-journal [data-choice-index="0"]').count(), 1, 'contracts keep keys 1-5');
    await page.keyboard.press('6');
    await page.waitForFunction(() => __nc.jobs.active && document.querySelector('#heist-journal').hidden);
    await waitFrames(3);
    assert.equal(await page.isVisible('#job-hud'), true);
    const first = await page.evaluate(() => __nc.jobs.runner.job);
    assert.ok(first.title && first.pitch && /^(courier|steal|hold|getaway|tail)$/.test(first.template));
    assert.ok((await page.textContent('#job-hud')).includes(first.title));
    passed(`H lists three street jobs; key 6 starts "${first.title}" (${first.template}) and shows the job HUD`);

    // a heist and a job cannot run together
    assert.equal(await page.evaluate(() => { __nc.heists.accept('after-hours-ledger'); return __nc.jobs.active; }), false);
    await page.evaluate(() => __nc.heists.abandon());
    assert.equal(await page.evaluate(async () => {
      const { generateJob } = await import('/js/jobs.js');
      return __nc.jobs.start(generateJob(77, { template: 'courier' }));
    }), true, 'start works again once the contract is gone');
    passed('accepting a contract abandons the street job');
    await page.evaluate(() => __nc.jobs.abandon());

    // an active contract blocks street jobs, and the board offers a way out (key 6)
    await page.evaluate(() => { __nc.heists.accept('after-hours-ledger'); __nc.openHeists(); });
    await page.waitForFunction(() => !document.querySelector('#heist-journal').hidden);
    const abandonBtn = page.locator('#heist-journal button[data-choice-index="5"]');
    assert.match(await abandonBtn.textContent(), /Abandon contract to take street jobs/);
    assert.equal(await page.locator('#heist-journal .job-card').count(), 0);
    await page.keyboard.press('6'); // first press only asks
    assert.match(await abandonBtn.textContent(), /Abandon\? Progress is lost/);
    assert.ok(await page.evaluate(() => !!__nc.heists.active()), 'one press keeps the contract');
    await page.keyboard.press('6');
    await page.waitForFunction(() => !__nc.heists.active());
    await page.waitForFunction(() => document.querySelectorAll('#heist-journal .job-card').length === 3);
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => document.querySelector('#heist-journal').hidden);
    passed('an active contract shows "Abandon contract to take street jobs" (key 6, pressed twice); the board returns afterwards');

    // ---- a full courier loop: finish -> results -> Enter = next job ----
    const finishCourier = async seed => {
      const job = await page.evaluate(async seed => {
        const { generateJob } = await import('/js/jobs.js');
        const j = generateJob(seed, { template: 'courier', origin: { x: __nc.player.x, z: __nc.player.z } });
        if (!__nc.jobs.start(j)) throw new Error('could not start');
        return j;
      }, seed);
      await teleport(job.stages[0].x, job.stages[0].z);
      await page.waitForFunction(() => !__nc.jobs.active);
      return job;
    };
    const job = await finishCourier(5);
    await page.waitForFunction(() => !document.querySelector('#heist-journal').hidden && document.querySelector('#heist-journal .job-results'));
    const results = await page.evaluate(() => ({
      text: document.querySelector('#heist-journal .job-results').textContent,
      focus: document.activeElement?.textContent, auto: document.activeElement?.hasAttribute('data-autofocus'),
      money: __nc.state.money,
    }));
    assert.match(results.text, /JOB COMPLETE/);
    assert.match(results.text, /GOLD MEDAL|SILVER MEDAL|BRONZE MEDAL|NO MEDAL/);
    assert.match(results.text, /Payout/);
    assert.equal(results.auto, true, 'Next job holds focus');
    assert.match(results.focus, /Next job/);
    const dupes = () => page.evaluate(() => {
      const seen = new Map();
      for (const b of document.querySelectorAll('#heist-journal [data-choice-index]')) {
        if (!b.offsetParent) continue;
        seen.set(b.dataset.choiceIndex, (seen.get(b.dataset.choiceIndex) || 0) + 1);
      }
      return [...seen].filter(([, n]) => n > 1).map(([k]) => k);
    });
    assert.deepEqual(await dupes(), [], 'results screen: each digit maps to exactly one button');
    assert.equal(await page.locator('#heist-journal .job-card').count(), 0, 'the board is hidden while results show');
    assert.ok(results.money >= 500 + job.rewards.none, 'payout was added');
    passed('finishing a job opens the results screen with the medal, time and payout; "Next job" has focus');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => __nc.jobs.active && document.querySelector('#heist-journal').hidden);
    const next = await page.evaluate(() => __nc.jobs.runner.job);
    assert.notEqual(next.id, job.id);
    passed(`Enter on the results screen starts the next job ("${next.title}")`);
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('neon-city-jobs-v1')));
    assert.equal(stored.completed, 1);
    assert.ok(stored.best.courier.score > 0);
    passed('best time saved to localStorage');

    // Escape out of a failed job's results, retry from the screen
    await page.evaluate(() => __nc.jobs.abandon());
    await finishCourier(6);
    await page.waitForFunction(() => document.querySelector('#heist-journal .job-results'));
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => document.querySelector('#heist-journal').hidden);
    assert.equal(await page.evaluate(() => __nc.jobs.wantsPanel()), false, 'closing the results dismisses them');
    passed('Escape dismisses the results screen');

    // ---- steal-a-car, getaway and tail through the real vehicle and heat systems ----
    await page.evaluate(() => { __nc.state.health = 100; });
    const steal = await page.evaluate(async () => {
      const { generateJob } = await import('/js/jobs.js');
      const j = generateJob(4, { template: 'steal', origin: { x: __nc.player.x, z: __nc.player.z } });
      if (!__nc.jobs.start(j)) throw new Error('could not start the car job');
      return j;
    });
    const spawn = await page.evaluate(i => { const c = __nc.playerVehicles.list[i]; return { x: c.x, z: c.z, model: c.model }; }, steal.carIndex);
    assert.equal(spawn.model, steal.model);
    await page.evaluate(({ x, z }) => __nc.camera.position.set(x, 2.1, z - 2), spawn);
    await page.waitForFunction(i => Math.abs(__nc.player.x - __nc.playerVehicles.list[i].x) < 0.01, steal.carIndex);
    await page.keyboard.press('e');
    await page.waitForFunction(() => !!__nc.vehicleSystem.driving);
    await page.waitForFunction(() => __nc.jobs.runner.view()?.stageIndex === 1);
    await page.evaluate(({ x, z }) => { const v = __nc.vehicleSystem.driving.vehicle; v.x = x; v.z = z; }, steal.stages[1]);
    await page.waitForFunction(() => !__nc.jobs.active);
    await page.waitForFunction(() => document.querySelector('#heist-journal .job-results'));
    assert.match(await page.textContent('#heist-journal .job-results'), /JOB COMPLETE/);
    passed('car job: take the named model, deliver it in that car, results screen');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => document.querySelector('#heist-journal').hidden);
    await page.keyboard.press('e');   // leave the car (it has not moved)
    await page.waitForFunction(() => !__nc.vehicleSystem.driving);

    const getaway = await page.evaluate(async () => {
      const { generateJob } = await import('/js/jobs.js');
      const j = generateJob(1, { template: 'getaway', origin: { x: __nc.player.x, z: __nc.player.z } });
      __nc.jobs.start(j);
      return { j, heat: __nc.combat.heat };
    });
    assert.ok(getaway.heat >= 60, 'a getaway starts hot');
    await page.evaluate(() => { __nc.combat.setHeat(0); });
    // the car now stands where the car job ended
    await page.evaluate(i => { const c = __nc.playerVehicles.list[i]; __nc.camera.position.set(c.x, 2.1, c.z - 2); }, steal.carIndex);
    await page.waitForFunction(i => Math.abs(__nc.player.x - __nc.playerVehicles.list[i].x) < 0.01, steal.carIndex);
    await page.keyboard.press('e');
    await page.waitForFunction(() => !!__nc.vehicleSystem.driving);
    await page.evaluate(({ x, z }) => { const v = __nc.vehicleSystem.driving.vehicle; v.x = x; v.z = z; }, getaway.j.stages[0]);
    await page.waitForFunction(() => !__nc.jobs.active);
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => document.querySelector('#heist-journal').hidden);
    passed('getaway: starts at heat 60 and completes in a car once the heat is down');
    await page.keyboard.press('e');
    await page.waitForFunction(() => !__nc.vehicleSystem.driving);

    const tailJob = await page.evaluate(async () => {
      const { generateJob } = await import('/js/jobs.js');
      const ok = __nc.jobs.start(generateJob(2, { template: 'tail', origin: { x: __nc.player.x, z: __nc.player.z } }));
      return { ok, marker: __nc.jobs.markerTarget() };
    });
    assert.equal(tailJob.ok, true); assert.ok(tailJob.marker && Number.isFinite(tailJob.marker.x), 'the marker follows a traffic car');
    await page.evaluate(() => { const car = __nc.traffic.sim.cars[0]; __nc.camera.position.set(car.x, 2.1, car.z); });
    await waitFrames(30);
    assert.ok(await page.evaluate(() => __nc.jobs.runner.view().progress >= 0), 'tail progress is tracked');
    await page.evaluate(() => __nc.jobs.abandon());
    passed('tail: the marker follows a live traffic car and progress is tracked');

    // ---- garage upgrades ----
    const garage = await page.evaluate(async () => (await import('/js/interiors.js')).doors.find(d => d.file === 'Neon_Motors_Garage'));
    await page.evaluate(() => { __nc.state.money = 5000; });
    await teleport(garage.x, garage.z);
    await page.waitForFunction(() => __nc.venues.near?.file === 'Neon_Motors_Garage');
    await page.keyboard.press('e');
    await page.waitForFunction(() => __nc.venues.current);
    await page.waitForFunction(() => !document.querySelector('#garage-menu').hidden);
    assert.equal(await page.locator('#garage-menu button').count(), 6);
    assert.match(await page.textContent('#garage-menu'), /Engine I · \$700/);
    await page.keyboard.press('1');
    await page.waitForFunction(() => __nc.jobs.economy.tier('maxSpeed') === 1);
    assert.equal(await page.evaluate(() => __nc.state.money), 4300);
    await page.keyboard.press('3');
    await page.waitForFunction(() => __nc.jobs.economy.tier('armor') === 1);
    assert.match(await page.textContent('#garage-menu'), /Engine II · \$1,400/);
    await page.keyboard.press('4');   // pay $500 of the debt from the garage
    await page.waitForFunction(() => __nc.jobs.economy.debt === 24500);
    assert.match(await page.textContent('#debt-hud'), /\$24,500 \/ \$25,000/);
    passed('garage menu: keys 1-3 buy Engine I and Armor I (prices charged), key 4 pays $500 of the debt, HUD follows');
    await page.keyboard.press('e');
    await page.waitForFunction(() => !__nc.venues.current);

    // upgrades reach the car
    await page.evaluate(() => { const c = __nc.playerVehicles.list[0]; __nc.camera.position.set(c.x, 2.1, c.z - 2); });
    await page.waitForFunction(() => __nc.player.x === __nc.playerVehicles.list[0].x);
    await page.keyboard.press('e');
    await page.waitForFunction(() => !!__nc.vehicleSystem.driving);
    const car = await page.evaluate(() => { const v = __nc.vehicleSystem.driving.vehicle; return { maxSpeed: v.maxSpeed, armor: v.armor, grip: v.grip }; });
    assert.deepEqual(car, { maxSpeed: 28, armor: 0.2, grip: 1 });
    passed('entering a car applies the bought upgrades (28 m/s, 20% armor)');
    await page.keyboard.press('e');   // brake is not needed: the car has not moved
    await page.waitForFunction(() => !__nc.vehicleSystem.driving);

    // ---- save, reload, debt payoff ending ----
    assert.equal(await page.evaluate(() => __nc.saveGame()), true);
    await reload();
    const saved = await page.evaluate(() => ({ debt: __nc.jobs.economy.debt, tiers: __nc.jobs.economy.tiers() }));
    assert.deepEqual(saved, { debt: 24500, tiers: { maxSpeed: 1, grip: 0, armor: 1 } });
    assert.match(await page.textContent('#debt-hud'), /\$24,500/);
    passed('upgrades and debt survive a reload (existing save)');

    const bank = await page.evaluate(async () => (await import('/js/interiors.js')).doors.find(d => d.file === 'Neon_Bank'));
    await page.evaluate(() => { __nc.jobs.economy.restore({ debt: 300 }); __nc.state.money = 1000; __nc.jobs.updateHud(); });
    await teleport(bank.x, bank.z);
    await page.waitForFunction(() => __nc.venues.near?.file === 'Neon_Bank');
    await page.keyboard.press('e');
    await page.waitForFunction(() => __nc.venues.current && !document.querySelector('#garage-menu').hidden);
    assert.equal(await page.locator('#garage-menu button').count(), 3, 'the bank offers only payments');
    await page.keyboard.press('3');   // pay all you can
    await page.waitForFunction(() => __nc.jobs.economy.cleared);
    assert.equal(await page.evaluate(() => __nc.state.money), 700);
    assert.match(await page.textContent('#debt-hud'), /DEBT PAID/);
    await page.keyboard.press('e');
    await page.waitForFunction(() => !__nc.venues.current);
    await page.waitForFunction(() => !document.querySelector('#heist-journal').hidden && document.querySelector('#heist-journal .job-congrats'));
    assert.match(await page.textContent('#heist-journal .job-congrats'), /DEBT CLEARED/);
    await page.keyboard.press('Enter');   // Keep playing
    await page.waitForFunction(() => document.querySelector('#heist-journal').hidden);
    assert.equal(await page.evaluate(() => __nc.jobs.economy.congratsPending), false);
    // the game keeps going: a job can still be started and the HUD stays on "paid"
    assert.equal(await page.evaluate(async () => { const { generateJob } = await import('/js/jobs.js'); return __nc.jobs.start(generateJob(9, { template: 'hold' })); }), true);
    passed('paying the last of the debt at the bank shows the congratulations screen on the street; play continues');
    assert.deepEqual(errors, []);
    console.log('PASS jobs and economy e2e');
  } finally {
    await browser.close();
  }
})().catch(e => { console.error('FAIL jobs e2e:', e); process.exit(1); });
