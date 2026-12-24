// Every stretch of street in both directions, by car, with the keys and the game's own driving code: one unbroken
// drive over the core and the ring, through every kind of junction, then into the lot of the park and out again.
// The player's own vehicles stand where they start, so the drive passes every one of them; then the five special ones and
// each model from the dealer pull out from their kerb, and a bus passes them all.
// A bus and a box truck drive the tightest corners. Then three drives along the game's own GPS line.
// A fault is: standing still with the gas down, any crash (no traffic and nobody on foot here, so whatever was hit cannot be
// seen or does not belong there), no road under the car, leaving the city, and leaving the lane's road on a straight.
// It runs without drawing and faster than real time (tests/lib/fast-clock.cjs): each step is a frame of the game.
// Usage: npm run test:e2e -- drive-every-street-browser        TRACE=1 prints where the car was
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { fastClock } = require('./lib/fast-clock.cjs');
const { groundOf } = require('./lib/ground.cjs');

const BASE = (process.env.BASE_URL || 'http://127.0.0.1:8123').replace(/\/$/, '');
const errors = [];

// ---- routes, made here from the city plan ----
const turnOf = (a, b) => ['straight', 'left', 'back', 'right'][(a - b + 4) % 4];   // headings 0 E, 1 S, 2 W, 3 N: a left turn is one less
/** A drive over every directed stretch once, without turning round: a closed walk, one of them for the whole city. */
function everyStretch({ NODES, DIRS, hasEdge }) {
  const key = (n, d) => `${n.i},${n.j},${d}`, at = (n, d) => NODES.get(`${n.i + DIRS[d][0]},${n.j + DIRS[d][1]}`);
  const next = new Map(), stretches = [];
  for (const n of NODES.values()) for (let d = 0; d < 4; d++) if (hasEdge(n.i, n.j, d)) stretches.push({ n, d });
  // At a junction each way in gets its own way out, never the way back.
  for (const n of NODES.values()) {
    const ins = [0, 1, 2, 3].filter(d => hasEdge(n.i, n.j, (d + 2) % 4)), outs = [0, 1, 2, 3].filter(d => hasEdge(n.i, n.j, d));
    const pairs = (left, free) => {
      if (!left.length) return [];
      for (const o of [...free].sort((a, b) => ((a * 3 + left[0] + n.i + 2 * n.j) % 4) - ((b * 3 + left[0] + n.i + 2 * n.j) % 4))) {
        if (o === (left[0] + 2) % 4) continue;
        const rest = pairs(left.slice(1), free.filter(f => f !== o));
        if (rest) return [[left[0], o], ...rest];
      }
      return null;
    };
    for (const [i, o] of pairs(ins, outs)) {
      const from = NODES.get(`${n.i - DIRS[i][0]},${n.j - DIRS[i][1]}`);
      next.set(key(from, i), { n, d: o });
    }
  }
  // Join the circles: two of them that meet at a junction swap their ways out, if nobody turns round by that.
  const circleOf = s => { const out = []; let c = s; do { out.push(c); c = next.get(key(c.n, c.d)); } while (key(c.n, c.d) !== key(s.n, s.d)); return out; };
  for (let joined = true; joined;) {
    joined = false;
    const mine = new Map(); let count = 0;
    for (const s of stretches) if (!mine.has(key(s.n, s.d))) { for (const c of circleOf(s)) mine.set(key(c.n, c.d), count); count++; }
    if (count === 1) break;
    outer: for (const a of stretches) for (const b of stretches) {
      const na = next.get(key(a.n, a.d)), nb = next.get(key(b.n, b.d));
      if (mine.get(key(a.n, a.d)) === mine.get(key(b.n, b.d)) || na.n !== nb.n) continue;
      if (nb.d === (a.d + 2) % 4 || na.d === (b.d + 2) % 4) continue;
      next.set(key(a.n, a.d), nb); next.set(key(b.n, b.d), na); joined = true; break outer;
    }
    assert.ok(joined, `the drive falls apart into ${count} circles`);
  }
  return circleOf(stretches[0]).map(({ n, d }) => ({ n, d, to: at(n, d) }));
}
/** The line of the lane through a list of legs { x, z, d }: d is the heading there, the corner between two legs is an arc. */
function laneLine(legs, DIRS, lane, radius) {
  const right = d => [-DIRS[d][1], DIRS[d][0]], pts = [];
  legs.forEach(({ x, z, d }, k) => {
    const last = legs[k - 1], [rx, rz] = right(d);
    if (!last || last.d === d) return pts.push({ x: x + rx * lane, z: z + rz * lane, k });
    const [lx, lz] = right(last.d), corner = [x + (rx + lx) * lane, z + (rz + lz) * lane], [ix, iz] = DIRS[last.d], [ox, oz] = DIRS[d];
    for (let i = 0; i <= 8; i++) {
      const a = i / 8 * Math.PI / 2, back = radius * (1 - Math.sin(a)), on = radius * (1 - Math.cos(a));
      pts.push({ x: corner[0] - ix * back + ox * on, z: corner[1] - iz * back + oz * on, k, corner: turnOf(last.d, d) });
    }
  });
  const fine = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z)));
    for (let s = 1; s <= n; s++) fine.push({ x: a.x + (b.x - a.x) * s / n, z: a.z + (b.z - a.z) * s / n, k: b.k, corner: b.corner && a.corner });
  }
  return fine;
}

