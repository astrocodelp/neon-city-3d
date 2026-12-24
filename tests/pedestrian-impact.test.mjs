import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AnimationMixer, Box3, Group } from '../js/three.module.js';
import { GLTFLoader } from '../js/GLTFLoader.js';
import { advanceKnockdown, CRIME_EVERY, sweepPeople } from '../js/pedestrian-impact.js';
import { CLASSES, MODELS, specOf } from '../js/vehicle-classes.js';

const clear = () => true, free = (x, z) => [x, z];
const person = (x, z, extra = {}) => {
  const holder = new Group();
  holder.position.set(x, .4, z);
  return { holder, route: { x, z }, ...extra };
};
const getUp = (p, collide = free) => { let t = 0; while (p.knockdown && t < 10) { advanceKnockdown(p, .05, collide); t += .05; } return t; };

test('either bumper sweeps the whole step, knocks a person down once and scares who sees it', () => {
  for (const way of [1, -1]) {
    const car = { x: 7 * way, z: 0, heading: Math.PI / 2, speed: 24 * way }, from = { ...car, x: -car.x };
    const target = person(0, .6), observer = person(0, 3), hidden = person(0, -4), far = person(0, 20), filming = person(1, 4, { intent: 'film' });
    const all = [target, observer, hidden, far, filming], hits = [];
    for (let i = 0; i < 2; i++) sweepPeople(from, car, all, a => a.z !== -4, hit => hits.push(hit), 100);
    assert.equal(hits.length, 1);
    assert.deepEqual([hits[0].type, hits[0].target, hits[0].counts, hits[0].impact], ['ped-hit', target, true, 24]);
    assert.ok(Math.abs(car.speed - way * 24 * .91) < 1e-9);
    assert.equal(observer.intent, 'run');
    assert.equal(filming.intent, 'film', 'a witness on the phone goes on');
    for (const p of [hidden, far]) assert.equal(p.intent, undefined);
    advanceKnockdown(target, .05, free);
    assert.ok(target.holder.position.x * way > 0, 'pushed along');
    assert.ok(target.holder.position.z > .6, 'and out of the way');
  }
});

test('creeping, standing, backing off, a wall between and somebody already down do nothing', () => {
  const from = { x: 0, z: 0, heading: 0 }, car = { ...from, z: .2, speed: 8 }, p = person(0, 2.6);
  for (const [to, sees] of [[{ ...car, speed: 1 }, clear], [{ ...car, z: 0 }, clear], [{ ...car, z: -.3 }, clear], [car, () => false]]) {
    sweepPeople(from, to, [p], sees, assert.fail, 0);
  }
  sweepPeople(from, car, [person(1.5, .1), person(0, 2, { incapacitated: true })], clear, assert.fail, 0);
  assert.equal(p.knockdown, undefined);
});

test('whoever the game needs on their feet is passed by', () => {
  const from = { x: 0, z: -3, heading: 0, speed: 20 }, car = { ...from, z: 3 };
  const needed = [{ duty: true, police: true }, { ticketing: true, police: true }, { nonLethal: true }, { def: { name: 'Mara' } }].map(extra => person(0, 0, extra));
  sweepPeople(from, car, needed, clear, assert.fail, 0);
  for (const p of needed) assert.equal(p.incapacitated, undefined);
  assert.equal(car.speed, 20);
});

test('a wall that stops the car in the same step does not save the person in between', () => {
  const p = person(0, 2), hits = [];
  sweepPeople({ x: 0, z: 0, heading: 0, speed: 18 }, { x: 0, z: .9, heading: 0, speed: -.4 }, [p], clear, hit => hits.push(hit), 0);
  assert.equal(hits[0].impact, 18);
});

test('reach and lost speed follow the class of the vehicle', () => {
  for (const [model, { cls }] of Object.entries(MODELS)) {
    const s = CLASSES[cls], from = { x: 0, z: 0, heading: 0, model, speed: 15 };
    const run = at => { const car = { ...from, z: .5 }, p = person(...at); sweepPeople(from, car, [p], clear, () => {}, 0); return [!!p.knockdown, car.speed]; };
    const [hit, speed] = run([0, s.half + s.r + .28 + .4]);
    assert.ok(hit, model + ' reaches its front');
    assert.equal(run([0, s.half + s.r + .28 + .6])[0], false, model + ' no further');
    assert.equal(run([s.r + .28 + .05, .2])[0], false, model + ' no wider');
    assert.ok(speed >= 15 * .91 - 1e-9 && speed < 15, model);
    if (s.mass > 1400) assert.ok(speed > 15 * .91, model + ' is heavy');
  }
  assert.equal(specOf({}).mass, 1400);
});

test('the same person is a crime once in six seconds', () => {
  const p = person(0, 0), seen = [];
  const hit = now => sweepPeople({ x: p.holder.position.x, z: p.holder.position.z - 2, heading: 0, speed: 12 },
    { x: p.holder.position.x, z: p.holder.position.z, heading: 0, speed: 12 }, [p], clear, h => seen.push(h.counts), now);
  for (const now of [50, 50 + CRIME_EVERY - .5, 50 + CRIME_EVERY + .1]) { hit(now); getUp(p); }
  assert.deepEqual(seen, [true, false, true]);
});

test('people are up again in about four seconds and run, also out of a wall; a patrol walks back', () => {
  for (const speed of [3, 40]) for (const police of [false, true]) {
    const p = person(0, 2.7, { police, health: 100 }), from = { x: 0, z: 0, heading: 0 };
    sweepPeople(from, { ...from, z: .5, speed }, [p], clear, hit => assert.equal(hit.type, 'ped-hit'), 0);
    assert.equal(p.route.resting, true);
    const t = getUp(p, (x, z) => [x, Math.min(3, z)]);
    assert.ok(t > 2.8 && t < 4.3, String(t));
    assert.ok(p.holder.position.z <= 3);
    assert.deepEqual([p.incapacitated, p.provoked, p.health, p.dead, p.route.resting, p.intent],
      [false, false, 100, undefined, false, police ? 'return' : 'run']);
    assert.equal(p.holder.rotation.x, 0);
  }
});

test('the real body lies on the road with bent knees and gets every joint back', async () => {
  const b = readFileSync('assets/models/Characters/NC7_Pedestrian_02_001.glb');
  const g = await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), '');
  const p = person(28, 0);
  p.holder.add(g.scene);
  p.mixer = new AnimationMixer(g.scene);
  p.idle = p.mixer.clipAction(g.animations.find(a => a.name === 'Idle')).play();
  p.mixer.update(.2);
  const knee = g.scene.getObjectByName('LowerLegL'), initial = knee.quaternion.clone(), from = { x: 28, z: -3, heading: 0 };
  sweepPeople(from, { ...from, z: -2.5, speed: 21 }, [p], clear, () => {}, 0);
  for (let i = 0; i < 24; i++) advanceKnockdown(p, .05, free);
  p.holder.updateMatrixWorld(true);
  const box = new Box3().setFromObject(p.holder, true);
  assert.ok(Math.abs(box.min.y) < .05 && box.max.y < .8, `${box.min.y} to ${box.max.y}`);
  assert.ok(knee.quaternion.angleTo(initial) > .6);
  getUp(p);
  assert.equal(p.holder.position.y, 0);
  assert.ok(knee.quaternion.equals(initial));
});
