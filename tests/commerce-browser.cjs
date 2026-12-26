const { chromium } = require('playwright');
const openTray = require('./lib/tray.cjs');
const assert = require('node:assert/strict');

(async () => {
  const browser = await chromium.launch({executablePath: process.env.CHROME_PATH,
    args: ['--no-sandbox','--enable-unsafe-swiftshader']});
  try {
    for (const touch of [false, true]) {
      const page = await browser.newPage({viewport: touch ? {width:320,height:640} : {width:960,height:720}, hasTouch:touch});
      page.setDefaultTimeout(8000);
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      const press = locator => locator[touch ? 'tap' : 'click']();
      const action = async (id,key) => { if (!touch) return page.keyboard.press(key); await openTray(page, id); await press(page.locator(id)); };
      const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('neon-city-save-v1')));
      await page.addInitScript(() => {
        if (!localStorage.getItem('neon-city-save-v1')) localStorage.setItem('neon-city-save-v1',
          JSON.stringify({version:1,state:{money:2500,health:40,day:1,minutes:480}}));
      });
      async function boot() {
        await page.goto(process.env.BASE_URL+'/?debug&nogl');
        await page.waitForFunction(() => window.__nc?.venues);
        await press(page.locator('#startBtn'));
        await page.evaluate(() => document.querySelector('.ai-skip')?.click());
      }
      async function shop(file, name, staff) {
        const door = await page.evaluate(async id => (await import('/js/interiors.js')).doors.find(door => door.file===id), file);
        await page.evaluate(({x,z}) => __nc.camera.position.set(x,__nc.camera.position.y,z),door);
        await page.waitForFunction(id => __nc.venues.near?.file===id,file);
        assert.equal(await page.locator('#door').textContent(),(touch?'':'E · ')+'Enter '+name);
        assert(await page.evaluate(file => !__nc.venues.markers.find(marker => marker.door.file===file).tag.visible, file));
        await action('#door','e');
        await page.waitForFunction(id => __nc.venues.current?.door.file===id,file);
        assert(await page.evaluate(() => __nc.venues.canExit));
        if (staff) {
          await page.evaluate(() => {
            const worker = __nc.venues.current.worker;
            __nc.camera.position.set(worker.x,1.7,worker.z+.4);
          });
          await page.locator('#speak').waitFor();
          await action('#speak','t');
          assert.match(await page.locator('#venue-status').textContent(), staff);
        }
        await page.evaluate(async id => {
          const {SHOPS} = await import('/js/commerce.js');
          const {x,z}=SHOPS[id].counter;
          __nc.camera.position.set(x,1.7,z);
        },file);
        await page.waitForFunction(() => document.querySelector('#door').hidden && !document.querySelector('#service').hidden);
        await action('#service','e');
        await page.locator('#shop').waitFor();
        assert.equal(await page.locator('#shop-title').textContent(),name);
      }
      async function buy(label) {
        const item = page.locator('#shop-list article').filter({hasText:label});
        await press(item.getByRole('button',{name:/Buy for/}));
      }
      async function leave() {
        await action('#shop-close','Escape');
        await page.evaluate(() => __nc.camera.position.copy(__nc.venues.current.spawn));
        await page.waitForFunction(() => !document.querySelector('#door').hidden);
        await action('#door','e');
        await page.waitForFunction(() => !__nc.venues.current);
      }
      await boot();
      await shop('Daybreak_Market','Daybreak Market',/Rin · Cashier/);
      await buy('Rice bowl');
      await leave();
      await shop('Prism_Strand_Salon','Prism Strand Salon');
      const portrait = page.locator('#shop-portrait');
      const image = before => before.evaluate(canvas => canvas.toDataURL());
      const first = await image(portrait);
      await press(page.getByRole('button',{name:'Preview Indigo Braids'}));
      assert.notEqual(await image(portrait),first);
      await buy('Indigo Braids');
      await leave();
      await shop('Ironcomb_Barber','Ironcomb Barbershop');
      await buy('Full Beard');
      await leave();
      await shop('Ionworks_Armory',await page.evaluate(async () => (await import('/js/building-names.js')).buildingName('Ionworks_Armory')));
      await buy('Nova machine pistol');
      await leave();
      await shop('Meridian_Motors','Meridian Motors');
      const cards = await page.locator('#shop-list article').evaluateAll(list => list.map(card => ({text: card.textContent, spill: card.scrollWidth - card.clientWidth})));
      assert.equal(cards.length,6);
      for (const [vehicle, facts] of [['Meridian Dart',/23\sm\/s .*1,050\skg · quick steering/],['Meridian Volt',/31\sm\/s .*220\skg · very quick steering/],['Meridian Hauler',/19\sm\/s .*7,500\skg · wide turns/]])
        assert.match(cards.find(card => card.text.includes(vehicle)).text, facts);
      assert(cards.every(card => card.spill <= 0), JSON.stringify(cards));
      await buy('Meridian City');
      await buy('Meridian Dart');
      assert.match(await page.locator('#shop-status').textContent(),/Meridian Dart purchased\. Collect it at the kerb outside\./);
      await leave();

      await action('#phone-open','p');
      await press(page.locator('#phone-profile'));
      assert.equal(await page.locator('#profile-bag .shop-item').count(),16);
      assert.match(await page.locator('#profile-style').textContent(),/Indigo Braids · Full Beard/);
      await press(page.getByRole('button',{name:'Move up Rice bowl'}));
      await press(page.getByRole('button',{name:'Use Rice bowl'}));
      await press(page.getByRole('button',{name:'Select Nova machine pistol'}));
      const current = await saved();
      assert.equal(current.commerce.order[0],'meal');
      assert.equal(current.state.health,62);
      assert.equal(current.commerce.selected,'nova');
      assert.deepEqual(current.commerce.garage,['city','dart']);
      await action('#phone-close','p'); // Escape steps back inside the phone first
      await boot();
      assert(await page.evaluate(() => __nc.combat.active === 'nova' && ['owned-city','owned-dart'].every(id => __nc.playerVehicles.list.some(vehicle => vehicle.id===id))));

      await page.evaluate(() => {
        const car = __nc.playerVehicles.list.find(vehicle => vehicle.id==='owned-city');
        __nc.camera.position.set(car.x+.5,__nc.camera.position.y,car.z);
      });
      await page.waitForFunction(() => !document.querySelector('#interact-prompt').hidden &&
        document.querySelector('#interact-prompt').textContent.includes('enter parked sedan'));
      await action('#interact','e');
      await page.waitForFunction(() => __nc.vehicleSystem.driving?.vehicle.id==='owned-city');
      const money = await page.evaluate(() => __nc.state.money);
      await page.evaluate(() => {
        const officer = __nc.peds.list.find(npc => npc.police && !npc.incapacitated);
        const car = __nc.vehicleSystem.driving.vehicle;
        officer.holder.position.set(car.x+3, .4, car.z);
        __nc.tickets.update(1.2,{speed:18,driving:true,heat:0,officer,player:car});
      });
      await page.waitForFunction(() => JSON.parse(localStorage.getItem('neon-city-save-v1')).citations?.length===1);
      assert.equal((await saved()).state.money,money-45);
      assert.equal((await saved()).citations[0].rule,'speeding');
      assert.deepEqual(errors,[]);
      console.log((touch ? 'Touch':'Desktop')+' staffed storefronts, proximity doors, inventory, ownership and tickets passed');
      await page.close();
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode=1; });