/** The same for a line of free points: every corner is rounded by up to `radius` metres. */
function rounded(points, radius, more = {}) {
  const pts = [{ ...points[0] }];
  for (let i = 1; i < points.length - 1; i++) {
    const [a, b, c] = [points[i - 1], points[i], points[i + 1]], ab = Math.hypot(a.x - b.x, a.z - b.z), bc = Math.hypot(c.x - b.x, c.z - b.z);
    const cut = Math.min(radius, ab / 2, bc / 2), p = [b.x + (a.x - b.x) / ab * cut, b.z + (a.z - b.z) / ab * cut], q = [b.x + (c.x - b.x) / bc * cut, b.z + (c.z - b.z) / bc * cut];
    const bend = Math.abs((b.x - a.x) * (c.z - b.z) - (b.z - a.z) * (c.x - b.x)) > .3 * ab * bc;
    for (let s = 0; s <= 8; s++) { const t = s / 8, u = 1 - t; pts.push({ x: u * u * p[0] + 2 * u * t * b.x + t * t * q[0], z: u * u * p[1] + 2 * u * t * b.z + t * t * q[1], corner: bend && 'bend' }); }
  }
  pts.push({ ...points.at(-1) });
  const fine = [{ ...pts[0], k: 0, ...more }];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], n = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.z - a.z)));
    for (let s = 1; s <= n; s++) fine.push({ x: a.x + (b.x - a.x) * s / n, z: a.z + (b.z - a.z) * s / n, k: i, corner: b.corner && a.corner, ...more });
  }
  return fine;
}

