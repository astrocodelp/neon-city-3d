// Street jobs: the generator (1,000 seeds), targets against the real city geometry, the
// state machine for every template, medals and the best-time store.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TEMPLATES, TEMPLATE_RULES, TIER_MULTIPLIER, isWantedReset, generateJob, offerJobs, validateJob, targetPools, scoreRun, medalFor,
  rewardFor, createJobRunner, createJobStore, refineJobText, retryJob,
} from '../js/jobs.js';
import { starsForHeat, SEARCH_AFTER, CLEAR_AFTER } from '../js/wanted-system.js';
import { DISTRICTS, OUTER_DISTRICTS } from '../js/districts.js';
import { CAR_SPAWNS, carModel } from '../js/car-spawns.js';
import { router } from '../js/heist-route.js';
import { rng } from '../js/traffic-sim.js';
import { gameColliders, loadTruth, insideBox } from './lib/footprints.mjs';

const walls = gameColliders();
const truth = loadTruth();
const P = targetPools();
const origins = P.walkable;
const originFor = seed => origins[Math.floor(rng(seed + 5)() * origins.length)];
const SEEDS = 1000;
const jobs = Array.from({ length: SEEDS }, (_, i) => generateJob(i + 1, { origin: originFor(i + 1) }));

test('1,000 seeds produce valid jobs that use every template and district names from the game', () => {
  const seen = new Set(), districts = new Set([...DISTRICTS, ...OUTER_DISTRICTS].map(d => d.name));
  for (const job of jobs) {
    assert.deepEqual(validateJob(job), [], `${job.id}: ${validateJob(job)}`);
    assert.ok(districts.has(job.district), `${job.id}: unknown district ${job.district}`);
    assert.ok(job.title.length >= 4 && job.pitch.length >= 40, `${job.id}: text too short`);
    seen.add(job.template);
  }
  assert.deepEqual([...seen].sort(), [...TEMPLATES].sort());
  for (const t of TEMPLATES) assert.ok(jobs.filter(j => j.template === t).length > SEEDS / 10, `${t} is rare`);
  assert.ok(new Set(jobs.map(j => j.pitch)).size > 40, 'pitches should vary');
});

test('the same seed and origin always give the same job; different seeds differ', () => {
  for (const seed of [1, 7, 99, 4096, 123456]) {
    assert.deepEqual(generateJob(seed, { origin: origins[3] }), generateJob(seed, { origin: origins[3] }));
  }
  assert.equal(new Set(jobs.map(j => JSON.stringify(j.stages))).size > 200, true);
});

test('every target comes from a validated pool point, never a random coordinate', () => {
  const pooled = [...P.walkable, ...P.road, ...P.cars];
  for (const job of jobs) for (const s of job.stages) {
    if (s.kind === 'tail') continue;
    assert.ok(pooled.some(p => p.x === s.x && p.z === s.z), `${job.id}: (${s.x}, ${s.z}) is not a pool point`);
  }
  const kinds = new Set(P.walkable.map(p => p.kind));
  assert.deepEqual([...kinds].sort(), ['door', 'sidewalk', 'stage']);
});

test('every job target is outside all colliders and off the building walls', () => {
  const bad = [];
  for (const job of jobs) for (const s of job.stages) {
    if (s.kind === 'tail') continue;
    if (walls.some(c => insideBox(s.x, s.z, c, 0.2))) bad.push(`${job.id} (${s.x}, ${s.z}) inside a collider`);
    else if (truth.hit(s.x, s.z)) bad.push(`${job.id} (${s.x}, ${s.z}) on a building wall`);
  }
  assert.deepEqual(bad.slice(0, 5), []);
});

test('car-theft jobs name a model that matches the parked car at that spawn', () => {
  const steals = jobs.filter(j => j.template === 'steal');
  assert.ok(steals.length > 100);
  for (const j of steals) {
    const car = CAR_SPAWNS[j.carIndex];
    assert.ok(car && car.job !== false, j.id);
    assert.equal(j.model, carModel(j.carIndex));
    assert.equal(j.stages[0].x, car.x); assert.equal(j.stages[0].z, car.z);
    assert.equal(j.stages[1].needModel, j.model);
    assert.ok(/SUV|sports car|sedan/.test(j.pitch), j.pitch);
  }
});

