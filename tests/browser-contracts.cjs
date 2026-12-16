const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--enable-unsafe-swiftshader']});
 try{for(const touch of [false,true]){
  const p=await b.newPage({viewport:{width:touch?320:1280,height:740},hasTouch:touch});
  const errors=[];p.on('pageerror',e=>{if(!errors.length)console.error(e);errors.push(e.message)});
  p.setDefaultTimeout(12000);
  await p.goto((process.env.BASE_URL||'http://localhost:8241/')+'?debug&nogl');
  await p.click('#startBtn',{timeout:45000});
  // PLAY auto-accepts Mara's contract, which opens the AI voicemail card; dismiss it like a player would (X / Skip).
  await p.evaluate(()=>document.querySelector('.ai-skip')?.click());
  const use=sel=>touch?p.tap(sel):p.keyboard.press(sel==='#service'?'r':'e');
  const go=async()=>{
   await p.evaluate(()=>{const s=__nc.heists.stage();__nc.camera.position.set(s.x,2.1,s.z)});
   await p.waitForFunction(()=>{const s=__nc.heists.stage();return Math.hypot(s.x-__nc.player.x,s.z-__nc.player.z)<1});
  };
  await p.evaluate(()=>__nc.heists.accept('after-hours-ledger'));
  // Sample an actual WebGL frame without timing gameplay against software rendering.
  if(process.env.DRAW){
   await p.evaluate(async()=>{
    const frame=()=>new Promise(resolve=>requestAnimationFrame(()=>resolve()));
    history.replaceState(null,'','?debug');await frame();history.replaceState(null,'','?debug&nogl');
    const gl=document.querySelector('canvas[tabindex]').getContext('webgl2');
    if(!gl||gl.isContextLost())throw Error('WebGL context unavailable');
    gl.finish();
   });
   console.log('WebGL frame completed',touch?'320px':'desktop');
  }
  await go();await use('#interact');await p.waitForFunction(()=>__nc.heists.stage()?.room);
  await go();await p.waitForSelector('#door');await use('#door');await p.waitForSelector('#service');
  assert.match(await p.textContent('#service'),/Photograph/);
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await use('#service');await p.waitForFunction(()=>__nc.heists.stage().kind==='entry');
  await use('#door');await p.waitForFunction(()=>!__nc.venues.current);
  for(const kind of ['objective','getaway']){
   await go();await use('#interact');await p.waitForFunction(k=>__nc.heists.stage().kind===k,kind);
  }
  assert.match(await p.textContent('#heist-stage'),/marked car/);
  await p.evaluate(()=>{const c=__nc.playerVehicles.list[4];__nc.camera.position.set(c.x,2.1,c.z-2)});
  await p.waitForFunction(()=>__nc.player.x===-65);await use('#interact');
  await p.waitForFunction(()=>!!__nc.vehicleSystem.driving && document.querySelector('#heist-stage').textContent.includes('gold ring'));
  assert.deepEqual(errors,[]);console.log('PASS contract, interior, street tasks and car guidance',touch?'320px':'desktop');await p.close();
 }} finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
