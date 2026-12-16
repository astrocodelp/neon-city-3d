import test from 'node:test';
import assert from 'node:assert/strict';
import {TrafficSim} from '../js/traffic-sim.js';
import {vehicleAt, takeTraffic, safeExit} from '../js/vehicle-access.js';
import {exitOffsets} from '../js/vehicle-system.js';

const origin = {x:0,z:0,heading:0};
test('closest eligible car at inclusive radius beats a nearer moving or restricted one',()=>{
  const parked = {...origin,z:4}, moving = {...origin,v:1}, locked = {...origin,model:'Cop'};
  assert.equal(vehicleAt(origin,[parked],[moving, locked]).target, parked);
  assert.match(vehicleAt(origin,[],[locked]).reason,/Police/);
  assert.match(vehicleAt(origin,[],[moving]).reason,/stop/);
  assert.equal(vehicleAt(origin,[{...parked,z:4.01}],[]).target,null);
  moving.v = .5;
  assert.equal(vehicleAt(origin,[parked],[moving]).target,moving);
});

test('remove stopped AI and matching render slot exactly once, including after array shifts',()=>{
  const sim=new TrafficSim(), cars=sim.cars.map(c=>({holder:c.id})), parked=[];
  const fleet=[...sim.cars];
  for(const c of fleet.slice(2,8)) {
    assert.equal(takeTraffic({sim,cars},c,parked),null);
    c.v=0;
    const v=takeTraffic({sim,cars},c,parked);
    assert.equal(v.holder,c.id);
    assert.ok(Math.abs(Math.sin(v.heading)-c.hx)<1e-6);
    assert.equal(takeTraffic({sim,cars},c,parked),null);
    assert.deepEqual(cars.map(o=>o.holder),sim.cars.map(o=>o.id));
  }
  const before=structuredClone(parked);
  for(let i=0;i<200;i++)sim.update(.025,null,parked);
  assert.deepEqual(parked,before);
  assert.equal(cars.length+parked.length,20);
});

test('a parked car remains a lane obstacle after walking away',()=>{
  const sim=new TrafficSim({count:1}), c=sim.cars[0];
  c.s=2; c.v=4; sim.place();
  const block=c.piece.at(20);
  for(let i=0;i<350;i++)sim.update(.025,null,[block]);
  assert.ok(c.s>3 && c.s<16 && c.v<.5);
});

test('exit rejects thin walls, occupied door, traffic and people, then uses clear side',()=>{
  const check=people=>safeExit(origin,exitOffsets(origin),[{x:-1,z:0,hx:.01,hz:.1}],
    [origin,{...origin,x:3}],[{x:0,z:-4,hx:1,hz:0}],people);
  assert.equal(check([{x:0,z:4}]),null);
  assert.deepEqual(check([]),{x:0,z:4});
});
