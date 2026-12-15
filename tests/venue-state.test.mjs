import test from 'node:test';
import assert from 'node:assert/strict';
import {checkIn, readVenueState, nearestSpeaker} from '../js/venue-state.js';

test('legacy and malformed venue saves default safely',()=>{
  for(const raw of [null,undefined,{ice:1,shiftDay:'1'}]) assert.deepEqual(readVenueState(raw,1),{ice:false,shiftDay:0});
});
test('shift costs health once and resets next day',()=>{
  const state={day:1,health:16,money:0}, world=readVenueState();
  checkIn(state,world);
  assert.match(checkIn(state,readVenueState(world,1)),/tomorrow/);
  state.day++;
  assert.match(checkIn(state,world),/tired/);
  assert.equal(state.money,60);
  state.health++;
  checkIn(state,world);
  assert.equal(state.money,120);
  assert.equal(state.health,1);
});
test('closest available speaker wins; no out-of-range target',()=>{
  const a={def:{x:2,z:0}},b={def:{x:1,z:0}},pos={x:0,z:0};
  assert.equal(nearestSpeaker([a,b],pos),b);
  assert.equal(nearestSpeaker([a,{...b,intent:true}],pos),a);
  assert.equal(nearestSpeaker([a,b],{x:6,z:0}),null);
});
