// Small, bounded pool of usable cars. Models are cloned once, never per frame.
import * as THREE from './three.module.js';
import { VehicleFactory } from './agents.js';
export class PlayerVehicles {
 constructor(scene,loader){this.scene=scene;this.list=[];this.ready=false;
  this.spawns=[{x:-28,z:4,heading:Math.PI/2,occupied:false},{x:12,z:-16,heading:Math.PI/2,occupied:true},{x:44,z:16,heading:-Math.PI/2,occupied:false},{x:-56,z:-28,heading:Math.PI/2,occupied:true}];
 }
 async init(){const names=['Sedan.glb','SUV.glb','Sports Car.glb'];const loaded=await Promise.all(names.map(n=>loader.loadAsync('assets/models/Vehicles/'+n).catch(()=>null)));
  this.spawns.forEach((s,i)=>{const g=loaded[i%loaded.length];let obj;
   if(g){obj=g.scene.clone(true);}else{obj=new THREE.Group();const m=new THREE.Mesh(new THREE.BoxGeometry(2,1,4),new THREE.MeshStandardMaterial({color:0x00aacc}));m.position.y=1;obj.add(m);}
   VehicleFactory.bodyToRoot(obj);obj.position.set(s.x,.55,s.z);obj.rotation.y=s.heading;this.scene.add(obj);
   this.list.push({id:'car-'+i,...s,obj,speed:0,health:100,interactionRadius:7,playerDriving:false});
  });this.ready=true;return this.list;
 }
 nearest(x,z,max=7){let best=null,d=max;for(const v of this.list){const n=Math.hypot(v.x-x,v.z-z);if(n<d){d=n;best=v}}return best}
 sync(){for(const v of this.list){v.obj.position.set(v.x,.55,v.z);v.obj.rotation.y=v.heading;}}
}
