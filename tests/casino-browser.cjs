const { chromium } = require('playwright');
const assert = require('node:assert/strict');

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH,
    args: ['--no-sandbox', '--enable-unsafe-swiftshader'],
  });
  try {
    for (const touch of [false, true]) {
      const page = await browser.newPage({
        viewport: touch ? {width: 320, height: 640} : {width: 960, height: 540},
        hasTouch: touch,
      });
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      // Values queued here come out of Math.random first, so a test can choose the result.
      await page.addInitScript(() => {
        const random = Math.random;
        window.nextRandom = [];
        Math.random = () => window.nextRandom.length ? window.nextRandom.shift() : random();
      });
      const url = process.env.BASE_URL + '/?debug&nogl';
      const action = (id, key) => touch ? page.tap(id) : page.keyboard.press(key);
      const press = id => touch ? page.tap(id) : page.click(id);
      const status = () => page.locator('#casino-status').textContent();
      const money = () => page.evaluate(() => __nc.state.money);
      const saved = () => page.evaluate(() => { const data = JSON.parse(localStorage.getItem('neon-city-save-v1')); return {money: data.state.money, casino: data.casino}; });
      const busy = () => page.evaluate(() => document.querySelector('#casino').classList.contains('busy'));
      const settled = () => page.waitForFunction(() => __nc.venues.current.model.userData.stage.settled);
      // Press the main button with the given draws and read the state in the same task.
      const start = (...draws) => page.evaluate(draws => {
        window.nextRandom.push(...draws);
        document.querySelector('#casino-play').click();
        window.nextRandom.length = 0;
        return {money: __nc.state.money, cash: document.querySelector('#casino-cash').textContent, status: document.querySelector('#casino-status').textContent};
      }, draws);
      async function enterCasino() {
        await page.goto(url);
        await page.waitForFunction(() => window.__nc?.venues);
        await page.locator('#startBtn')[touch ? 'tap' : 'click']();
        await page.evaluate(() => document.querySelector('.ai-skip')?.click());
        await page.evaluate(() => { const spot = __nc.venues.markers.find(m => m.door.file === 'Neon_Casino').door; __nc.camera.position.set(spot.x, __nc.camera.position.y, spot.z); });
        await page.waitForFunction(() => __nc.venues.near?.file === 'Neon_Casino');
        await action('#door', 'e');
        await page.waitForFunction(() => __nc.venues.current?.door.file === 'Neon_Casino');
      }
      async function openCasino() {
        await enterCasino();
        await action('#service', 'r');
        await page.locator('#casino').waitFor();
      }
      async function sit(x, z, name, game) {
        await page.evaluate(([x, z]) => __nc.camera.position.set(x, 1.7, z), [x, z]);
        await page.waitForFunction(name => document.querySelector('#service').textContent.includes(name), name);
        assert(await page.evaluate(([x, z]) => !__nc.venues.blocked(x, z), [x, z]), name + ' is within reach');
        await action('#service', 'e');
        await page.locator('#casino').waitFor();
        assert.equal(await page.locator('#casino-game').inputValue(), game);
      }
      async function close() {
        await action('#casino-close', 'Escape');
        await page.locator('#casino').waitFor({state: 'hidden'});
      }
      const eyes = () => page.evaluate(() => { const {position, quaternion, fov} = __nc.camera; return [...position.toArray(), ...quaternion.toArray(), fov]; });

      await enterCasino();
      await page.evaluate(() => __nc.camera.rotation.set(.1, .4, 0, 'YXZ'));
      const before = await eyes();
      await action('#service', 'r');
      await page.locator('#casino').waitFor();
      assert(await page.evaluate(() => __nc.session.panel === 'casino' && !__nc.venues.blocked(0, 4)));
      assert(await page.evaluate(() => {
        const {renderer, venues} = __nc, view = venues.current.model.userData.stage.view;
        renderer.render(venues.current.room, view);
        return view !== __nc.camera && renderer.info.render.calls > 0 && renderer.info.render.calls <= 90;
      }), 'the seat has its own camera');
      const wall = await page.evaluate(() => {
        const mesh = __nc.venues.current.room.getObjectByName('casino-video-wall');
        return mesh.geometry.parameters.width / mesh.geometry.parameters.height;
      });
      assert(Math.abs(wall - 16 / 9) < .01);
      assert(!await page.evaluate(() => /poker/i.test(document.body.textContent)));

      // Slots: money and save settle at once, the reels follow and stop on the drawn symbols.
      assert.equal(await page.evaluate(() => document.activeElement.id), 'casino-play');
      const cash = await money();
      let shot = await start(.97, .97, .97);
      assert.equal(shot.money, cash - 5 + 5 * 24);
      assert.equal((await saved()).money, shot.money);
      assert.equal(shot.cash, '$' + (cash - 5).toLocaleString('en-US') + ' in-game cash', 'the payout is not given away early');
      assert.doesNotMatch(shot.status, /returned/);
      assert.equal(await page.locator('#casino-play').textContent(), 'Skip');
      if (touch) await page.tap('#casino-play'); else await page.keyboard.press('Enter');
      assert.match(await status(), /\$120 returned/);
      assert.equal(await page.locator('#casino-board').textContent(), 'Seven · Seven · Seven');
      assert.deepEqual(await page.evaluate(() => __nc.venues.current.model.userData.stage.games.slots.shown()), [3, 3, 3]);
      // Left to run, the reels finish on their own.
      await start(.1, .6, .9);
      await page.waitForFunction(() => !document.querySelector('#casino').classList.contains('busy'));
      assert.deepEqual(await page.evaluate(() => __nc.venues.current.model.userData.stage.games.slots.shown()), [0, 1, 2]);
      // Closing in the middle of a spin is safe and gives the view back exactly.
      shot = await start(.6, .6, .6);
      assert(await busy());
      await close();
      assert.equal(await money(), shot.money);
      assert.equal((await saved()).money, shot.money);
      assert(!await busy());
      assert.deepEqual(await eyes(), before);
      await page.waitForFunction(() => __nc.venues.current.model.userData.stage.view === null);
      assert.deepEqual(await eyes(), before);

      // Blackjack: a dealt hand survives a reload, face down card included.
      await sit(-2.7, .8, 'Blackjack', 'blackjack');
      await page.evaluate(() => { const values = Array(51).fill(.1); window.nextRandom.push(...values); document.querySelector('#casino-play').click(); window.nextRandom.length = 0; });
      await page.locator('#casino-stand').waitFor();
      const cards = await page.locator('#casino-board').textContent();
      assert.match(cards, /one face down/);
      const visible = () => page.evaluate(() => __nc.venues.current.model.userData.stage.games.blackjack.visible());
      const dealt = await visible();
      const hand = (await saved()).casino;
      await openCasino();
      assert.equal(await page.locator('#casino-game').inputValue(), 'blackjack');
      assert(await page.locator('#casino-game').isDisabled());
      assert.equal(await page.locator('#casino-board').textContent(), cards);
      assert.deepEqual(await visible(), dealt);
      assert.deepEqual((await saved()).casino, hand);
      await press('#casino-stand');
      assert.equal((await saved()).casino, null);
      if (await busy()) await press('#casino-play');
      assert.match(await status(), /returned/);
      assert.doesNotMatch(await page.locator('#casino-board').textContent(), /face down/);
      await close();

      // Roulette: chips go down by pointing at the felt or through the list.
      await sit(2.7, .8, 'Roulette', 'roulette');
      await settled();
      const point = spot => page.evaluate(async spot => {
        const {spotCentre} = await import('/js/casino-roulette.js'), {stage} = __nc.venues.current.model.userData;
        const {x, z} = spotCentre(spot), at = new __nc.THREE.Vector3(x, stage.games.roulette.height, z).project(stage.camera);
        return [(at.x + 1) / 2 * innerWidth, (1 - at.y) / 2 * innerHeight];
      }, spot);
      const tap = async spot => { await settled(); const [x, y] = await point(spot); if (touch) await page.touchscreen.tap(x, y); else await page.mouse.click(x, y); };
      for (const [spot, label] of [['17', '17 Black'], ['0', '0 Green'], ['red', 'Red'], ['column3', 'Column 3']]) {
        await tap(spot);
        assert((await status()).startsWith('$5 on ' + label), spot + ' takes a chip: ' + await status());
      }
      await press('#casino-undo');
      await press('#casino-chip-50');
      await page.selectOption('#casino-spot', 'dozen2');
      await press('#casino-place');
      assert.match(await page.locator('#casino-board').textContent(), /\$65 down/);
      await press('#casino-place');
      assert.match(await status(), /table limit/);
      const purse = await money();
      await page.evaluate(() => { __nc.state.money = 60; });
      const poor = await start(.5);
      assert.match(poor.status, /need more in-game cash/);
      assert.equal(poor.money, 60);
      assert(!await busy());
      await page.evaluate(purse => { __nc.state.money = purse; }, purse);
      // A failed save moves nothing and leaves the chips down.
      const failed = await page.evaluate(() => {
        const {setItem} = Storage.prototype;
        Storage.prototype.setItem = () => { throw new Error('full'); };
        document.querySelector('#casino-play').click();
        Storage.prototype.setItem = setItem;
        return document.querySelector('#casino-status').textContent;
      });
      assert.match(failed, /could not be saved/);
      assert(!await busy());
      assert.equal(await money(), purse);
      assert.match(await page.locator('#casino-board').textContent(), /\$65 down/);
      // The ball ends in the pocket that was drawn: 17 lies at index 17.5 / 37.
      const pocket = () => page.evaluate(() => __nc.venues.current.model.userData.stage.games.roulette.pocket());
      shot = await start(17.5 / 37);
      assert.equal(shot.money, purse - 65 + 5 * 36 + 50 * 3);
      assert.equal((await saved()).money, shot.money);
      assert.equal(await page.locator('#casino-history li').count(), 0, 'the number is not listed early');
      await page.waitForFunction(() => !document.querySelector('#casino').classList.contains('busy'));
      assert.equal(await status(), '17 Black · $330 returned');
      assert.equal(await pocket(), 17);
      assert.deepEqual(await page.locator('#casino-history li').allTextContents(), ['17']);
      // Rebet, then leave while the ball is rolling.
      await press('#casino-clear');
      assert.match(await page.locator('#casino-board').textContent(), /\$65 down/);
      const second = await start(29.5 / 37);
      assert(await busy());
      await close();
      assert.equal((await saved()).money, second.money);
      assert.equal(second.money, shot.money - 65);
      await sit(2.7, .8, 'Roulette', 'roulette');
      assert.equal(await status(), '29 Black · No payout');
      assert.equal(await pocket(), 29);
      assert.deepEqual(await page.locator('#casino-history li').allTextContents(), ['29', '17']);

      // Reduced motion: the result is there at once, for every pocket.
      await page.emulateMedia({reducedMotion: 'reduce'});
      for (let number = 0; number <= 36; number += 1) {
        await page.evaluate(() => { __nc.state.money = 500; document.querySelector('#casino-chip-5').click(); document.querySelector('#casino-place').click(); });
        const {status: text} = await start((number + .5) / 37);
        assert(text.startsWith(number + ' '), text);
        assert.equal(await pocket(), number);
      }
      await page.emulateMedia({reducedMotion: 'no-preference'});

      // Every control stays on screen and large enough to touch.
      for (const [width, height] of [[320, 640], [390, 844], [844, 390], [960, 540]]) {
        await page.setViewportSize({width, height});
        for (const game of ['slots', 'blackjack', 'roulette']) {
          await page.selectOption('#casino-game', game);
          const small = await page.evaluate(() => [...document.querySelectorAll('#casino button, #casino select')].filter(e => e.getClientRects().length).map(e => ({id: e.id, box: e.getBoundingClientRect()}))
            .filter(({box}) => box.width < 44 || box.height < 44 || box.left < 0 || box.top < 0 || box.right > innerWidth + .5 || box.bottom > innerHeight + .5).map(({id, box}) => id + ' ' + [box.left, box.top, box.width, box.height].map(Math.round)));
          assert.deepEqual(small, [], game + ' at ' + width + 'x' + height);
          const free = await page.evaluate(() => document.querySelector('#casino-scene').offsetHeight / innerHeight);
          assert(free > .5, game + ' keeps the table in view at ' + width + 'x' + height + ': ' + free);
          assert.equal(await page.evaluate(() => new Set([...document.querySelectorAll('#casino .casino-chip')].filter(e => e.getClientRects().length).map(e => e.offsetTop)).size <= 1), true, 'chips stay in one row at ' + width);
        }
      }
      // Under a notch: the controls and the message both clear the inset and each other.
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Emulation.setSafeAreaInsetsOverride', {insets: {top: 47, bottom: 34}});
      await page.setViewportSize({width: 390, height: 844});
      assert.deepEqual(await page.evaluate(() => {
        const note = document.querySelector('#narrative'), hidden = note.hidden;
        note.hidden = false;
        const header = [...document.querySelectorAll('#casino header :is(button, select)')].map(e => e.getBoundingClientRect());
        const result = [header.every(box => box.top >= 47), header.every(box => box.bottom <= note.getBoundingClientRect().top),
          [...document.querySelectorAll('#casino .casino-bar :is(button, select)')].filter(e => e.getClientRects().length).every(e => e.getBoundingClientRect().bottom <= innerHeight - 34)];
        note.hidden = hidden;
        return result;
      }), [true, true, true]);
      await cdp.send('Emulation.setSafeAreaInsetsOverride', {insets: {}});
      await cdp.detach();
      await page.setViewportSize(touch ? {width: 320, height: 640} : {width: 960, height: 540});
      if (touch) {
        const fingers = await page.context().newCDPSession(page);
        await fingers.send('Input.synthesizePinchGesture', {x: 160, y: 300, scaleFactor: 3, gestureSourceType: 'touch'});
        assert.equal(await page.evaluate(() => visualViewport.scale), 1, 'a pinch does not zoom the page');
        await fingers.detach();
        assert.equal(await page.evaluate(() => [...document.querySelectorAll('.joystick, #walking button, #actions button')].filter(e => e.getClientRects().length)
          .filter(e => { const box = e.getBoundingClientRect(); return e.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)); }).length), 0, 'nothing under the casino is live');
      }
      await close();

      // A save from before roulette, with a paid hand still open at the old table.
      const wallet = await page.evaluate(() => {
        const deck = Array.from({length: 52}, (_, i) => i), data = JSON.parse(localStorage.getItem('neon-city-save-v1'));
        data.casino = {game: 'poker', bet: 25, cards: deck.slice(0, 5), deck: deck.slice(5), dealer: []};
        data.state.money = 200;
        // The page saves on its way out, so put the old file back as the next one starts.
        sessionStorage.setItem('old-save', JSON.stringify(data));
        return data.state.money;
      });
      await page.addInitScript(() => {
        const old = sessionStorage.getItem('old-save');
        if (old) { localStorage.setItem('neon-city-save-v1', old); sessionStorage.removeItem('old-save'); }
      });
      await openCasino();
      assert.equal(await money(), wallet + 25);
      assert.match(await status(), /\$25 is back in your cash/);
      await close();
      await action('#service', 'r');
      await page.locator('#casino').waitFor();
      assert.doesNotMatch(await status(), /is back/);
      const last = await start(.1, .6, .9);
      assert.equal(last.money, wallet + 20);
      assert.deepEqual(await saved(), {money: wallet + 20, casino: null});
      await openCasino();
      assert.equal(await money(), wallet + 20, 'the wager is refunded once');
      await close();

      await page.evaluate(() => __nc.camera.position.copy(__nc.venues.current.spawn));
      await page.waitForFunction(() => !document.querySelector('#door').hidden);
      await action('#door', 'e');
      await page.waitForFunction(() => !__nc.venues.current);
      assert.deepEqual(errors, []);
      await page.close();
      console.log((touch ? 'Touch' : 'Desktop') + ' casino flow passed');
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
