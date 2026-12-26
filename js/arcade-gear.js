import { WEAPONS } from './arcade-weapons.js';
import * as T from './three.module.js';
export function model(id) {
  const group=new T.Group(), neon=WEAPONS[id].color;
  function box(x,y,z,w,h,d,color,lit=false){
    const mat=lit?new T.MeshBasicMaterial({color}):new T.MeshStandardMaterial({color,metalness:.35,roughness:.33});
    const part=new T.Mesh(new T.BoxGeometry(w,h,d),mat);
    part.position.set(x,y,z);group.add(part);return part;
  }
  function turned(geometry,x,y,z,color,lit=false){ // round parts
    const part=box(x,y,z,1,1,1,color,lit); part.geometry=geometry; return part;
  }
  // Swung things point up from the hand, along y, and lean away from the eye.
  if(id==='bat'){
    turned(new T.CylinderGeometry(.017,.017,.2,10),0,-.04,0,0x192034);
    turned(new T.CylinderGeometry(.043,.018,.4,12),0,.26,0,0xb9793f);
    turned(new T.SphereGeometry(.043,12,6),0,.46,0,0xb9793f);
    turned(new T.CylinderGeometry(.03,.022,.02,10),0,-.145,0,0x192034);
    turned(new T.CylinderGeometry(.0415,.0395,.016,12),0,.37,0,neon,true);
    turned(new T.CylinderGeometry(.0212,.0205,.012,12),0,.075,0,neon,true);
    return group;
  }
  if(id==='pipe'){
    turned(new T.CylinderGeometry(.021,.021,.56,10),0,.13,0,0x9fbad3);
    turned(new T.CylinderGeometry(.031,.031,.07,8),0,.4,0,0x354060);
    turned(new T.CylinderGeometry(.023,.023,.1,10),0,.4,-.06,0x9fbad3).rotation.x=Math.PI/2;
    turned(new T.CylinderGeometry(.024,.024,.17,10),0,-.06,0,0x192034);
    turned(new T.CylinderGeometry(.0225,.0225,.016,10),0,.34,0,neon,true);
    turned(new T.CylinderGeometry(.0225,.0225,.012,10),0,.04,0,neon,true);
    return group;
  }
  if(id==='brass'){
    for(let i=0;i<4;i++) turned(new T.TorusGeometry(.024,.0085,6,14),(i-1.5)*.043,.045-.004*(i-1.5)**2,-.02,0xd0a03c);
    box(0,.074,-.024,.165,.014,.022,neon,true);
    box(0,.012,-.012,.15,.03,.034,0x192034);
    return group;
  }
  box(0,-.07,.065,.068,.18,.08,0x192034).rotation.x=-.26;
  box(0,0,0,.095,.084,.32,0x26344c);
  box(0,.02,-.02,.102,.045,.23,id==='nova'?0x954463:0x9fbad3);
  box(0,.046,-.02,.074,.009,.235,neon,true);
  if(id==='courier'){ // flat and short, light grip
    box(-.035,-.075,.065,.004,.13,.05,0x9fbad3).rotation.x=-.26;
    box(0,-.03,-.13,.05,.022,.07,0x354060);
  }
  if(id==='breaker'){ // stock, magazine, long shroud
    box(0,.005,-.25,.07,.062,.24,0x354060);
    box(0,-.11,-.06,.045,.15,.062,0x121b31).rotation.x=.2;
    box(0,-.012,.22,.05,.075,.13,0x192034);
    box(0,.012,-.255,.074,.01,.2,neon,true);
  }
  if(id==='longshot'){ // thin barrel and a scope
    turned(new T.CylinderGeometry(.016,.018,.46,10),0,.012,-.37,0x9fbad3).rotation.x=Math.PI/2;
    turned(new T.CylinderGeometry(.027,.027,.19,12),0,.098,-.02,0x192034).rotation.x=Math.PI/2;
    turned(new T.CylinderGeometry(.021,.021,.004,12),0,.098,.077,neon,true).rotation.x=Math.PI/2;
    box(0,-.015,.22,.05,.08,.14,0x192034);
  }
  if(id==='dusk'||id==='ion') box(0,.011,-.22,.083,.064,id==='ion'?.29:.19,0x354060);
  box(0,.018,.162,.065,.012,.005,neon,true);
  for(const side of [-1,1]) box(.05*side,.05,.088,.012,.032,.066,0x121b31);
  return group;
}
const FLASH={dusk:1.7,longshot:1.7,ion:1.3,breaker:1.15};
const MUZZLE={breaker:-.38,longshot:-.6}; // the long ones flash further out
export function createGear(scene,camera){
  scene.add(camera);
  const held=Object.fromEntries(Object.keys(WEAPONS).map(id=>[id,model(id)]));
  for(const m of Object.values(held)){m.visible=false;camera.add(m);}
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  let seen=0, kick=0;
  // Bright in the middle and dark at the tips; added to the picture, the dark is nothing.
  const points=[], colors=[], SPIKES=7;
  for(let i=0;i<SPIKES*2;i++) for(const [at,r] of [[0,0],[i,i%2?.03:.13],[i+1,i%2?.13:.03]]){
    const a=at*Math.PI/SPIKES; points.push(Math.cos(a)*r,Math.sin(a)*r,0);
    colors.push(...(r?(r>.1?[0,0,0]:[1,.55,.15]):[1,.95,.75]));
  }
  const star=new T.BufferGeometry();
  star.setAttribute('position',new T.Float32BufferAttribute(points,3)); star.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  const flash=new T.Mesh(star,new T.MeshBasicMaterial({vertexColors:true,transparent:true,blending:T.AdditiveBlending,depthWrite:false,side:T.DoubleSide}));
  flash.name='Pulse burst'; camera.add(flash);
  return {
  /** In the city, a little in front of the barrel, so that the trail does not fill the view. */
  muzzle(){ camera.updateMatrixWorld(); return camera.localToWorld(flash.position.clone().add(new T.Vector3(0,0,-.9))); },
  update(combat,walking,dt){
    const burst=combat.shots!==seen;
    seen=combat.shots;
    if(burst && !combat.melee){ flash.rotation.z=Math.random()*6; flash.scale.setScalar((.8+Math.random()*.5)*(FLASH[combat.active]??1)); }
    kick=burst?1:Math.max(0,kick-dt*(combat.melee?3:5));
    const swing=reduced?0:Math.sin(Math.PI*combat.remaining);
    flash.visible=!reduced && walking && combat.equipped && !combat.melee && kick>.76;
    for(const [id,m] of Object.entries(held)){
      m.visible=walking && combat.equipped && id===combat.active;
      if(WEAPONS[id].melee){
        const hit=reduced?0:Math.sin(Math.PI*kick**1.5), punch=id==='brass'; // out fast, back slower
        m.position.set(((punch?.23:.27)-(punch?.12:.2)*hit)*Math.min(1,camera.aspect),(punch?-.2:-.27)+.05*hit,(punch?-.5:-.6)-(punch?.2:.1)*hit);
        m.rotation.set(punch?.15:-.8-.6*hit,punch?.25:.1,punch?.12:.12+.8*hit);
        continue;
      }
      m.position.set(.21*Math.min(1,camera.aspect),-.18-.11*swing,-.51+(reduced?0:.11*kick*kick));
      m.rotation.set(reduced?0:.32*kick*kick-.52*swing,.18,.92*swing);
      if(id===combat.active) flash.position.copy(m.position).add(new T.Vector3(-.035,.05,MUZZLE[id]??-.19));
    }
  }};
}