test('a sample of jobs is reachable by the GPS router on foot and by car', () => {
  const walk = router(walls), drive = router(walls, true);
  const sample = jobs.filter((_, i) => i % 4 === 0);
  assert.ok(sample.length >= 250);
  const t0 = Date.now();
  let routed = 0;
  for (const job of sample) {
    let from = job.origin;
    for (const s of job.stages) {
      if (s.kind === 'tail') continue;
      const car = s.kind === 'reach' && s.needVehicle;
      const route = (car ? drive : walk)(from, { x: s.x, z: s.z });
      assert.ok(route.length >= 2 && !route.partial, `${job.id} ${s.kind} (${s.x}, ${s.z}) unreachable ${car ? 'by car' : 'on foot'} from (${from.x}, ${from.z})`);
      routed++;
      from = s;
    }
  }
  assert.ok(routed >= 250);
  assert.ok(Date.now() - t0 < 8000, 'router sample too slow');
});

test('par, medal thresholds and reward tiers are ordered and match the template rules', () => {
  for (const job of jobs) {
    const r = TEMPLATE_RULES[job.template];
    assert.equal(job.medals.gold, Math.round(job.par * r.gold));
    assert.equal(job.medals.silver, Math.round(job.par * r.silver));
    assert.equal(job.medals.bronze, Math.round(job.par * r.bronze));
    assert.ok(job.limit > job.medals.bronze);
    for (const tier of ['none', 'bronze', 'silver', 'gold']) assert.ok(job.rewards[tier] >= 10 && job.rewards[tier] % 10 === 0);
    assert.ok(job.rewards.gold / job.rewards.bronze >= TIER_MULTIPLIER.gold / TIER_MULTIPLIER.bronze - 0.1);
  }
});

test('offerJobs returns three different templates, and the job board never repeats within a page', () => {
  for (let seed = 1; seed < 40; seed++) {
    const board = offerJobs(seed, { origin: origins[seed % origins.length] });
    assert.equal(board.length, 3);
    assert.equal(new Set(board.map(j => j.template)).size, 3);
    assert.equal(new Set(board.map(j => j.id)).size, 3);
    for (const j of offerJobs(seed, { allowTail: false })) assert.notEqual(j.template, 'tail');
  }
});

test('score is time plus damage minus stars evaded, and medals follow the thresholds', () => {
  assert.equal(scoreRun({ time: 40 }), 40);
  assert.equal(scoreRun({ time: 40, damage: 10 }), 45);
  assert.equal(scoreRun({ time: 40, evaded: 2 }), 32);
  assert.equal(scoreRun({ time: 1, evaded: 5 }), 1, 'score never drops below one second');
  const job = generateJob(6, { template: 'courier' });
  const m = job.medals;
  assert.equal(medalFor(job, m.gold), 'gold');
  assert.equal(medalFor(job, m.gold + 0.1), 'silver');
  assert.equal(medalFor(job, m.silver), 'silver');
  assert.equal(medalFor(job, m.silver + 1), 'bronze');
  assert.equal(medalFor(job, m.bronze), 'bronze');
  assert.equal(medalFor(job, m.bronze + 1), null);
  assert.equal(rewardFor(job, 'gold'), job.rewards.gold);
  assert.equal(rewardFor(job, null), job.rewards.none);
  assert.ok(job.rewards.gold > job.rewards.silver && job.rewards.silver > job.rewards.bronze && job.rewards.bronze > job.rewards.none);
});

// ---- state machine ----
const at = (p, extra = {}) => ({ x: p.x, z: p.z, inVehicle: false, health: 100, ...extra });
function run(runner, seconds, ctx, dt = 0.1) {
  let event = null;
  for (let t = 0; t < seconds && runner.active && !event; t += dt) event = runner.update(dt, ctx(t));
  return event;
}

