// Small, bounded pool of usable cars. Models are cloned once, never per frame.
import * as THREE from './three.module.js';
import { prepareCharacter } from './material-fix.js';
import { VehicleFactory } from './agents.js';
export class PlayerVehicles {
 constructor(scene,loader){this.scene=scene;this.loader=loader;this.list=[];this.ready=false;
  this.spawns=[{x:-28,z:4,heading:Math.PI/2,occupied:false},{x:12,z:-16,heading:Math.PI/2,occupied:true},{x:44,z:16,heading:-Math.PI/2,occupied:false},{x:-56,z:-28,heading:Math.PI/2,occupied:true}];
 }
 async init(){const names=['NormalCar1.glb','SUV.glb','SportsCar.glb'];const loaded=await Promise.all(names.map(n=>this.loader.loadAsync('assets/models/Vehicles/'+n)));
  this.spawns.forEach((s,i)=>{const g=loaded[i%loaded.length];let obj;
   if(g){obj=g.scene.clone(true);prepareCharacter?.(obj);}else{obj=new THREE.Group();const m=new THREE.Mesh(new THREE.BoxGeometry(2,1,4),new THREE.MeshStandardMaterial({color:0x00aacc}));m.position.y=1;obj.add(m);}
   VehicleFactory.bodyToRoot(obj);const holder=new THREE.Group();holder.add(obj);holder.position.set(s.x,0,s.z);holder.rotation.y=Math.PI/2-s.heading;this.scene.add(holder);
   this.list.push({id:'car-'+i,...s,obj,speed:0,health:100,interactionRadius:7,playerDriving:false,objRoot:obj,holder});
  });this.ready=true;return this.list;
 }
 nearest(x,z,max=7){let best=null,d=max;for(const v of this.list){const n=Math.hypot(v.x-x,v.z-z);if(n<d){d=n;best=v}}return best}
 sync(){for(const v of this.list){v.holder.position.set(v.x,0,v.z);v.holder.rotation.y=Math.PI/2-v.heading;}}
}
