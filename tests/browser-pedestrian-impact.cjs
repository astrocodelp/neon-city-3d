// People hit by the car: they fall, get up and run; officers at work are left out; a getaway still ends.
// Usage: npm run test:e2e -- browser-pedestrian-impact   (SHOT_DIR=... adds pictures with WebGL)
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ['--no-sandbox', '--enable-unsafe-swiftshader'] });
  const errors = [];
  const open = async query => {
    const p = await browser.newPage({ viewport: { width: 1100, height: 700 } });
    p.setDefaultTimeout(90000);
    p.on('pageerror', error => errors.push(error.message));
    await p.goto((process.env.BASE_URL || 'http://127.0.0.1:8099') + query);
    await p.waitForFunction(() => window.__nc?.playerVehicles?.ready && !document.querySelector('#startBtn').disabled);
    await p.click('#startBtn');
    await p.waitForFunction(() => window.__ncGameplay && !__nc.session.blocked);
    await p.evaluate(() => { document.querySelector('.ai-skip')?.click(); __nc.heists.abandon(); });
    return p;
  };
  try {
    const p = await open('/?debug&nogl&seed=901');
    const result = await p.evaluate(() => {
      const { peds, traffic, playerVehicles, vehicleSystem, wanted, gameEvents, state } = __nc;
      const { updateVehicle, updateCombat } = __ncGameplay;
      const people = [], crimes = [], crashes = [];
      gameEvents.on('vehicle:person', c => people.push(c.impact > 10));
      gameEvents.on('vehicle:collision', c => crashes.push(c.type));
      gameEvents.on('crime', c => crimes.push(c.type));
      for (const c of [...traffic.sim.cars, ...playerVehicles.list]) Object.assign(c, { x: 85, z: 85 });
      for (const actor of peds.list) actor.holder.position.set(60, .4, 60);
      const patrols = peds.list.filter(a => a.police), [pedestrian, witness] = peds.list.filter(a => !a.police), [cop, working] = patrols;
      const money = state.money, health = pedestrian.health;
      const v = playerVehicles.list[0];
      Object.assign(v, { x: -12, z: -25, heading: Math.PI / 2, speed: 22, occupied: false });
      if (!vehicleSystem.enter(v, v).ok) throw new Error('Driver seat unavailable');
      const dent = v.health;
      working.duty = true;
      pedestrian.holder.position.set(-8.6, 0, -25);
      working.holder.position.set(-8.6, 0, -24.4);
      witness.holder.position.set(-7, 0, -19);
      for (let i = 0; i < 6 && !pedestrian.knockdown; i++) updateVehicle(.05);
      const first = { down: !!pedestrian.knockdown, intent: pedestrian.intent, bystander: witness.intent, onDuty: !!working.knockdown, stars: wanted.stars };
      working.duty = false; working.holder.position.set(60, .4, 60);
      const age = pedestrian.knockdown?.age;
      updateCombat(.05, true);
      const paused = age === pedestrian.knockdown?.age;
      cop.holder.position.set(v.x + 3.6, 0, v.z);
      v.speed = 20;
      for (let i = 0; i < 6 && !cop.knockdown; i++) updateVehicle(.05);
      v.speed = 0;
      for (let i = 0; i < 18; i++) updateCombat(.05, false);
      peds.draw(.05);
      const both = [pedestrian, cop];
      const fallen = both.every(a => a.incapacitated && a.holder.rotation.x < -1.5);
      for (let i = 0; i < 70; i++) updateCombat(.05, false);
      const up = both.every(a => !a.incapacitated && !a.dead && !a.knockdown && a.holder.rotation.x === 0);
      return { first, paused, fallen, up, runs: pedestrian.intent, officer: cop.intent !== 'run' && cop.intent !== 'down',
        people, crimes, crashes, paid: state.money - money, hurt: pedestrian.health - health, dent: v.health - dent };
    });
    assert.deepEqual(result, {
      first: { down: true, intent: 'down', bystander: 'run', onDuty: false, stars: result.first.stars }, paused: true, fallen: true, up: true,
      runs: 'run', officer: true, people: [true, true], crimes: ['ped-hit', 'ped-hit'], crashes: [], paid: 0, hurt: 0, dent: 0,
    });
    console.log('PASS they fall, wait while paused, get up; no money, no wounds, no dent, officers at work left out');

    // The crowd is brought back near the player once a second; whoever is down stays where they fell.
    const far = await p.evaluate(async () => {
      const { peds, camera } = __nc;
      const i = peds.list.findIndex((a, n) => !a.police && !a.intent && n > 6), a = peds.list[i], ped = peds.sim.peds[i];
      a.incapacitated = true; a.intent = 'down'; ped.resting = true;
      a.knockdown = { age: 1.3, energy: 0, joints: [], yaw: 0, order: 'XYZ', turn: 0, vx: 0, vz: 0 };
      const hold = setInterval(() => { a.knockdown.age = 1.3; }, 30);
      if (!peds.sim.relocate(ped, (x, z) => Math.hypot(x - camera.position.x, z - camera.position.z) > 110)) throw new Error('nowhere far');
      a.holder.position.set(ped.x, 0, ped.z);
      ped.v = 0;
      const { loop, s, x } = ped;
      await new Promise(done => setTimeout(done, 3500));
      clearInterval(hold);
      return [ped.loop === loop, ped.s === s, a.holder.position.x === x];
    });
    assert.deepEqual(far, [true, true, true]);
    console.log('PASS a person who is down is not moved away by the crowd');

    // Fifteen seconds out of sight clear the stars, whoever was hit on the way: every getaway can end.
    const calm = await p.evaluate(() => {
      const { wanted } = __nc;
      wanted.addCrime('ped-hit'); wanted.addCrime('ped-hit'); wanted.addCrime('ped-hit');
      const stars = wanted.stars;
      let t = 0;
      while (wanted.stars && t < 60) { wanted.update(.25); t += .25; }
      return { stars, t };
    });
    assert.ok(calm.stars > 0 && calm.t < 20, JSON.stringify(calm));
    console.log('PASS the stars of a hit clear out of sight');
    await p.close();

    if (process.env.SHOT_DIR) {
      const g = await open('/?debug&seed=901');
      for (const [name, steps] of [['person-flying', 5], ['person-down', 26], ['person-rising', 65]]) {
        await g.evaluate(steps => {
          const { peds, traffic, playerVehicles, camera } = __nc, { updateCombat, vehicleSystem, updateVehicle, exitVehicle } = __ncGameplay;
          __nc.heists.abandon();
          for (const c of [...traffic.sim.cars, ...playerVehicles.list]) Object.assign(c, { x: 85, z: 85 });
          const person = peds.list.filter(a => !a.police)[2], v = playerVehicles.list[0];
          while (person.knockdown) updateCombat(.05, false);
          person.intent = null;
          Object.assign(v, { x: -12, z: -25, heading: Math.PI / 2, speed: 18, occupied: false });
          const seat = vehicleSystem.enter(v, v);
          if (!seat.ok) throw new Error(seat.reason);
          person.holder.position.set(-8, 0, -25);
          for (let i = 0; i < 8 && !person.knockdown; i++) updateVehicle(.05);
          v.speed = 0;
          exitVehicle(true);
          for (let i = 0; i < steps; i++) updateCombat(.05, false);
          const at = person.holder.position, age = person.knockdown.age;
          camera.position.set(at.x + 2.6, 1.7, at.z + 2.6); camera.lookAt(at.x, .5, at.z);
          clearInterval(window.__hold); // the picture takes a while: keep them at that moment
          window.__hold = setInterval(() => { if (person.knockdown) person.knockdown.age = age; }, 0);
        }, steps);
        await g.waitForTimeout(700);
        await g.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png` });
        await g.evaluate(() => clearInterval(window.__hold));
      }
    }
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
