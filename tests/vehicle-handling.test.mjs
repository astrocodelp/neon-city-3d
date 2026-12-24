import test from 'node:test';
import assert from 'node:assert/strict';
import { createVehicleSystem } from '../js/vehicle-system.js';
import { power, LIMP } from '../js/car-wear.js';
import { CLASSES, MODELS, NONE } from '../js/vehicle-classes.js';

const DT = 1 / 60;
const modelOf = cls => Object.keys(MODELS).find(m => MODELS[m].cls === cls);
const drive = (cls, speed = 0, over = {}) => {
  const car = { model: modelOf(cls), x: 0, z: 0, heading: 0, speed, ...over }, system = createVehicleSystem();
  assert.ok(system.enter(car, car).ok);
  const tick = input => { const m = system.step(input, DT); car.x += m.dx; car.z += m.dz; };
  return { car, system, tick, run(input, seconds) { for (let t = 0; t < seconds - 1e-9; t += DT) tick(input); return car; } };
};
// The circle driven with the wheel hard over at a steady speed.
function radius(cls, speed) {
  const { car, tick } = drive(cls, speed);
  for (let i = 0; i < 120; i++) { car.speed = speed; tick({ left: true }); }
  return speed / car.turnNow;
}
function stopping(cls) {
  const { car, tick } = drive(cls, Math.min(20, CLASSES[cls].top));
  while (car.speed) tick({ brake: true });
  return car.z;
}
function toTop(cls) {
  const { car, tick } = drive(cls);
  let t = 0;
  while (car.speed < CLASSES[cls].top && t < 20) { tick({ forward: true }); t += DT; }
  return t;
}

test('a car without a class follows the path recorded before there were classes', () => {
  // x, z, heading, speed after each 120 of 600 steps of throttle, slides, a crash, a scrape and reverse.
  const recorded = [
    [15.545357227907052, 19.136829214880308, 1.2368802226649407, 24.899999999999956],
    [59.92403554398746, 35.480344263853105, 0.5217117116872985, 19.704374127341648],
    [69.67161662842305, 51.71613489729112, 0.5099943689884985, 5.200000000000002],
    [78.55268970001953, 72.04675895342275, -0.7532402828166421, 11.375598528427956],
    [60.92077457945715, 90.88137890040342, -0.7748717732897785, -2.799669177540788]];
  const car = { x: 0, z: 0, heading: .3, speed: 0 }, system = createVehicleSystem(), path = [];
  system.enter(car, car);
  for (let i = 0; i < 600; i++) {
    const move = system.step({
      forward: i < 260 || (i > 330 && i < 520), back: i >= 560,
      brake: (i >= 200 && i < 230) || (i >= 260 && i < 275) || (i >= 430 && i < 470),
      left: i >= 60 && i < 130, right: i >= 430 && i < 470, steer: i >= 150 && i < 230 ? -.6 : 0,
    }, i % 7 ? 1 / 60 : 1 / 48);
    car.x += move.dx; car.z += move.dz;
    if (i === 300) system.collision(9);
    if (i === 400) system.scrape({ keep: .8, heading: car.heading + .3, impact: 5 }, DT, () => true);
    if (i % 120 === 119) path.push([car.x, car.z, car.heading, car.speed]);
  }
  assert.deepEqual(path, recorded);
});

test('every class reaches its own top speed in five seconds and holds it', () => {
  for (const [cls, s] of Object.entries(CLASSES)) assert.ok(Math.abs(drive(cls).run({ forward: true }, 5).speed / s.top - 1) < .02, cls);
});

test('turning circles are the ones in the plan, tight at a walk and wide at speed', () => {
  const plan = { compact: [1.6, 13.3], sedan: [1.6, 13.9], suv: [1.8, 15.1], sports: [1.5, 12.4], taxi: [1.7, 14.1], police: [1.5, 12.8],
    motorcycle: [1.5, 12.6], ambulance: [4.6, 16.9], truck: [6.2, 19.8], fire: [6.6, 19.8], bus: [7, 21] };
  for (const [cls, [slow, fast]] of Object.entries(plan)) {
    assert.ok(Math.abs(radius(cls, 2.5) / slow - 1) < .06, `${cls} at 2.5: ${radius(cls, 2.5)}`);
    assert.ok(Math.abs(radius(cls, 15) / fast - 1) < .05, `${cls} at 15: ${radius(cls, 15)}`);
  }
});

