import test from 'node:test';
import assert from 'node:assert/strict';
import { createVehicleSystem } from '../js/vehicle-system.js';
import { createCombatSystem } from '../js/combat-system.js';
import { createConversationSystem } from '../js/conversation-system.js';

test('parked vehicle enter, acceleration, braking, reverse and safe exit',()=>{
 const car={id:'parked',x:0,z:0,heading:0,speed:0,occupied:false};const player={x:2,z:0};const v=createVehicleSystem();
 assert.equal(v.enter(car,{x:20,z:0}).ok,false);assert.equal(v.enter(car,player).ok,true);assert.equal(v.driving.stolen,false);
 for(let i=0;i<20;i++)v.step({forward:true},.05);assert.ok(car.speed>5);
 v.step({left:true,forward:true},.05);assert.notEqual(car.heading,0);
 v.step({brake:true},.05);const speed=car.speed;v.step({brake:true},.05);assert.ok(car.speed<speed);
 for(let i=0;i<60;i++)v.step({back:true},.05);assert.ok(car.speed<0);
 assert.equal(v.exit(car,player,()=>null).ok,false);assert.ok(v.driving);
 assert.equal(v.exit(car,player,()=>({x:4,z:1})).ok,true);assert.deepEqual(player,{x:4,z:1});assert.equal(car.playerDriving,false);assert.equal(v.driving,null);
});

test('occupied vehicle theft is recognized once and reports a consequence',()=>{
 const crimes=[];const car={x:0,z:0,heading:0,speed:0,occupied:true};const v=createVehicleSystem({onCrime:c=>crimes.push(c)});
 const result=v.enter(car,{x:0,z:0});assert.equal(result.stolen,true);assert.equal(crimes.length,1);assert.equal(crimes[0].type,'vehicle-theft');
 assert.equal(v.enter(car,{x:0,z:0}).ok,false);assert.equal(crimes.length,1);
});

test('weapon range, cooldown, health, non-graphic incapacitation and menu blocking',()=>{
 const crimes=[],defeated=[];const c=createCombatSystem({onCrime:x=>crimes.push(x),onDefeated:x=>defeated.push(x)});
 const npc={id:'civilian',x:0,z:-5,health:100};c.register(npc.id,npc);
 assert.equal(c.fire({x:0,z:0,yaw:0,targets:[npc]}).ok,false);c.equip(true);
 assert.equal(c.fire({x:0,z:0,yaw:0,targets:[npc],blocked:true}).ok,false);assert.equal(npc.health,100);
 assert.equal(c.fire({x:0,z:0,yaw:0,targets:[npc]}).hit,true);assert.equal(npc.health,66);
 assert.equal(c.fire({x:0,z:0,yaw:0,targets:[npc]}).ok,false,'cooldown');
 c.tick(.4);c.damage(npc.id,34);c.tick(.4);const result=c.damage(npc.id,34);
 assert.equal(result.incapacitated,true);assert.equal(npc.health,0);assert.equal(npc.incapacitated,true);assert.equal(npc.fleeing,false);
 assert.equal(defeated[0].nonGraphic,true);assert.equal(c.damage(npc.id,34).ok,false);assert.ok(c.heat>=40);assert.ok(crimes.length>=3);
});

test('shots outside range and aim cone miss without consequences',()=>{
 const c=createCombatSystem();c.equip(true);const npc={id:'far',x:0,z:-100,health:100};c.register(npc.id,npc);
 assert.equal(c.fire({x:0,z:0,yaw:0,targets:[npc]}).hit,false);assert.equal(npc.health,100);
 npc.z=-5;npc.x=5;c.tick(.4);assert.equal(c.fire({x:0,z:0,yaw:0,targets:[npc]}).hit,false);
});

test('heat decays and police only react while alert is active',()=>{
 const c=createCombatSystem();const cop={id:'cop',police:true,health:100,x:0,z:0};c.register('cop',cop);c.setHeat(80);
 assert.equal(c.tick(.1).length,1);for(let i=0;i<100;i++)c.tick(.1);assert.ok(c.heat<80);
});

