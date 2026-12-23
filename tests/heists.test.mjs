import test from 'node:test';
import assert from 'node:assert/strict';
import { outsideCity } from '../js/city-layout.js';
import { HEISTS, createHeistSystem, heistById, alarmStars, rateHeist } from '../js/heists.js';
import { createWanted } from '../js/wanted-system.js';

function context(h, overrides={}) { const s=h.stage(); return {x:s?.x||0,z:s?.z||0,inVehicle:false,playerHealth:100,...overrides}; }
function finishStage(h) {
 const s=h.stage(); assert.ok(s); const c=context(h,{inVehicle:s.kind==='getaway'});
 if(s.kind==='getaway'){for(let i=0;i<100;i++)h.tick(.1,{...c,x:s.x+30});}
 assert.equal(h.canInteract(c.x,c.z,c),true,s.kind+' must become playable');
 const b=h.begin(c.x,c.z,c); assert.ok(b);
 if(b.type){return b}
 h.solve(); // a step with an action is played through its own rules; a timed one runs out
 for(let i=0;i<200&&h.isBusy();i++){const r=h.tick(.1,c);if(r?.type==='heist-complete')return r}
 return h.stage();
}

test('all five contracts have preparation, entry, objectives, driving getaway and handover',()=>{
 assert.equal(HEISTS.length,5);
 for(const h of HEISTS){assert.deepEqual(h.stages.map(s=>s.kind),['prepare','objective','entry','objective','getaway','handover']);assert.ok(h.stages.every(s=>Number.isFinite(s.x)&&Number.isFinite(s.z)&&!outsideCity(s.x,s.z)));assert.ok(h.reward>0);}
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
test('heist actions raise shared wanted heat, abandoning leaves it, and save round-trips',()=>{
 const wanted=createWanted();const h=createHeistSystem({wanted});h.accept('after-hours-ledger');finishStage(h);
 const s=h.stage();h.begin(s.x,s.z,{});assert.ok(wanted.heat>0,'starting a heist action is a crime');
 h.addHeat(30);const before=wanted.heat;h.abandon();assert.equal(wanted.heat,before,'abandon must not launder heat');
 const own=createHeistSystem();own.addHeat(40);const saved=own.serialize();const fresh=createHeistSystem();fresh.restore(saved);assert.equal(fresh.stars,2);
});

const toStage=(h,index,id='harbor-ghost')=>{if(h.activeId!==id)h.accept(id);while(h.get(id).stage<index)finishStage(h);return h.stage()};

test('every stage has prompt, doing and done, and no stage text names a key',()=>{
 for(const h of HEISTS){
  assert.ok(h.closing&&h.par>0&&alarmStars(h)>=2,h.id);
  for(const s of h.stages){
   for(const k of ['prompt','doing','done'])assert.ok(typeof s[k]==='string'&&s[k],`${h.id} ${s.kind} ${k}`);
   assert.doesNotMatch(s.prompt+s.done,/!/);
   if(s.kind!=='prepare')assert.doesNotMatch(s.text,/\bPress\b|\bTap\b|\bUse \/|\bE\b|\bR\b|Task button/,s.text);
  }
  assert.equal(h.stages[0].prompt,'go over the plan with '+h.fixer);
  assert.equal(h.stages[4].action,'Reach the safe route');
  assert.equal(h.stages[4].text,'Take a car to the gold ring. Lose every star, then stop inside it.');
 }
 assert.deepEqual(HEISTS.map(alarmStars),[2,2,2,3,2]);
});

test('block reports need-car, then wanted, then moving; canInteract follows it',()=>{
 const wanted=createWanted();const h=createHeistSystem({wanted});
 assert.equal(h.block(0,0),null,'no contract');
 const s=toStage(h,4);const at=c=>[s.x,s.z,c];
 wanted.set(45);
 assert.equal(h.block(...at({speed:9})),'need-car');
 assert.equal(h.block(...at({inVehicle:true,speed:9})),'wanted');
 assert.equal(h.canInteract(...at({inVehicle:true})),false);
 wanted.reset();
 assert.equal(h.block(...at({inVehicle:true,speed:-1.5})),'moving');
 assert.equal(h.canInteract(...at({inVehicle:true,speed:1.5})),false);
 assert.equal(h.block(...at({inVehicle:true,speed:1})),null);
 assert.equal(h.canInteract(...at({inVehicle:true})),true,'no speed counts as stopped');
 assert.equal(h.block(s.x+40,s.z,{}),null,'outside the ring');
 h.begin(s.x,s.z,{inVehicle:true});assert.equal(h.stage().kind,'handover');
 const d=h.stage();wanted.set(12);assert.equal(h.block(d.x,d.z,{}),'wanted');wanted.reset();assert.equal(h.block(d.x,d.z,{}),null);
});

test('a late failure keeps a getaway checkpoint; an early one and abandon do not',()=>{
 const wanted=createWanted();const h=createHeistSystem({wanted});const id='harbor-ghost';
 toStage(h,2);assert.equal(h.fail('x').checkpoint,0);assert.equal(h.get(id).checkpoint,0);h.accept(id);assert.equal(h.get(id).stage,0);
 wanted.reset();toStage(h,5);for(let i=0;i<10;i++)h.tick(.1,{x:0,z:0});wanted.set(85);h.tick(.1,{x:0,z:0});const before=h.get(id);
 assert.equal(h.fail('x').checkpoint,4);
 assert.equal(h.get(id).status,'available');assert.equal(h.activeId,null);assert.ok(wanted.heat>85,'fail only adds heat');
 const saved=h.serialize();const b=createHeistSystem();b.restore(saved);assert.equal(b.get(id).checkpoint,4);
 assert.equal(b.accept(id),true);assert.equal(b.stage().kind,'getaway');assert.equal(b.get(id).elapsed,before.elapsed);assert.equal(b.get(id).peakStars,4);
 assert.equal(b.fail('again').checkpoint,4);b.accept(id);assert.equal(b.abandon(),true);
 assert.equal(b.get(id).checkpoint,0);b.accept(id);assert.equal(b.get(id).stage,0);assert.equal(b.get(id).elapsed,0);assert.equal(b.get(id).peakStars,0);
});

test('elapsed and peak stars are tracked without bumping the revision',()=>{
 const wanted=createWanted();const h=createHeistSystem({wanted});h.accept('harbor-ghost');const rev=h.revision;
 wanted.set(65);for(let i=0;i<20;i++)h.tick(.1,{x:0,z:0});
 assert.ok(Math.abs(h.get('harbor-ghost').elapsed-2)<1e-9);assert.equal(h.get('harbor-ghost').peakStars,3);assert.equal(h.revision,rev);
});

test('rating and bonus',()=>{
 const heist=HEISTS[0];const r=(o)=>rateHeist({elapsed:100,peakStars:2,failures:0,heist,...o});
 assert.deepEqual(r(),{rating:'ghost',bonus:500});
 assert.equal(r({elapsed:heist.par}).rating,'ghost');
 assert.deepEqual(r({elapsed:heist.par+1}),{rating:'clean',bonus:250});
 assert.equal(r({peakStars:3}).rating,'clean');
 assert.deepEqual(r({peakStars:4}),{rating:'loud',bonus:0});
 assert.equal(r({failures:1}).rating,'loud');
});

test('the final result carries bonus, rating, time and failures, with the reward unchanged',()=>{
 const h=createHeistSystem({wanted:createWanted()});toStage(h,5);const s=h.stage();h.tick(.1,{x:0,z:0});
 const r=h.begin(s.x,s.z,{});
 assert.equal(r.type,'heist-complete');assert.equal(r.reward,3000);assert.equal(r.bonus,600);assert.equal(r.rating,'ghost');assert.equal(r.failures,0);assert.equal(r.elapsed,h.get('harbor-ghost').elapsed);assert.ok(r.elapsed>0);
 assert.equal(h.get('harbor-ghost').checkpoint,0);
});

test('old saves lack the new fields and broken ones are clamped',()=>{
 const id=HEISTS[0].id,h=createHeistSystem();
 h.restore({activeId:id,progress:{[id]:{status:'active',stage:2,attempt:1,failures:0}}});
 const p=h.get(id);assert.deepEqual([p.checkpoint,p.elapsed,p.peakStars],[0,0,0]);
 h.tick(.1,{});assert.ok(h.get(id).elapsed>0);
 h.restore({activeId:null,progress:{[id]:{status:'available',checkpoint:99,elapsed:'x',peakStars:40}}});
 const q=h.get(id);assert.deepEqual([q.checkpoint,q.elapsed,q.peakStars],[0,0,5]);
 h.restore({progress:{[id]:{elapsed:-5,peakStars:Infinity}}});assert.deepEqual([h.get(id).elapsed,h.get(id).peakStars],[0,0]);
});

test('one failure rates that run Loud but not every run after it', () => {
  const h = createHeistSystem();
  h.accept('harbor-ghost'); h.fail('QA');
  assert.equal(h.get('harbor-ghost').runFailures, 1);
  h.accept('harbor-ghost');
  const fresh = h.get('harbor-ghost');
  assert.deepEqual([fresh.runFailures, fresh.failures], [0, 1]);
  const saved = createHeistSystem();
  saved.restore(h.serialize());
  assert.equal(saved.get('harbor-ghost').runFailures, 0);
  saved.restore({ progress: { 'harbor-ghost': { runFailures: -3, failures: 2 } } });
  assert.equal(saved.get('harbor-ghost').runFailures, 0);
});

test('a checkpoint resume keeps the failures of the run', () => {
  const h = createHeistSystem({ wanted: createWanted() });
  toStage(h, 5); h.fail('QA');
  assert.ok(h.get('harbor-ghost').checkpoint > 0, 'the fixture has a checkpoint');
  h.accept('harbor-ghost');
  assert.equal(h.get('harbor-ghost').runFailures, 1);
});
