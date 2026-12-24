// Small, bounded pool of usable cars. Where a car is lives here; js/vehicle-fleet.js draws it.
import * as THREE from './three.module.js';
import { DEALERSHIP } from './commerce.js';
import { prepareCharacter } from './material-fix.js';
import { VehicleFactory } from './agents.js';
import { CAR_FILES, CAR_SPAWNS, carModel } from './car-spawns.js'; // jobs-economy: spawn data is shared with jobs.js
import { interactionRadius } from './vehicle-classes.js';
import { versioned } from './asset-version.js';
export class PlayerVehicles {
 // fleet: js/vehicle-fleet.js draws the cars and nothing is loaded. Without one the old model files are cloned.
 constructor(scene,loader,fleet=null){this.scene=scene;this.loader=loader;this.fleet=fleet;this.list=[];this.ready=false;
  this.spawns=CAR_SPAWNS.map(s=>({...s}));this.models=new Map();}
 async init(){
  if(!this.fleet){const loaded=await Promise.all(CAR_FILES.map(n=>this.loader.loadAsync(versioned('assets/models/Vehicles/'+n))));
   loaded.forEach((model,index)=>this.models.set(CAR_FILES[index].slice(0,-4),model.scene));}
  this.spawns.forEach((s,i)=>this.place({id:'car-'+i,...s,model:carModel(i),speed:0,health:100,playerDriving:false}));
  this.ready=true;return this.list;
 }
 // Puts a vehicle in the street: an empty holder the fleet reads, or a clone of its model file.
 place(vehicle){
  const holder=new THREE.Group();
  holder.position.set(vehicle.x,0,vehicle.z);holder.rotation.y=vehicle.heading-Math.PI/2;
  vehicle.holder=holder;vehicle.interactionRadius=interactionRadius(vehicle);
  if(!this.fleet){const obj=(this.models.get(vehicle.model)??this.models.get('NormalCar1')).clone(true);prepareCharacter(obj);VehicleFactory.bodyToRoot(obj);holder.add(obj);}
  this.scene.add(holder);
  this.fleet?.add(holder,vehicle.model,{source:vehicle});
  this.list.push(vehicle);
 }
 restoreGarage(ids) {
  for (const vehicle of this.list.filter(car => car.playerOwned && !ids.includes(car.dealerId) && !car.playerDriving)) {
   this.scene.remove(vehicle.holder);
   this.list.splice(this.list.indexOf(vehicle),1);
  }
  for (const id of ids) {
   if (this.list.some(vehicle=>vehicle.dealerId===id)) continue;
   const {model,x,z,heading,speed,name}=DEALERSHIP[id];
   this.place({id:'owned-'+id,dealerId:id,ownedName:name,playerOwned:true,occupied:false,model,x,z,heading,
    baseMaxSpeed:speed,maxSpeed:speed,speed:0,health:100,playerDriving:false});
  }
 }
 nearest(x,z,max=4){let best=null,d=max;for(const v of this.list){const n=Math.hypot(v.x-x,v.z-z);if(n<d){d=n;best=v}}return best}
 sync(){for(const v of this.list){v.holder.position.set(v.x,0,v.z);v.holder.rotation.y=v.heading-Math.PI/2;this.fleet?.own(v.holder,v,'parked');}}
}