test('every heist giver supports four exchanges, memory and mission choice',()=>{
 const accepted=[],reps=[];const c=createConversationSystem({onHeist:x=>accepted.push(x),onReputation:x=>reps.push(x)});
 const routes={
  'Mara Chen':['No civilians','What is my first','What happens if','Understood'],
  'Patch':['Teach me','Useful','How do I handle','Open Harbor'],
  'Dex Holloway':['The people','Where do I','How do I escape','Open Dead'],
  'Victor Sato':['Access','How do I handle','Open The Heights'],
  'Luna Reyes':['Yes.','How do I bring','Who else','Open Eastside'],
 };
 for(const [name,route] of Object.entries(routes)){
  let turn=c.open(name);assert.ok(turn.choices.length>=2);assert.equal(turn.source,'scripted');
  for(const phrase of route){const index=turn.choices.findIndex(x=>x.text.startsWith(phrase));assert.ok(index>=0,name+' missing '+phrase);turn=c.choose(index);assert.ok(turn.text||turn.close)}
  const revisit=c.open(name);assert.equal(revisit.visits,2);assert.match(revisit.text,/remembers you/);assert.ok(c.memory(name).choices.length>=3);
 }
 assert.ok(accepted.includes('harbor-ghost'));assert.ok(accepted.includes('dead-drop-frequency'));assert.ok(accepted.includes('heights-ransom'));assert.ok(accepted.includes('eastside-dawn'));
 const mara=c.open('Mara Chen','complete');assert.match(mara.text,/finished the contract/);assert.equal(mara.source,'scripted');
 c.choose(0);const outcome=c.choose(0);assert.ok(outcome.text);assert.ok(reps.length>0);
});

test('conversation outcomes are not reset on revisit and no fabricated AI source',()=>{
 const c=createConversationSystem();c.open('Luna Reyes');c.choose(0);const memory=c.memory('Luna Reyes');assert.equal(memory.memory,'fund-for-community');
 const again=c.open('Luna Reyes');assert.equal(again.source,'scripted');assert.ok(memory.choices.length>0);assert.ok(c.memory('Luna Reyes').visits===2);
});

test('returning to the same car does not charge theft twice',()=>{
 const car={x:0,z:0,heading:0,occupied:true}, player={x:1,z:0};
 const system=createVehicleSystem();
 assert.ok(system.enter(car,player).stolen);
 assert.ok(system.exit(car,player,()=>({x:1,z:0})).ok);
 assert.equal(system.enter(car,player).stolen,false);
});
import {blockedPose} from '../js/vehicle-system.js';
test('chassis clears corners and detects parked and moving traffic',()=>{
 const car={x:0,z:0,heading:0};
 assert.equal(blockedPose(car,[{x:0,z:3,hx:1,hz:1}],[car],[]),true);
 assert.equal(blockedPose(car,[],[car,{x:2,z:0,heading:0}],[]),true);
 assert.equal(blockedPose(car,[],[],[{x:0,z:4,hx:0,hz:1}]),true);
 assert.equal(blockedPose(car,[],[car],[]),false);
 const v=createVehicleSystem();car.speed=22;v.enter(car,car);
 for(let i=0;i<20;i++)v.step({forward:true,brake:true},.05);
 assert.equal(car.speed,0);
});
test('arcade burst counter and timed reload',()=>{
 const c=createCombatSystem();c.equip();const shot=()=>c.fire({targets:[],yaw:0});
 for(let i=0;i<8;i++){assert.ok(shot().ok);c.tick(.4)}
 assert.equal(shot().ok,false);assert.equal(c.shots,8);assert.ok(c.reload());
 c.tick(.5);assert.equal(shot().ok,false);c.tick(.6);assert.equal(c.ammo,8);
});

test('a shot does not pass through a wall, and reaches the next target in the open', () => {
  const asked = [];
  const combat = createCombatSystem();
  const behind = { id: 'behind', x: 0, z: -6, health: 100 }, open = { id: 'open', x: 0, z: -12, health: 100 };
  const wide = { id: 'wide', x: 20, z: -6, health: 100 };
  for (const npc of [behind, open, wide]) combat.register(npc.id, npc);
  combat.equip(true);
  const losBlocked = target => { asked.push(target.id); return target === behind; };
  const result = combat.fire({ x: 0, z: 0, yaw: 0, targets: [behind, open, wide], losBlocked });
  assert.equal(result.id, 'open');
  assert.equal(behind.health, 100);
  assert.deepEqual(asked, ['behind', 'open'], 'only targets in the sights are tested against walls');
});

test('a stick steers in proportion; no stick falls back to the keys', () => {
  const turn = input => {
    const car = { id: 'c', x: 0, z: 0, heading: 0, speed: 8, occupied: false };
    const v = createVehicleSystem();
    v.enter(car, { x: 0, z: 0 });
    v.step({ forward: true, ...input }, .05);
    return car.heading;
  };
  const full = turn({ steer: 1 });
  assert.ok(Math.abs(full - turn({ left: true })) < 1e-9);
  assert.ok(Math.abs(turn({ steer: 0.25 }) - full / 4) < 1e-9);
  assert.equal(turn({ steer: 0, left: true }), full);
});
