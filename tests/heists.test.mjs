import test from 'node:test';
import assert from 'node:assert/strict';
import { HEISTS, createHeistSystem, heistById } from '../js/heists.js';
import { createWanted } from '../js/wanted-system.js';

function context(h, overrides={}) { const s=h.stage(); return {x:s?.x||0,z:s?.z||0,inVehicle:false,playerHealth:100,...overrides}; }
function finishStage(h) {
 const s=h.stage(); assert.ok(s); const c=context(h,{inVehicle:s.kind==='getaway'});
 if(s.kind==='getaway'){for(let i=0;i<100;i++)h.tick(.1,{...c,x:s.x+30});}
 assert.equal(h.canInteract(c.x,c.z,c),true,s.kind+' must become playable');
 const b=h.begin(c.x,c.z,c); assert.ok(b);
 if(b.type){return b}
 for(let i=0;i<200&&h.isBusy();i++){const r=h.tick(.1,c);if(r?.type==='heist-complete')return r}
 return h.stage();
}

test('all five contracts have preparation, entry, objectives, driving getaway and handover',()=>{
 assert.equal(HEISTS.length,5);
 for(const h of HEISTS){assert.deepEqual(h.stages.map(s=>s.kind),['prepare','objective','entry','objective','getaway','handover']);assert.ok(h.stages.every(s=>Number.isFinite(s.x)&&Number.isFinite(s.z)&&Math.abs(s.x)<=90&&Math.abs(s.z)<=90));assert.ok(h.reward>0);}
});

test('one active contract and abandonment restores a fresh attempt',()=>{
 const h=createHeistSystem();assert.equal(h.accept('after-hours-ledger'),true);assert.equal(h.accept('harbor-ghost'),false);
 const p=h.get('after-hours-ledger');assert.equal(p.attempt,1);h.abandon();assert.equal(h.activeId,null);assert.equal(h.get('after-hours-ledger').stage,0);assert.equal(h.accept('harbor-ghost'),true);
});

test('each of five heists completes and grants exactly one reward',()=>{
 for(const spec of HEISTS){const h=createHeistSystem();h.accept(spec.id);finishStage(h); // preparation
  for(let i=0;i<3;i++)finishStage(h);
  const before=h.heat;assert.equal(h.stage().kind,'getaway');assert.equal(h.canInteract(h.stage().x,h.stage().z,{inVehicle:false}),false,'getaway requires vehicle');
  for(let i=0;i<100;i++)h.tick(.1,{x:h.stage().x+30,z:h.stage().z,inVehicle:true});h.addHeat(0);
  while(h.stars>0)h.tick(.1,{x:0,z:0,inVehicle:true});
  finishStage(h);const result=finishStage(h);assert.equal(result.type,'heist-complete');assert.equal(result.reward,spec.reward);
  assert.equal(h.get(spec.id).rewarded,spec.reward);assert.equal(h.accept(spec.id),false);assert.equal(h.tick(.1,{}),null);
 }
});

test('leaving an action interrupts it without advancing',()=>{
 const h=createHeistSystem();h.accept('harbor-ghost');finishStage(h);const s=h.stage();h.begin(s.x,s.z,{});const r=h.tick(.1,{x:s.x+30,z:s.z});assert.equal(r.type,'interrupted');assert.equal(h.get('harbor-ghost').stage,1);assert.equal(h.isBusy(),false);
});

test('failure and retry reset objectives without duplicate reward',()=>{
 for(const spec of HEISTS){const h=createHeistSystem();h.accept(spec.id);finishStage(h);const failed=h.fail('QA forced failure');assert.equal(failed.type,'failed');assert.equal(h.get(spec.id).rewarded,0);assert.equal(h.get(spec.id).failures,1);assert.equal(h.activeId,null);h.accept(spec.id);assert.equal(h.get(spec.id).stage,0);assert.equal(h.get(spec.id).attempt,2);
 }
});

test('incapacitation fails an active preparation action',()=>{
 const h=createHeistSystem();h.accept('dead-drop-frequency');finishStage(h);const s=h.stage();h.begin(s.x,s.z,{});const r=h.tick(.1,{x:s.x,z:s.z,playerHealth:0});assert.equal(r.type,'failed');assert.equal(h.get('dead-drop-frequency').stage,0);
});

test('save round-trip keeps validated stage and rewards',()=>{
 const h=createHeistSystem();h.accept('harbor-ghost');finishStage(h);finishStage(h);const saved=h.serialize();const b=createHeistSystem();assert.equal(b.restore(saved),true);assert.equal(b.get('harbor-ghost').stage,2);assert.equal(b.activeId,'harbor-ghost');assert.equal(b.isBusy(),false);
 const bad=structuredClone(saved);bad.progress['harbor-ghost'].stage=999;bad.activeId='missing';b.restore(bad);assert.equal(b.get('harbor-ghost').stage,6);assert.equal(b.activeId,null);assert.equal(heistById('missing'),null);
});

test('handover gate is 0 stars: wanted stars block it, clearing them opens it',()=>{
 const wanted=createWanted();const h=createHeistSystem({wanted});h.accept('harbor-ghost');
 for(let i=0;i<4;i++)finishStage(h);const handover=()=>{while(h.stage()&&h.stage().kind!=='handover')finishStage(h);return h.stage()};
 const s=handover();assert.equal(s.kind,'handover');
 assert.equal(h.canInteract(s.x,s.z,{}),true);
 wanted.addCrime('assault');assert.equal(wanted.stars,1);assert.equal(h.canInteract(s.x,s.z,{}),false,'1 star blocks the handover');
 assert.equal(h.heat,wanted.heat,'heists reads the shared wanted heat');
 wanted.reset();assert.equal(h.canInteract(s.x,s.z,{}),true);
});
test('heist actions raise shared wanted heat, abandoning lowers it, and save round-trips',()=>{
 const wanted=createWanted();const h=createHeistSystem({wanted});h.accept('after-hours-ledger');finishStage(h);
 const s=h.stage();h.begin(s.x,s.z,{});assert.ok(wanted.heat>0,'starting a heist action is a crime');
 h.addHeat(30);const before=wanted.heat;h.abandon();assert.equal(wanted.heat,before-15);
 const own=createHeistSystem();own.addHeat(40);const saved=own.serialize();const fresh=createHeistSystem();fresh.restore(saved);assert.equal(fresh.stars,2);
});
