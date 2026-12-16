const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--enable-unsafe-swiftshader']});
 try{for(const width of [320,1280]){
  const p=await b.newPage({viewport:{width,height:740},hasTouch:width===320});
  const errors=[];p.on('pageerror',e=>{console.error(e);errors.push(e.message)});
  await p.goto((process.env.BASE_URL||'http://localhost:8241/')+'?debug&nogl');
  await p.waitForSelector('#startBtn:enabled');p.setDefaultTimeout(6500);
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await p.focus('#story-start');await p.keyboard.press('Tab');assert.equal(await p.evaluate(()=>document.activeElement.id),'watch');
  await p.keyboard.press('Enter');
  await p.waitForFunction(()=>document.querySelector('#prologue video').currentTime>0.1);
  await p.click('#story-start');
  await p.getByText(/Start here ·/).waitFor();
  await p.getByText(/Watch street footage/).click();
  await p.waitForFunction(()=>[...document.querySelectorAll('video')].some(v=>!v.paused&&v.currentTime>.1&&v.closest('#heist-journal')));
  await p.locator('.heist-card button').first().click();
  await p.waitForSelector('#heist-hud:not([hidden])');
  assert.ok(await p.evaluate(()=>!!__nc.heists.active()&&!__nc.session.blocked));
  console.log(width,await p.innerText('#heist-hud'));assert.deepEqual(errors,[]);await p.close();
 }}finally{await b.close()}
})();
