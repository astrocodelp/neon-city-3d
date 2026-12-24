// A tour of every place in the city, in the running game.
// On foot: the last twelve metres of the route to each of the 21 doors and the 4 outer places with the real keys. The tag
// over the door, the prompt, the letter and name on the map, the entry in the phone and the district in the HUD have to
// agree. Then in, over to the counter or the person who works there, back to the entrance, out, and at the same door again.
// The whole map: every district, sight, place and door has its tiles, ground without a gap, and its right name on the map.
// Walking runs faster than real time (tests/lib/fast-clock.cjs), so all of it takes about a minute and a half.
// Usage: npm run test:e2e -- places-tour-browser      PLACES=Neon_Gym,quay tests or draws only those.
// SHOTS=/some/folder takes pictures INSTEAD of the test: every place and district on Medium, by day and by night. That is
// slow without a graphics card, so do it in parts: WHEN=day or night, and PART=1/4 to 4/4.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { fastClock } = require('./lib/fast-clock.cjs');
const { groundOf } = require('./lib/ground.cjs');

const BASE = (process.env.BASE_URL || 'http://127.0.0.1:8123').replace(/\/$/, '');
const SHOTS = process.env.SHOTS, ONLY = process.env.PLACES?.split(','), errors = [], faults = [];
const check = (ok, what) => { if (!ok) { faults.push(what); console.log('  FAULT', what); } return ok; };

// Every text drawn on a canvas is remembered on that canvas, so a tag, a board and a map can be read.
const readable = () => {
  const { fillText, fillRect } = CanvasRenderingContext2D.prototype;
  CanvasRenderingContext2D.prototype.fillText = function (text, ...at) { (this.canvas.words ??= new Set()).add(String(text)); return fillText.call(this, text, ...at); };
  CanvasRenderingContext2D.prototype.fillRect = function (x, y, w, h) {   // wiped: what was written is gone
    if (!x && !y && w * h * this.getTransform().a ** 2 >= this.canvas.width * this.canvas.height * .98) this.canvas.words = new Set();
    return fillRect.call(this, x, y, w, h);
  };
};

// ---- a person with a keyboard, in the page ----
const walker = () => {
  const down = new Set();
  const key = (code, on) => document.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code, key: code.slice(3).toLowerCase(), bubbles: true, cancelable: true }));
  const hold = on => { if (on !== down.has('KeyW')) { on ? down.add('KeyW') : down.delete('KeyW'); key('KeyW', on); } };
  const eye = __nc.camera.position, gap = p => Math.hypot(p.x - eye.x, p.z - eye.z);
  window.__walk = {
    press(code) { key(code, true); key(code, false); },
    /** Holds W and turns along the points until there() says so. False when he stands before a thing he cannot pass. */
    along(points, there = () => false) {
      let at = 0, still = 0;
      while (at < points.length && !there()) {
        const p = points[at];
        if (gap(p) < (at === points.length - 1 ? .15 : .3)) { at++; continue; }
        __nc.camera.rotation.set(0, Math.atan2(eye.x - p.x, eye.z - p.z), 0, 'YXZ');
        const x = eye.x, z = eye.z;
        hold(true); __fast.frame(1 / 60);
        still = Math.hypot(eye.x - x, eye.z - z) < .01 ? still + 1 : 0;
        if (still > 45) { hold(false); return { stuck: true, x: +x.toFixed(1), z: +z.toFixed(1) }; }
      }
      hold(false); __fast.frame();
      return { stuck: false };
    },
    /** The way through a room from here to the first spot that is good enough. */
    inside(good) {
      const v = __nc.venues, STEP = .2, id = (i, j) => i * 1000 + j, start = [Math.round(eye.x / STEP), Math.round(eye.z / STEP)];
      const from = new Map([[id(...start), null]]), queue = [start];
      while (queue.length) {
        const [i, j] = queue.shift(), x = i * STEP, z = j * STEP;
        if (good(x, z)) { const path = []; for (let c = [i, j]; c; c = from.get(id(...c))) path.unshift({ x: c[0] * STEP, z: c[1] * STEP }); return path; }
        for (const [a, b] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) if (!from.has(id(a, b)) && !v.blocked(a * STEP, b * STEP)) { from.set(id(a, b), [i, j]); queue.push([a, b]); }
      }
      return null;
    },
  };
};