// ---- the driver, in the page ----
// Holds W, A, D, S and Space like a person: looks some metres ahead along the line and slows down before a corner.
const drivers = () => {
  const down = new Set();
  const hold = (code, on) => {
    if (on === down.has(code)) return;
    on ? down.add(code) : down.delete(code);
    document.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code, key: code === 'Space' ? ' ' : code.slice(3).toLowerCase(), bubbles: true, cancelable: true }));
  };
  const faults = [];
  let crash = null;
  __nc.gameEvents.on('vehicle:collision', info => { crash = info.impact; });
  window.__drive = {
    async along(line, { name, top = 15, corner = 7, straight = 6, look = 4, }) {
      const { onRoad, outsideCity } = await import('/js/city-layout.js'), ground = window.__ground;
      const v = __nc.vehicleSystem.driving.vehicle, bend = line.map((p, i) => {   // how much the line turns over the next metres
        const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)], c = line[Math.min(line.length - 1, i + 5)];
        const t = Math.atan2(c.x - b.x, c.z - b.z) - Math.atan2(b.x - a.x, b.z - a.z);
        return c === b ? 0 : Math.abs(Math.atan2(Math.sin(t), Math.cos(t)));
      });
      const put = i => { const a = line[i], b = line[Math.min(line.length - 1, i + 3)]; Object.assign(v, { x: a.x, z: a.z, heading: Math.atan2(b.x - a.x, b.z - a.z), speed: 0, steering: 0, health: 100 }); };
      const found = [], started = __fast.now;
      let at = 0, still = 0, frames = 0, metres = 0, off = 0, fastest = 0, skip = 0;
      put(0); crash = null;
      const fault = what => {
        found.push({ name, what, x: +v.x.toFixed(1), z: +v.z.toFixed(1), leg: line[at].k });
        at = Math.min(line.length - 1, at + 14); put(at); still = 0; crash = null; skip = 30;   // go on behind it: one run finds them all
      };
      while (at < line.length - 2 && found.length < 40) {
        for (let i = at; i < Math.min(line.length, at + 12); i++) if (Math.hypot(line[i].x - v.x, line[i].z - v.z) < Math.hypot(line[at].x - v.x, line[at].z - v.z)) at = i;
        const reach = look + Math.abs(v.speed) * .35, aim = line[Math.min(line.length - 1, at + Math.round(reach))];
        const want = Math.atan2(aim.x - v.x, aim.z - v.z) - v.heading, turn = Math.atan2(Math.sin(want), Math.cos(want));
        let limit = top;
        for (let i = at; i < Math.min(line.length, at + 28); i++) if (bend[i] > .15) limit = Math.min(limit, Math.sqrt(corner * corner + 2 * 9 * Math.max(0, i - at - 3)));
        // a key is all or nothing, so it is tapped for a small correction
        const steer = Math.max(-1, Math.min(1, turn * 3)), press = Math.abs(steer) > (frames % 4 + .5) / 4 * .9;
        hold('KeyA', press && steer > 0); hold('KeyD', press && steer < 0);
        hold('KeyW', v.speed < limit - .3); hold('Space', v.speed > limit + 1.2);
        const x = v.x, z = v.z;
        __fast.frame();
        metres += Math.hypot(v.x - x, v.z - z); fastest = Math.max(fastest, v.speed);
        if (window.__trace) window.__trace.push([+v.x.toFixed(1), +v.z.toFixed(1), +v.speed.toFixed(1), at]);
        still = v.speed < .6 ? still + 1 : 0;
        const here = line[at], away = Math.hypot(here.x - v.x, here.z - v.z);
        if (!line.slice(Math.max(0, at - 12), at + 6).some(p => p.corner)) off = Math.max(off, skip ? 0 : away);
        if (skip) skip--;
        if (!Number.isFinite(v.x + v.z) || outsideCity(v.x, v.z)) fault('out of the city');
        else if (crash !== null) fault(`hit something at ${crash.toFixed(1)} m/s`);
        else if (still > 90) fault('stuck');
        else if (away > straight + 3) fault(`${away.toFixed(1)} m off its line`);
        else if (!skip && !here.corner && !here.free && away > straight - 3 && !onRoad(v.x, v.z)) fault('left the road on a straight');
        else if (!ground.has(v.x, v.z)) fault('no road under the car');
        if (++frames % 200 === 0) ground.refresh(), await new Promise(done => setTimeout(done));      // the tiles need a moment to arrive
      }
      for (const code of [...down]) hold(code, false);
      return { found, metres: Math.round(metres), seconds: Math.round((__fast.now - started) / 1000), off: +off.toFixed(2), fastest: +fastest.toFixed(1) };
    },
  };
};

