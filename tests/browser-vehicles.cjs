// Serve the repository root; set BASE_URL and optionally CHROME_BIN.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
(async () => {
  const browser = await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--enable-unsafe-swiftshader']});
  try {
    for (const touch of [false,true]) {
      const p = await browser.newPage({hasTouch:touch,viewport:touch?{width:320,height:740}:{width:1280,height:800}});
      const errors=[];
      p.on('pageerror',e=>errors.push(e.message));
      p.setDefaultTimeout(8000);
      await p.goto((process.env.BASE_URL||'http://localhost:8241/')+'?debug&nogl');
      await p.click('#startBtn',{timeout:60000});
      const use=()=>touch?p.tap('#interact'):p.keyboard.press('e');
      const hint=async text=>p.waitForFunction(text=>{
        const el=document.querySelector('#interact-prompt');
        return !el.hidden && el.textContent.includes(text);
      },text).catch(async e=>{console.error(text,errors,await p.evaluate(()=>[document.querySelector("#interact-prompt").textContent,window.car?.model,__nc.camera.position.toArray(),__nc.venues.near?.name,__nc.session.panel]));throw e});
      const driving=()=>p.evaluate(()=>__nc.vehicleSystem.driving?.vehicle.id||null);
      await p.evaluate(()=>{
        const {camera,traffic,npcs,playerVehicles}=__nc;
        // Control traffic phases deterministically without disabling the game loop.
        for(const c of traffic.sim.cars) Object.assign(c,{x:95,z:95}); window.advance=traffic.update.bind(traffic); traffic.update=()=>{};
        __nc.crowd().update=()=>{}; // or it may move a car to the very place this test jumps to
        const c=playerVehicles.list[4]; camera.position.set(c.x,2.1,c.z-2);
        window.oldNPC={...npcs[0].def}; Object.assign(npcs[0].def,{x:c.x,z:c.z-2});
      });
      await hint(touch?'Tap Use to enter':'Press E to enter');
      await p.waitForTimeout(700);
      const tiles=()=>p.evaluate(()=>[...__nc.world.tiles.keys()].sort());
      const first=await tiles();assert.ok(first.length);
      await use();assert.equal(await driving(),'car-4');
      await p.keyboard.press('F1');await p.keyboard.press('e');
      assert.equal(await driving(),'car-4');await p.keyboard.press('Escape');
      await hint(touch?'Tap Exit to get out':'to exit');
      if(touch) {
        const rect=await p.locator('#stick-move').boundingBox();
        const cx=rect.x+rect.width/2, cy=rect.y+rect.height/2;
        const cdp=await p.context().newCDPSession(p);
        await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:cx,y:cy}]});
        await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:cx,y:cy-34}]});
        await p.waitForFunction(()=>__nc.vehicleSystem.driving.vehicle.speed>1);
        await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      } else {
        await p.keyboard.down('w'); await hint('Brake'); await p.keyboard.press('e');
        assert.equal(await driving(),'car-4');await p.keyboard.up('w');
      }
      await hint(touch?'Tap Exit to get out':'to exit');await use();assert.equal(await driving(),null);
      assert.ok(await p.evaluate(()=>__nc.playerVehicles.list[4].x>-65 && !__nc.session.held.size));
      await p.evaluate(()=>{
        Object.assign(__nc.npcs[0].def,oldNPC);
        __nc.camera.position.set(89.6,2.1,-63);
      });
      await hint('enter parked'); await p.waitForTimeout(850);assert.notDeepEqual(await tiles(),first);
      await use();assert.equal(await driving(),'car-5');await hint(touch?'Tap Exit to get out':'to exit');await use();
      assert.equal(await driving(),null);
      // Put each actual GLB in the same clear lane, then resume AI after adoption.
      for(const [i,model] of ['Cop','Taxi','NormalCar2','SUV','SportsCar2'].entries()) {
        const id=await p.evaluate(({model,i})=>{
          const {camera,traffic}=__nc;
          const idx=traffic.sim.cars.findIndex(c=>c.model===model), c=traffic.sim.cars[idx];
          Object.assign(c,{x:-16+i*8,z:-25,hx:1,hz:0,v:4});
          window.car=c;window.holder=traffic.cars[idx].holder;
          holder.position.set(c.x,0,c.z);camera.position.set(c.x,2.1,c.z-2);
          return c.id;
        },{model,i});
        console.log(model);await hint(i?'Wait for':'locked');
        if(touch) assert.equal(await p.locator('#interact').isVisible(),false); else await use(); // no Use where it does nothing
        assert.equal(await driving(),null);
        await p.evaluate(()=>{car.v=0}); if(!i)continue;
        await hint('steal occupied');await use();assert.equal(await driving(),'traffic-'+id);
        assert.ok(await p.evaluate(()=>{
          const {traffic,vehicleSystem,playerVehicles,scene}=__nc;
          const v=vehicleSystem.driving.vehicle;
          advance(.05,null,playerVehicles.list); for(const c of traffic.sim.cars) Object.assign(c,{x:95,z:95});
          return v.holder===holder && holder.position.x===v.x && !traffic.sim.cars.includes(car) &&
            !traffic.cars.some(c=>c.holder===holder) && scene.children.filter(o=>o===holder).length===1 &&
            playerVehicles.list.length+traffic.cars.length===38; // 18 parked (four of them on the ring) and 20 in traffic
        }));
        await hint(touch?'Tap Exit to get out':'to exit');await use();assert.equal(await driving(),null);
        await hint('enter parked');await use();assert.equal(await driving(),"traffic-"+id);await hint(touch?'Tap Exit to get out':'to exit');await use();assert.equal(await driving(),null);
      }
      await p.evaluate(()=>{
        const {camera,heists,playerVehicles}=__nc;
        heists.accept(heists.HEISTS[0].id);const {x,z}=heists.stage();
        Object.assign(playerVehicles.list[0],{x,z});camera.position.set(x,2.1,z);
      });
      await hint('go over the plan');await use();assert.equal(await driving(),null);
      assert.notEqual(await p.evaluate(()=>__nc.heists.stage().kind),'prepare');
      assert.deepEqual(errors,[]);console.log(touch?'320px touch':'desktop','PASS');await p.close();
    }
  } finally {await browser.close()}
})();
