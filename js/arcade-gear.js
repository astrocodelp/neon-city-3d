import { WEAPONS } from './arcade-weapons.js';
import * as T from './three.module.js';
export function model(id) {
  const group=new T.Group(), neon=WEAPONS[id].color;
  function box(x,y,z,w,h,d,color,lit=false){
    const mat=lit?new T.MeshBasicMaterial({color}):new T.MeshStandardMaterial({color,metalness:.35,roughness:.33});
    const part=new T.Mesh(new T.BoxGeometry(w,h,d),mat);
    part.position.set(x,y,z);group.add(part);return part;
  }
  box(0,-.07,.065,.068,.18,.08,0x192034).rotation.x=-.26;
  box(0,0,0,.095,.084,.32,0x26344c);
  box(0,.02,-.02,.102,.045,.23,id==='nova'?0x954463:0x9fbad3);
  box(0,.046,-.02,.074,.009,.235,neon,true);
  if(id==='dusk'||id==='ion') box(0,.011,-.22,.083,.064,id==='ion'?.29:.19,0x354060);
  box(0,.018,.162,.065,.012,.005,neon,true);
  for(const side of [-1,1]) box(.05*side,.05,.088,.012,.032,.066,0x121b31);
  return group;
}
export function createGear(scene,camera){
  scene.add(camera);
  const held=Object.fromEntries(Object.keys(WEAPONS).map(id=>[id,model(id)]));
  for(const m of Object.values(held)){m.visible=false;camera.add(m);}
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  let seen=0, kick=0;
  const flash=new T.Mesh(new T.OctahedronGeometry(.08),new T.MeshBasicMaterial({color:0xffde86}));
  flash.name='Pulse burst'; camera.add(flash);
  return {update(combat,walking,dt){
    const burst=combat.shots!==seen;
    seen=combat.shots;
    kick=burst?1:Math.max(0,kick-dt*5);
    const swing=reduced?0:Math.sin(Math.PI*combat.remaining);
    flash.visible=!reduced && walking && combat.equipped && kick>.68;
    for(const [id,m] of Object.entries(held)){
      m.visible=walking && combat.equipped && id===combat.active;
      m.position.set(.21*Math.min(1,camera.aspect),-.18-.11*swing,-.51+(reduced?0:.065*kick));
      m.rotation.set(reduced?0:.23*kick-.52*swing,.18,.92*swing);
      if(m.visible) flash.position.copy(m.position).add(new T.Vector3(-.035,.05,-.19));
    }
  }};
}
