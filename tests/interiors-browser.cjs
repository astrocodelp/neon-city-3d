const { chromium } = require('playwright');
const assert = require('node:assert/strict');
(async () => {
 const browser = await chromium.launch({ executablePath:process.env.CHROME_PATH, args:['--no-sandbox','--enable-unsafe-swiftshader'] });
 try {
 for (const touch of [false,true]) {
 const page = await browser.newPage({viewport:touch?{width:320,height:640}:{width:960,height:540},hasTouch:touch});
 const errors=[];
 page.on('pageerror',e=>{errors.push(e.message); console.error(e.message)});
 page.on('console',m=>{if(/Interior|Tile failed/.test(m.text())) console.log(m.text())});
 await page.goto((process.env.BASE_URL||'http://127.0.0.1:8082')+'/?debug&nogl');
 await page.waitForFunction(()=>window.__nc?.venues);
 await page.locator('#startBtn')[touch?'tap':'click']();
 await page.waitForTimeout(250);
 if (await page.isVisible('#start')) await page.click('#startBtn');
 // PLAY auto-accepts Mara's contract and opens the AI voicemail card; dismiss it (Skip) before tapping the HUD.
 await page.evaluate(()=>document.querySelector('.ai-skip')?.click());
 // While a contract is active only its task room is enterable, so release it to test every door.
 await page.evaluate(()=>__nc.heists.abandon());
 await page.waitForTimeout(450);
 const doors=await page.evaluate(async()=> (await import('/js/interiors.js')).doors);
 for (const d of doors) {
 await page.evaluate(({x,z})=>{__nc.camera.position.set(x,__nc.camera.position.y,z)},d);
 await page.waitForFunction(file=>window.__nc.venues.near?.file===file,d.file,{timeout:4500});
 const act=async()=>touch?page.tap('#door'):page.keyboard.press('e');
 await act();
 await page.waitForFunction(()=>window.__nc.venues.current!==null && !!window.__nc.venues.current, null,{timeout:5000});
 const result=await page.evaluate(()=>{
 const {venues:v,renderer:r,camera:c}=__nc;
 r.render(v.current.room,c);
 const gl=r.getContext(),pixels=new Uint8Array(32*32*4);
 gl.readPixels(gl.drawingBufferWidth/2-16,gl.drawingBufferHeight/2-16,32,32,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
 v.testRotation=v.saved.rotation.clone(); v.testFocus=v.saved.focus; const start=c.position.clone(); v.move(0,-20);
 return [r.info.render.calls, v.boxes.length, start.distanceTo(c.position), v.blocked(c.position.x,c.position.z), Math.max(...pixels.filter((_,i)=>i%4!==3)),document.documentElement.scrollWidth];
 });
 console.log(touch?'touch':'desktop',d.file,...result);
 assert(result[0]>0 && result[1]>0 && !result[3] && result[4]>10);
 if (await page.locator('#service').isVisible()) {
   if(touch) await page.tap('#service'); else await page.keyboard.press('r');
 }
 if(d.file==='Neon_Casino') {
   await page.locator('#casino').waitFor();
   if(touch) await page.tap('#casino-close'); else await page.keyboard.press('Escape');
 }
 if (await page.locator('#shop').isVisible()) {
   if (touch) await page.tap('#shop-close'); else await page.keyboard.press('Escape');
 }
 assert(await page.evaluate(() => !!__nc.venues.current.worker?.name), d.file + ' has an attendant');
 await page.evaluate(() => __nc.camera.position.copy(__nc.venues.current.spawn));
 await page.waitForFunction(() => __nc.venues.canExit && !document.querySelector('#door').hidden);
 await act();
 assert(await page.evaluate(d=>{const {camera:c,venues:v}=__nc; return !v.current && !v.registry.entries.size && c.position.x===d.x && c.position.z===d.z && c.rotation.equals(v.testRotation) && (document.activeElement===v.testFocus || document.activeElement===__nc.renderer.domElement)},d));
 }
 assert.deepEqual(errors,[]);
 await page.close();
 }
 } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
