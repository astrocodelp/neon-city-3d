// Motorcycles in the game: a rider is shot off, one is run into, the player comes off in a crash and gets back on.
// Usage: npm run test:e2e -- motorcycle-browser   (SHOT_DIR=... adds pictures with WebGL)
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

(async () => {
  const shots = process.env.SHOT_DIR, errors = [];
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ['--no-sandbox', '--enable-unsafe-swiftshader'] });
  try {
    const p = await browser.newPage({ viewport: { width: 1100, height: 700 } });
    p.setDefaultTimeout(90000);
    p.on('pageerror', error => errors.push(error.message));
    const shot = async name => { if (shots) await p.screenshot({ path: `${shots}/${name}.png` }); };
    await p.goto((process.env.BASE_URL || 'http://127.0.0.1:8099') + '/?debug&seed=901' + (shots ? '&quality=high' : '&nogl'));
    await p.waitForFunction(() => window.__nc?.playerVehicles?.ready && !document.querySelector('#startBtn').disabled);
    await p.click('#startBtn');
    await p.waitForFunction(() => window.__ncGameplay && !__nc.session.blocked);
    // A rider in the traffic, 9 m in front of the player.
    const aim = () => p.evaluate(() => {
      document.querySelector('.ai-skip')?.click(); __nc.heists.abandon();
      const { traffic, camera } = __nc, bike = traffic.sim.cars.find(c => c.model === 'Bike');
      window.bike = bike; bike.v = 6;
      camera.position.set(bike.x + bike.hx * 9 + bike.hz * 1.5, 2.1, bike.z + bike.hz * 9 - bike.hx * 1.5);
      camera.lookAt(bike.x, 1.2, bike.z);
      return { id: bike.id, cars: traffic.sim.cars.length };
    });
    const { id, cars } = await aim();
    await shot('1-rider');
    const hit = await p.evaluate(() => {
      const { combat, fireWeapon, peds } = __ncGameplay, { traffic, camera } = __nc;
      camera.lookAt(bike.x, 1.2, bike.z);
      __ncGameplay.player.x = camera.position.x; __ncGameplay.player.z = camera.position.z;
      combat.equip(true); fireWeapon();
      const down = peds.list.filter(a => a.knockdown);
      return { gone: !traffic.sim.cars.includes(bike), lockstep: traffic.sim.cars.length === traffic.cars.length, down: down.length,
        near: down.every(a => Math.hypot(a.holder.position.x - bike.x, a.holder.position.z - bike.z) < 3), health: down[0]?.health };
    });
    assert.deepEqual({ ...hit, health: hit.health < 100 }, { gone: true, lockstep: true, down: 1, near: true, health: true });
    await p.waitForTimeout(700); await shot('2-shot-off');
    const lying = await p.evaluate(bikeId => {
      const v = __nc.playerVehicles.list.find(c => c.id === 'traffic-' + bikeId);
      return { fallen: Math.abs(v.fallen), occupied: v.occupied, slid: Math.hypot(v.x - bike.x, v.z - bike.z) > .5 };
    }, id);
    assert.deepEqual(lying, { fallen: 1, occupied: false, slid: true });
    assert.equal(await p.evaluate(() => __nc.traffic.sim.cars.length), cars - 1);
    await p.waitForFunction(() => __ncGameplay.peds.list.every(a => !a.knockdown || a.dead), null, { timeout: 60000 });
    console.log('PASS a rider is shot off: they fall, get up; the motorcycle slides on alone');

    const crash = await p.evaluate(() => {
      const { peds, updateVehicle, state } = __ncGameplay, { traffic, playerVehicles, vehicleSystem } = __nc;
      const rider = traffic.sim.cars.find(c => c.model === 'Bike');
      if (!rider) return null;
      for (const c of [...traffic.sim.cars, ...playerVehicles.list]) if (c !== rider) Object.assign(c, { x: 85, z: 85 });
      const v = playerVehicles.list.find(c => c.model === 'NormalCar1'), health = state.health;
      Object.assign(v, { x: rider.x - rider.hx * 6, z: rider.z - rider.hz * 6, heading: Math.atan2(rider.hx, rider.hz), speed: 24, occupied: false });
      rider.v = 0;
      vehicleSystem.enter(v, v);
      for (let i = 0; i < 20 && traffic.sim.cars.includes(rider); i++) { v.speed = Math.max(v.speed, 20); updateVehicle(.03); }
      const out = { off: !traffic.sim.cars.includes(rider), down: peds.list.some(a => a.knockdown), driver: vehicleSystem.driving?.vehicle === v, health: state.health - health };
      v.speed = 0; vehicleSystem.reset();
      return out;
    });
    if (crash) assert.deepEqual({ ...crash, health: 0 }, { off: true, down: true, driver: true, health: 0 });
    console.log(crash ? 'PASS a car runs into a rider: they come off, the driver stays in' : 'SKIP only one motorcycle in this traffic');

    // The player: into a parked truck at speed.
    const fell = await p.evaluate(() => {
      const { updateVehicle, state } = __ncGameplay, { playerVehicles, vehicleSystem, traffic, camera } = __nc;
      const mine = playerVehicles.list.find(c => c.id.startsWith('car-') && c.model === 'Bike'), wall = playerVehicles.list.find(c => c.model === 'BoxTruck');
      for (const c of [...traffic.sim.cars, ...playerVehicles.list]) Object.assign(c, { x: 85, z: 85 });
      Object.assign(mine, { x: -20, z: -25, heading: Math.PI / 2, speed: 0 }); Object.assign(wall, { x: 0, z: -25, heading: 0 });
      window.mine = mine; state.health = 100;
      vehicleSystem.enter(mine, mine);
      for (let i = 0; i < 30; i++) updateVehicle(.03); // crashes count once in 0.65 s: the last one is over
      Object.assign(mine, { x: -5, speed: 25 });
      let lean = 0;
      for (let i = 0; i < 60 && vehicleSystem.driving; i++) { updateVehicle(.03); lean = mine.lean; }
      return { off: !vehicleSystem.driving, lean, fallen: Math.abs(mine.fallen), hurt: state.health < 95 && state.health >= 1, far: Math.hypot(camera.position.x - mine.x, camera.position.z - mine.z) < 8 };
    });
    assert.deepEqual(fell, { off: true, lean: 0, fallen: 1, hurt: true, far: true });
    await p.waitForFunction(() => __nc.camera.position.y < 1.3); // lying down
    await shot('3-player-down');
    await p.waitForFunction(() => __nc.camera.position.y > 2 && __nc.camera.rotation.z === 0);
    await shot('4-up-again');
    const on = await p.evaluate(() => {
      const { camera, vehicleSystem } = __nc;
      camera.position.set(mine.x - 1.5, camera.position.y, mine.z);
      __ncGameplay.enterVehicle(mine);
      return [vehicleSystem.driving?.vehicle === mine, mine.fallen === undefined];
    });
    assert.deepEqual(on, [true, true]);
    if (shots) {
      await p.evaluate(() => { for (const c of __nc.playerVehicles.list) if (c !== mine) c.x = 200; Object.assign(mine, { x: -75, z: -25, heading: Math.PI / 2, speed: 18, health: 100 }); });
      await p.keyboard.down('w'); await p.keyboard.down('a'); await p.waitForFunction(() => Math.abs(mine.lean) > .6); await p.evaluate(() => { __nc.freeze = true; }); await shot('5-lean'); await p.keyboard.up('a'); await p.keyboard.up('w');
    }
    console.log('PASS the player comes off in a crash, lies a moment, stands up and gets back on');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exit(1); });
