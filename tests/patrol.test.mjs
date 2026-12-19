import test from 'node:test';
import assert from 'node:assert/strict';
import {witnessed,segmentBlocked} from '../js/patrol.js';
import {createGps} from '../js/gps.js';
test('only nearby visible patrols can report an incident, and not every time',()=>{
  const point={x:0,z:0}, cop={model:'Cop',x:30,z:0};
  const check=(car,roll=0,wall=false)=>witnessed(point,[car],[],()=>wall,()=>roll);
  assert.ok(check(cop));
  assert.ok(!check({...cop,model:'Taxi'}) && !check({...cop,x:33}));
  assert.ok(!check(cop,.9) && !check(cop,0,true));
});
test('a corner near the player must not be skipped through a wall',()=>{
  const a={x:0,z:0}, corner={x:0,z:2}, target={x:6,z:2};
  const gps=createGps({walk:()=>[a,corner,target],blocked:(a,b)=>segmentBlocked(a,b,{near:()=>[{x:2,z:0,hx:1,hz:1}]})});
  gps.update(a,{target},false,0);
  assert.deepEqual(gps.nextTurn(a),corner);
});
import {slidePastCar} from '../js/vehicle-access.js';
test('walking slides along the side, clears the nose and handles traffic headings',()=>{
  const car={x:0,z:0,heading:0};
  assert.deepEqual(slidePastCar(1,.6,car),[1.55,.6]);
  assert.deepEqual(slidePastCar(0,2,car),[0,2.8]);
  assert.deepEqual(slidePastCar(.5,1,{x:0,z:0,hx:1,hz:0}),[.5,1.55]);
});
