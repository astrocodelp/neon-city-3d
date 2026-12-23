// Session-scoped NPC memory and deterministic dialogue flow. Nano may embellish a line,
// never choose a node, choice, reward, or mission transition.
const SCRIPTS = {
 'Mara Chen': { role:'Club owner · Neon Strip', opening:'You came back. In Violet Hour, that usually means you need something—or you found something.', nodes:{
   trust:{text:'Three buyers want my ledger. Before I hand you their names, tell me what matters more: the payout, or who gets hurt?',choices:[
    {text:'No civilians get hurt. I want a clean job.',intent:'ethics_protect',next:'clean',memory:'clean-job',rep:{trust:2,community:1}},
    {text:'The payout. Keep the plan efficient.',intent:'ask_payout',next:'payout',memory:'payout-first',rep:{notoriety:1}},
    {text:'Ask about the After-Hours Ledger.',intent:'ask_job',next:'contract'}]},
   clean:{text:'Then we understand each other. I marked staff entrances, not crowd exits. Take the ledger, leave the people out of it. I will remember that condition.',choices:[{text:'What is my first move?',intent:'ask_job',next:'contract'},{text:'That is enough for now.',intent:'goodbye',next:'close'}]},
   payout:{text:'Direct. I can work with direct—but do not mistake speed for carelessness. The buyers remember sloppy work longer than successful work.',choices:[{text:'Give me the useful details.',intent:'ask_details',next:'contract'},{text:'I will come back prepared.',intent:'goodbye',next:'close'}]},
   contract:{text:'First review the plan here. Then copy the guest list, loop the bank cameras and take the ledger. You will need a car for the getaway; bring it back to me only after the heat cools.',choices:[{text:'Open The After-Hours Ledger in my journal.',intent:'accept_job',next:'close',heist:'after-hours-ledger'},{text:'What happens if the plan goes wrong?',intent:'ask_failure',next:'failure'}]},
   failure:{text:'You can abandon the contract and start fresh. No double payment, no pretending the first attempt did not happen. Get clear, change your route, and try again.',choices:[{text:'Understood. Show me the contract.',intent:'ask_job',next:'contract'},{text:'Leave.',intent:'goodbye',next:'close'}]},
   outcome:{text:'The contract is logged and paid. Before you go, do you want the outcome, the next opportunity, or just to return to the city?',choices:[{text:'Tell me what the outcome changed.',intent:'ask_details',next:'outcomeDetail'},{text:'Return to free roam.',intent:'goodbye',next:'close'}]},
   outcomeDetail:{text:'The handover is final and your reputation reflects it. I remember our earlier choices too. Shall we talk about another contract or what happens when a run fails?',choices:[{text:'Explain how another contract works.',intent:'ask_job',next:'contract'},{text:'What happens if a run fails?',intent:'ask_failure',next:'failure'}]},
   legacy:{text:'Your choices are in my memory, your reputation has changed, and this contract cannot pay twice. Other fixers still have work.',choices:[{text:'Return to free roam.',intent:'goodbye',next:'close'}]},
 }},
 'Patch': { role:'Harbor mechanic · The Harbor',opening:'Engines tell the truth faster than people. Yours sounds like it has been idling too long.',nodes:{
   trust:{text:'The ghost container is not a myth, but the guards are very real. Do you want driving advice or the short version?',choices:[{text:'Teach me how to handle a stolen car.',intent:'ask_driving',next:'drive',memory:'driving-advice'},{text:'Give me the container job.',intent:'ask_job',next:'contract',memory:'harbor-contract'}]},
   drive:{text:'E takes the driver seat. W and S control speed; A and D steer, Space brakes. Slow down before you leave, and E puts you beside the car—not inside a wall. Taking an occupied car creates heat.',choices:[{text:'Useful. Now tell me about the container.',intent:'ask_job',next:'contract'},{text:'I will practice first.',intent:'goodbye',next:'close'}]},
   contract:{text:'Copy the manifest, open the container, secure the drives. A vehicle is required at the getaway marker. I need the hardware, not a story about how close you came.',choices:[{text:'Open Harbor Ghost.',intent:'accept_job',next:'close',heist:'harbor-ghost'},{text:'How do I handle the getaway?',intent:'ask_getaway',next:'getaway'}]},
   getaway:{text:'Bring any vehicle to the getaway marker. If you steal an occupied one, expect heat. Wait below 45, then return here for the one-time handover.',choices:[{text:'Open Harbor Ghost.',intent:'accept_job',next:'close',heist:'harbor-ghost'},{text:'What happens to the drives?',intent:'ask_details',next:'drives'}]},
   drives:{text:'They go back to the people whose names were taken. That part is not negotiable. You still get paid, and I will remember whether you asked.',choices:[{text:'Open the contract.',intent:'accept_job',next:'close',heist:'harbor-ghost'},{text:'Leave.',intent:'goodbye',next:'close'}]},
 }},
 'Dex Holloway': { role:'Pirate broadcaster · Downtown',opening:'You are hearing the city between stations. Most people never learn to listen.',nodes:{
   trust:{text:'A transmitter is reading private debts on a dead frequency. I can silence it, but I need someone at the hardware. Are you listening for the story or the signal?',choices:[{text:'The people named deserve privacy.',intent:'ethics_protect',next:'privacy',memory:'protect-sources',rep:{trust:1}},{text:'I need the transmitter contract.',intent:'ask_job',next:'contract'}]},
   privacy:{text:'Good. Keep the recordings out of the news. Pull the core and return it; the broadcast stops, the evidence survives. That distinction matters.',choices:[{text:'Where do I begin?',intent:'ask_job',next:'contract'},{text:'I will think about it.',intent:'goodbye',next:'close'}]},
   contract:{text:'Tune the relay, clone the codes, then pull the core. Expect heat after the access point. Use a vehicle to reach the getaway route and bring the core here.',choices:[{text:'Open Dead Drop Frequency.',intent:'accept_job',next:'close',heist:'dead-drop-frequency'},{text:'How do I escape after pulling the core?',intent:'ask_getaway',next:'getaway'}]},
   getaway:{text:'A vehicle is required at the marked route. Heat must be below 45. You can abandon and retry from H without losing the story so far.',choices:[{text:'Open Dead Drop Frequency.',intent:'accept_job',next:'close',heist:'dead-drop-frequency'},{text:'Why keep the evidence?',intent:'ask_details',next:'evidence'}]},
   evidence:{text:'Because silence without proof is just another powerful person getting away with something. I decide what goes on air—not you, not the police.',choices:[{text:'Open the contract.',intent:'accept_job',next:'close',heist:'dead-drop-frequency'},{text:'Leave.',intent:'goodbye',next:'close'}]},
 }},
 'Victor Sato': { role:'Executive fixer · The Heights',opening:'Punctual enough. The Heights pays for discretion, not charm.',nodes:{
   trust:{text:'An archive of purchased debts sits behind an executive key and a private power grid. Which do you want explained: access or consequences?',choices:[{text:'Access. Give me the exact sequence.',intent:'ask_job',next:'contract'},{text:'Consequences. Who owns these debts?',intent:'ask_details',next:'ethics',memory:'asked-about-debt',rep:{community:1}}]},
   ethics:{text:'People who prefer their names out of directories. Copy the archive; do not erase it. Destruction would make us thieves and them victims. I prefer leverage.',choices:[{text:'Then give me the contract.',intent:'ask_job',next:'contract'},{text:'I need to consider that.',intent:'goodbye',next:'close'}]},
   contract:{text:'Clone the key, blind the grid, copy the archive. Leave by car and cool the heat below 45 before returning. A failed attempt resets the objectives, not your reputation.',choices:[{text:'Open The Heights Ransom.',intent:'accept_job',next:'close',heist:'heights-ransom'},{text:'How do I handle the getaway?',intent:'ask_getaway',next:'getaway'}]},
   getaway:{text:'Use any car you can lawfully take, or accept the heat of stealing one. Reach the gold marker below 45 heat, then return to me for the one-time handover.',choices:[{text:'Open The Heights Ransom.',intent:'accept_job',next:'close',heist:'heights-ransom'},{text:'I will prepare first.',intent:'goodbye',next:'close'}]},
 }},
 'Luna Reyes': { role:'Community organizer · Eastside',opening:'Eastside remembers who shows up. It also remembers why.',nodes:{
   trust:{text:'Our community fund was moved through a showroom account. I can prove it, but proof alone will not repaint the market. Will you help recover it?',choices:[{text:'Yes. The fund goes back to the neighborhood.',intent:'ethics_protect',next:'community',memory:'fund-for-community',rep:{community:2,trust:1}},{text:'Tell me what the job pays.',intent:'ask_payout',next:'pay'}]},
   community:{text:'That is the answer I hoped for. Collect the kit, recover the fund, replace the ledger. Bring it back here and we will light the mural together.',choices:[{text:'Open Eastside Dawn.',intent:'accept_job',next:'close',heist:'eastside-dawn'},{text:'How do I bring the fund home?',intent:'ask_getaway',next:'getaway'}]},
   getaway:{text:'Take a vehicle to the marked route, let the heat cool below 45, then bring the ledger back here. The handover pays once and the neighbors regroup after failure.',choices:[{text:'Open Eastside Dawn.',intent:'accept_job',next:'close',heist:'eastside-dawn'},{text:'Who else is helping?',intent:'ask_details',next:'lookouts'}]},
   pay:{text:'Sixteen hundred, plus whatever your conscience is worth. The money is real; so is the need. Decide which one brought you here.',choices:[{text:'The neighborhood comes first.',intent:'ethics_protect',next:'community'},{text:'Just show me the job.',intent:'accept_job',next:'close',heist:'eastside-dawn'}]},
   lookouts:{text:'Three neighbors, each with a different route. If a run fails, they regroup instead of taking a pointless risk. So should you.',choices:[{text:'Open Eastside Dawn.',intent:'accept_job',next:'close',heist:'eastside-dawn'},{text:'Leave.',intent:'goodbye',next:'close'}]},
 }},
 'Rook': { role:'Street mechanic · Old Town',opening:'Need wheels, directions, or someone who will not ask questions?',nodes:{
   trust:{text:'Around here you can borrow a parked car quietly or pull a driver out and announce yourself to the whole district. Which lesson are you after?',choices:[{text:'Show me the driving controls.',intent:'ask_driving',next:'drive',memory:'driving-advice'},{text:'Where can I find real work?',intent:'ask_job',next:'work'}]},
   drive:{text:'E enters and exits. W accelerates, S brakes and reverses, A and D steer. Space is the handbrake. Keep it slow near people and buildings.',choices:[{text:'Now point me toward work.',intent:'ask_job',next:'work'},{text:'Thanks, Rook.',intent:'goodbye',next:'close'}]},
   work:{text:'Mara runs contracts from Neon Strip. Patch has harbor work, Dex knows the airwaves, Victor pays Heights rates, and Luna needs help in Eastside. H opens the journal.',choices:[{text:'I will talk to them.',intent:'goodbye',next:'close'}]},
 }},
};
// Recorded lines still say "below 45"; this unvoiced note states the rule the game enforces.
const HANDOVER_NOTE = 'Handover needs 0 stars. Stay out of sight and they clear.';
const NOTE_NODES = { 'Patch':['getaway'], 'Dex Holloway':['getaway'], 'Victor Sato':['contract','getaway'], 'Luna Reyes':['getaway'] };
/** The note to show under a dialogue line, or null. */
export const HANDOVER_NOTES = (npcName, nodeId) => (NOTE_NODES[npcName]?.includes(nodeId) ? HANDOVER_NOTE : null);
// Same words as the voiced completion line (COMPLETE_PREFIX in js/voice-script.js).
const DONE_LINE = 'You finished the contract. The handover is logged, and I will not ask you to do it twice.';
// A finished fixer's script for one visit: nothing that offers the paid contract, or leads to an offer.
// Kept outside SCRIPTS, so every scripted line still has its recorded clip.
function finished(script) {
  const offers = new Set(Object.keys(script.nodes).filter(k => script.nodes[k].choices.some(c => c.heist)));
  const leave = [{ text:'Return to free roam.', intent:'goodbye', next:'close' }];
  const nodes = {};
  for (const [id, node] of Object.entries(script.nodes)) {
    const choices = node.choices.filter(c => !c.heist && !offers.has(c.next));
    nodes[id] = { ...node, choices: choices.length ? choices : leave };
  }
  // Mara has a voiced outcome node with its own follow-ups; the others share this one.
  nodes.outcome ||= { text: DONE_LINE + ' ' + script.opening, choices: leave };
  return { ...script, nodes };
}
export function createConversationSystem({ onReputation=()=>{}, onHeist=()=>{} }={}) {
 const memories=new Map(); let current=null;
 function memory(name){if(!memories.has(name))memories.set(name,{visits:0,node:null,choices:[],heistResults:[]});return memories.get(name)}
 function open(name,heistStatus=null){
   let script=SCRIPTS[name];if(!script)return null;const m=memory(name);m.visits++;
   if(heistStatus)m.done=heistStatus==='complete';
   let text=script.opening,node='trust';
   if(m.done){
     script=finished(script);node='outcome';text=DONE_LINE+' '+script.opening;
     if(!m.heistResults.includes('The contract is complete. Good work.'))m.heistResults.push('The contract is complete. Good work.');
   }else if(m.visits>1){const last=m.choices[m.choices.length-1];text=`${name.split(' ')[0]} remembers you${last?`—especially “${last.text}”`:''}. ${m.heistResults.length?m.heistResults[m.heistResults.length-1]+' ':''}${script.nodes[m.node]?.text||script.nodes.trust.text}`;}
   current={name,script,node,history:[{speaker:name,text,source:'scripted'}]};m.node=node;
   // A first visit reads the question the choices answer. Kept apart from `text`, which has its own clip.
   const question=node==='trust'&&m.visits===1?script.nodes.trust.text:null;
   return {name,role:script.role,text,question,source:'scripted',choices:script.nodes[node].choices.map((c,i)=>({...c,index:i})),history:current.history,visits:m.visits};
 }
 function choose(index){
   if(!current)return null;const node=current.script.nodes[current.node];const c=node?.choices[index];if(!c)return null;
   const m=memory(current.name);m.choices.push({node:current.node,text:c.text});if(c.memory)m.memory=c.memory;
   if(c.rep)onReputation(c.rep);if(c.heist)onHeist(c.heist);
   if(c.next==='close'){const history=[...current.history,{speaker:'You',text:c.text},{speaker:current.name,text:'We will continue this when you return.',source:'scripted'}];current=null;return {close:true,history};}
   current.node=c.next;const next=current.script.nodes[c.next];m.node=c.next;
   current.history.push({speaker:'You',text:c.text},{speaker:current.name,text:next.text,source:'scripted'});
   return {name:current.name,text:next.text,source:'scripted',choices:next.choices.map((x,i)=>({...x,index:i})),history:current.history};
 }
 function recordHeist(name,result){const m=memory(name);m.heistResults.push(result);}
 return {open,choose,recordHeist,memory,get current(){return current},scripts:SCRIPTS};
}
