import { approachFor } from './route-approach.js';
import { createWanted, starsForHeat } from './wanted-system.js';

// Each task point is the ring in front of a thing to work on (js/job-props-plan.js); move both together.
// Five playable contracts. State transitions are deterministic; rendering never grants rewards.
const plans = [
  ['after-hours-ledger', 'The After-Hours Ledger', 'Mara Chen', 'Neon Strip', 2500, { notoriety: 4, influence: 2 },
    'Mara has sold the same private ledger to three buyers. Lift it before the club closes, then let the city argue over who was robbed.',
    ['Photograph the guest list', 'Plant the camera loop', 'Crack the private ledger'],
    [[-22.6,10],[-75.9,-10],[-71.5,-20]],[-10,35]],
  ['harbor-ghost', 'Harbor Ghost', 'Patch', 'The Harbor', 3000, { notoriety: 5, trust: 2 },
    'A ghost container is carrying seized community drives. Patch needs the original hardware returned before the harbor manifest is wiped.',
    ['Copy the manifest', 'Open the ghost container', 'Secure the community drives'],
    [[153.6,-94.3],[157.2,-97],[160.7,-74]],[75.4,-62.5]],
  ['dead-drop-frequency', 'Dead Drop Frequency', 'Dex Holloway', 'Downtown Core', 3500, { notoriety: 4, influence: 3 },
    'Dex found a pirate transmitter broadcasting names and debts. Take its core before the next scheduled transmission.',
    ['Tune the relay', 'Clone the access codes', 'Pull the transmitter core'],
    [[0,22],[12,-36.2],[-71,-36.1]],[18,21.6]],
  ['heights-ransom', 'The Heights Ransom', 'Victor Sato', 'The Heights', 4200, { prestige: 3, notoriety: 5, influence: 2 },
    'Victor calls it an audit. Someone in The Heights has been buying debts and people. Take the archive before the next payment clears.',
    ['Clone the executive key', 'Blind the mansion grid', 'Copy the blackmail archive'],
    [[-41,-35.4],[-50,-76.2],[-70.5,-75.9]],[-4,21.6]],
  ['eastside-dawn', 'Eastside Dawn', 'Luna Reyes', 'Eastside', 1600, { community: 6, trust: 3 },
    'Luna’s community fund was stolen and laundered through a market ledger. Steal it back quietly, then restore the neighborhood record.',
    ['Collect the paint and plans', 'Recover the community fund', 'Replace the market ledger'],
    [[-36.2,67.5],[10,35],[65,-20.1]],[-35,62]],
];
const rooms = { 'after-hours-ledger': ['After_Dark_Nightclub'], 'dead-drop-frequency': ['BEK_Studios'], 'eastside-dawn': [null,'Neon_Bank'] };
// Per contract: the heat the alarm raises, the par time in seconds, the fixer's line on payout,
// and one row per task (prompt after "Press E to ", progress label, completion line).
const extras = {
  'after-hours-ledger': { plan:'Mara: “Go into Violet Hour. Photograph the guest list, loop the cameras, crack the ledger. The alarm will go off. Lose the police, then bring it to me.”', alarmHeat:40, par:300, closing:'Three buyers, four signatures. You just became the most interesting person on the Strip.', handover:'hand the ledger to Mara Chen', tasks:[
    ['photograph the guest list','Photographing the guest list','Guest list captured. Four names, and one is yours.'],
    ['plant the camera loop','Looping the street cameras','Cameras are looping. You have a blind spot.'],
    ['crack the private ledger','Cracking the ledger','Ledger secured. Somebody heard the lock.']] },
  'harbor-ghost': { plan:'Patch: “Copy the manifest, open the ghost container, take the drives. The yard alarm will go. Lose them, then bring the drives to me.”', alarmHeat:45, par:330, closing:'These go back to the people on them. You did right by the harbor.', handover:'return the drives to Patch', tasks:[
    ['copy the manifest','Copying the manifest','Two manifests, one stamp. You have both.'],
    ['open the ghost container','Cutting the container seal','The seal is off. The drives are still inside.'],
    ['secure the community drives','Packing the drives','Drives secured. The yard alarm is live.']] },
  'dead-drop-frequency': { plan:'Dex: “Tune the relay, clone the codes, pull the core. They will hear it go quiet. Lose them, then hand me the core.”', alarmHeat:50, par:330, closing:'Silence has a price, and tonight we set it.', handover:'hand the core to Dex Holloway', tasks:[
    ['tune the relay','Tuning the relay','Signal found. It is reading names.'],
    ['clone the access codes','Cloning the codes','Codes cloned. The transmitter will open for you.'],
    ['pull the transmitter core','Pulling the core','Core out. The dead band went silent, and they noticed.']] },
  'heights-ransom': { plan:'Victor: “Clone the key, blind the grid, copy the archive. Security will call it in. Lose them, then deliver it to me.”', alarmHeat:62, par:360, closing:'An audit, as I said. Every debt in that archive is now a question they must answer.', handover:'deliver the archive to Victor Sato', tasks:[
    ['clone the executive key','Cloning the executive key','Key cloned. It still thinks you are management.'],
    ['blind the mansion grid','Blinding the grid','The grid is dark. Move.'],
    ['copy the blackmail archive','Copying the archive','Archive copied. Private security has called it in.']] },
  'eastside-dawn': { plan:'Luna: “Collect the paint, get the fund back, swap the ledger. It will get loud. Lose them, then bring the record home.”', alarmHeat:40, par:330, closing:'The lights are back on. The wall has room for one more name.', handover:'bring the record home to Luna Reyes', tasks:[
    ['collect the paint and plans','Collecting the paint and plans','Paint and plans in hand. The lookouts are in place.'],
    ['recover the community fund','Recovering the fund','The fund is back. Every cent of it.'],
    ['replace the market ledger','Swapping the ledger','The true ledger is in place. The false one is already missed.']] },
};
export const HEISTS = plans.map(([id,title,fixer,district,reward,rep,brief,actions,points,drop], hi) => ({
  id,title,fixer,district,reward,rep,brief, getaway: hi % 2 === 0 ? [84,66] : [84,-16],
  alarmHeat:extras[id].alarmHeat, par:extras[id].par, closing:extras[id].closing,
  stages: [
    { kind:'prepare', title:'Meet the fixer', action:'Review the plan with '+fixer, text:brief, prompt:'go over the plan with '+fixer, doing:'Going over the plan', done:'You know the plan.', plan:extras[id].plan, x:drop[0], z:drop[1], radius:6 },
    ...actions.map((action,i)=>({ room:rooms[id]?.[i], kind:i===1?'entry':'objective', title:action, action, text:rooms[id]?.[i]?'Go inside the marked venue and walk to the gold ring.':'Start the task in the ring, then hold your ground.', prompt:extras[id].tasks[i][0], doing:extras[id].tasks[i][1], done:extras[id].tasks[i][2], x:points[i][0],z:points[i][1],radius:5,duration:2.4+i*.4 })),
    { kind:'getaway', title:'Lose the pursuit', action:'Reach the safe route', text:'Take a car to the gold ring. Lose every star, then stop inside it.', prompt:'switch to the clean route', doing:'Switching routes', done:'You are clear.', x:84,z:hi%2===0?66:-16,radius:8 },
    { kind:'handover', title:'Complete the handover', action:'Return to '+fixer, text:'Bring the objective back to the fixer. The contract pays only on handover.', prompt:extras[id].handover, doing:'Handing it over', done:'Handover complete.',x:drop[0],z:drop[1],radius:6 },
  ],
}));
// Stages against a facade carry the street-side point the GPS routes to (tools/gen_approach.mjs).
for (const h of HEISTS) for (const s of h.stages) { const a = approachFor(s); if (a) s.approach = a; }
export function heistById(id) { return HEISTS.find(h => h.id === id) || null; }
/** Stars the contract's alarm puts on the player. The alarm itself is raised by the game. */
export const alarmStars = heist => starsForHeat(heist?.alarmHeat || 0);
export function rateHeist({ elapsed, peakStars, failures, heist }) {
  const rating = !failures && elapsed <= heist.par && peakStars <= alarmStars(heist) ? 'ghost'
    : !failures && peakStars <= 3 ? 'clean' : 'loud';
  return { rating, bonus: Math.round(heist.reward * ({ ghost: .2, clean: .1, loud: 0 })[rating]) };
}
const CHECKPOINT = 4;          // the getaway: a late arrest does not replay the tasks
const MAX_ELAPSED = 1e7;       // seconds; only guards against a broken save
const clamp = (v, max) => { const n = Number(v); return Number.isFinite(n) ? Math.max(0, Math.min(max, n)) : 0; };
// `wanted` is the shared wanted-system (js/wanted-system.js); a private one is created for tests and tools.
export function createHeistSystem({ onChange = () => {}, wanted: shared = null } = {}) {
  const ownsWanted = !shared, wanted = shared || createWanted();
  const progress = Object.fromEntries(HEISTS.map(h=>[h.id,{status:'available',stage:0,attempt:0,rewarded:0,failures:0,runFailures:0,checkpoint:0,elapsed:0,peakStars:0}]));
  let activeId=null,busy=null,revision=0;
  const active=()=>activeId?heistById(activeId):null;
  const get=id=>({...progress[id]});
  const stage=()=>{const h=active();return h?h.stages[progress[h.id].stage]||null:null};
  const changed=()=>{revision++;onChange()};
  function accept(id) {
    const h=heistById(id); if(!h||progress[id].status==='complete'||(activeId&&activeId!==id))return false;
    const p=progress[id];
    if(p.status!=='active'){
      const resume=p.checkpoint>0;
      progress[id]={...p,status:'active',stage:p.checkpoint,attempt:p.attempt+1,runFailures:resume?p.runFailures:0,elapsed:resume?p.elapsed:0,peakStars:resume?p.peakStars:0};
    }
    activeId=id;busy=null;changed();return true;
  }
  // Heat is left alone: dropping a contract must not be a way to shake the police.
  function reset(id,checkpoint) {
    if(!id||id!==activeId||!progress[id])return false;
    progress[id]={...progress[id],status:'available',stage:0,checkpoint};
    activeId=null;busy=null;changed();return true;
  }
  const abandon=(id=activeId)=>reset(id,0);
  // Why the objective under the player cannot be used yet; null when it can, or is not here.
  function block(x,z,context={}) {
    const s=stage();if(!s||busy||progress[activeId]?.status!=='active')return null;
    if(!inRange(s,x,z))return null;
    if(s.kind==='getaway'&&!context.inVehicle)return 'need-car';
    if((s.kind==='objective'||s.kind==='entry')&&context.inVehicle)return 'on-foot';
    if((s.kind==='getaway'||s.kind==='handover')&&wanted.stars>0)return 'wanted';
    if(s.kind==='getaway'&&Math.abs(context.speed||0)>1)return 'moving';
    return null;
  }
  const inRange=(s,x,z)=>Number.isFinite(x)&&Number.isFinite(z)&&Math.hypot(x-s.x,z-s.z)<=(s.radius||5);
  function canInteract(x,z,context={}) {
    const s=stage();if(!s||busy||progress[activeId]?.status!=='active')return false;
    return inRange(s,x,z)&&!block(x,z,context);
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
      p.status='complete';p.stage=h.stages.length;p.checkpoint=0;activeId=null;
      p.peakStars=Math.max(p.peakStars,wanted.stars);
      const {elapsed,runFailures:failures}=p,{rating,bonus}=rateHeist({elapsed,peakStars:p.peakStars,failures,heist:h});
      const paid=p.rewarded>0,reward=paid?0:h.reward;p.rewarded=h.reward;
      wanted.reduce(12);changed();
      return {type:'heist-complete',heist:h,stage:s,reward,bonus:paid?0:bonus,rating,elapsed,failures};
    }
    p.stage=index+1;changed();return {type:'stage-complete',heist:h,stage:s,next:h.stages[p.stage]};
  }
  function tick(dt,context={}) {
    dt=Math.max(0,Math.min(dt,.1));if(ownsWanted)wanted.update(dt,{seenByPolice:false});
    // Time and peak stars feed the rating; no revision bump, nothing visible changes.
    if(activeId){const p=progress[activeId];p.elapsed+=dt||0;p.peakStars=Math.max(p.peakStars,wanted.stars);}
    if(!busy)return null;
    const h=active(),s=stage();
    if(!s||progress[busy.id].stage!==busy.index||Math.hypot(context.x-s.x,context.z-s.z)>(s.radius||5)+1){busy=null;changed();return {type:'interrupted',heist:h,stage:s};}
    if(context.incapacitated||context.playerHealth<=0){fail('You were incapacitated.');return {type:'failed',heist:h,stage:s};}
    busy.remaining-=dt;if(busy.remaining>0)return null;
    return completeStage(s);
  }
  function fail(reason='Contract interrupted') {
    const h=active();if(!h)return false;
    const p=progress[h.id],checkpoint=p.stage>=CHECKPOINT?CHECKPOINT:0;
    p.failures++;p.runFailures++;wanted.addHeat(8,'heist-failed');reset(h.id,checkpoint);return {type:'failed',heist:h,reason,checkpoint};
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
        attempt:Number(p.attempt)||0,rewarded:paid?h.reward:0,failures:Number(p.failures)||0,runFailures:Math.floor(clamp(p.runFailures,1e6)),
        checkpoint:!paid&&Number(p.checkpoint)===CHECKPOINT?CHECKPOINT:0,
        elapsed:clamp(p.elapsed,MAX_ELAPSED),peakStars:Math.floor(clamp(p.peakStars,5))};
      if(running)activeId=h.id;
    }
    busy=null;if(ownsWanted)wanted.restore({heat:data.heat});changed();return true;
  }
  return {HEISTS,get,active,stage,accept,abandon,fail,block,canInteract,begin,tick,addHeat,serialize,restore,isBusy:()=>!!busy,
    get wanted(){return wanted},get stars(){return wanted.stars},get activeId(){return activeId},get busy(){return busy},get heat(){return wanted.heat},get revision(){return revision}};
}
