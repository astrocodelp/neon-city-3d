import * as T from './three.module.js';
import {giveSidearm} from './sidearm.js';
import {createArmPose} from './street/pose.js';
import {onStreet} from './street-life.js';
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
const bead=new T.IcosahedronGeometry(1,0),box=new T.BoxGeometry();
function prop(parent,geometry,color,position,size,opacity=1){
  const m=new T.Mesh(geometry,new T.MeshBasicMaterial({color,transparent:opacity<1,opacity,depthWrite:opacity===1}));
  m.position.set(...position); m.scale.set(...size); parent.add(m);return m;
}
// What people carry follows the animated hand or head.
const follow=(v,o,bone,x,y,z)=>{
  v.holder.worldToLocal(bone.getWorldPosition(o.position));
  o.position.x+=x;o.position.y+=y;o.position.z+=z;
};
export function syncAccessory(v){
  v.sidearm?.sync();
  if(v.cigarette)follow(v,v.cigarette,v.head,.02,-.035,.19);
  if(v.phone)follow(v,v.phone,v.palm,-.01,.13*v.raised-.06,.03);
}
// The phone hangs in the left hand and comes up to be read (v.reading).
function givePhone(v){
  const arm=createArmPose(v.holder.children[0],'read'),step=v.mixer.update.bind(v.mixer);
  v.phone=prop(v.holder,box,0x56ebff,[0,0,0],[.075,.15,.012]);
  v.palm=v.holder.getObjectByName('PalmL');v.raised=0;
  v.mixer.update=dt=>{
    arm.restore();step(dt);
    const to=v.reading?1:0;v.raised+=Math.sign(to-v.raised)*Math.min(Math.abs(to-v.raised),dt*3);
    arm.apply(v.raised);return v.mixer;
  };
}
export function dress(v,i){
  v.activity=['guard','smoke','phone','stroll','look','stroll'][i%6];
  v.phase=i*2.71;
  const root=v.holder;
  if(v.activity==='guard'){
    giveSidearm(v); syncAccessory(v);
  }else if(v.activity==='smoke'){
    v.cigarette=new T.Group();v.head=root.getObjectByName('Head');root.add(v.cigarette);
    prop(v.cigarette,box,0xf4e8cf,[0,0,-.02],[.009,.009,.09]);
    prop(v.cigarette,bead,0xff6734,[0,0,.027],[.007,.007,.008]);
    syncAccessory(v);
    v.smoke=Array.from({length:4},()=>prop(root,bead,0xd9eaff,[0,0,0],[.04,.04,.04],.4));
  }else if(v.activity==='phone'){
    givePhone(v); syncAccessory(v);
  }
}
export function pose(v,dt,scene){
  const root=v.holder||v.obj;
  if(v.flinch>0 && !v.burst){
    v.burst=new T.Group();scene.add(v.burst);v.burst.position.copy(root.position);v.burst.position.y+=1;
    for(let i=0;i<9;i++)prop(v.burst,bead,i%2?0xc51239:0x981226,[0,0,0],[.046,.058,.046]);
  }
  if(v.burst && v.flinch>0){
    v.burst.visible=true; v.burst.position.set(root.position.x,1.4,root.position.z);
    const t=1-v.flinch/.28;
    v.burst.children.forEach((m,i)=>{
      const r=reduced?.2:t*.65+.12;
      m.position.set(r*Math.sin(i*4),reduced?0:r*(i%3)-t*t*1.35,r*Math.cos(i*4));
    });
    v.flinch=Math.max(0,v.flinch-dt);
  }else if(v.burst){v.burst.visible=false;
  }
  if(v.dead){
    if(!v.fall){
      v.mixer.timeScale=0;if(v.ring)v.ring.visible=false;
      v.smoke?.forEach(m=>m.visible=false);
      prop(scene,bead,0x81152b,[root.position.x,.419,root.position.z],[.58,.014,.36]);
    }
    v.fall=Math.min(1,(v.fall||0)+(reduced?1:dt/.75));
    root.rotation.z=1.57*v.fall*v.fall;root.position.y=.4+.21*v.fall;
    return;
  }
  root.rotation.z=reduced?0:-.21*Math.sin(Math.PI*(v.flinch||0)/.28);
  if(!v.route)return;
  const t=v.phase+=dt;
  const pause=!v.intent && !onStreet(root.position) && !onStreet(v.route) && t%13<2.7;
  v.route.resting=pause && ['look','phone','smoke'].includes(v.activity);
  v.reading=pause;
  if(pause && v.activity==='look' && !reduced)root.rotation.y=v.yaw+.85*Math.sin(t%13*2.32);
  v.smoke?.forEach((m,i)=>{
    const u=((reduced?0:t*.62)+i/4)%1;
    m.position.set(.04+.16*u*u,v.cigarette.position.y+.04+.65*u,.3+.14*u);m.scale.setScalar(.027+.11*u);m.material.opacity=.58*(1-u);
  });
}
