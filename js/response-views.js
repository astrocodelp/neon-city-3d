import * as THREE from './three.module.js';
import { clone } from '../utils/SkeletonUtils.js';
import { characterBounds } from './agents.js';

// Share the already loaded pedestrian rig; allocate at most four animated officers.
function officerView(g) {
  const body=clone(g.scene);
  characterBounds(body);
  const mixer=new THREE.AnimationMixer(body);
  const actions=['idle','walk'].map(name=>{
    const clip=g.animations.find(a=>a.name.toLowerCase().includes(name));
    return clip && mixer.clipAction(clip).play();
  });
  return {body,mixer,actions};
}

function helicopter() {
  const body=new THREE.Group();
  body.name='police_helicopter';
  function part(size,pos,color) {
    const piece=new THREE.Mesh(new THREE.BoxGeometry(...size),new THREE.MeshBasicMaterial({color}));
    piece.position.set(...pos); body.add(piece); return piece;
  }
  part([2,1.8,4],[0,0,0],0x243653);
  part([1.9,.85,1],[0,.3,1.65],0x77b9cc);
  part([.4,.45,4],[0,.3,-3.5],0xe5eaf5);
  part([.2,1.6,1],[0,.9,-5.3],0x243653);
  part([.2,.7,.2],[0,1,0],0xffffff);
  for (const side of [-1,1]) {
    part([.15,.5,3],[side,0,0],0xf2f4ff);
    part([.15,.14,4],[side,-1.3,0],0x101722);
    part([.15,.7,.2],[side,-1,0],0x101722);
    part([.25,.24,.4],[side,-.4,1.7],side>0?0x378dff:0xff3644);
  }
  const rotor=part([10,.08,.25],[0,1.4,0],0x101722);
  const beam=new THREE.Mesh(new THREE.ConeGeometry(4,18,20,1,true),new THREE.MeshBasicMaterial({color:0xffffdc,transparent:true,opacity:.12,depthWrite:false,side:THREE.DoubleSide}));
  beam.position.y=-9; body.add(beam);
  return {body,rotor,beam};
}

export function createSupport(scene,peds,reduced=false) {
  const officers=[],air=[];
  function clear() { for(const v of [...officers,...air]) v.body.visible=false; }
  return {clear,
    sync(cars,dt) {
      for(const v of officers) v.body.visible=false;
      let i=0;
      for(const {officer:o} of cars) {
        if (!o || !peds.policeRig) continue;
        if(!officers[i]) { officers[i]=officerView(peds.policeRig); scene.add(officers[i].body); }
        const {body,mixer,actions}=officers[i++];
        body.visible=true; body.position.set(o.x,0,o.z); body.rotation.y=o.heading||0;
        actions.forEach((a,k)=>a?.setEffectiveWeight(Boolean(k)===!!o.walking?1:0));
        mixer.update(dt);
      }
    },
    update(stars,player,dt,time,blocked) {
      const count=Math.max(0,stars-3);
      let seen=false;
      for(let i=0;i<Math.max(count,air.length);i++) {
        if(!air[i]) { air[i]=helicopter(); scene.add(air[i].body); }
        const {body,rotor,beam}=air[i];
        if(i>=count) { body.visible=false; continue; }
        const angle=time*.38+i*Math.PI, p=body.position;
        if(!body.visible) p.set(player.x+48*Math.cos(angle),18,player.z+48*Math.sin(angle));
        body.visible=true;
        const dx=player.x+16*Math.cos(angle)-p.x,dz=player.z+16*Math.sin(angle)-p.z;
        const f=Math.min(1,10*dt/(Math.hypot(dx,dz)||1));
        p.x+=dx*f; p.z+=dz*f; body.rotation.y=Math.atan2(dx,dz);
        if(!reduced) rotor.rotation.y+=dt*18;
        // Both aircraft break off together so an escape remains possible at five stars.
        beam.visible=time%12<6 && Math.hypot(player.x-p.x,player.z-p.z)<24 && !blocked?.(p,player);
        seen ||= beam.visible;
      }
      return seen;
    }
  };
}
