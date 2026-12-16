import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {moveActor,onStreet} from '../js/street-life.js';
import {nearestSpeaker} from '../js/venue-state.js';
const make=(x=20,z=10)=>({holder:{position:{x,z},rotation:{}},intent:'fight',remaining:12});
const home={x:20,z:10};
const free=(x,z)=>[x,z];
const tick=(a,x,cars=[],resolve=free)=>moveActor(a,home,{x,z:10},0,.05,resolve,cars);
test('all five meeting points clear roads and city colliders and allow conversation',()=>{
  const cells=JSON.parse(readFileSync(new URL('../assets/city/colliders.json',import.meta.url))).cells.filter(c=>c.top>=2.5&&c.hx>=.4&&c.hz>=.4);
  const source=readFileSync(new URL('../js/game.js',import.meta.url),'utf8').split('const NPCS = [')[1].split('];')[0];
  const entries=Array.from(source.matchAll(/x: ([-.\d]+), z: ([-.\d]+)/g));
  assert.equal(entries.length,5);
  for(const [,sx,sz] of entries){
    const x=+sx,z=+sz,n={def:{x,z}};
    assert.ok(!onStreet({x,z}));
    assert.ok(!cells.some(c=>Math.abs(c.x-x)<c.hx+.5 && Math.abs(c.z-z)<c.hz+.5));
    assert.equal(nearestSpeaker([n],{x:x+1,z}),n);
  }
});
test('street destination stops on near sidewalk',()=>{
  const a=make();for(let i=0;i<120;i++)tick(a,28);
  assert.equal(a.holder.position.x,21.5);
});
test('yield at kerb then finish crossing even when goal changes',()=>{
  const a=make(),p=a.holder.position;
  for(let i=0;i<40;i++)tick(a,40,[{x:25,z:10}]);
  assert.ok(!onStreet(p));
  for(let i=0;i<20;i++)tick(a,40);
  assert.ok(onStreet(p));
  for(let i=0;i<70;i++)tick(a,28);
  assert.equal(p.x,34.5);
});
test('idle lane displacement and blocked return recover to sidewalk',()=>{
  for(const resolve of [free,()=>[28,10]]){
    const a=make(28);a.intent=null;
    for(let i=0;i<90;i++)tick(a,28,[],resolve);
    assert.deepEqual(a.holder.position,home); assert.equal(a.intent,null);
  }
});
test('social pause is suppressed in road but still works on pavement',async()=>{
  globalThis.matchMedia=()=>({matches:true});
  const {pose}=await import('../js/street-effects.js');
  const a=make(28); Object.assign(a,{intent:null,activity:'phone',phase:0,route:{...home}});
  pose(a,.1);assert.equal(a.route.resting,false);
  a.holder.position.x=20;pose(a,.1);assert.equal(a.route.resting,true);
});
