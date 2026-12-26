// Three real games in one room: codes, sight of each other, one police force, friendly fire, revival,
// riding along, a whole contract, a lost connection, a host who leaves, and quick match.
// Needs a server with rooms (tools/run-e2e.mjs has them). CREW_DELAY=200 adds a slow connection, CREW_LOG=1 prints closed sockets.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const BASE = (process.env.BASE_URL || 'http://127.0.0.1:8123').replace(/\/$/, '');
const executablePath = process.env.CHROME_PATH || process.env.CHROME_BIN || undefined;
const SHOTS = process.env.SHOTS || '';
const LIVE = process.env.CREW_URL ? '&crew=' + process.env.CREW_URL : ''; // another room server than the one beside the game
const DELAY = Number(process.env.CREW_DELAY) || 0;
const done = text => console.log('PASS ' + text);

(async () => {
  const browser = await chromium.launch({ executablePath, headless: true, args: ['--no-sandbox', '--enable-unsafe-swiftshader'] });
  const errors = [];
  async function player(name, options = {}) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, bypassCSP: !!LIVE, ...options });
    // Each way late by DELAY and a half more at random, in order.
    if (DELAY) await context.addInitScript(ms => {
      const Real = WebSocket;
      // One line for each way: timers of their own could swap two messages, which a real connection never does.
      const line = () => {
        const waiting = []; let last = 0;
        const next = () => { const { at, fn } = waiting[0]; setTimeout(() => { waiting.shift(); fn(); if (waiting.length) next(); }, Math.max(0, at - performance.now())); };
        return fn => { last = Math.max(last, performance.now() + ms * (1 + Math.random() / 2)); if (waiting.push({ at: last, fn }) === 1) next(); };
      };
      window.WebSocket = class extends Real {
        #out = line();
        #in = line();
        send(data) { this.#out(() => { if (this.readyState === 1) super.send(data); }); }
        set onmessage(fn) { super.onmessage = e => this.#in(() => fn(e)); }
      };
    }, DELAY);
    if (process.env.CREW_LOG) await context.addInitScript(() => { const Real = WebSocket; window.WebSocket = class extends Real { constructor(url) { super(url); this.addEventListener('close', e => console.log('CLOSED', e.code, e.reason, performance.now())); } }; });
    const page = await context.newPage();
    if (process.env.CREW_LOG) page.on('console', m => /CLOSED/.test(m.text()) && console.log(name, m.text()));
    page.setDefaultTimeout(60000);
    page.on('pageerror', e => errors.push(name + ': ' + e.stack));
    page.on('console', m => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) errors.push(name + ': ' + m.text()); });
    return page;
  }
  const ready = page => page.waitForFunction(() => window.__nc?.session && !document.querySelector('#startBtn').disabled, null, { timeout: 180000 });
  async function play(page) {
    await ready(page);
    await page.waitForFunction(() => __nc.crewNet?.state === 'on');
    await page.click('#startBtn');
    await page.waitForFunction(() => document.querySelector('#start').hidden);
    // A quiet street: the tests are about the crew.
    await page.evaluate(() => {
      for (const car of __nc.traffic.sim.cars) Object.assign(car, { x: 170, z: 170 });
      __nc.traffic.update = () => {};
    });
  }
  const put = (page, x, z, yaw = 0) => page.evaluate(([x, z, yaw]) => { __nc.camera.position.x = x; __nc.camera.position.z = z; __nc.camera.rotation.set(0, yaw, 0, 'YXZ'); }, [x, z, yaw]);
  const me = page => page.evaluate(() => __nc.crewNet.me);
  const shot = (page, name) => SHOTS && page.screenshot({ path: `${SHOTS}/${name}.png` });
  const until = async (page, fn, arg, what, timeout = 30000) => {
    try { await page.waitForFunction(fn, arg, { timeout }); } catch (e) {
      const state = await page.evaluate(() => ({ me: __nc.crewNet?.me, host: __nc.crewNet?.host, state: __nc.crewNet?.state, job: __nc.crewNet?.job, roster: __nc.crewNet?.roster, heat: __nc.wanted.heat, hp: __nc.state.health, at: [__nc.player.x, __nc.player.z], panel: __nc.session.panel, blocked: __nc.session.blocked, note: document.querySelector('#narrative')?.textContent })).catch(() => 0);
      throw new Error(`${what}: ${e.message.split('\n')[0]}\n${JSON.stringify(state)}\n${errors.join('\n')}`);
    }
  };
  async function quick(a) {
    // ---- quick match, one of them on a phone ----
    const phone = await player('phone', { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
    await Promise.all([a, phone].map(async p => { await p.goto(BASE + '/?debug&nogl' + LIVE); await ready(p); }));
    await phone.locator('#crew-quick').scrollIntoViewIfNeeded(); await shot(phone, 'phone-start');
    await a.click('#crew-quick'); await until(a, () => /first one here/.test(document.querySelector('#crew-note').textContent), null, 'waiting');
    await phone.tap('#crew-quick');
    await Promise.all([a, phone].map(p => p.waitForURL(/room=/)));
    assert.equal(new URL(a.url()).searchParams.get('room'), new URL(phone.url()).searchParams.get('room'));
    await play(a); await play(phone);
    await until(phone, () => __nc.crewNet.roster.length === 2 && __nc.crewNet.peers[0]?.track.last, null, 'matched');
    await phone.waitForTimeout(800); await shot(phone, 'phone-play');
    const overlaps = await phone.evaluate(() => {
      const box = document.querySelector('#crew-hud').getBoundingClientRect();
      return [...document.querySelectorAll('button')].filter(n => n.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) && n.getClientRects().length).filter(n => { const r = n.getBoundingClientRect(); return r.width && r.left < box.right && r.right > box.left && r.top < box.bottom && r.bottom > box.top; }).map(n => n.id || n.textContent);
    });
    assert.deepEqual(overlaps, [], 'the crew list covers no button');
    done('quick match brings a computer and a phone together');
  }
  try {
    // ---- a private room: one makes it, one types the code, one opens the link ----
    const [a, b, c] = await Promise.all(['a', 'b', 'c'].map(n => player(n)));
    await Promise.all([a, b].map(async p => { await p.goto(BASE + '/?debug&nogl' + LIVE); await ready(p); }));
    await shot(a, 'start');
    await a.fill('#crew-name', 'Ada'); await a.click('#crew-private');
    await a.waitForURL(/room=/);
    const code = new URL(a.url()).searchParams.get('room');
    assert.match(code, /^[A-Z2-9]{6}$/);
    assert.match(a.url(), /debug/, 'other options stay in the address');
    await play(a);
    await b.fill('#crew-name', 'Bo'); await b.fill('#crew-code', code.toLowerCase()); await b.click('#crew-join button');
    await b.waitForURL(/room=/);
    await play(b);
    await c.goto(`${BASE}/?debug&nogl${LIVE}&room=${code}`); await play(c);
    const crew = [a, b, c];
    for (const p of crew) await until(p, () => __nc.crewNet.roster.length === 3 && __nc.crewNet.peers.every(q => q.track.last), null, 'three in the room');
    assert.deepEqual(await Promise.all(crew.map(me)), [1, 2, 3]);
    const d = await player('d');
    await d.goto(`${BASE}/?debug&nogl${LIVE}&room=${code}`); await ready(d);
    await until(d, () => /full/.test(document.querySelector('#crew-note').textContent), null, 'a fourth is refused');
    await d.goto(`${BASE}/?debug&nogl${LIVE}&room=ZZZZZZ`); await ready(d);
    await until(d, () => /No room/.test(document.querySelector('#crew-note').textContent), null, 'a wrong code is refused');
    done('private room by code and by link; a fourth and a wrong code are refused');

    // ---- they see each other ----
    await put(a, 10, 28); await put(b, 14, 28); await put(c, 12, 31);
    for (const [p, others] of [[a, [2, 3]], [b, [1, 3]], [c, [1, 2]]]) {
      await until(p, ids => ids.every(id => { const v = __nc.crewViews.people.get(id); return v?.holder.visible && v.holder.children[0].children.length && Math.hypot(v.x - 12, v.z - 29) < 5; }), others, 'the others are in view');
    }
    await put(a, 12, 23, Math.PI); await a.waitForTimeout(600); await shot(a, 'crew');
    // A menu does not stop anybody's city.
    await b.evaluate(() => __nc.session.openPhone());
    const heard = await a.evaluate(() => __nc.crewNet.peers.find(p => p.id === 2).track.last.at);
    await until(a, at => __nc.crewNet.peers.find(p => p.id === 2).track.last.at > at + 500, heard, 'a phone does not pause the crew');
    await b.click('#phone-crew'); await b.waitForSelector('#phone-crew-app .crew-players'); await b.waitForTimeout(700); await shot(b, 'phone');
    await b.click('#phone-crew-app .crew-row button:has-text("Help!")');
    await until(a, () => /Bo: Help!/.test(document.body.textContent), null, 'a signal arrives');
    await b.evaluate(() => __nc.session.close());
    await until(b, () => !__nc.session.panel, null, 'the phone is away');
    done('the crew sees each other, and a phone stops nobody');

    // ---- one police force ----
    for (const p of crew) await p.evaluate(() => __nc.combat.equip(true)); // armed: they shoot instead of arresting
    await b.evaluate(() => __nc.wanted.addHeat(65, 'test'));
    for (const p of crew) await until(p, () => __nc.wanted.stars === 3, null, 'one wanted level');
    for (const p of crew) await until(p, () => __nc.crewPolice().cruisers.length + __nc.crewPolice().officers.list.length > 0, null, 'police for everybody');
    assert.equal(await a.evaluate(() => __nc.crewPolice() === __nc.realPolice), true, 'the host runs them');
    assert.equal(await b.evaluate(() => __nc.crewPolice() === __nc.realPolice), false);
    await a.waitForTimeout(1500 + DELAY * 4);
    const units = p => p.evaluate(() => [...__nc.crewPolice().cruisers.map(c => [String(c.id).replace(/^c/, ''), c.x, c.z]), ...__nc.crewPolice().officers.list.map(o => ['o' + (o.key ?? o.id), o.x, o.z])]);
    let lists;
    await assert.doesNotReject(async () => {
      for (let i = 0; ; i++) {
        lists = await Promise.all(crew.map(units));
        const same = lists.slice(1).every(l => l.length === lists[0].length && lists[0].every(u => l.some(q => q[0] === u[0] && Math.hypot(q[1] - u[1], q[2] - u[2]) < 12)));
        if (same) return;
        if (i > 40) throw new Error('not the same police: ' + JSON.stringify(lists));
        await a.waitForTimeout(200);
      }
    });
    await until(a, () => __nc.state.health < 100 || __nc.crewNet.peers.some(p => p.track.last.hp < 100 || p.down), null, 'the police shoot at the crew', 45000);
    await shot(b, 'police');
    // Five stars: the helicopters are shared too.
    await c.evaluate(() => __nc.wanted.addHeat(40, 'test'));
    for (const p of [b, c]) await until(p, () => __nc.crewPolice().helicopters?.length >= 1, null, 'helicopters for everybody', 45000);
    await a.evaluate(() => { __nc.wanted.reset('reset'); __nc.realPolice.clear(); __nc.policeAir.clear(); });
    for (const p of crew) await until(p, () => __nc.wanted.stars === 0 && !__nc.crewPolice().cruisers.length, null, 'all calm again');
    done('one police force: the same level, cars, officers and helicopters in every game');

    // ---- friendly fire, down and up ----
    for (const p of crew) await p.evaluate(() => { if (!__nc.crewNet.down) __nc.state.health = 100; });
    for (const p of crew) await until(p, () => !__nc.crewNet.down, null, 'everybody stands', 40000);
    await put(a, 40, 28); await put(b, 10, 32, 0); await put(c, 10, 26);
    await until(b, () => { const v = __nc.crewViews.people.get(3); return Math.hypot(v.x - 10, v.z - 26) < 0.6; }, null, 'c stands before b');
    await b.evaluate(() => { __nc.combat.equip(true); __nc.camera.rotation.set(0, 0, 0, 'YXZ'); });
    const before = await c.evaluate(() => __nc.state.health);
    await b.evaluate(() => __nc.fireWeapon());
    await until(c, h => __nc.state.health < h, before, 'friendly fire hurts');
    await b.evaluate(() => { window.__f = setInterval(() => __nc.fireWeapon(), 250); });
    await until(c, () => __nc.crewNet.down, null, 'and brings down');
    await b.evaluate(() => clearInterval(window.__f));
    assert.equal(await c.isVisible('#crew-down'), true);
    await shot(c, 'down');
    await put(b, 10, 27.5);
    await until(c, () => !__nc.crewNet.down, null, 'a friend gets c back up', 15000);
    assert.ok(await c.evaluate(() => Math.hypot(__nc.player.x - 10, __nc.player.z - 26) < 3), 'revived on the spot, not at the clinic');
    assert.equal(await c.evaluate(() => __nc.state.health), 50);
    done('friendly fire at any time; a friend revives');

    // ---- a car: seen moving, ridden in, left where it stops ----
    const car = await a.evaluate(() => {
      const v = __nc.playerVehicles.list[0]; __nc.wanted.reset('reset');
      __nc.combat.equip(false);
      __nc.camera.position.x = v.x + 2.6; __nc.camera.position.z = v.z; __nc.player.x = v.x + 2.6; __nc.player.z = v.z;
      return { id: v.id, x: v.x, z: v.z };
    });
    await a.waitForTimeout(300); await a.evaluate(() => __nc.interact());
    await until(a, () => __nc.vehicleSystem.driving, null, 'a drives');
    await until(b, () => __nc.crewViews.people.get(1)?.car, null, 'b sees the car');
    await put(b, car.x - 2.6, car.z);
    await until(b, () => __nc.crewNet.offer(__nc.camera.position), null, 'b may get in');
    await b.evaluate(() => __nc.interact());
    await until(b, () => __nc.crewNet.riding, null, 'b rides');
    await a.evaluate(() => { const v = __nc.vehicleSystem.driving.vehicle; v.x = 60; v.z = 28; v.heading = Math.PI / 2; v.speed = 0; });
    await until(b, () => Math.hypot(__nc.player.x - 60, __nc.player.z - 28) < 1.5, null, 'b goes where the car goes');
    await shot(b, 'ride');
    await b.evaluate(() => __nc.interact());
    await until(b, () => !__nc.crewNet.riding, null, 'b gets out');
    await a.evaluate(() => __nc.exitVehicle());
    await until(b, id => { const v = __nc.playerVehicles.list.find(q => q.id === id); return !v.net && Math.hypot(v.x - 60, v.z - 28) < 1; }, car.id, 'the car stays where it was left');
    done('a crew car is seen, ridden in and stays where it was left');

    // ---- a contract for three ----
    await a.evaluate(() => __nc.crewNet.start('eastside-dawn'));
    for (const p of crew) await until(p, () => __nc.heists.activeId === 'eastside-dawn' && __nc.crewNet.job?.pot === 3200, null, 'one contract for all');
    const tasks = await Promise.all(crew.map(p => p.evaluate(() => __nc.crewNet.job.assign[__nc.crewNet.me])));
    assert.equal(new Set(tasks).size, 2, 'two tasks at the same time');
    async function task(p, stage) {
      const s = await p.evaluate(async n => (await import('/js/heists.js')).heistById('eastside-dawn').stages[n], stage);
      if (s.room) {
        const door = await p.evaluate(async file => { const d = (await import('/js/interiors.js')).doors.find(d => d.file === file); return { x: d.x, z: d.z }; }, s.room);
        await p.evaluate(d => { const c = __nc.camera.position; c.x = d.x; c.z = d.z; }, door);
        await until(p, f => __nc.venues.near?.file === f, s.room, 'at the door');
        await p.evaluate(() => __nc.interact());
        await until(p, f => __nc.venues.current?.door.file === f && __nc.venues.canExit, s.room, 'inside');
      } else await put(p, s.x, s.z);
      await p.waitForTimeout(400 + DELAY * 3);
      if (s.room) {
        await p.evaluate(() => { const v = __nc.venues, { stand } = v.current.job.plan; v.camera.position.x = stand.x; v.camera.position.z = stand.z; });
        await until(p, () => /ready/.test(document.querySelector('#venue-status').textContent), null, 'at the spot in the room');
      }
      for (let i = 0; i < 8 && !(await p.evaluate(() => __nc.heists.isBusy())); i++) {
        await p.evaluate(room => (room ? document.querySelector('#service').click() : __nc.interact()), !!s.room); await p.waitForTimeout(300);
      }
      await until(p, () => __nc.heists.isBusy(), null, 'task ' + stage + ' begins');
      await p.evaluate(() => __nc.heists.solve());
      await until(a, n => __nc.crewNet.job?.done.includes(n), stage, 'task ' + stage + ' counts for everybody');
    }
    const first = tasks.indexOf(1), second = tasks.indexOf(2);
    await task(crew[first], 1);
    await task(crew[second], 2);
    if (await crew[second].evaluate(() => !!__nc.venues.current)) { await crew[second].evaluate(() => { const v = __nc.venues; v.camera.position.copy(v.current.spawn); }); await crew[second].waitForFunction(() => __nc.venues.canExit); await crew[second].evaluate(() => __nc.interact()); await until(crew[second], () => !__nc.venues.current, null, 'outside again'); }
    await task(c, 3);
    for (const p of crew) await until(p, () => __nc.wanted.stars > 0, null, 'the alarm is for everybody');
    done('tasks at the same time, each counted for the crew');

    // ---- the network goes away in the middle ----
    const seat = await me(c);
    await c.context().setOffline(true); await c.evaluate(() => __nc.crewNet.link.drop());
    await until(a, () => __nc.crewNet.roster.some(p => p.id === 3 && !p.on), null, 'the others are told');
    await c.context().setOffline(false);
    await until(c, () => __nc.crewNet.state === 'on' && __nc.crewNet.job?.stage === 4, null, 'c is back in the contract');
    assert.equal(await me(c), seat);
    await c.reload(); await play(c);
    assert.equal(await me(c), seat, 'a reload keeps the seat');
    await until(c, () => __nc.heists.activeId === 'eastside-dawn', null, 'and the contract');
    done('a lost connection and a reload keep seat and contract');

    // ---- the host leaves: the police and the contract go on ----
    await a.click('body').catch(() => {});
    await a.evaluate(() => __nc.crewNet.leave());
    await until(b, () => __nc.crewNet.isHost && __nc.crewPolice() === __nc.realPolice, null, 'b is the host now');
    await until(c, () => __nc.crewNet.host === 2, null, 'c knows');
    assert.ok(await b.evaluate(() => __nc.wanted.stars > 0), 'still wanted');
    await b.evaluate(() => { __nc.wanted.reset('reset'); __nc.realPolice.clear(); __nc.policeAir.clear(); });
    for (const p of [b, c]) await until(p, () => __nc.wanted.stars === 0, null, 'the police gave up');
    done('the next player takes over as host');

    // ---- the getaway needs a car and the crew; the pay goes to those at the fixer ----
    await b.evaluate(() => { const v = __nc.playerVehicles.list.find(q => !q.net); __nc.state.health = 100; __nc.player.x = __nc.camera.position.x = v.x + 2.6; __nc.player.z = __nc.camera.position.z = v.z; });
    await b.waitForTimeout(300); await b.evaluate(() => __nc.interact());
    await until(b, () => __nc.vehicleSystem.driving, null, 'b drives');
    await b.evaluate(() => { const v = __nc.vehicleSystem.driving.vehicle; v.x = 84; v.z = 66; v.speed = 0; });
    await b.waitForTimeout(1500);
    assert.equal(await b.evaluate(() => __nc.crewNet.job.stage), 4, 'they wait for c');
    await put(c, 84, 63);
    for (const p of [b, c]) await until(p, () => __nc.crewNet.job?.stage === 5, null, 'away together');
    const money = await Promise.all([b, c].map(p => p.evaluate(() => __nc.state.money)));
    await b.evaluate(() => { const v = __nc.vehicleSystem.driving.vehicle; v.x = -35; v.z = 62; v.speed = 0; });
    await put(c, -35, 59);
    for (const p of [b, c]) await until(p, () => !__nc.crewNet.job, null, 'paid');
    assert.deepEqual(await Promise.all([b, c].map(p => p.evaluate(() => __nc.state.money))), money.map(m => m + 1600));
    assert.equal(await c.evaluate(() => __nc.crewBank.read().money), 1600);
    assert.equal(await c.evaluate(() => Object.keys(localStorage).some(k => /save/i.test(k) && /eastside-dawn/.test(localStorage[k]) && /"status":"active"/.test(localStorage[k]))), false, 'the own save is untouched');
    done('the whole contract is paid out');

    // ---- the pay arrives in the player's own game, once ----
    await c.goto(BASE + '/?debug&nogl' + LIVE); await ready(c); const old = await c.evaluate(() => __nc.state.money);
    await c.click('#startBtn'); await until(c, () => __nc.crewBank.read().money === 0, null, 'the pay is collected');
    assert.equal(await c.evaluate(() => __nc.state.money), old + 1600);
    assert.equal(await c.evaluate(() => __nc.crewNet), null, 'solo play has no crew');
    done('crew pay reaches the own game once');

    await quick(a);
    assert.deepEqual(errors.filter(e => !/WebSocket|ERR_INTERNET|net::/.test(e)), []);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exit(1); });
