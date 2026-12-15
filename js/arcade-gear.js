import * as T from './three.module.js';
export function model(id) {
  const group=new T.Group(), neon=id==='nova'?0xff428c:0x43efff;
  function box(x,y,z,w,h,d,color,lit=false){
    const mat=lit?new T.MeshBasicMaterial({color}):new T.MeshStandardMaterial({color,metalness:.35,roughness:.33});
    const part=new T.Mesh(new T.BoxGeometry(w,h,d),mat);
    part.position.set(x,y,z);group.add(part);return part;
  }
  box(0,-.07,.065,.068,.18,.08,0x192034).rotation.x=-.26;
  box(0,0,0,.095,.084,.32,0x26344c);
  box(0,.02,-.02,.102,.045,.23,id==='nova'?0x954463:0x9fbad3);
  box(0,.046,-.02,.074,.009,.235,neon,true);
  box(0,.018,.162,.065,.012,.005,neon,true);
  for(const side of [-1,1]) box(.05*side,.05,.088,.012,.032,.066,0x121b31);
  return group;
}
export function createGear(scene,camera){
  scene.add(camera);
  const held={pulse:model('pulse'),nova:model('nova')};
  for(const m of Object.values(held)){m.visible=false;camera.add(m);}
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  let seen=0, kick=0;
  const flash=new T.Mesh(new T.OctahedronGeometry(.08),new T.MeshBasicMaterial({color:0xffde86}));
  flash.name='Pulse burst'; camera.add(flash);
  const drops=[[0,22,'nova'],[-14,28,'pulse'],[28,8,'nova'],[-28,-8,'pulse']].map(([x,z,id])=>{
    const root=new T.Group(), mesh=model(id);mesh.scale.setScalar(2);mesh.position.y=.75;root.add(mesh);
    const halo=new T.Mesh(new T.RingGeometry(.55,.62,40),new T.MeshBasicMaterial({color:id==='nova'?0xff428c:0x43efff,side:T.DoubleSide}));
    halo.rotation.x=-Math.PI/2;root.add(halo);root.position.set(x,.43,z);scene.add(root);
    return {id,root,mesh,x,z};
  });
  return {drops, update(combat,player,walking,notify,dt){
    const t=performance.now()/1000;
    for(const item of drops){
      if(!item.root.visible) continue;
      item.mesh.rotation.y=reduced?1.2:t*1.6;
      if(walking && Math.hypot(player.x-item.x,player.z-item.z)<1.45){
        item.root.visible=false; combat.collect(item.id); notify(combat.weapons[item.id].label+' collected · Q holster · F fire');
      }
    }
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
