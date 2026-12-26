// Every contract action by keys, mouse, touch and controller, with real input events; two misses and
// still through; put down by walking, Stop, pause and the phone; a reload in the middle of each; and
// the Heights clock. The player is moved to the task: walking there is other suites' job.
// Usage: BASE_URL=http://127.0.0.1:8123/ node tests/heist-actions-browser.cjs
//   (CHROME_PATH=..., ONLY=keys|mouse|touch|pad|rules, SHOT_DIR=... for screenshots with drawing on)
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

const base = (process.env.BASE_URL || 'http://localhost:8241/').replace(/\/?$/, '/');
const ACTIONS = [
  ['after-hours-ledger', 1, 'photo'], ['after-hours-ledger', 2, 'gap'], ['harbor-ghost', 2, 'pick'],
  ['dead-drop-frequency', 1, 'tune'], ['eastside-dawn', 2, 'tune'], ['eastside-dawn', 3, 'gap'],
];
const NAMES = ['a', 'b', 'x', 'y', 'lb', 'rb', 'lt', 'rt', 'view', 'start', 'l3', 'r3', 'up', 'down', 'left', 'right'];
const fakePad = names => {
  window.__pad = { down: [], axes: [0, 0, 0, 0] };
  navigator.getGamepads = () => [{ index: 0, connected: true, mapping: 'standard', axes: window.__pad.axes,
    buttons: names.map(n => ({ pressed: window.__pad.down.includes(n), value: window.__pad.down.includes(n) ? 1 : 0 })) }];
};

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || process.env.CHROME_BIN || undefined,
    args: ['--no-sandbox', '--enable-unsafe-swiftshader'] });
  const errors = [];

  async function open(mode, { size, draw = false } = {}) {
    const touch = mode === 'touch';
    const context = await browser.newContext({ serviceWorkers: 'block', viewport: size || (touch ? { width: 390, height: 844 } : { width: 1280, height: 720 }),
      hasTouch: touch, isMobile: touch });
    if (mode === 'pad') await context.addInitScript(fakePad, NAMES);
    const page = await context.newPage();
    page.setDefaultTimeout(30000);
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(base + (draw ? '?debug&quality=low' : '?debug&nogl'));
    await page.click('#startBtn', { timeout: 90000 });
    await page.waitForFunction(() => window.__nc?.heists && !__nc.session.blocked);
    // Quiet police: this suite is about the tasks.
    await page.evaluate(() => { __nc.police.update = () => ({ seen: false, pit: [], busted: false }); });
    await page.evaluate(() => document.querySelector('.ai-skip')?.click());
    if (mode === 'pad') {
      await page.evaluate(() => { window.__pad.down = ['lt']; });
      await page.waitForFunction(() => document.body.classList.contains('pad'));
      await page.evaluate(() => { window.__pad.down = []; });
    }
    return page;
  }

  // The contract as a save would leave it at this step, and the player at the task.
  async function goTo(page, id, stage) {
    await page.evaluate(() => { if (__nc.venues.current) __nc.venues.exit(); });
    await page.evaluate(([id, stage]) => {
      __nc.wanted.reset('reset');
      __nc.heists.restore({ activeId: id, progress: { [id]: { status: 'active', stage, attempt: 1 } } });
    }, [id, stage]);
    const s = await page.evaluate(() => { const s = __nc.heists.stage(); return { x: s.x, z: s.z, room: s.room || null }; });
    if (s.room) {
      const door = await page.evaluate(async file => (await import('/js/interiors.js')).doors.find(d => d.file === file), s.room);
      await page.evaluate(([x, z]) => __nc.camera.position.set(x, 2.1, z), [door.x, door.z]);
      await page.waitForFunction(f => __nc.venues.near?.file === f, s.room);
      await page.evaluate(() => document.querySelector('#door').click());
      await page.waitForFunction(f => __nc.venues.current?.door.file === f && __nc.venues.canExit, s.room);
      await page.evaluate(() => { const v = __nc.venues, { stand } = v.current.job.plan; v.camera.position.x = stand.x; v.camera.position.z = stand.z; });
      await page.waitForFunction(() => document.querySelector('#venue-status').textContent.includes('ready'));
    } else {
      await page.evaluate(([x, z]) => __nc.camera.position.set(x, 2.1, z), [s.x, s.z]);
      await page.waitForFunction(([x, z]) => Math.hypot(x - __nc.player.x, z - __nc.player.z) < 1, [s.x, s.z]);
    }
    return !!s.room;
  }
  const card = page => page.locator('#task');
  const pad = (page, down) => page.evaluate(d => { window.__pad.down = d; }, down);
  const frames = page => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
  async function start(page, mode, room) {
    // A mouse player starts with the key the prompt names and then plays with the mouse.
    if (mode === 'keys' || mode === 'mouse') await page.keyboard.press(room ? 'r' : 'e');
    else if (mode === 'pad') { await pad(page, ['a']); await frames(page); await pad(page, []); await frames(page); }
    else await page.tap(room ? '#service' : '#interact');
    await card(page).waitFor();
    assert.equal(await page.locator('#task-how').isVisible(), true);
  }

  // What a good player would do now, asked of the rules; null when the action is over.
  const want = page => page.evaluate(async () => {
    const a = __nc.heists.busy?.action;
    if (!a) return null;
    const { goodInput } = await import('/js/heist-actions.js');
    return { type: a.type, value: a.type === 'photo' ? a.at : a.value, ...goodInput(a) };
  });

  // Plays the card that is up with real input until it closes.
  async function play(page, mode) {
    const cdp = mode === 'touch' ? await page.context().newCDPSession(page) : null;
    const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
    let held = null;
    const hold = async dir => {
      if (dir === held) return;
      if (mode === 'keys') {
        if (held) await page.keyboard.up(held > 0 ? 'ArrowRight' : 'ArrowLeft');
        if (dir) await page.keyboard.down(dir > 0 ? 'ArrowRight' : 'ArrowLeft');
      } else if (mode === 'pad') await pad(page, dir ? [dir > 0 ? 'right' : 'left'] : []);
      held = dir;
    };
    for (let i = 0; i < 600; i++) {
      const w = await want(page);
      if (!w) break;
      const dir = Math.abs(w.x || 0) > .35 ? Math.sign(w.x) : 0;
      if (mode === 'keys' || mode === 'pad') {
        if (w.type === 'photo' || w.type === 'tune') await hold(dir);
        if (w.type === 'pick' && Number.isInteger(w.press)) {
          if (mode === 'keys') await page.keyboard.press(String(w.press + 1));
          else {
            const selected = await page.evaluate(() => __nc.heists.busy.action.selected);
            await pad(page, [selected === w.press ? 'a' : 'right']); await frames(page); await pad(page, []); await frames(page);
          }
        } else if (w.press === true) {
          await hold(0);
          if (mode === 'keys') await page.keyboard.press('e');
          else { await pad(page, ['a']); await frames(page); await pad(page, []); await frames(page); }
        }
      } else if ((w.type === 'photo' || w.type === 'tune') && dir) {
        const box = await page.evaluate(() => { const r = document.querySelector('#task-view').getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; });
        if (!box.width) break; // the card closed since we asked
        const from = { x: box.x + box.width / 2, y: box.y + box.height / 2 }, width = box.width;
        // Half the way at a time, as a finger does: the picture drifts while it moves.
        const move = w.type === 'photo' ? -w.value / 2.2 * width : Math.max(-.25, Math.min(.25, w.x / 14)) * width;
        const dx = Math.max(-width / 3, Math.min(width / 3, move * .7));
        const locked = await page.evaluate(() => !!document.pointerLockElement);
        if (mode === 'touch') { await touch('touchStart', from.x, from.y); await touch('touchMove', from.x + dx, from.y); await touch('touchEnd'); }
        else if (locked) await page.evaluate(dx => dispatchEvent(new MouseEvent('mousemove', { movementX: dx, bubbles: true })), w.type === 'photo' ? -w.value * 180 : w.x * 30);
        else { await page.mouse.move(from.x, from.y); await page.mouse.down(); await page.mouse.move(from.x + dx, from.y, { steps: 3 }); await page.mouse.up(); }
      } else if (w.press === true || Number.isInteger(w.press)) {
        const sel = Number.isInteger(w.press) ? `#task-boxes [data-box="${w.press}"]` : '#task-act';
        if (mode === 'touch') await page.tap(sel);
        else if (!await page.evaluate(() => !!document.pointerLockElement)) await page.click(sel);
        else {
          // A captured mouse: move to choose, click to press, wherever the pointer is.
          if (Number.isInteger(w.press) && w.press !== await page.evaluate(() => __nc.heists.busy.action.selected)) {
            await page.evaluate(() => dispatchEvent(new MouseEvent('mousemove', { movementX: 90, bubbles: true })));
          } else { await page.mouse.down(); await page.mouse.up(); }
        }
      }
      await page.waitForTimeout(40);
    }
    await hold(0);
    await card(page).waitFor({ state: 'hidden' });
  }

  const stageIs = (page, id, stage) => page.waitForFunction(([id, n]) => __nc.heists.get(id).stage === n && !__nc.heists.busy, [id, stage]);
  const only = process.env.ONLY;
  const shot = (page, name) => (process.env.SHOT_DIR ? page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png` }) : null);

  try {
    for (const mode of ['keys', 'mouse', 'touch', 'pad']) {
      if (only && only !== mode) continue;
      const page = await open(mode);
      for (const [id, stage, type] of ACTIONS) {
        const room = await goTo(page, id, stage);
        await start(page, mode, room);
        assert.equal(await card(page).getAttribute('data-type'), type);
        const before = Date.now();
        await play(page, mode);
        await stageIs(page, id, stage + 1);
        const captured = mode === 'mouse' && await page.evaluate(() => !!document.pointerLockElement);
        console.log('PASS', mode, id, type, ((Date.now() - before) / 1000).toFixed(1) + 's' + (captured ? ' (captured mouse)' : ''));
      }
      if (mode === 'touch') {
        await start(page, mode, await goTo(page, 'after-hours-ledger', 2));
        await page.tap('#task-stop');
        await card(page).waitFor({ state: 'hidden' });
        assert.equal(await page.evaluate(() => __nc.heists.busy), null, 'Stop puts it down');
        // The card closes under the finger: the button behind it must not get that click, only the next one.
        await start(page, mode, await goTo(page, 'eastside-dawn', 2));
        const at = await page.evaluate(() => {
          const r = document.querySelector('#task-view').getBoundingClientRect();
          const behind = document.createElement('button');
          behind.style.cssText = `position:fixed;z-index:9999;visibility:hidden;left:${r.x}px;top:${r.y}px;width:${r.width}px;height:${r.height}px`;
          behind.onclick = () => { window.__behind = (window.__behind || 0) + 1; };
          behind.id = 'behind';
          document.querySelector('#venue-photo').parentElement.append(behind); // js/touch.js listens here
          return { x: r.x + r.width / 2, y: r.y + r.height / 2, id: 1 };
        });
        const cdp = await page.context().newCDPSession(page);
        const finger = down => cdp.send('Input.dispatchTouchEvent', { type: down ? 'touchStart' : 'touchEnd', touchPoints: down ? [at] : [] });
        await finger(true);
        await page.evaluate(() => document.querySelector('#task-stop').click());
        await card(page).waitFor({ state: 'hidden' });
        await page.evaluate(() => { document.querySelector('#behind').style.visibility = 'visible'; });
        await frames(page);
        await finger(false);
        await finger(true); // and one more, too late for the card
        await finger(false);
        await page.waitForTimeout(600);
        assert.equal(await page.evaluate(() => window.__behind || 0), 0, 'the clicks stay with the card');
        await page.tap('#behind');
        await page.waitForFunction(() => window.__behind === 1);
        await page.evaluate(() => document.querySelector('#behind').remove());
        // Use stays live at once: the next step starts there.
        await page.tap('#service'); await card(page).waitFor();
        await page.evaluate(() => document.querySelector('#task-stop').click());
        await card(page).waitFor({ state: 'hidden' });
        await page.tap('#service'); await card(page).waitFor();
        await page.tap('#task-stop'); await card(page).waitFor({ state: 'hidden' });
        console.log('PASS a tap that ends a task presses nothing behind the card');
      }
      if (mode === 'pad') {
        await start(page, mode, await goTo(page, 'after-hours-ledger', 2));
        await pad(page, ['b']);
        await card(page).waitFor({ state: 'hidden' });
        assert.equal(await page.evaluate(() => __nc.heists.busy), null, 'B puts it down');
      }
      await page.context().close();
    }

    if (!only || only === 'rules') {
      const page = await open('keys');
      // Two misses, then help, then through.
      for (const [id, stage, type] of ACTIONS) {
        const room = await goTo(page, id, stage);
        await start(page, 'keys', room);
        for (let n = 1; n <= 2; n++) {
          if (type === 'tune') {
            // Find the station, hold it a while, then lose it.
            await page.evaluate(async () => {
              const { tuneTarget } = await import('/js/heist-actions.js');
              window.__chase = setInterval(() => { const a = __nc.heists.busy?.action; if (a && a.hold < 1.5) a.value = tuneTarget(a); }, 16);
            });
            await page.waitForFunction(() => __nc.heists.busy.action.hold >= 1.2);
            await page.evaluate(() => { clearInterval(window.__chase); const a = __nc.heists.busy.action; a.value = a.value > .5 ? 0 : 1; });
          } else if (type === 'pick') {
            await page.waitForFunction(() => __nc.heists.busy.action.lock <= 0);
            const wrong = await page.evaluate(() => { const a = __nc.heists.busy.action; return a.boxes.findIndex((b, i) => b !== a.code && !a.ruled[i]); });
            await page.keyboard.press(String(wrong + 1));
          } else {
            // Loaded first: a predicate that returns a promise counts as true at once.
            await page.evaluate(async () => { window.__watched = (await import('/js/heist-actions.js')).watched; });
            await page.waitForFunction(type => {
              const a = __nc.heists.busy.action;
              // Still watched a moment later too: the key may land a few frames after this.
              return a.lock <= 0 && (type === 'gap' ? window.__watched(a) && window.__watched(a, .4) : true);
            }, type);
            await page.keyboard.press('e');
          }
          await page.waitForFunction(n => __nc.heists.busy.action.misses === n, n).catch(async e => { console.log('no miss', id, type, n, await page.evaluate(() => JSON.stringify(__nc.heists.busy?.action))); throw e; });
        }
        assert.equal(await page.evaluate(async () => (await import('/js/heist-actions.js')).isEasy(__nc.heists.busy.action)), true);
        await play(page, 'keys');
        await stageIs(page, id, stage + 1);
        console.log('PASS two misses, then finished', id, type);
      }

      // Put down in every way: nothing is left behind.
      const room = await goTo(page, 'after-hours-ledger', 2);
      await start(page, 'keys', room);
      // The mouse is captured here, so no real click: the touch run taps Stop, Q is below.
      await page.evaluate(() => document.querySelector('#task-stop').click());
      await card(page).waitFor({ state: 'hidden' });
      assert.equal(await page.evaluate(() => __nc.heists.busy), null);
      await start(page, 'keys', room);
      await page.keyboard.down('s');
      await card(page).waitFor({ state: 'hidden' });
      await page.keyboard.up('s');
      assert.equal(await page.evaluate(() => __nc.heists.busy), null, 'walking away puts it down');
      await goTo(page, 'after-hours-ledger', 2);
      await start(page, 'keys', room);
      for (const [key, name] of [['Escape', 'pause'], ['p', 'phone']]) {
        await page.keyboard.press(key);
        await card(page).waitFor({ state: 'hidden' });
        const t = await page.evaluate(() => __nc.heists.busy.action.t);
        await page.waitForTimeout(500);
        assert.equal(await page.evaluate(() => __nc.heists.busy.action.t), t, name + ' holds the action still');
        if (key === 'p') await page.keyboard.press('p'); else await page.click('#startBtn');
        await card(page).waitFor();
        console.log('PASS', name, 'puts the card away and brings it back');
      }
      assert.equal(await page.evaluate(() => document.body.classList.contains('tasking')), true);
      await page.evaluate(() => __nc.heists.cancel());
      await card(page).waitFor({ state: 'hidden' });
      assert.equal(await page.evaluate(() => document.body.classList.contains('tasking')), false);

      // Paused with a direction held: the dial stands still when it comes back. Q puts it down.
      const bank = await goTo(page, 'eastside-dawn', 2);
      await start(page, 'keys', bank);
      await page.keyboard.down('ArrowRight');
      await page.waitForTimeout(150);
      await page.keyboard.press('Escape');
      await card(page).waitFor({ state: 'hidden' });
      await page.keyboard.up('ArrowRight');
      await page.click('#startBtn');
      await card(page).waitFor();
      await frames(page);
      const dial = await page.evaluate(() => __nc.heists.busy.action.value);
      await page.waitForTimeout(400);
      assert.equal(await page.evaluate(() => __nc.heists.busy.action.value), dial, 'the dial does not turn by itself');
      await page.keyboard.press('q');
      await card(page).waitFor({ state: 'hidden' });
      assert.equal(await page.evaluate(() => __nc.heists.busy), null);
      console.log('PASS no held direction is left behind, Q stops');

      // A reload in the middle of each: the step is still there, and it can be finished.
      for (const [id, stage, type] of ACTIONS) {
        const inside = await goTo(page, id, stage);
        await start(page, 'keys', inside);
        await page.keyboard.press('Escape');
        await card(page).waitFor({ state: 'hidden' });
        await page.click('#pause-save').catch(() => {});
        await page.evaluate(() => document.querySelector('#save-game').click());
        await page.reload();
        await page.click('#startBtn', { timeout: 90000 });
        await page.waitForFunction(() => window.__nc?.heists && !__nc.session.blocked);
        await page.evaluate(() => { __nc.police.update = () => ({ seen: false, pit: [], busted: false }); document.querySelector('.ai-skip')?.click(); });
        assert.deepEqual(await page.evaluate(id => [__nc.heists.activeId, __nc.heists.get(id).stage, __nc.heists.busy], id), [id, stage, null]);
        assert.equal(await card(page).isVisible(), false);
        const again = await goTo(page, id, stage);
        await start(page, 'keys', again);
        await play(page, 'keys');
        await stageIs(page, id, stage + 1);
        console.log('PASS reload in the middle, then finished', id, type);
      }

      // The Heights: the clock runs after the cut; too late means cutting again.
      await goTo(page, 'heights-ransom', 2);
      await page.keyboard.press('e');
      await stageIs(page, 'heights-ransom', 3);
      await page.locator('#task-clock').filter({ hasText: 'power back in' }).waitFor();
      await shot(page, 'clock');
      await page.evaluate(() => { const data = __nc.heists.serialize(); data.progress['heights-ransom'].clock = 1; __nc.heists.restore(data); });
      await stageIs(page, 'heights-ransom', 2);
      await page.locator('#task-clock').filter({ hasText: 'Cut the grid again' }).waitFor();
      assert.equal(await page.evaluate(() => __nc.heists.activeId), 'heights-ransom');
      await goTo(page, 'heights-ransom', 2);
      await page.keyboard.press('e');
      await stageIs(page, 'heights-ransom', 3);
      const archive = await page.evaluate(() => { const s = __nc.heists.stage(); return [s.x, s.z]; });
      await page.evaluate(([x, z]) => __nc.camera.position.set(x, 2.1, z), archive);
      await page.waitForTimeout(200);
      await page.keyboard.press('e');
      await stageIs(page, 'heights-ransom', 4);
      await page.locator('#task-clock').waitFor({ state: 'hidden' }); // the card is drawn a frame after the rules
      console.log('PASS the Heights clock: late means a new cut, in time goes on');
      await page.context().close();
    }
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
