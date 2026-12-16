const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,args:['--no-sandbox','--enable-unsafe-swiftshader']});try{
for(const mobile of [false,true]){
 const page=await browser.newPage({viewport:mobile?{width:320,height:740}:{width:960,height:540},hasTouch:mobile,isMobile:mobile});const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const go=async()=>{await page.goto((process.env.BASE_URL||'http://localhost:8193')+'/?debug&nogl');await page.waitForFunction(()=>window.__nc?.venues,null,{timeout:90000});await page.focus('#startBtn');if(mobile)await page.tap('#startBtn');else await page.keyboard.press('Enter');
 // PLAY auto-accepts Mara's contract (which locks other venues) and opens a voicemail card: release both.
 await page.evaluate(()=>{document.querySelector('.ai-skip')?.click();__nc.heists.abandon()});await page.waitForTimeout(450)};
 const press=(id,key)=>mobile?page.tap('#'+id):page.keyboard.press(key);
 await go();
 const visit=async file=>{await page.evaluate(async f=>{const {camera}=__nc,d=(await import("/js/interiors.js")).doors.find(x=>x.file===f);camera.position.x=d.x;camera.position.z=d.z},file);await page.waitForFunction(f=>__nc.venues.near?.file===f,file,{timeout:6000});await press('door','e');await page.waitForFunction(f=>__nc.venues.current?.door.file===f,file);};
 const exit=async()=>{await press('door','e');await page.waitForFunction(()=>!__nc.venues.current)};
 const status=()=>page.textContent('#venue-status');
 await visit('BEK_Studios');const money=await page.evaluate(()=>__nc.state.money);await press('service','r');console.log(mobile,await status());await press('service','r');assert.match(await status(),/tomorrow/);assert.equal(await page.evaluate(()=>__nc.state.money),money+60);await exit();
 await visit('After_Dark_Nightclub');await press('service','r');assert.match(await status(),/Ice/);await exit();await go();await visit('After_Dark_Nightclub');assert.match(await status(),/Ice/);await exit();await visit('BEK_Studios');await press('service','r');assert.match(await status(),/tomorrow/);await exit();await page.waitForSelector('#speak',{timeout:8000});console.log(await page.locator('#speak').boundingBox(),await page.locator('#venue').boundingBox());await press('speak','t');await page.waitForFunction(()=>__nc.story.active(),null,{timeout:8000});assert.deepEqual(errors,[]);console.log('passed',mobile);await page.close();
}}finally{await browser.close()}})()