test('courier: reach the drop for a medal, pay by tier; far away it never completes', () => {
  const job = generateJob(11, { template: 'courier' });
  const r = createJobRunner();
  assert.equal(r.start(job), true);
  assert.equal(r.start(job), false, 'only one job at a time');
  const drop = job.stages[0];
  assert.equal(run(r, 5, () => at({ x: drop.x + 40, z: drop.z })), null);
  const done = run(r, 2, () => at(drop));
  assert.equal(done.type, 'complete');
  assert.equal(done.result.status, 'complete');
  assert.ok(done.result.time > 5 && done.result.time < 8);
  assert.equal(done.result.medal, 'gold');
  assert.equal(done.result.reward, job.rewards.gold);
  assert.equal(r.status, 'complete');
  assert.equal(r.update(0.1, at(drop)), null, 'a finished job ignores further updates');
  r.clear(); assert.equal(r.status, 'idle'); assert.equal(r.start(job), true);
});

test('running out of time fails with no payout; damage turns a gold run into silver', () => {
  const job = generateJob(11, { template: 'courier' });
  const far = { x: 500, z: 500 };
  const r = createJobRunner(); r.start(job);
  const failed = run(r, job.limit + 5, () => at(far), 0.1);
  assert.equal(failed.type, 'fail'); assert.equal(failed.result.reason, 'time');
  assert.equal(failed.result.reward, 0); assert.equal(failed.result.medal, null);
  const d = createJobRunner(); d.start(job);
  d.update(0.1, at(far));
  d.addDamage(job.medals.gold * 2);      // the penalty alone equals the gold threshold
  const done = run(d, 2, () => at(job.stages[0]));
  assert.equal(done.type, 'complete');
  assert.ok(done.result.damage > 0);
  assert.notEqual(done.result.medal, 'gold');
});

test('incapacitation and abandoning end the job as failed', () => {
  const job = generateJob(12, { template: 'courier' });
  const r = createJobRunner(); r.start(job);
  const e = r.update(0.1, { ...at({ x: 0, z: 0 }), health: 0 });
  assert.equal(e.type, 'fail'); assert.equal(e.result.reason, 'incapacitated');
  const a = createJobRunner(); a.start(job);
  const res = a.abandon();
  assert.equal(res.status, 'failed'); assert.equal(res.reason, 'abandoned'); assert.equal(res.reward, 0);
  assert.equal(a.abandon(), null);
});

test('steal: needs the named model, then delivery in that model', () => {
  const job = generateJob(4, { template: 'steal' });
  assert.equal(job.stages.length, 2);
  const [take, drop] = job.stages;
  const r = createJobRunner(); r.start(job);
  assert.equal(r.update(0.1, at(take, { inVehicle: true, vehicleModel: job.model === 'SUV' ? 'SportsCar' : 'SUV' })), null, 'wrong model');
  const staged = r.update(0.1, at(take, { inVehicle: true, vehicleModel: job.model }));
  assert.equal(staged.type, 'stage'); assert.equal(staged.index, 1);
  assert.equal(r.update(0.1, at(drop, { inVehicle: false })), null, 'on foot at the drop');
  assert.equal(r.update(0.1, at(drop, { inVehicle: true, vehicleModel: 'NormalCar1' === job.model ? 'SUV' : 'NormalCar1' })), null, 'wrong car at the drop');
  assert.equal(r.update(0.1, at(drop, { inVehicle: true, vehicleModel: job.model })).type, 'complete');
});

test('steal: any vehicle people call by that name will do, and the label says which', () => {
  const job = [...Array(200)].map((_, i) => generateJob(i, { template: 'steal' })).find(j => j.model === 'NormalCar1');
  const [take, drop] = job.stages;
  assert.deepEqual([take.label, drop.label], ['Take the sedan', 'Deliver the sedan']);
  const r = createJobRunner(); r.start(job);
  for (const vehicleModel of ['Taxi', 'Compact', 'Bike', 'BoxTruck', 'CityBus', undefined]) assert.equal(r.update(0.1, at(take, { inVehicle: true, vehicleModel })), null, vehicleModel);
  assert.equal(r.update(0.1, at(take, { inVehicle: true, vehicleModel: 'NormalCar2' })).type, 'stage');
  assert.equal(r.update(0.1, at(drop, { inVehicle: true, vehicleModel: 'NormalCar2' })).type, 'complete');
});

