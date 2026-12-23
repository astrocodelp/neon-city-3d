// Multi-turn story layer: validated state and choices are always deterministic.
import { shortText } from './gemini.js';
import { cycleFocus, isTypingTarget, trapTab } from './input.js';
import { aiChip, createNpcTalk, loadTalkResources } from './ai/npc-talk.js'; // ai-talk
import { createConversationSystem, HANDOVER_NOTES } from './conversation-system.js';
import { hasClaim, isInWorldText } from './ai/story-guard.js';
import { HEISTS } from './heists.js';
// nano.status() reports { mode, ready, label, local }. Browser labels stay Gemini Nano;
// the Steam shell supplies its own model name and never claims to be Gemini Nano.
export function sourceLabel(status) {
  const mode = status && typeof status === 'object' ? status.mode : status;
  const local = status?.local === true;
  const label = status?.label || (local ? 'On-device AI' : 'Gemini Nano');
  if (local) {
    return {
      unavailable: `Scripted dialogue · ${label} unavailable`,
      available: `Scripted choices · ${label} can be loaded`,
      downloading: `Scripted choices · ${label} loading`,
      downloadable: `Scripted choices · ${label} can be enabled`,
      disabled: `Scripted dialogue · ${label} disabled`,
      error: `Scripted dialogue · ${label} error`,
      ready: `${label} may embellish this scripted line`,
      checking: `Scripted dialogue · ${label} starting`,
      initializing: `Scripted dialogue · ${label} starting`,
    }[mode] || 'Scripted dialogue';
  }
  return {unavailable:'Scripted dialogue · Gemini Nano unavailable',available:'Scripted choices · Gemini Nano can be enabled',downloading:'Scripted choices · Gemini Nano downloading',downloadable:'Scripted choices · Gemini Nano can be enabled',disabled:'Scripted dialogue · Gemini Nano disabled',error:'Scripted dialogue · Gemini Nano error',ready:'Gemini Nano may embellish this scripted line',checking:'Scripted dialogue · Gemini Nano starting',initializing:'Scripted dialogue · Gemini Nano starting'}[mode]||'Scripted dialogue';
}
export function createStory(ctx) {
 const { $,clamp,state,sfx,setDialogueOpen,isDialogueOpen,updateHUD,getStoryDirector=()=>null,onBeforeOpen=()=>{},onAfterClose=()=>{},onHeist=()=>{},onChoice=()=>{},onSay=()=>{},onQuestion=()=>{},toasts=null }=ctx;
 let token=0,currentNpc=null,currentTurn=null,scene=null;
 const conversation=createConversationSystem({onReputation:rep=>{for(const[k,v]of Object.entries(rep))if(Number.isFinite(state.rep[k]))state.rep[k]=clamp(state.rep[k]+v,0,99);updateRep()},onHeist});
 // ai-talk: free-text chat. Intent model and NPC line pools load on the first conversation.
 // The reply is speech; any state change goes through choose() (conversation.choose(i)).
 let talk=null,talkResources=null,talkLoading=null,lastSay=null,sayBusy=false,sayCloseTimer=0;
 const sayEl=id=>$(id)||document.createElement('div');
 function resetSay(clearInput=true){lastSay=null;for(const id of ['dialogue-you','dialogue-reply']){const e=sayEl(id);e.textContent='';e.hidden=true;delete e.dataset.mood}const i=$('dialogue-say-input');if(clearInput&&i)i.value=''}
 function showChip(){const nano=getStoryDirector()?.nano;const status=nano?.status?.();const c=aiChip({nanoReady:Boolean(status?.ready),hasModel:talkResources?!!talkResources.model:true,result:lastSay,label:status?.label});const e=sayEl('dialogue-ai-chip');e.textContent=c.text;e.dataset.tier=c.tier}
 function ensureTalk(){
   if(talk)return Promise.resolve(talk);
   talkLoading=talkLoading||loadTalkResources().then(res=>{talkResources=res;talk=createNpcTalk({conversation,model:res.model,lines:res.lines,getNano:()=>getStoryDirector()?.nano||null,director:null});return talk}).catch(()=>null);
   return talkLoading;
 }
 function showNote(name,node){
   // The recorded line may still say "below 45"; the note under it states the rule in force.
   let e=$('dialogue-note');const text=HANDOVER_NOTES(name,node)||'';
   if(!e){if(!text)return;e=document.createElement('div');e.id='dialogue-note';$('dialogue-text').after?.(e)}
   e.textContent=text;e.hidden=!text;
 }
 function renderSay(npcName,text,r){
   const you=sayEl('dialogue-you'),reply=sayEl('dialogue-reply');
   you.textContent='You: '+text;you.hidden=false;
   if(r.lineNode){reply.textContent='';reply.hidden=true;token++;$('dialogue-text').textContent=r.line;showNote(npcName,r.lineNode)}
   else if(r.line){reply.textContent=npcName.split(' ')[0]+': '+r.line;reply.dataset.mood=r.mood;reply.hidden=false}
   else{reply.textContent='';reply.hidden=true}
 }
 async function say(raw){
   const input=$('dialogue-say-input');const text=String(raw??'').trim();
   if(!text||sayBusy||!currentNpc||!isDialogueOpen())return false;
   const t=token,npc=currentNpc,name=npc.def.name;
   onSay(text,name);
   sayBusy=true;
   try{
     const tk=await ensureTalk();
     if(!tk){sayEl('dialogue-reply').textContent='…';return false}
     const r=await tk.interpret(name,text);
     if(t!==token||!isDialogueOpen()||!r.ok)return false;
     getStoryDirector()?.hear?.(name,r.text,{intent:r.intent,injection:r.injection});
     lastSay=r;renderSay(name,r.text,r);showChip();
     if(input)input.value='';
     if(r.choiceIndex!==null){const turn=tk.commit(r,i=>{sfx.click();const picked=currentTurn?.choices?.[i];const res=conversation.choose(i);if(res&&picked)onChoice(name,picked.text,picked.memory);updateHUD();return res});
       if(turn){if(turn.close){closeDialogue();return true}renderTurn(turn);renderSay(name,r.text,r)}}
     else if(r.close){sayCloseTimer=setTimeout(()=>{if(t===token&&isDialogueOpen())closeDialogue()},1600)}
     return true;
   }finally{sayBusy=false}
 }
 // core-feel: with a toast queue, kind ('objective'|'money'|'dialogue') sets priority; without one the legacy behaviour is kept.
 function showNarrative(text,kind='dialogue',opts){if(toasts){toasts.push(kind,shortText(text,300),opts);return}const n=$('narrative');n.textContent=shortText(text,300);n.hidden=false;clearTimeout(showNarrative.t);showNarrative.t=setTimeout(()=>{n.hidden=true},4500)}
 function updateRep(){for(const k of Object.keys(state.rep)){const el=$('rep-'+k);if(el)el.style.width=clamp(state.rep[k]*4,0,100)+'%'}}
 function closeDialogue(){const done=scene?.onClose;token++;currentTurn=null;scene=null;clearTimeout(sayCloseTimer);resetSay();$('dialogue').hidden=true;setDialogueOpen(false);onAfterClose();done?.()}
 function setSource(text){$('dialogue-source').textContent=text}
 function embellish(text){const d=getStoryDirector(),t=++token;if(!d||!currentNpc)return;const status=d.nano.status();
   const label=status.label||'Gemini Nano';
   if(!status.ready){setSource(sourceLabel(status));return}
   setSource(label+' · writing an on-device variation…');
   // GeminiNano exposes generateText(), not prompt(): with a ready model the old call
   // threw a TypeError before the catch, so every dialogue render after it broke.
   const request=typeof d.nano.generateText==='function'?d.nano.generateText(`Rewrite this line as ${currentNpc.def.name} would say it: ${currentNpc.def.personality||'a Neon City local'}. Keep every fact, name, number and instruction, and add none. No rewards or promises. Same length or shorter, calm, first person. Return only the rewritten line. Line: ${JSON.stringify(text)}`):null;
   if(!request){setSource(sourceLabel(d.nano.status()));return}
   Promise.resolve(request).then(result=>{
     if(t!==token||!isDialogueOpen())return;
     let line=result&&result.ok?shortText(result.text,700,''):'';
     // Keep the scripted line when the model steps out of character or adds money or links.
     if(!isInWorldText(line)||(hasClaim(line)&&!hasClaim(text)))line='';
     if(line){$('dialogue-text').textContent=line;setSource(label+' · on-device variation · choices are scripted')}
     else setSource(sourceLabel(d.nano.status()));
   }).catch(()=>{if(t===token)setSource('Scripted dialogue · '+label+' error')});
 }
 function showQuestion(text){
   let e=$('dialogue-question');
   if(!e){if(!text)return;e=document.createElement('p');e.id='dialogue-question';$('dialogue-text').after?.(e)}
   e.textContent=text||'';e.hidden=!text;
 }
 function choiceButton(text,index,run){const b=document.createElement('button');b.className='choice';b.textContent=text;b.dataset.choiceIndex=String(index);b.setAttribute('aria-keyshortcuts',String(index+1));b.onclick=run;return b}
 // A scripted talk with no free text and no model: {speaker, start, nodes: {id: {text, choices: [{text, next}]}}}.
 // Skipping it, like finishing it, runs onClose once.
 function setScene(on){root.classList?.toggle?.('plan',on);const form=$('dialogue-say'),chip=$('dialogue-ai-chip'),guide=$('dialogue-guide');
   if(guide)guide.textContent='↑ ↓ navigate · number keys choose · Enter select'+(on?' · Esc skip':' · Tab to type · Esc close');if(form)form.hidden=on;if(chip)chip.hidden=on}
 function sceneNode(id){
   const node=scene.nodes[id];
   $('dialogue-text').textContent=node.text;showNote();showQuestion();setSource('Scripted briefing');
   const box=$('dialogue-choices');
   box.replaceChildren(...node.choices.map((c,i)=>choiceButton(c.text,i,()=>{sfx.click();if(c.next)sceneNode(c.next);else closeDialogue()})),
     choiceButton('Skip the plan',node.choices.length,closeDialogue));
   box.firstChild?.focus();
 }
 function openScene(next){
   currentNpc=null;currentTurn=null;scene=next;setDialogueOpen(true);onBeforeOpen();token++;
   $('dialogue-speaker').textContent=next.speaker;setScene(true);$('dialogue').hidden=false;sceneNode(next.start);
 }
 function renderTurn(turn){
   currentTurn=turn;$('dialogue-text').textContent=turn.text;showQuestion(turn.question);showNote(currentNpc?.def.name,conversation.current?.node);showChip();setSource(sourceLabel(getStoryDirector()?.nano.status()));
   const box=$('dialogue-choices');box.replaceChildren();
   for(const c of turn.choices){const b=document.createElement('button');b.className='choice';b.textContent=c.text;b.dataset.choiceIndex=String(c.index);b.setAttribute('aria-keyshortcuts',String(c.index+1));b.onclick=()=>choose(c.index);box.appendChild(b)}
   const leave=document.createElement('button');leave.className='choice';leave.textContent='End conversation';leave.dataset.choiceIndex=String(turn.choices.length);leave.onclick=closeDialogue;box.appendChild(leave);
   box.firstChild?.focus();embellish(turn.text);
 }
 function choose(index){sfx.click();resetSay(false);const picked=currentTurn?.choices?.[index];const result=conversation.choose(index);if(result&&picked&&currentNpc)onChoice(currentNpc.def.name,picked.text,picked.memory);updateHUD();if(!result)return;if(result.close){closeDialogue();return}renderTurn(result)}
 function openDialogue(npc){
   setScene(false);scene=null;currentNpc=npc;setDialogueOpen(true);onBeforeOpen();token++;
   const heist=npc.def.heist||HEISTS.find(h=>h.fixer===npc.def.name)?.id;
   const status=heist?ctx.getHeistStatus?.(heist):null;
   const turn=conversation.open(npc.def.name,status);if(!turn){closeDialogue();return}
   $('dialogue-speaker').textContent=turn.name+' — '+turn.role;$('dialogue').hidden=false;renderTurn(turn);
   if(turn.question)onQuestion(turn.name);
 }
 const root=$('dialogue');root.querySelector('#dialogue-close').addEventListener('click',closeDialogue);
 root.addEventListener('keydown',event=>{if(!isDialogueOpen()||event.ctrlKey||event.metaKey||event.altKey||isTypingTarget(event.target))return;const dirs={ArrowUp:'previous',ArrowLeft:'previous',ArrowDown:'next',ArrowRight:'next'};if(dirs[event.key]){event.preventDefault();cycleFocus(root,dirs[event.key])}});
 // ai-talk: the Say box. Enter submits (form submit), Escape closes, and no key reaches gameplay.
 const sayForm=$('dialogue-say'),sayInput=$('dialogue-say-input');
 if(sayForm&&sayInput){sayForm.addEventListener('submit',e=>{e.preventDefault();say(sayInput.value)});sayInput.addEventListener('keydown',e=>{e.stopPropagation();if(e.key==='Escape'){e.preventDefault();closeDialogue()}else if(e.key==='Tab')trapTab(e,root)})}
 return {root,say,showNarrative,updateRep,openDialogue,openScene,closeDialogue,choose:index=>{const b=root.querySelector(`[data-choice-index="${index}"]:not([disabled])`);if(!b)return false;b.click();return true},active:isDialogueOpen,conversation};
}
