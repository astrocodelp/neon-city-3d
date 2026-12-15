import test from 'node:test';
import assert from 'node:assert/strict';
import {react,moveActor} from '../js/street-life.js';
import {createCombatSystem} from '../js/combat-system.js';
const actor=()=>({holder:{position:{x:0,z:0},rotation:{}}});
const step=(a,heat=0)=>moveActor(a,{x:0,z:0},{x:5,z:0},heat,.1,(...v)=>v);
test('civilians can flee or retaliate, then return',()=>{
 for(const chance of [.1,.8]){
  const a=actor();react(a,()=>chance);step(a);
  assert.equal(a.holder.position.x>0,chance<.35);
  for(let i=0;i<250;i++)step(a);
  assert.equal(a.intent,null);
 }
});
test('patrol intervenes only with heat or direct provocation',()=>{
 const a=actor();a.police=true;assert.equal(step(a),false);assert.equal(step(a,20),true);
});
test('pickup changes active arcade item and respects holster',()=>{
 const c=createCombatSystem();c.collect('nova');assert.equal(c.active,'nova');assert.ok(c.equipped);c.equip();assert.ok(!c.equipped);
});