test('hold: progress needs the ring, leaving drains it half as fast', () => {
  const job = generateJob(3, { template: 'hold' });
  const ring = job.stages[0], need = ring.seconds;
  const r = createJobRunner(); r.start(job);
  run(r, need - 5, () => at(ring));
  assert.ok(Math.abs(r.view().progress - (need - 5) / need) < 0.02);
  run(r, 4, () => at({ x: ring.x + 30, z: ring.z }));
  assert.ok(r.view().progress < (need - 5) / need - 0.03, 'progress drained');
  const done = run(r, need, () => at(ring));
  assert.equal(done.type, 'complete');
  assert.ok(done.result.time >= need);
});

test('getaway: wanted stars and heat must be gone; stars shaken off count as evaded', () => {
  const job = generateJob(1, { template: 'getaway' });
  assert.equal(job.template, 'getaway');
  assert.ok(starsForHeat(job.startHeat) >= 3, 'getaways start hot');
  const drop = job.stages[0];
  let stars = 3;
  const r = createJobRunner({ getStars: () => stars }); r.start(job);
  assert.equal(r.update(0.1, at(drop, { inVehicle: true, })), null, 'stars still on');
  stars = 0;
  assert.equal(r.update(0.1, at(drop, { inVehicle: false })), null, 'on foot');
  const done = r.update(0.1, at(drop, { inVehicle: true }));
  assert.equal(done.type, 'complete');
  assert.equal(done.result.evaded, 3); assert.equal(done.result.peakStars, 3);
  assert.equal(done.result.score, scoreRun({ time: done.result.time, evaded: 3 }));
  // the default hook is "no stars", so a getaway never blocks before the wanted system exists
  const d = createJobRunner(); d.start(job);
  assert.equal(d.update(0.1, at(drop, { inVehicle: true })).type, 'complete');
});

test('getaway par is drive time plus about 20 s (stars clear after CLEAR_AFTER unseen seconds)', () => {
  assert.ok(CLEAR_AFTER > SEARCH_AFTER);
  for (let seed = 1; seed <= 60; seed++) {
    const origin = originFor(seed), job = generateJob(seed, { template: 'getaway', origin });
    const drop = job.stages[0], drive = 1.3 * Math.hypot(drop.x - origin.x, drop.z - origin.z) / 14;
    assert.equal(job.par, Math.round(6 + drive + 20), `${job.id}: par is the drive plus about 20 s`);
  }
});

test('fail(): an outside failure (arrest, death) pays nothing, records why and gives no evasion credit', () => {
  const job = generateJob(1, { template: 'getaway' });
  let stars = 3;
  const r = createJobRunner({ getStars: () => stars }); r.start(job);
  r.update(0.1, at(job.stages[0], { inVehicle: true }));
  const event = r.fail('detained', 'You were arrested.');
  assert.equal(event.type, 'fail'); assert.equal(event.reason, 'You were arrested.');
  assert.equal(event.result.status, 'failed'); assert.equal(event.result.reason, 'detained');
  assert.equal(event.result.reward, 0); assert.equal(event.result.score, null); assert.equal(event.result.medal, null);
  assert.equal(event.result.evaded, 0);
  assert.equal(r.status, 'failed'); assert.equal(r.fail('detained'), null, 'only an active job can fail');
  stars = 0; // the wipe after the arrest must not be counted afterwards either
  assert.equal(r.update(0.1, at(job.stages[0], { inVehicle: true })), null);
  assert.equal(r.result.evaded, 0);
});

