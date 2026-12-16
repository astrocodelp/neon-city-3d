import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {router} from '../js/heist-route.js';
import {HEISTS,createHeistSystem} from '../js/heists.js';
import {doors} from '../js/interiors.js';
const walls=JSON.parse(readFileSync(new URL('../assets/city/colliders.json',import.meta.url))).cells.filter(c=>c.top>=2.5&&c.hx>=.4&&c.hz>=.4);
test('all stages have a clear approach, including driving and actual venue doors',()=>{
 const walk=router(walls),drive=router(walls,true);
 for(const h of HEISTS){let prev={x:0,z:26};for(const s of h.stages){
  if(s.room)assert.ok(doors.some(d=>d.file===s.room&&s.x===d.x&&s.z===d.z));
  const car=s.kind==='getaway';
  const path=car?drive({x:4,z:23.6},s):walk(prev,s);
  assert.ok(path.length>1,s.action);
  assert.ok(Math.hypot(path.at(-1).x-s.x,path.at(-1).z-s.z)<2,s.action);
  for(let i=2;i<path.length;i++){
   const a=path[i-1],b=path[i];assert.ok(a.x===b.x||a.z===b.z);
   const pad=car?2.4:.46;
   assert.ok(!walls.some(w=>Math.max(a.x,b.x)>w.x-w.hx-pad&&Math.min(a.x,b.x)<w.x+w.hx+pad&&Math.max(a.z,b.z)>w.z-w.hz-pad&&Math.min(a.z,b.z)<w.z+w.hz+pad),s.action);
  }prev=s;
 }}
});
test('paid saves cannot be reset or replayed',()=>{
 const h=createHeistSystem(),id=HEISTS[0].id;
 h.restore({activeId:id,progress:{[id]:{status:'active',rewarded:2500,stage:5}}});
 assert.equal(h.active(),null);assert.equal(h.abandon(id),false);assert.equal(h.accept(id),false);
});
