// Same Playwright environment as browser-keyboard-check.cjs. Exercise real rigs without drawing.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--enable-unsafe-swiftshader']});
  try {
    const page=await browser.newPage({viewport:{width:390,height:800}});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.goto((process.env.BASE_URL||'http://127.0.0.1:8099')+'/?debug&nogl');
    await page.waitForFunction(()=>window.__nc?.session && __nc.peds.ready);
    const samples=await page.evaluate(async()=>{
      const {syncAccessory}=await import('/js/street-effects.js');
      const {THREE:T,peds}=__nc;
      const result=[];
      for(const v of peds.list.filter(v=>v.activity==='guard').slice(0,2)){
        const body=v.holder.children[0],prop=v.holder.getObjectByName('Patrol prop');
        if(!prop.visible)throw Error('Missing accessory');
        for(const walk of [0,1]){
          v.walk.setEffectiveWeight(walk).setEffectiveTimeScale(1);
          v.idle.setEffectiveWeight(1-walk);
          for(let i=0;i<10;i++){
            v.mixer.update(.1);syncAccessory(v);v.holder.updateMatrixWorld(true);
            // The gun's own box, so that a tilted one is not taken for a big one.
            prop.geometry.computeBoundingBox();const box=prop.geometry.boundingBox,inside=prop.matrixWorld.clone().invert();
            const point=new T.Vector3();let count=0;
            body.traverse(m=>{
              if(!m.isSkinnedMesh)return;
              const {skinIndex:bone,skinWeight:weight}=m.geometry.attributes;
              for(let j=0;j<m.geometry.attributes.position.count;j++){
                if(!box.containsPoint(m.getVertexPosition(j,point).applyMatrix4(m.matrixWorld).applyMatrix4(inside)))continue;
                let most=0;for(let k=1;k<4;k++)if(weight.getComponent(j,k)>weight.getComponent(j,most))most=k;
                // The hand that holds it does touch it.
                if(!/(LowerArm|Palm|Hand|Finger|Thumb)[A-Za-z]*\d?R$/.test(m.skeleton.bones[bone.getComponent(j,most)].name))count++;
              }
            });
            result.push(count);
          }
        }
      }
      return result;
    });
    console.log('Vertices inside prop bounds',samples);
    assert.equal(samples.length,40);assert.equal(Math.max(...samples),0);
    for(const [x,z] of [[-10,35],[75.4,-62.5],[-35,62],[-10,35]]){
      await page.evaluate(([x,z])=>{__nc.camera.position.set(x,1.7,z);__nc.world.update(x,z)},[x,z]);
      await page.waitForFunction(()=>__nc.world.pending.size===0&&__nc.world.tiles.has('0_0')&&__nc.world.tileCount>1);
      const state=await page.evaluate(()=>[__nc.world.tileCount,__nc.world.failed.size,__nc.peds.list.length,__nc.npcs.length]);
      console.log('x,z,tiles,failures,pedestrians,contacts',x,z,...state);
      assert.ok(state[0]>1);assert.equal(state[1],0);assert.ok(state[2]>0);assert.equal(state[3],5);
    }
    assert.deepEqual(errors,[]);
  } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