test('a wanted reset (detained, flatlined, load) drops stars without crediting evasion; decay does', () => {
  for (const reason of ['detained', 'flatlined', 'load']) assert.ok(isWantedReset(reason));
  assert.ok(!isWantedReset('update'));
  const job = generateJob(1, { template: 'getaway' }), drop = job.stages[0];
  let stars = 3;
  const reset = createJobRunner({ getStars: () => stars }); reset.start(job);
  reset.update(0.1, at(job.stages[0], { inVehicle: false }));
  stars = 0; reset.wantedChanged({ stars: 0, prev: 3, reason: 'load' });
  const done = reset.update(0.1, at(drop, { inVehicle: true }));
  assert.equal(done.type, 'complete');
  assert.equal(done.result.evaded, 0, 'reset is not an evasion');
  stars = 2;
  const decay = createJobRunner({ getStars: () => stars }); decay.start(job);
  decay.update(0.1, at(job.stages[0], { inVehicle: false }));
  stars = 0; decay.wantedChanged({ stars: 0, prev: 2, reason: 'update' });
  const ok = decay.update(0.1, at(drop, { inVehicle: true }));
  assert.equal(ok.result.evaded, 2);
});

test('tail: time within range accumulates, losing the car for 10 s fails', () => {
  const job = generateJob(2, { template: 'tail' });
  assert.equal(job.template, 'tail');
  const s = job.stages[0];
  const r = createJobRunner(); r.start(job);
  run(r, s.seconds / 2, () => at({ x: 0, z: 0 }, { tailDistance: s.radius - 5 }));
  run(r, 5, () => at({ x: 0, z: 0 }, { tailDistance: s.radius + 20 }));      // too far to count, not yet lost
  assert.ok(r.active);
  assert.ok(Math.abs(r.view().progress - 0.5) < 0.03);
  const done = run(r, s.seconds, () => at({ x: 0, z: 0 }, { tailDistance: 10 }));
  assert.equal(done.type, 'complete');
  const l = createJobRunner(); l.start(job);
  const lost = run(l, 20, () => at({ x: 0, z: 0 }, { tailDistance: null }));
  assert.equal(lost.type, 'fail'); assert.equal(lost.result.reason, 'lost target');
});

test('invalid jobs cannot be started', () => {
  const r = createJobRunner();
  assert.equal(r.start(null), false);
  assert.equal(r.start({ ...generateJob(5), stages: [] }), false);
  assert.equal(r.start({ ...generateJob(5), template: 'nope' }), false);
  assert.equal(r.active, false);
});

// ---- persistence ----
function fakeStorage(initial = {}) {
  const data = { ...initial };
  return { data, getItem: k => (k in data ? data[k] : null), setItem: (k, v) => { data[k] = String(v); } };
}
const finished = (template, score, extra = {}) => ({ status: 'complete', template, score, time: score, medal: 'silver', reward: 500, seed: 1, ...extra });

test('best scores persist per template and only improve', () => {
  const storage = fakeStorage();
  const a = createJobStore(storage);
  assert.equal(a.best('courier'), null);
  assert.deepEqual(a.record(finished('courier', 50)), { newBest: true, previous: null });
  assert.equal(a.record(finished('courier', 60)).newBest, false);
  const better = a.record(finished('courier', 45.5, { medal: 'gold' }));
  assert.equal(better.newBest, true); assert.equal(better.previous.score, 50);
  a.record(finished('hold', 90));
  a.record({ status: 'failed', template: 'tail', reward: 0 });
  const b = createJobStore(storage);   // a fresh load sees the same data
  assert.equal(b.best('courier').score, 45.5); assert.equal(b.best('courier').medal, 'gold');
  assert.equal(b.best('hold').score, 90); assert.equal(b.best('tail'), null);
  assert.deepEqual([b.stats.completed, b.stats.failed, b.stats.earned], [4, 1, 2000]);
});

test('the seed counter hands out a new seed each time and survives a reload', () => {
  const storage = fakeStorage();
  const a = createJobStore(storage, { random: () => 0 });
  const first = a.nextSeed(), second = a.nextSeed();
  assert.equal(second, first + 1);
  assert.equal(createJobStore(storage).peekSeed(), second + 1);
});

