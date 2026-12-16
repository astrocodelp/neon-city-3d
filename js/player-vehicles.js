// Small, bounded pool of usable cars. Models are cloned once, never per frame.
import * as THREE from './three.module.js';
import { prepareCharacter } from './material-fix.js';
import { VehicleFactory } from './agents.js';
export class PlayerVehicles {
 constructor(scene,loader){this.scene=scene;this.loader=loader;this.list=[];this.ready=false;
  this.spawns=[{x:4,z:23.6,heading:Math.PI/2,occupied:false},{x:-32.4,z:4,heading:0,occupied:true},{x:44,z:32.4,heading:-Math.PI/2,occupied:false},{x:-56,z:-23.6,heading:Math.PI/2,occupied:true},
   // Curbside cars in the outer districts live outside streamed tile roots.
   {x:-65,z:89.6,heading:Math.PI/2,occupied:false},
   {x:89.6,z:-65,heading:0,occupied:false},
   {x:66,z:-89.6,heading:-Math.PI/2,occupied:false},
   {x:-89.6,z:65,heading:0,occupied:false}];
 }
 async init(){const names=['NormalCar1.glb','SUV.glb','SportsCar.glb'];const loaded=await Promise.all(names.map(n=>this.loader.loadAsync('assets/models/Vehicles/'+n)));
  this.spawns.forEach((s,i)=>{const g=loaded[i%loaded.length];let obj;
   if(g){obj=g.scene.clone(true);prepareCharacter?.(obj);}else{obj=new THREE.Group();const m=new THREE.Mesh(new THREE.BoxGeometry(2,1,4),new THREE.MeshStandardMaterial({color:0x00aacc}));m.position.y=1;obj.add(m);}
   VehicleFactory.bodyToRoot(obj);const holder=new THREE.Group();holder.add(obj);holder.position.set(s.x,0,s.z);holder.rotation.y=s.heading-Math.PI/2;this.scene.add(holder);
   this.list.push({id:'car-'+i,...s,model:names[i%names.length].slice(0,-4),obj,speed:0,health:100,interactionRadius:4,playerDriving:false,objRoot:obj,holder});
  });this.ready=true;return this.list;
 }
 nearest(x,z,max=4){let best=null,d=max;for(const v of this.list){const n=Math.hypot(v.x-x,v.z-z);if(n<d){d=n;best=v}}return best}
 sync(){for(const v of this.list){v.holder.position.set(v.x,0,v.z);v.holder.rotation.y=v.heading-Math.PI/2;}}
}
