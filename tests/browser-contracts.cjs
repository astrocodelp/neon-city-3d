// All five contracts played to payout with real key presses (desktop) and one with taps (phone width).
// Teleports stand in for walking and driving; every accept, task, car, door and panel is a real input.
// Usage: BASE_URL=http://127.0.0.1:8123/ node tests/browser-contracts.cjs   (SHOTS=<dir> saves screenshots)
const {chromium}=require('playwright');
const openTray = require('./lib/tray.cjs');
const assert=require('node:assert/strict');
const IDS=['after-hours-ledger','harbor-ghost','dead-drop-frequency','heights-ransom','eastside-dawn'];
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--enable-unsafe-swiftshader']});
 try{for(const touch of [false,true]){
  const p=await b.newPage({viewport:touch?{width:320,height:740}:{width:1280,height:740},hasTouch:touch,isMobile:touch});
  const errors=[];p.on('pageerror',e=>{if(!errors.length)console.error(e);errors.push(e.message)});
  p.setDefaultTimeout(15000);
  await p.goto((process.env.BASE_URL||'http://localhost:8241/')+'?debug&nogl');
  await p.click('#startBtn',{timeout:90000});
  // Cruisers are scripted so that nothing is left to chance; one arrest is triggered on purpose below.
  await p.evaluate(()=>{
   window.__busted=false;
   __nc.police.update=()=>{const busted=window.__busted;window.__busted=false;return {seen:false,pit:[],busted}};
  });
  // PLAY auto-accepts Mara's contract, which opens the AI voicemail card; dismiss it like a player would (X / Skip).
  const skip=()=>p.evaluate(()=>document.querySelector('.ai-skip')?.click());
  await skip();
  const use=sel=>touch?p.tap(sel):p.keyboard.press(sel==='#service'?'r':'e');
  const stage=()=>p.evaluate(()=>{const s=__nc.heists.stage();return s&&{kind:s.kind,room:s.room||null,x:s.x,z:s.z,index:__nc.heists.get(__nc.heists.activeId).stage}});
  const stageIs=index=>p.waitForFunction(i=>{const h=__nc.heists.active();return h&&__nc.heists.get(h.id).stage===i&&!__nc.heists.isBusy()},index);
  // Tasks played by hand end through their own rules here; heist-actions-browser plays them with real input.
  const solve=()=>p.evaluate(()=>__nc.heists.solve());
  const text=sel=>p.textContent(sel);
  const shows=(sel,part)=>p.waitForFunction(([s,t])=>{const e=document.querySelector(s);return !e.hidden&&e.textContent.includes(t)},[sel,part]);
  const fits=async label=>assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&
   [...document.querySelectorAll('#heist-journal:not([hidden]) *')].every(e=>e.getBoundingClientRect().right<=innerWidth+1)),label+' fits the width');
  const shot=name=>process.env.SHOTS?p.screenshot({path:`${process.env.SHOTS}/${touch?'touch':'desktop'}-${name}.png`}):null;
  const teleport=async(x,z)=>{
   await p.evaluate(([x,z])=>__nc.camera.position.set(x,2.1,z),[x,z]);
   await p.waitForFunction(([x,z])=>Math.hypot(x-__nc.player.x,z-__nc.player.z)<1,[x,z]);
  };
  const playing=()=>p.waitForFunction(()=>!__nc.session.blocked&&!__nc.session.panel);

  async function room(s){
   const door=await p.evaluate(async file=>(await import('/js/interiors.js')).doors.find(d=>d.file===file),s.room);
   await teleport(door.x,door.z);
   await p.waitForFunction(f=>__nc.venues.near?.file===f,s.room);
   await use('#door');await p.waitForFunction(f=>__nc.venues.current?.door.file===f&&__nc.venues.canExit,s.room);
   await p.waitForSelector('#service');
   assert.match(await text('#service'),/Task: /);
   if(touch){
    assert.doesNotMatch(await text('#service'),/R · /,'no key names on touch');
    await shows('#venue-task','payout');
   }
   // The task is at a thing in the room: from the door it only says where to walk.
   await use('#service');await shows('#venue-status','Walk to ');
   assert.equal(await p.evaluate(()=>__nc.heists.isBusy()),false,'nothing starts from the door');
   await p.evaluate(()=>{const v=__nc.venues,{stand}=v.current.job.plan;v.camera.position.x=stand.x;v.camera.position.z=stand.z});
   await shows('#venue-status','Contract task ready');
   assert.equal(await p.evaluate(()=>{const v=__nc.venues,{x,z}=v.current.job.plan.stand;return v.blocked(x,z)}),false,'the gold ring is on free floor');
   await use('#service');
   if(touch)await shows('#venue-task','%');
   await solve();
   await stageIs(s.index+1);
   await p.evaluate(()=>__nc.venues.camera.position.copy(__nc.venues.current.spawn));
   await p.waitForFunction(()=>__nc.venues.canExit);
   await use('#door');await p.waitForFunction(()=>!__nc.venues.current);
  }
  let parked;
  async function driveToRing(s){
   // The getaway: the alarm is up, a door is no hiding place and the ring refuses a wanted driver.
   assert.ok(await p.evaluate(()=>__nc.wanted.stars)>=2,'the alarm raised stars');
   const car=await p.evaluate(()=>{const c=__nc.playerVehicles.list.find(c=>!c.occupied&&!c.playerDriving&&c.x<-85&&c.z<-40)||__nc.playerVehicles.list.find(c=>!c.occupied);return {x:c.x,z:c.z,id:c.id,noun:{NormalCar1:'sedan',SUV:'SUV',SportsCar:'sports car'}[c.model]}});
   parked=car;
   // The line names the vehicle the gold route ends at, whichever kind that is.
   await p.evaluate(async()=>{window.__nounOf=(await import('/js/vehicle-classes.js')).nounOf;});
   await p.waitForFunction(()=>{const end=__nc.route().at(-1);
    if(!end)return false;
    const to=__nc.playerVehicles.list.reduce((a,b)=>Math.hypot(a.x-end.x,a.z-end.z)<Math.hypot(b.x-end.x,b.z-end.z)?a:b);
    return Math.hypot(to.x-end.x,to.z-end.z)<8&&document.querySelector('#heist-stage').textContent.includes('the marked '+__nounOf(to));},null,{timeout:15000});
   await teleport(car.x,car.z-2);
   await shows('#interact-prompt','enter parked '+car.noun);
   await use('#interact');await p.waitForFunction(id=>__nc.vehicleSystem.driving?.vehicle.id===id,car.id);
   await shows('#heist-stage','Lose the police first');
   await p.evaluate(([x,z])=>Object.assign(__nc.vehicleSystem.driving.vehicle,{x,z,speed:0}),[s.x,s.z]);
   await shows('#interact-prompt','Break line of sight');
   await use('#interact');await p.waitForTimeout(250);
   assert.ok(await p.evaluate(()=>!!__nc.vehicleSystem.driving),'E in the ring with stars keeps the driver seated');
   assert.equal((await stage()).kind,'getaway','no getaway with stars');
  }
  async function getaway(s){
   await driveToRing(s);
   await p.evaluate(()=>__nc.wanted.reset('reset'));
   await shows('#heist-stage','gold ring');
   await shows('#interact-prompt',touch?'Tap Use to switch':'Press E to switch');
   await use('#interact');await stageIs(s.index+1);
   await use('#interact');await p.waitForFunction(()=>!__nc.vehicleSystem.driving);
   await tow();
  }
  // Tow the car home: contracts share a ring, and stacked cars leave no room to get out.
  const tow=()=>p.evaluate(({id,x,z})=>Object.assign(__nc.playerVehicles.list.find(c=>c.id===id),{x,z,speed:0}),parked);
  // Arrested in the getaway ring: the contract resumes at the getaway, with the chase back on.
  async function arrestAndResume(s,digit){
   await driveToRing(s);
   await p.evaluate(()=>{window.__busted=true});
   await p.waitForFunction(()=>!__nc.heists.activeId&&!__nc.vehicleSystem.driving);
   await shows('#narrative','Resume at the getaway');
   assert.equal(await p.evaluate(()=>__nc.wanted.stars),0);
   await tow();
   await playing();
   if(touch){await openTray(p,'#heist-open');await p.tap('#heist-open');await p.tap(`#heist-journal [data-choice-index="${digit}"]`);}
   else{await p.keyboard.press('h');await p.waitForSelector('#heist-journal [data-choice-index]');
    assert.match(await text(`#heist-journal [data-choice-index="${digit}"]`),/Resume at the getaway/);
    await p.keyboard.press(String(digit+1));}
   await skip();await playing();
   await p.waitForFunction(()=>__nc.heists.stage()?.kind==='getaway'&&__nc.wanted.stars>=2);
  }
  async function contract(id,{arrest=false}={}){
   const index=IDS.indexOf(id);
   assert.equal(await p.evaluate(()=>__nc.heists.activeId),id);
   await playing();
   let money;
   for(;;){
    const s=await stage();
    if(!s)break;
    if(s.kind==='getaway'){
     // A free venue stays open during a contract, but not while the police are on the player.
     if(!arrest){
      await teleport(10,22);await p.waitForFunction(()=>__nc.venues.near?.file==='Nexus_Cafe');
      await use('#door');await p.waitForTimeout(250);
      assert.equal(await p.evaluate(()=>!!(__nc.venues.current||__nc.venues.loading)),false,'entry refused while wanted');
     }else{await arrestAndResume(s,index);arrest=false;}
     await getaway(s);continue;
    }
    if(s.room){await room(s);continue;}
    await teleport(s.x,s.z);
    await shows('#interact-prompt',touch?'Tap Use to ':'Press E to ');
   // Every street task has its thing standing next to the ring.
   if(['objective','entry'].includes(s.kind))await p.waitForFunction(()=>__nc.jobProps.ids.length>0);
    if(s.kind==='handover')money=await p.evaluate(()=>__nc.state.money); // after any fine
    await use('#interact');
    if(s.kind==='handover')break;
    // The plan is now a talk with the fixer; leave it to go on.
    if(s.kind==='prepare'){await p.waitForFunction(()=>__nc.session.panel==='dialogue');await (touch?p.tap('#dialogue-close'):p.keyboard.press('Escape'));await playing();}
    else await solve();
    await stageIs(s.index+1);
   }
   await p.waitForFunction(()=>__nc.session.panel==='heists'&&document.querySelector('.heist-results'));
   const results=await text('.heist-results');
   assert.match(results,/CONTRACT/);assert.match(results,/Payout/);assert.match(results,/par \d+:\d\d/);
   const paid=await p.evaluate(([i,before])=>{const h=__nc.heists.HEISTS[i];return {gain:__nc.state.money-before,reward:h.reward,status:__nc.heists.get(h.id).status}},[index,money]);
   assert.equal(paid.status,'complete');
   assert.ok(paid.gain>=paid.reward&&paid.gain<=paid.reward*1.2,'reward plus bonus paid once');
   assert.ok(await p.evaluate(()=>document.querySelector('.heist-results h3').getBoundingClientRect().top>=0),'results are on screen');
   await fits(id+' results');await shot('results-'+index);
  }

  if(!touch){
   await p.waitForFunction(()=>__nc.heists.activeId==='after-hours-ledger');
   // Sample an actual WebGL frame without timing gameplay against software rendering.
   if(process.env.DRAW){
    await p.evaluate(async()=>{
     const frame=()=>new Promise(resolve=>requestAnimationFrame(()=>resolve()));
     history.replaceState(null,'','?debug');await frame();history.replaceState(null,'','?debug&nogl');
     const gl=document.querySelector('canvas[tabindex]').getContext('webgl2');
     if(!gl||gl.isContextLost())throw Error('WebGL context unavailable');
     gl.finish();
    });
    console.log('WebGL frame completed');
   }
   for(const [i,id] of IDS.entries()){
    await contract(id,{arrest:id==='harbor-ghost'});
    if(i<IDS.length-1){
     // "Next: <title>" holds focus, so Enter takes the next contract.
     assert.match(await p.evaluate(()=>document.activeElement.textContent),/^Next: /);
     await p.keyboard.press('Enter');await skip();
    }else{
     assert.match(await text('.heist-results'),/ALL FIVE CONTRACTS COMPLETE/);
     await p.keyboard.press('Escape');
    }
    await playing();
    console.log('PASS contract to payout, desktop',id);
   }
  }else{
   // Drop Mara's auto-accepted job (two presses) and play the bank contract by touch.
   await openTray(p,'#heist-open');await p.tap('#heist-open');
   await p.tap('#heist-journal .choice.danger');
   assert.match(await text('#heist-journal .choice.danger'),/You lose 0 of 6 steps/);
   await p.tap('#heist-journal .choice.danger');
   await p.waitForFunction(()=>!__nc.heists.activeId);
   await p.tap('#heist-journal [data-choice-index="4"]');await skip();
   await contract('eastside-dawn');
   await p.setViewportSize({width:390,height:844});await p.waitForTimeout(100);await fits('390px results');await shot('results-390');
   await p.tap('#heist-journal .job-actions .choice');await skip();await playing();
   console.log('PASS contract to payout, touch eastside-dawn');
  }
  assert.deepEqual(errors,[]);await p.close();
 }} finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
