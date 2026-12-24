// Small, bounded pool of usable cars. Models are cloned once, never per frame.
import * as THREE from './three.module.js';
import { DEALERSHIP } from './commerce.js';
import { interactionRadius } from './vehicle-classes.js';
import { prepareCharacter } from './material-fix.js';
import { VehicleFactory } from './agents.js';
import { CAR_FILES, CAR_SPAWNS } from './car-spawns.js'; // jobs-economy: spawn data is shared with jobs.js
import { versioned } from './asset-version.js';
export class PlayerVehicles {
 constructor(scene,loader){this.scene=scene;this.loader=loader;this.list=[];this.ready=false;
  this.spawns=CAR_SPAWNS.map(s=>({...s}));this.models=new Map();}
 async init(){const names=CAR_FILES;const loaded=await Promise.all(names.map(n=>this.loader.loadAsync(versioned('assets/models/Vehicles/'+n))));
  loaded.forEach((model,index)=>this.models.set(names[index].slice(0,-4),model.scene));
  this.spawns.forEach((s,i)=>{const g=loaded[i%loaded.length];let obj;
   if(g){obj=g.scene.clone(true);prepareCharacter?.(obj);}else{obj=new THREE.Group();const m=new THREE.Mesh(new THREE.BoxGeometry(2,1,4),new THREE.MeshStandardMaterial({color:0x00aacc}));m.position.y=1;obj.add(m);}
   VehicleFactory.bodyToRoot(obj);const holder=new THREE.Group();holder.add(obj);holder.position.set(s.x,0,s.z);holder.rotation.y=s.heading-Math.PI/2;this.scene.add(holder);
   this.list.push({id:'car-'+i,...s,model:names[i%names.length].slice(0,-4),obj,speed:0,health:100,interactionRadius:interactionRadius({model:names[i%names.length].slice(0,-4)}),playerDriving:false,objRoot:obj,holder});
  });this.ready=true;return this.list;
 }
 restoreGarage(ids) {
  for (const vehicle of this.list.filter(car => car.playerOwned && !ids.includes(car.dealerId) && !car.playerDriving)) {
   this.scene.remove(vehicle.holder);
   this.list.splice(this.list.indexOf(vehicle),1);
  }
  for (const id of ids) {
   if (this.list.some(vehicle=>vehicle.dealerId===id)) continue;
   const {model,x,z,heading,speed,name}=DEALERSHIP[id];
   const obj=this.models.get(model).clone(true);
   prepareCharacter(obj);
   VehicleFactory.bodyToRoot(obj);
   const holder=new THREE.Group();
   holder.add(obj);
   holder.position.set(x,0,z);
   holder.rotation.y=heading-Math.PI/2;
   this.scene.add(holder);
   this.list.push({id:'owned-'+id,dealerId:id,ownedName:name,playerOwned:true,occupied:false,model,x,z,heading,
    obj,objRoot:obj,holder,baseMaxSpeed:speed,maxSpeed:speed,speed:0,health:100,interactionRadius:interactionRadius({model}),playerDriving:false});
  }
 }
 nearest(x,z,max=4){let best=null,d=max;for(const v of this.list){const n=Math.hypot(v.x-x,v.z-z);if(n<d){d=n;best=v}}return best}
 sync(){for(const v of this.list){v.holder.position.set(v.x,0,v.z);v.holder.rotation.y=v.heading-Math.PI/2;}}
}
