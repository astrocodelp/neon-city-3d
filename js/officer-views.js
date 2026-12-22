// The people police-officers.js moves: a small pool of police models with walk and run clips, and two
// signs over their heads, "?" while they look and "!" when they act. Two draw calls a person.
import * as THREE from './three.module.js';
import { clone } from '../utils/SkeletonUtils.js';
import { characterBounds, contactShadow } from './agents.js';

function sign(text, color) {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  g.font = '900 54px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 10; g.lineJoin = 'round'; g.strokeStyle = '#0b1020'; g.strokeText(text, 32, 34);
  g.fillStyle = color; g.fillText(text, 32, 34);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthWrite: false, toneMapped: false }));
  sprite.scale.setScalar(0.5); sprite.visible = false; sprite.name = 'police_sign';
  return sprite;
}

/** models: the police glTFs the crowd already loaded. Ids are fixed, so combat registers each person once. */
export function createOfficerViews({ scene, models, max }) {
  const pool = [], signs = { '?': sign('?', '#ffe156'), '!': sign('!', '#ff6b6b') };
  scene.add(signs['?'], signs['!']);
  for (let i = 0; i < max && models.length; i++) {
    const g = models[i % models.length], body = clone(g.scene), holder = new THREE.Group();
    characterBounds(body);
    holder.add(body, contactShadow());
    holder.name = 'police_officer'; holder.visible = holder.matrixWorldAutoUpdate = false;
    scene.add(holder);
    const mixer = new THREE.AnimationMixer(body);
    const action = name => { const clip = g.animations.find(a => a.name.toLowerCase() === name); return clip ? mixer.clipAction(clip).play().setEffectiveWeight(0) : null; };
    pool.push({ id: 'cop-' + i, name: 'Police officer', police: true, duty: true, holder, mixer,
      walk: action('walk'), run: action('run'), idle: action('idle'), health: 100, used: false });
  }
  return {
    list: pool,
    spawn(o) {
      const v = pool.find(p => p.id === o.id && !p.used);
      if (!v) return null;
      Object.assign(v, { used: true, duty: true, intent: 'duty', provoked: false, health: 100, dead: false, incapacitated: false, fall: 0, flinch: 0, gait: 0, yaw: o.yaw });
      v.mixer.timeScale = 1;
      v.holder.position.set(o.x, 0, o.z); v.holder.rotation.set(0, o.yaw, 0);
      v.holder.visible = v.holder.matrixWorldAutoUpdate = true;
      return v;
    },
    free(v) { v.used = false; v.incapacitated = true; v.holder.visible = v.holder.matrixWorldAutoUpdate = false; },
    signs(officers) {
      for (const key of ['!', '?']) {
        const o = officers.find(q => q.sign === key && q.view), s = signs[key];
        s.visible = !!o;
        if (o) s.position.set(o.view.holder.position.x, o.view.holder.position.y + 2.2, o.view.holder.position.z);
      }
    },
  };
}
