// What the player holds in the first-person view. Shapes: js/gun-models.js.
import { WEAPONS } from './arcade-weapons.js';
import * as T from './three.module.js';
import { hands, model, weaponShape } from './gun-models.js';
import { flashMaterial } from './police-fx.js';
export { model };

const LONG = new Set(['dusk', 'ion', 'breaker', 'longshot', 'bulwark']); // held closer and lower: there is a stock
export function createGear(scene,camera){
  scene.add(camera);
  const held={};
  // Built when first taken out: twelve weapons at the start would only cost loading time.
  const get=id=>held[id]??=(()=>{const m=new T.Group();m.add(model(id),hands(id));m.name='held '+id;camera.add(m);return m;})();
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  let seen=0, kick=0, spin=0, shown=null;
  const flash=new T.Mesh(new T.PlaneGeometry(1,1),flashMaterial());
  flash.name='Muzzle flash'; flash.renderOrder=5; flash.visible=false; camera.add(flash);
  const tip=new T.Vector3();
  return {
    /** World position of the muzzle, for the streak and the smoke. */
    muzzle(out=new T.Vector3()){
      const at=shown && weaponShape(shown).muzzle;
      if(!at) return null;
      camera.updateWorldMatrix(true,true);
      return get(shown).localToWorld(out.set(0,at[0],-at[1]));
    },
    update(combat,walking,dt){
      const burst=combat.shots!==seen, id=combat.active, {melee,cooldown}=WEAPONS[id];
      seen=combat.shots;
      if(burst) spin=Math.random()*6.28;
      kick=burst?1:Math.max(0,kick-dt*(melee?3:Math.max(5,1.1/cooldown)));
      const swing=reduced?0:Math.sin(Math.PI*combat.remaining);
      const out=walking && combat.equipped;
      if(shown && (!out || shown!==id)) held[shown].visible=false;
      shown=out?id:null;
      flash.visible=false;
      if(!out) return;
      const m=get(id), side=Math.min(1,camera.aspect);
      m.visible=true;
      if(melee){
        const hit=reduced?0:Math.sin(Math.PI*kick**1.5), punch=id==='brass'; // out fast, back slower
        m.position.set(((punch?.23:.27)-(punch?.12:.2)*hit)*side,(punch?-.2:-.27)+.05*hit,(punch?-.5:-.6)-(punch?.2:.1)*hit);
        m.rotation.set(punch?.15:-.8-.6*hit,punch?.25:.1,punch?.12:.12+.8*hit);
        return;
      }
      const long=LONG.has(id), back=reduced?0:kick*kick;
      m.position.set((long?.15:.13)*side,(long?-.17:-.135)-.13*swing,(long?-.36:-.38)+(long?.05:.04)*back);
      m.rotation.set((reduced?0:(long?.06:.16)*back)-.5*swing,long?.1:.09,.7*swing);
      const at=weaponShape(id).muzzle;
      if(at && !reduced && kick>.72){
        m.updateMatrix(); flash.position.copy(tip.set(0,at[0],-at[1]-.02).applyMatrix4(m.matrix));
        flash.rotation.z=spin; flash.scale.setScalar((long?.34:.24)*(.8+.4*Math.sin(spin*7)**2)); flash.visible=true;
      }
    }};
}