(async () => {
  const plan = await import('../js/city-layout.js'), { LOT_ENTRANCES } = await import('../js/park-plan.js'), { specOf } = await import('../js/vehicle-classes.js'), { DELIVERY, FRONTS } = await import('../js/places-plan.js'), { CAR_SPAWNS, FIRST_NEW, carModel } = await import('../js/car-spawns.js');
  const { DIRS, NODES } = plan;
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ['--no-sandbox', '--enable-unsafe-swiftshader'] });
  try {
    const context = await browser.newContext({ viewport: { width: 960, height: 540 } });
    await context.addInitScript(fastClock);
    const page = await context.newPage();
    page.setDefaultTimeout(120000);
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto(BASE + '/?debug&nogl');
    await page.waitForFunction(() => window.__nc?.playerVehicles?.list.length && !document.querySelector('#startBtn').disabled, null, { timeout: 280000 });
    await page.click('#startBtn');
    await page.evaluate(() => { document.querySelector('.ai-skip')?.click(); __nc.heists.abandon(); const { x, z } = __nc.playerVehicles.list[0]; __nc.camera.position.set(x, 2.1, z - 2); });
    await page.waitForFunction(() => !document.querySelector('#interact-prompt').hidden);
    await page.keyboard.press('e');
    await page.waitForFunction(() => __nc.vehicleSystem.driving);
    // No traffic, nobody on the crossings: what stops the car now is the city, or a vehicle parked in the way.
    await page.evaluate(() => {
      const { traffic, crowd, peds, playerVehicles, vehicleSystem } = __nc;
      traffic.update = () => {}; crowd().update = () => {}; peds.update = () => {};
      for (const c of traffic.sim.cars) Object.assign(c, { x: 0, z: 0, v: 0 });
      for (const p of peds.list) (p.holder ?? p.obj).position.set(0, 0, 0);
      window.__parked = playerVehicles.list.filter(v => v !== vehicleSystem.driving.vehicle).map(v => ({ v, x: v.x, z: v.z, heading: v.heading, model: v.model }));
      window.__park = stay => { for (const { v, ...at } of __parked) Object.assign(v, stay ? at : { x: 0, z: 0 }, { speed: 0 }); };
    });
    const stand = await page.evaluate(() => __parked.map(({ x, z, model }) => ({ x, z, model })));
    for (const [i, c] of CAR_SPAWNS.entries()) if (i) assert.ok(stand.some(p => p.model === carModel(i) && Math.hypot(p.x - c.x, p.z - c.z) < .5), `${carModel(i)} is not parked at ${c.x}, ${c.z}`);
    await page.evaluate(`window.__ground = (${groundOf})(-.5, .5)`);
    await page.evaluate(drivers);
    if (process.env.TRACE) await page.evaluate(() => { window.__trace = []; });
    await page.evaluate(() => __fast.on());
    const all = [];
    const run = async (model, line, options) => {
      const began = Date.now();
      const r = await page.evaluate(([model, line, options]) => {
        const v = __nc.vehicleSystem.driving.vehicle;
        v.model = model; delete v.maxSpeed;
        return __drive.along(line, options);
      }, [model, line, options]);
      console.log(`${options.name}: ${r.metres} m in ${r.seconds} s of play (${((Date.now() - began) / 1000).toFixed(0)} s here), up to ${r.fastest} m/s, at most ${r.off} m off the lane on a straight, ${r.found.length} faults`);
      for (const f of r.found) console.log('  ', f.what, 'at', f.x, f.z, 'leg', f.leg);
      all.push(...r.found);
      return r;
    };

    // ---- a sedan over the whole city ----
    const legs = everyStretch(plan), stretches = new Set(legs.map(l => `${l.n.i},${l.n.j},${l.d}`)), kinds = new Map();
    assert.equal(stretches.size, 2 * plan.edgeMidpoints().length, 'every stretch, both ways');
    legs.forEach((l, k) => {
      const next = legs[(k + 1) % legs.length], kind = `${{ 2: 'corner', 3: 'T', 4: 'crossing' }[l.to.degree]} ${turnOf(l.d, next.d)}`;
      kinds.set(kind, (kinds.get(kind) ?? 0) + 1);
    });
    console.log(`${stretches.size} directed stretches between ${NODES.size} junctions: ${[...kinds].map(([k, n]) => `${k} ${n}`).join(', ')}`);
    for (const kind of ['corner left', 'corner right', 'T straight', 'T left', 'T right', 'crossing straight', 'crossing left', 'crossing right']) assert.ok(kinds.get(kind), 'no ' + kind);
    const points = legs.map(l => ({ x: l.n.x, z: l.n.z, d: l.d }));
    points.push({ ...points[0], d: legs.at(-1).d });
    // it starts in the middle of its first stretch
    points[0] = { x: points[0].x + DIRS[points[0].d][0] * 28, z: points[0].z + DIRS[points[0].d][1] * 28, d: points[0].d };
    points.at(-1).d = legs.at(-1).d;
    await run('NormalCar1', laneLine(points, DIRS, 3, 6.5), { name: 'sedan, every street' });
    if (process.env.TRACE) console.log(JSON.stringify(await page.evaluate(() => window.__trace.filter((_, i) => i % 15 === 0))));

    // ---- the parked vehicles: a bus passes each new one and the kerb of the dealer, and each pulls out by itself ----
    const pass = ({ x, z, heading }) => {                  // the lane beside a place at the kerb, the way it faces
      const dx = Math.round(Math.sin(heading)), dz = Math.round(Math.cos(heading));
      const road = dx ? z : x, middle = [-140, -84, -28, 28, 84, 140].reduce((a, b) => (Math.abs(b - road) < Math.abs(a - road) ? b : a));
      const lane = middle + Math.sign(road - middle) * 3;
      return { on: t => (dx ? { x: x + dx * t, z: lane } : { x: lane, z: z + dz * t }), x, z, ahead: t => ({ x: x + dx * t, z: z + dz * t }) };
    };
    const special = CAR_SPAWNS.slice(FIRST_NEW), kerb = Object.entries(DELIVERY).map(([id, at]) => ({ ...at, model: { city: 'NormalCar1', ridge: 'SUV', vector: 'SportsCar', dart: 'Compact', volt: 'Bike', hauler: 'BoxTruck' }[id] }));
    for (const at of special) await run('CityBus', rounded([pass(at).on(-18), pass(at).on(18)], 2), { name: `bus, past the parked ${at.model}`, top: 9, straight: 5, look: 6 });
    await page.evaluate(() => __park(false));
    for (const [where, list] of [['its place', special], ['the dealer', kerb]]) for (const at of list) {
      const way = pass(at);
      await run(at.model, rounded([at, way.ahead(3), way.on(15), way.on(24)], 4, { free: true }), { name: `${at.model}, out from ${where}`, top: 7, corner: 5, look: 5 });
    }

    // ---- into the parking lot of the park and out again, by both entrances, from both sides ----
    const [[a0, a1], [b0, b1]] = LOT_ENTRANCES, first = (a0 + a1) / 2, second = (b0 + b1) / 2, aisle = -155.4;
    const lot = (name, points) => run('NormalCar1', rounded(points.map(([x, z]) => ({ x, z })), 4, { free: true }), { name, top: 9, corner: 5, look: 3 });
    await lot('sedan, parking lot southbound', [[-143, 32], [-143, first], [aisle, first], [aisle, second], [-143, second], [-143, 76]]);
    await lot('sedan, parking lot northbound', [[-137, 78], [-137, second], [aisle, second], [aisle, first], [-137, first], [-137, 32]]);

    // ---- the long classes: the four corners of the ring and round the tightest blocks, both ways ----
    const around = (i0, j0, i1, j1, back) => {
      const ring = [[i0, j0, 0], [i1, j0, 1], [i1, j1, 2], [i0, j1, 3]], other = [[i0, j0, 1], [i0, j1, 0], [i1, j1, 3], [i1, j0, 2]], way = back ? other : ring;
      const at = way.map(([i, j, d]) => ({ x: NODES.get(`${i},${j}`).x, z: NODES.get(`${i},${j}`).z, d }));
      const [x, z] = DIRS[at[0].d];                        // from the middle of its first side, round and back to it
      return laneLine([{ x: at[0].x + x * 28, z: at[0].z + z * 28, d: at[0].d }, ...at.slice(1), at[0], { x: at[0].x + x * 28, z: at[0].z + z * 28, d: at[0].d }], DIRS, 2, 8);
    };
    const is = [...NODES.values()].map(n => n.i), low = Math.min(...is), high = Math.max(...is);
    for (const model of ['CityBus', 'BoxTruck']) {
      const { cls, top } = specOf({ model });
      for (const back of [false, true]) {
        const way = back ? 'left' : 'right';
        await run(model, around(low, low, high, high, back), { name: `${cls}, round the ring, ${way} turns`, top: Math.min(12, top), corner: 5, straight: 5, look: 6 });
        await run(model, around(1, 1, 2, 2, back), { name: `${cls}, round one block of the core, ${way} turns`, top: 9, corner: 4.5, straight: 5, look: 6 });
        await run(model, around(low, high - 1, low + 1, high, back), { name: `${cls}, round the corner block, ${way} turns`, top: 9, corner: 4.5, straight: 5, look: 6 });
      }
    }

    // ---- along the line the game itself draws ----
    for (const [name, x, z] of [['Meridian Motors', FRONTS.Meridian_Motors.x, FRONTS.Meridian_Motors.z], ['Meridian Bank', FRONTS.Meridian_Bank.x, FRONTS.Meridian_Bank.z], ['Riverside Park', -158, second]]) {
      const line = await page.evaluate(([name, x, z]) => {
        Object.assign(__nc.vehicleSystem.driving.vehicle, { model: 'NormalCar1', x: 3, z: 50, heading: Math.PI, speed: 0 });
        __fast.frame(); __nc.setWaypoint({ name, x, z });
        for (let i = 0; i < 10; i++) __fast.frame();
        return __nc.route().map(p => ({ x: p.x, z: p.z }));
      }, [name, x, z]);
      const last = line.at(-1);
      assert.ok(Math.hypot(last.x - x, last.z - z) < 14, `the line to ${name} ends ${Math.hypot(last.x - x, last.z - z).toFixed(1)} m short of it`);
      if (!plan.onRoad(last.x, last.z) && name !== 'Riverside Park') line.pop();   // the last metres are on foot
      const end = line.findIndex((p, i) => i && Math.hypot(p.x - line[i - 1].x, p.z - line[i - 1].z) > .01);
      const drive = rounded(line.slice(Math.max(0, end - 1)).filter((p, i, all) => !i || Math.hypot(p.x - all[i - 1].x, p.z - all[i - 1].z) > 1), 7, { free: true });
      await run('NormalCar1', drive, { name: `sedan, the GPS line to ${name}`, top: 13, corner: 6 });
      const left = await page.evaluate(([x, z]) => Math.hypot(__nc.vehicleSystem.driving.vehicle.x - x, __nc.vehicleSystem.driving.vehicle.z - z), [x, z]);
      assert.ok(left < 15, `${name}: the car ends ${left.toFixed(1)} m away`);
      await page.evaluate(() => __nc.setWaypoint(null));
    }
    // ---- can it fail? A thing in the way that nobody told it about, and a hole in the road ----
    const street = [{ x: 3, z: 78, d: 3 }, { x: 3, z: 34, d: 3 }].map(p => ({ ...p, x: NODES.get('2,2').x + 3 }));
    const control = async (name, before, after, expected) => {
      await page.evaluate(before);
      const r = await run('NormalCar1', laneLine(street, DIRS, 0, 6), { name });
      await page.evaluate(after);
      assert.ok(r.found.some(f => expected.test(f.what)), `${name}: not noticed`);
      all.length -= r.found.length;
    };
    const spare = "__nc.playerVehicles.list.find(v => v !== __nc.vehicleSystem.driving.vehicle)";
    await control('control, something in the way', `Object.assign(${spare}, { x: ${street[0].x}, z: 56 })`, `Object.assign(${spare}, { x: 0, z: 0 })`, /^hit/);
    await control('control, a hole in the road', `window.__solid = __ground.has; __ground.has = (x, z) => Math.abs(z - 56) > 2 && __solid(x, z)`, '__ground.has = __solid', /^no road/);

    assert.deepEqual(errors, [], 'page errors: ' + errors.join('; '));
    assert.equal(all.length, 0, `${all.length} faults on the road`);
    console.log('PASS drive-every-street-browser');
  } finally {
    await browser.close();
  }
})().catch(e => { console.error('FAIL drive-every-street-browser:', e.message, errors.slice(0, 3)); process.exit(1); });