test('a long vehicle never turns inside its circle, forwards or backwards', () => {
  for (const cls of ['ambulance', 'truck', 'fire', 'bus']) {
    for (const input of [{ forward: true, left: true }, { back: true, right: true }]) {
      const { car, tick } = drive(cls);
      for (let i = 0; i < 300; i++) {
        tick(input);
        if (car.speed) assert.ok(Math.abs(car.speed / car.turnNow) >= CLASSES[cls].tight - 1e-9 || !car.turnNow, cls);
      }
    }
  }
});

test('heavy vehicles do not slide, a motorcycle slides less than a sports car', () => {
  const slid = cls => { const { car, run } = drive(cls, 16); run({ brake: true, left: true }, .5); return car; };
  for (const cls of ['truck', 'fire', 'bus']) { assert.equal(slid(cls).slide, 0, cls); assert.equal(slid(cls).charge ?? 0, 0); }
  // How much harder it turns while it slides, at the same speed.
  const gain = cls => {
    const turn = input => { const { car, tick } = drive(cls); for (let i = 0; i < 90; i++) { car.speed = 15; tick({ brake: true, left: true, ...input }); } return car.turnNow; };
    return turn({}) / turn({ assisted: true });
  };
  assert.ok(gain('sports') > gain('sedan') && gain('sedan') > gain('motorcycle') && gain('motorcycle') > 1.2);
});

test('braking distance: sports, sedan, truck in that order, all within the plan', () => {
  assert.ok(stopping('sports') < stopping('sedan') && stopping('sedan') < stopping('truck'));
  for (const [cls, s] of Object.entries(CLASSES)) {
    const metres = Math.min(20, s.top) ** 2 / 2 / s.brake;
    assert.ok(Math.abs(stopping(cls) - metres) < .4, `${cls}: ${stopping(cls)} against ${metres}`);
  }
});

test('upgrades and dealer cars still set their own top speed', () => {
  assert.equal(drive('sports', 0, { maxSpeed: 36 }).run({ forward: true }, 5).speed, 36);
});

test('a damaged vehicle loses power in steps; one without a class only at the very end', () => {
  const s = CLASSES.sedan;
  const steps = [100, 71, 46, 45, 26, 25, 1, 0].map(h => power(h, s));
  for (let i = 1; i < steps.length; i++) assert.ok(steps[i].accel <= steps[i - 1].accel && steps[i].top <= steps[i - 1].top);
  assert.deepEqual([power(46, s).top, power(45, s).top, power(25, s).top, power(0, s).top], [1, .93, .82, LIMP]);
  assert.deepEqual([power(1, NONE), power(0, NONE), power(undefined, s)], [{ accel: 1, top: 1 }, { accel: 1, top: LIMP }, { accel: 1, top: 1 }]);
  assert.ok(Math.abs(drive('truck', 0, { health: 20 }).run({ forward: true }, 6).speed - 19 * .82) < 1e-9);
});

test('the picture and the sound are told what the vehicle does', () => {
  const { car, run, system } = drive('sedan');
  run({ forward: true, left: true }, .5);
  assert.ok(car.accelNow > 10 && car.turnNow > 0 && !car.braking && !car.reversing);
  run({ back: true }, .1); assert.ok(car.braking && car.accelNow < 0);
  run({ back: true }, 2); assert.ok(car.reversing && !car.braking);
  system.exit(car, {}, () => ({ x: 3, z: 0 }));
  assert.deepEqual([car.accelNow, car.turnNow, car.braking, car.reversing], [0, 0, false, false]);
});

if (process.env.TABLE) for (const cls of Object.keys(CLASSES)) {
  console.log(`| ${cls} | ${toTop(cls).toFixed(2)} | ${CLASSES[cls].top} (${Math.round(CLASSES[cls].top * 3.6)}) | ${stopping(cls).toFixed(1)} | ${radius(cls, 2.5).toFixed(1)} | ${radius(cls, 15).toFixed(1)} |`);
}