test('corrupt or unavailable storage never throws and falls back to memory', () => {
  const corrupt = createJobStore(fakeStorage({ 'neon-city-jobs-v1': '{nope' }));
  assert.equal(corrupt.best('courier'), null);
  const weird = createJobStore(fakeStorage({ 'neon-city-jobs-v1': JSON.stringify({ v: 1, seed: -4, best: { courier: { score: -1, time: 'x' }, hold: { score: 40, time: 40, medal: 'platinum' } }, completed: 'x' }) }));
  assert.equal(weird.best('courier'), null);
  assert.equal(weird.best('hold').medal, null);
  assert.ok(weird.peekSeed() > 0);
  const broken = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('full'); } };
  const store = createJobStore(broken);
  assert.equal(store.record(finished('courier', 30)).newBest, true);
  assert.equal(store.best('courier').score, 30, 'kept in memory');
  assert.equal(createJobStore(null).best('courier'), null);
});

// ---- optional on-device text ----
test('refineJobText keeps the pool text unless Gemini Nano returns valid fields', async () => {
  const job = generateJob(9);
  const nano = (ready, out) => ({ status: () => ({ ready }), generateJSON: async (_p, fb) => out ?? { ...fb, source: 'scripted' } });
  assert.equal((await refineJobText(job, null)).source, 'pool');
  assert.equal((await refineJobText(job, nano(false))).title, job.title);
  assert.equal((await refineJobText(job, nano(true))).source, 'pool', 'scripted answer means keep the pool');
  const good = await refineJobText(job, nano(true, { title: 'Neon Errand', pitch: 'A short and tidy pitch about a parcel and a clock.', source: 'nano', reward: 999999 }));
  assert.deepEqual(good, { title: 'Neon Errand', pitch: 'A short and tidy pitch about a parcel and a clock.', source: 'nano' });
  assert.equal((await refineJobText(job, nano(true, { title: 'x', pitch: 'too short', source: 'nano' }))).source, 'pool');
  assert.equal((await refineJobText(job, { status: () => ({ ready: true }), generateJSON: async () => { throw new Error('boom'); } })).source, 'pool');
  const html = await refineJobText(job, nano(true, { title: '<b>Bold move</b>', pitch: '<script>alert(1)</script>Deliver the parcel to the corner before midnight.', source: 'nano' }));
  assert.ok(!/[<>]/.test(html.title + html.pitch));
});

// ---- retry exploit -----------------------------------------------------------------------------
test('a job restarted at its own target does not complete', () => {
  const job = generateJob(5, { template: 'courier' }), drop = job.stages[0];
  const r = createJobRunner();
  r.start(job, at(drop));
  assert.equal(run(r, 5, () => at(drop)), null);
  const car = generateJob(4, { template: 'steal' }), [take, give] = car.stages;
  const sitting = at(take, { inVehicle: true, vehicleModel: car.model });
  const s = createJobRunner();
  s.start(car, sitting);
  assert.equal(run(s, 3, () => sitting), null, 'the car already driven does not count');
  s.update(0.1, at(take));
  assert.equal(s.update(0.1, sitting).type, 'stage', 'taking it again on foot does');
  assert.equal(s.update(0.1, at(give, { inVehicle: true, vehicleModel: car.model })).type, 'complete');
});

test('retry replays near the start and otherwise builds a fresh job of the same kind from here', () => {
  for (const template of ['courier', 'steal', 'hold', 'getaway']) {
    const job = generateJob(5, { template, origin: origins[3] });
    assert.equal(retryJob(job, { x: job.origin.x + 10, z: job.origin.z }, 99), job);
    const here = job.stages[job.stages.length - 1];
    const next = retryJob(job, here, 99);
    assert.notEqual(next.id, job.id);
    assert.equal(next.template, template);
    assert.deepEqual(next.origin, { x: here.x, z: here.z });
    const s = next.stages[0];
    if (template !== 'steal') assert.ok(Math.hypot(s.x - here.x, s.z - here.z) > s.radius, `${template}: target is away from the player`);
  }
  const tail = generateJob(2, { template: 'tail' });
  assert.equal(retryJob(tail, { x: 90, z: 90 }, 99), tail);
});

test('impossible stored bests from the old retry exploit are dropped', () => {
  const store = createJobStore(fakeStorage({ 'neon-city-jobs-v1': JSON.stringify({ v: 1, seed: 2, best: { courier: { score: 1, time: 0.1, medal: 'gold' } } }) }));
  assert.equal(store.best('courier'), null);
});
