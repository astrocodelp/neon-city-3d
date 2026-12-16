import { approachFor } from './route-approach.js';
import { createWanted } from './wanted-system.js';

// Five playable contracts. State transitions are deterministic; rendering never grants rewards.
const plans = [
  ['after-hours-ledger', 'The After-Hours Ledger', 'Mara Chen', 'Neon Strip', 2500, { notoriety: 4, influence: 2 },
    'Mara has sold the same private ledger to three buyers. Lift it before the club closes, then let the city argue over who was robbed.',
    ['Photograph the guest list', 'Plant the camera loop', 'Crack the private ledger'],
    [[-22.6,10],[-84,-10],[-84,-28]],[-10,35]],
  ['harbor-ghost', 'Harbor Ghost', 'Patch', 'The Harbor', 3000, { notoriety: 5, trust: 2 },
    'A ghost container is carrying seized community drives. Patch needs the original hardware returned before the harbor manifest is wiped.',
    ['Copy the manifest', 'Open the ghost container', 'Secure the community drives'],
    [[66,-37],[84,-48],[77,-72]],[75.4,-62.5]],
  ['dead-drop-frequency', 'Dead Drop Frequency', 'Dex Holloway', 'Downtown Core', 3500, { notoriety: 4, influence: 3 },
    'Dex found a pirate transmitter broadcasting names and debts. Take its core before the next scheduled transmission.',
    ['Tune the relay', 'Clone the access codes', 'Pull the transmitter core'],
    [[0,22],[14,-38],[-84,-28]],[18,21.6]],
  ['heights-ransom', 'The Heights Ransom', 'Victor Sato', 'The Heights', 4200, { prestige: 3, notoriety: 5, influence: 2 },
    'Victor calls it an audit. Someone in The Heights has been buying debts and people. Take the archive before the next payment clears.',
    ['Clone the executive key', 'Blind the mansion grid', 'Copy the blackmail archive'],
    [[0,22],[-56,-74],[-84,-74]],[-4,21.6]],
  ['eastside-dawn', 'Eastside Dawn', 'Luna Reyes', 'Eastside', 1600, { community: 6, trust: 3 },
    'Luna’s community fund was stolen and laundered through a market ledger. Steal it back quietly, then restore the neighborhood record.',
    ['Collect the paint and plans', 'Recover the community fund', 'Replace the market ledger'],
    [[-34,62],[10,35],[65,-22]],[-35,62]],
];
const rooms = { 'after-hours-ledger': ['After_Dark_Nightclub'], 'dead-drop-frequency': ['BEK_Studios'], 'eastside-dawn': [null,'Neon_Bank'] };
export const HEISTS = plans.map(([id,title,fixer,district,reward,rep,brief,actions,points,drop], hi) => ({
  id,title,fixer,district,reward,rep,brief, getaway: hi % 2 === 0 ? [84,66] : [84,-16],
  stages: [
    { kind:'prepare', title:'Meet the fixer', action:'Review the plan with '+fixer, text:brief, x:drop[0], z:drop[1], radius:6 },
    ...actions.map((action,i)=>({ room:rooms[id]?.[i], kind:i===1?'entry':'objective', title:action, action, text:rooms[id]?.[i]?'Enter the marked venue and use the Task button or R.':'Press E or tap Use / Car once, then stay in the ring.', x:points[i][0],z:points[i][1],radius:5,duration:1.5+i*.35 })),
    { kind:'getaway', title:'Lose the pursuit', action:'Reach the drop with 0 stars', text:'Take a vehicle to the marked safe route. Reach the drop with 0 stars before handover.', x:84,z:hi%2===0?66:-16,radius:8 },
    { kind:'handover', title:'Complete the handover', action:'Return to '+fixer, text:'Bring the objective back to the fixer. The contract pays only on handover.',x:drop[0],z:drop[1],radius:6 },
  ],
}));
// Stages against a facade carry the street-side point the GPS routes to (tools/gen_approach.mjs).
for (const h of HEISTS) for (const s of h.stages) { const a = approachFor(s); if (a) s.approach = a; }
export function heistById(id) { return HEISTS.find(h => h.id === id) || null; }
// `wanted` is the shared wanted-system (js/wanted-system.js); a private one is created for tests and tools.
export function createHeistSystem({ onChange = () => {}, wanted: shared = null } = {}) {
  const ownsWanted = !shared, wanted = shared || createWanted();
  const progress = Object.fromEntries(HEISTS.map(h=>[h.id,{status:'available',stage:0,attempt:0,rewarded:0,failures:0}]));
  let activeId=null,busy=null,revision=0;
  const active=()=>activeId?heistById(activeId):null;
  const get=id=>({...progress[id]});
  const stage=()=>{const h=active();return h?h.stages[progress[h.id].stage]||null:null};
  const changed=()=>{revision++;onChange()};
  function accept(id) {
    const h=heistById(id); if(!h||progress[id].status==='complete'||(activeId&&activeId!==id))return false;
    if(progress[id].status!=='active'){progress[id]={status:'active',stage:0,attempt:progress[id].attempt+1,rewarded:progress[id].rewarded,failures:progress[id].failures};}
    activeId=id;busy=null;changed();return true;
  }
  function reset(id=activeId) {
    if(!id||id!==activeId||!progress[id])return false;
    progress[id]={status:'available',stage:0,attempt:progress[id].attempt,rewarded:progress[id].rewarded,failures:progress[id].failures};
    if(activeId===id)activeId=null;busy=null;wanted.reduce(15);changed();return true;
  }
  function canInteract(x,z,context={}) {
    const s=stage();if(!s||busy||progress[activeId]?.status!=='active')return false;
    if(!Number.isFinite(x)||!Number.isFinite(z)||Math.hypot(x-s.x,z-s.z)>(s.radius||5))return false;
    if(s.kind==='getaway'&&!context.inVehicle)return false;
    if(s.kind==='handover'&&wanted.stars>0)return false;
    return true;
  }
  function begin(x,z,context={}) {
    if(!canInteract(x,z,context))return null;
    const h=active(),s=stage();
    if(s.kind==='prepare'||s.kind==='handover'||s.kind==='getaway'){return completeStage(s);}
    busy={id:h.id,index:progress[h.id].stage,remaining:s.duration||1,total:s.duration||1};wanted.addCrime('heist-stage',{seen:false});changed();
    return {heist:h,stage:s,index:busy.index};
  }
  function completeStage(s) {
    const h=active(),p=progress[h.id],index=p.stage;busy=null;
    if(index+1>=h.stages.length){
      p.status='complete';p.stage=h.stages.length;activeId=null;
      const reward=p.rewarded?0:h.reward;p.rewarded=h.reward;
      wanted.reduce(12);changed();
      return {type:'heist-complete',heist:h,stage:s,reward};
    }
    p.stage=index+1;changed();return {type:'stage-complete',heist:h,stage:s,next:h.stages[p.stage]};
  }
  function tick(dt,context={}) {
    dt=Math.max(0,Math.min(dt,.1));if(ownsWanted)wanted.update(dt,{seenByPolice:false});
    if(!busy)return null;
    const h=active(),s=stage();
    if(!s||progress[busy.id].stage!==busy.index||Math.hypot(context.x-s.x,context.z-s.z)>(s.radius||5)+1){busy=null;changed();return {type:'interrupted',heist:h,stage:s};}
    if(context.incapacitated||context.playerHealth<=0){fail('You were incapacitated.');return {type:'failed',heist:h,stage:s};}
    busy.remaining-=dt;if(busy.remaining>0)return null;
    return completeStage(s);
  }
  function fail(reason='Contract interrupted') {
    const h=active();if(!h)return false;
    const p=progress[h.id];p.failures++;wanted.addHeat(8,'heist-failed');reset(h.id);return {type:'failed',heist:h,reason};
  }
  function addHeat(amount){wanted.addHeat(amount,'heat');changed()}
  function serialize(){return {activeId,heat:wanted.heat,progress:Object.fromEntries(Object.entries(progress).map(([id,p])=>[id,{...p}]))}}
  function restore(data){
    if(!data||typeof data!=='object')return false;
    activeId=null;
    for(const h of HEISTS){
      const p=data.progress?.[h.id];if(!p)continue;
      const paid=p.status==='complete'||Number(p.rewarded)>0;
      const running=!paid&&p.status==='active'&&(!data.activeId||data.activeId===h.id)&&!activeId;
      const index=Math.max(0,Math.floor(Number(p.stage)||0));
      progress[h.id]={status:paid?'complete':running?'active':'available',
        stage:paid?h.stages.length:Math.min(h.stages.length-Number(running),index),
        attempt:Number(p.attempt)||0,rewarded:paid?h.reward:0,failures:Number(p.failures)||0};
      if(running)activeId=h.id;
    }
    busy=null;if(ownsWanted)wanted.restore({heat:data.heat});changed();return true;
  }
  return {HEISTS,get,active,stage,accept,abandon:reset,fail,canInteract,begin,tick,addHeat,serialize,restore,isBusy:()=>!!busy,
    get wanted(){return wanted},get stars(){return wanted.stars},get activeId(){return activeId},get busy(){return busy},get heat(){return wanted.heat},get revision(){return revision}};
}