async function open(browser, query, viewport = { width: 1280, height: 720 }) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  await context.addInitScript(fastClock);
  await context.addInitScript(readable);
  const page = await context.newPage();
  page.setDefaultTimeout(150000);
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' || /^Interior|Tile failed/.test(m.text())) errors.push(m.text()); });
  page.on('response', r => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); });
  await page.goto(BASE + '/?debug' + query);
  await page.waitForFunction(() => window.__nc?.playerVehicles?.list.length && __nc.mapScreen && !document.querySelector('#startBtn').disabled, null, { timeout: 280000 });
  await page.click('#startBtn');
  await page.evaluate(() => { document.querySelector('.ai-skip')?.click(); __nc.heists.abandon(); });
  await page.waitForFunction(() => !__nc.session.blocked);
  // Nobody stops, robs or arrests a visitor.
  await page.evaluate(() => { __nc.wanted.reset('load'); __nc.crowd().update = () => {}; });
  return page;
}
// The game asks for the tiles of a new place a little later; here at once, so nothing is judged before it is there.
const tilesIn = page => page.waitForFunction(() => { const { world, camera } = __nc; world.update(camera.position.x, camera.position.z); return [...world.want].every(k => world.tiles.has(k)); });

(async () => {
  const { doors } = await import('../js/interiors.js'), { FRONTS, MARKERS } = await import('../js/places-plan.js'), { buildingName } = await import('../js/building-names.js');
  const { DISTRICTS, OUTER_DISTRICTS, nearestDistrict } = await import('../js/districts.js'), { LANDMARKS } = await import('../js/city-layout.js');
  const { PLACES, standOf } = await import('../js/outer-places.js'), { COURT, LAKE, LOTS } = await import('../js/park-plan.js');
  const { SERVICES } = await import('../js/services.js'), { SHOPS } = await import('../js/commerce.js'), { APARTMENTS } = await import('../js/apartments.js');
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || undefined,
    args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'],
  });
  const wanted = id => !ONLY || ONLY.includes(id);
  try {
    if (!SHOTS) {
      const page = await open(browser, '&nogl', { width: 1280, height: 720 });
      await page.evaluate(walker);

      // ---- the full map: every mark has its place, its letter and its name ----
      await page.keyboard.press('l');
      await page.waitForFunction(() => __nc.mapScreen.isFull);
      const map = await page.evaluate(spots => {
        const { mapScreen } = __nc, canvas = document.querySelector('#phone-map'), out = [];
        const marks = new Map(mapScreen.places.map(m => [m.name, { x: m.x, z: m.z, kind: m.kind }]));
        for (const [x, z] of spots) {                      // zoomed in, one place after the other: what is written there?
          mapScreen.view.zoomAt(4 / mapScreen.view.scale); mapScreen.view.centre(x, z); mapScreen.render();
          out.push([...canvas.words]);
        }
        const list = [...document.querySelector('#phone-destination').options].map(o => [o.value, o.textContent]);
        return { marks: [...marks], out, list };
      }, [...doors, ...PLACES.map(standOf), ...LANDMARKS, ...DISTRICTS, ...OUTER_DISTRICTS.flatMap(d => d)].map(p => [p.x, p.z]));
      const marks = new Map(map.marks), list = new Map(map.list), words = map.out.map(w => new Set(w));
      [...doors, ...PLACES, ...LANDMARKS, ...DISTRICTS, ...OUTER_DISTRICTS].forEach((p, i) => {
        const isDistrict = i >= doors.length + PLACES.length + LANDMARKS.length, name = p.r ? p.name.toUpperCase() : p.name;
        check(words[i].has(name), `${p.name}: its name is not on the map, there is ${[...words[i]].filter(w => w.length > 2).join(', ')}`);
        const letter = p.file ? MARKERS[p.file] : p.letter;
        if (letter) check(words[i].has(letter), `${p.name}: no letter ${letter} on the map`);
        if (isDistrict) return;
        const spot = p.turn === undefined ? p : standOf(p), mark = marks.get(p.name);
        check(mark && Math.hypot(mark.x - spot.x, mark.z - spot.z) < .1, `${p.name}: the mark on the map is ${mark ? `at ${mark.x}, ${mark.z}` : 'missing'}`);
        if (p.file) check(list.get(p.file)?.startsWith(p.name), `${p.name}: the phone says ${list.get(p.file)}`);
      });
      // a tap on a sight takes you there by name
      for (const l of LANDMARKS) {
        const target = await page.evaluate(([x, z]) => {
          const { mapScreen: m } = __nc; m.view.centre(x, z); m.render(); m.choose(...m.view.toScreen(x, z));
          const name = __nc.waypoint()?.name; __nc.setWaypoint(null); return name;
        }, [l.x, l.z]);
        check(target === l.name, `${l.name}: a tap on it sets "${target}"`);
      }
      await page.evaluate(() => __nc.session.close());
      console.log(`map: ${doors.length} doors, ${PLACES.length} outer places, ${LANDMARKS.length} sights, ${DISTRICTS.length + OUTER_DISTRICTS.length} districts read`);

      // ---- the ground and the walls of every place ----
      await page.evaluate(`window.__ground = (${groundOf})(-.6, 1.3)`);
      const spots = [
        ...doors.map(d => ({ name: d.name, x: d.x, z: d.z, wall: true })), ...PLACES.map(p => ({ name: p.name, ...standOf(p), wall: true })), ...LANDMARKS,
        { name: 'the lake', x: LAKE.x, z: LAKE.z }, { name: 'the court', x: COURT.x, z: COURT.z }, { name: 'the lot', x: (LOTS[0].x0 + LOTS[0].x1) / 2, z: 56 },
        ...DISTRICTS.map(d => ({ ...d, district: true })), ...OUTER_DISTRICTS.flatMap(d => (d.name === 'Westgate' || d.name === 'Eastgate' ? [{ name: d.name, x: d.x, z: 28, district: true }] : [{ name: d.name, x: 28, z: d.z, district: true }])),
      ];
      for (const s of spots) {
        const seen = await page.evaluate(async s => {
          const { THREE, camera, world, scene, colliders } = __nc, before = world.want;
          camera.position.set(s.x, 2.1, s.z);
          for (let i = 0; i < 400 && (world.want === before || ![...world.want].every(k => world.tiles.has(k))); i++) { if (i > 20 && [...world.want].every(k => world.tiles.has(k))) break; await new Promise(done => setTimeout(done, 25)); }
          __ground.refresh();
          const holes = [];
          for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) {
            const x = s.x + i, z = s.z + j;
            if (!__ground.has(x, z) && !colliders.some(c => c.top > 2 && Math.abs(c.x - x) < c.hx && Math.abs(c.z - z) < c.hz)) holes.push([x, z]);
          }
          let near = null;
          if (s.wall) {                                    // something stands there: the nearest face at eye height, all round
            const all = [...world.tiles.values()].map(t => t.group).concat(scene.children.filter(o => o.isGroup && !o.userData.vehicle));
            const ray = new THREE.Raycaster(); ray.far = 9; near = 99;
            for (let a = 0; a < 16; a++) {
              ray.set(new THREE.Vector3(s.x, 1.9, s.z), new THREE.Vector3(Math.cos(a * Math.PI / 8), 0, Math.sin(a * Math.PI / 8)));
              for (const hit of ray.intersectObjects(all, true)) if (hit.object.visible) { near = Math.min(near, hit.distance); break; }
            }
          }
          return { holes, near, tiles: [...world.want].every(k => world.tiles.has(k)) };
        }, s);
        check(seen.tiles, `${s.name}: a tile is missing`);
        check(!seen.holes.length, `${s.name}: no ground at ${seen.holes.slice(0, 4).join(' and ')} (${seen.holes.length})`);
        if (s.wall) check(seen.near < 8, `${s.name}: nothing stands there`);
        if (s.district) {
          await page.waitForTimeout(120);
          const shown = await page.evaluate(() => document.querySelector('#location').textContent);
          check(shown.startsWith(s.name), `${s.name}: the HUD says ${shown}`);
        }
      }
      console.log(`ground: ${spots.length} spots of 9 x 9 m looked at`);

      // ---- on foot to every door ----
      const goals = [...doors.map(d => ({ id: d.file, name: d.name, x: d.x, z: d.z, door: true })), ...PLACES.map(p => ({ id: p.id, name: p.name, ...standOf(p) }))];
      for (const g of goals.filter(g => wanted(g.id))) {
        const before = faults.length;
        await page.evaluate(() => { __nc.freeze = false; __nc.wanted.reset('load'); __nc.camera.position.set(0, 2.1, 26); });
        // The route as the phone gives it, then he is put twelve metres before its end.
        const route = await page.evaluate(g => {
          const list = document.querySelector('#phone-destination');
          if (g.door) { list.value = g.id; document.querySelector('#phone-route').click(); } else __nc.setWaypoint(g);
          return new Promise(done => setTimeout(() => done({ to: __nc.waypoint()?.name, line: __nc.route()?.map(p => ({ x: p.x, z: p.z })) ?? [] }), 700));
        }, g);
        check(route.to === g.name, `${g.name}: the phone leads to ${route.to}`);
        const end = route.line.at(-1);
        if (!check(end && Math.hypot(end.x - g.x, end.z - g.z) < 2.4, `${g.name}: the route ends at ${JSON.stringify(end)}`)) continue;
        const last = [end]; let far = 0;
        for (let i = route.line.length - 2; i >= 0 && far < 12; i--) {
          const p = route.line[i], q = last[0], step = Math.hypot(p.x - q.x, p.z - q.z), part = Math.min(1, (12 - far) / (step || 1));
          last.unshift({ x: q.x + (p.x - q.x) * part, z: q.z + (p.z - q.z) * part }); far += step * part;
        }
        await page.evaluate(([p]) => __nc.camera.position.set(p.x, 2.1, p.z), last);
        await tilesIn(page);
        await page.waitForTimeout(150);
        const came = await page.evaluate(async ([g, last]) => {
          const tag = __nc.venues.markers.find(m => m.door.file === g.id)?.tag, prompt = () => document.querySelector(g.door ? '#door' : '#interact-prompt');
          const said = { tag: tag ? [...tag.material.map.image.words].join() : null, tagShown: tag?.visible };
          await __fast.on();
          const walked = __walk.along(last, () => g.door && __nc.venues.near?.file === g.id);
          for (let i = 0; i < 20; i++) __fast.frame();
          __fast.off();
          const { x, z } = __nc.camera.position;
          let boards = []; if (!g.door) __nc.scene.traverse(o => { const w = o.material?.map?.image?.words; if (w) boards.push(...w); });
          return { ...said, ...walked, at: [x, z], prompt: prompt().hidden ? null : prompt().textContent, district: document.querySelector('#location').textContent, boards };
        }, [g, last]);
        check(!came.stuck, `${g.name}: stuck at ${came.x}, ${came.z}`);
        check(Math.hypot(came.at[0] - g.x, came.at[1] - g.z) < 2.45, `${g.name}: he stands ${Math.hypot(came.at[0] - g.x, came.at[1] - g.z).toFixed(1)} m away`);
        const area = FRONTS[g.id]?.area ?? PLACES.find(p => p.id === g.id)?.area ?? nearestDistrict(...came.at).name;
        check(came.district.startsWith(area), `${g.name}: the HUD says ${came.district}, not ${area}`);
        if (!g.door) {
          check(/^Press E to /.test(came.prompt ?? ''), `${g.name}: the prompt is ${came.prompt}`);
          check(came.boards.includes(g.name.toUpperCase()), `${g.name}: no board says so`);
          console.log(`${g.name} (${came.district.split(' · ')[0]}): ${came.prompt}${faults.length > before ? '  <- faults' : ''}`);
          continue;
        }
        check(came.tagShown && came.tag.includes(g.name), `${g.name}: the tag over the door is ${came.tagShown ? came.tag : 'hidden'}`);
        check(came.prompt === `E · Enter ${g.name}` && g.name === buildingName(g.id), `${g.name}: the prompt is ${came.prompt}`);
        check(await page.evaluate(([sign, club]) => (club ? !!__nc.scene.getObjectByName('club sign') : __nc.fronts.stats().boards.includes(sign)), [FRONTS[g.id]?.sign ?? g.name.toUpperCase(), g.id === 'After_Dark_Nightclub']), `${g.name}: no sign`);
        if (!came.prompt) continue;

        // ---- in, to the counter, and out ----
        await page.evaluate(() => __walk.press('KeyE'));
        const inside = await page.waitForFunction(() => !__nc.venues.loading && (__nc.venues.current || /unavailable/.test(__nc.venues.status.textContent)), null, { timeout: 60000 })
          .then(() => page.evaluate(() => __nc.venues.current?.door.file));
        if (!check(inside === g.id, `${g.name}: the door opens into ${inside}`)) continue;
        const room = await page.evaluate(async ([counter, home]) => {
          const v = __nc.venues, { worker, model } = v.current;
          let meshes = 0, broken = 0;
          v.current.room.traverse(o => { if (o.isMesh) { meshes++; if (!o.geometry?.attributes.position?.count || !o.material) broken++; } });
          void model;
          await __fast.on();
          const eye = __nc.camera.position, clear = (x, z) => Math.hypot(worker.x - x, worker.z - z) < 1.95;
          const way = counter ? __walk.inside((x, z) => Math.hypot(counter.x - x, counter.z - z) < .35) : __walk.inside(clear);
          let walked = way ? __walk.along(way.slice(1)) : { stuck: true, x: eye.x, z: eye.z };
          for (let i = 0; i < 8; i++) __fast.frame();
          const speak = document.querySelector('#speak').hidden ? null : document.querySelector('#speak').textContent;
          if (home && !walked.stuck) {                      // at home the things to use are the furniture: on to the nearest
            const here = eye.clone(), on = __walk.inside((x, z) => { const found = [[0, 0], [.2, 0], [-.2, 0], [0, .2], [0, -.2]].every(([a, b]) => { eye.set(x + a, here.y, z + b); return v.station; }); eye.copy(here); return found; });
            walked = on ? __walk.along(on.slice(1)) : { stuck: true };
            for (let i = 0; i < 8; i++) __fast.frame();
          }
          const at = { worker: worker.name, speak,
            service: document.querySelector('#service').hidden ? null : document.querySelector('#service').textContent, station: v.station?.label ?? null };
          const back = __walk.inside((x, z) => Math.hypot(v.current.spawn.x - x, v.current.spawn.z - z) < .5);
          const returned = back ? __walk.along(back.slice(1), () => v.canExit && Math.hypot(v.current.spawn.x - eye.x, v.current.spawn.z - eye.z) < .8) : { stuck: true };
          for (let i = 0; i < 4; i++) __fast.frame();
          const out = { ...at, meshes, broken, there: !walked.stuck, back: !returned.stuck, exit: document.querySelector('#door').hidden ? null : document.querySelector('#door').textContent };
          __walk.press('KeyE');
          for (let i = 0; i < 6; i++) __fast.frame();
          __fast.off();
          return { ...out, outside: !v.current, at: [eye.x, eye.z] };
        }, [(SERVICES[g.id] ?? SHOPS[g.id])?.counter ?? null, g.id in APARTMENTS]);
        check(room.meshes > 3 && !room.broken, `${g.name}: ${room.meshes} meshes in the room, ${room.broken} broken`);
        check(room.there, `${g.name}: the counter cannot be reached`);
        check(room.speak === 'T · Talk to ' + room.worker || room.station, `${g.name}: nobody at the counter, ${room.speak}`);
        check(room.service?.startsWith('R · ') || room.service?.startsWith('E / R · '), `${g.name}: the button says ${room.service}`);
        const { action } = SERVICES[g.id] ?? SHOPS[g.id] ?? {};
        if (action) check(room.station === action, `${g.name}: at the counter it says ${room.station}, not ${action}`);
        check(room.back && room.exit === `E · Exit ${g.name}`, `${g.name}: the way out says ${room.exit}`);
        check(room.outside, `${g.name}: the door does not let him out`);
        check(Math.hypot(room.at[0] - came.at[0], room.at[1] - came.at[1]) < .8, `${g.name}: he comes out at ${room.at}, he went in at ${came.at}`);
        console.log(`${g.name} (${came.district.split(' · ')[0]}): ${came.prompt} | ${room.worker} | ${room.station ?? room.speak} | ${room.service} | ${room.exit}${faults.length > before ? '  <- faults' : ''}`);
      }
      await page.context().close();
    }

    // ---- pictures ----
    if (SHOTS) {
      const page = await open(browser, '&quality=medium');
      await page.evaluate(() => __nc.look.loadTrees());
      const views = [];
      for (const d of doors) {
        const f = FRONTS[d.file];
        if (f) { const at = off => (f.axis === 'x' ? [f.wall + f.out * off, f.along] : [f.along, f.wall + f.out * off]); views.push([d.file, at(11), 2.1, at(0), 2.6]); }
        else views.push([d.file, null, 2.1, [d.x, d.z], 2.4]);
      }
      for (const p of PLACES) { const s = standOf(p), k = 5; views.push([p.id, [p.x + (s.x - p.x) * k, p.z + (s.z - p.z) * k], 2.1, [p.x, p.z], 1.6]); }
      views.push(['quay', [144, -84], 3, [172, -84], 3], ['quay-end', [166, -100], 2.1, [160, -60], 2], ['ring-run', [140, 22], 3, [140, 0], 3],
        ['park-gate', [-143, 88], 2.1, [-160, 83], 2.4], ['lake', [-164.5, 98], 2.1, [-190, 111], .6], ['court', [-184.5, 74], 2.1, [-174, 55], 1.4], ['lot', [-142, 58], 2.6, [-162, 55], .8]);
      const nodes = { 'Old Town': [-28, 28, -84, 84], 'Neon Strip': [-28, 28, 28, 56], 'The Harbor': [28, -28, 84, -84], 'Downtown Core': [28, 28, -28, -28], 'The Heights': [-28, -28, -84, -84],
        Eastside: [28, -28, 84, 28], 'The Void': [-84, -28, -140, -140], 'Skyline Row': [28, -84, 0, -140], 'Foundry Row': [-28, 84, 28, 140], Westgate: [-84, 28, -140, -28], Eastgate: [84, 28, 140, 84] };
      for (const [name, [x, z, tx, tz]] of Object.entries(nodes)) views.push(['district ' + name, [x, z], 9, [tx, tz], 3]);
      const [part, parts] = (process.env.PART ?? '1/1').split('/').map(Number), mine = views.filter(v => wanted(v[0])).filter((_, i) => i % parts === part - 1);
      const times = [['day', 780], ['night', 1380]].filter(([when]) => !process.env.WHEN || when === process.env.WHEN);
      // The next frames ask for the tiles of the new place, on a slow computer much later.
      const frames = () => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(done)))));
      for (const [when, minutes] of times) for (const [name, from, height, to, look] of mine) {
        await page.evaluate(async ([from, height, to, high, minutes]) => {
          const { camera, look, state, colliders } = __nc;
          __nc.freeze = true; state.minutes = minutes; look.setLight(minutes, 1); look.forceRain(0);
          // a door that stayed: from the side on which you can stand farthest back, up to twelve metres
          if (!from) {
            let best = -1;
            for (let a = 0; a < 16; a++) {
              const dx = Math.cos(a * Math.PI / 8), dz = Math.sin(a * Math.PI / 8); let far = 0, behind = 0;
              while (far < 12 && !colliders.some(c => Math.abs(to[0] + dx * far - c.x) < c.hx + .6 && Math.abs(to[1] + dz * far - c.z) < c.hz + .6)) far += .5;
              while (behind < 8 && !colliders.some(c => Math.abs(to[0] - dx * behind - c.x) < c.hx && Math.abs(to[1] - dz * behind - c.z) < c.hz)) behind += .5;
              const good = Math.min(far, 11) - behind * 1.5 - (a % 4 ? .5 : 0);
              if (good > best || best === -1) { best = good; from = [to[0] + dx * Math.min(far, 11), to[1] + dz * Math.min(far, 11)]; }
            }
          }
          camera.position.set(from[0], height, from[1]); camera.lookAt(to[0], high, to[1]); camera.rotation.reorder('YXZ'); camera.updateMatrixWorld(true);
        }, [from, height, to, look, minutes]);
        await frames();
        await tilesIn(page);
        await frames();
        await page.evaluate(() => { for (const el of document.querySelectorAll('.ai-cine, #toasts, #narrative, #door')) el.style.display = 'none'; });
        await page.screenshot({ path: `${SHOTS}/${name.replaceAll(' ', '-')}-${when}.png` });
      }
      console.log(`pictures: ${mine.length} views, ${times.map(t => t[0]).join(' and ')}, in ${SHOTS}`);
    }
    assert.deepEqual([...new Set(errors)], [], 'page errors: ' + errors.join('; '));
    assert.deepEqual(faults, [], `${faults.length} faults`);
    console.log('PASS places-tour-browser');
  } finally {
    await browser.close();
  }
})().catch(e => { console.error('FAIL places-tour-browser:', e.message.slice(0, 3000), errors.slice(0, 3)); process.exit(1); });
