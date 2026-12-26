// The people police-officers.js moves: a small pool of police models with walk and run clips, and two
// signs over their heads, "?" while they look and "!" when they act. Two draw calls a person.
// The models come in shirts and shorts, so everybody in the police, patrols included, is put in uniform.
import * as THREE from './three.module.js';
import { clone } from '../utils/SkeletonUtils.js';
import { characterBounds, contactShadow } from './agents.js';
import { onRoad } from './city-layout.js';
import { giveSidearm } from './sidearm.js';

const PAVEMENT_Y = 0.4, ROAD_Y = 0;
const SHIRT = 0x2c5aa8, VEST = 0x101a33, TROUSERS = 0x18223c, BOOTS = 0x0a0c12, BADGE = 0xffd75e;
// Which bone moves a vertex says what it belongs to. Head, neck and hands keep their own colour.
const BARE = /^(Head|Neck|Palm|Middle|Finger|Thumb)/;
const CLOTHES = [[/^(Shoulder|UpperArm|LowerArm)/, SHIRT], [/^(Hips|UpperLeg|LowerLeg)/, TROUSERS], [/^(Foot|Toe)/, BOOTS], [/^/, VEST]];

const AXES = ['getX', 'getY', 'getZ', 'getW']; // works for packed attributes too

/** Paint one police model and give it a cap. Clones share the geometry, so this dresses them all. */
function uniform(root) {
  const meshes = [];
  root.traverse(o => { if (o.isSkinnedMesh) meshes.push(o); });
  const [body, hair] = meshes;
  if (!body?.geometry.attributes.color || body.geometry.userData.uniform) return;
  body.geometry.userData.uniform = true;
  const names = body.skeleton.bones.map(b => b.name), paint = new THREE.Color();
  const { skinIndex, skinWeight, color } = body.geometry.attributes, colors = new Float32Array(color.count * 3);
  for (let i = 0; i < color.count; i++) {
    let bone = 0, most = -1;
    for (let k = 0; k < 4; k++) { const w = skinWeight[AXES[k]](i); if (w > most) { most = w; bone = skinIndex[AXES[k]](i); } }
    if (BARE.test(names[bone])) paint.setRGB(color.getX(i), color.getY(i), color.getZ(i));
    else paint.set(CLOTHES.find(([test]) => test.test(names[bone]))[1]);
    paint.toArray(colors, i * 3);
  }
  body.geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  if (hair) cap(hair, names.findIndex(n => n === 'Head'));
}
// The cap joins the hair, one mesh and one draw call: a band, a wider crown, a peak and a badge.
function cap(hair, head) {
  const g = hair.geometry, box = new THREE.Box3().setFromBufferAttribute(g.attributes.position), size = box.getSize(new THREE.Vector3());
  const r = size.x * 0.56, brim = box.max.y - size.y * 0.3, z = (box.min.z + box.max.z) / 2;
  const parts = [
    [new THREE.CylinderGeometry(r, r, r * 0.5, 14), TROUSERS, 0, brim, z],
    [new THREE.CylinderGeometry(r * 1.2, r * 1.02, r * 0.55, 14), SHIRT, 0, brim + r * 0.5, z],
    [new THREE.CylinderGeometry(r * 0.95, r * 0.95, r * 0.1, 14, 1, false, -Math.PI / 2, Math.PI), BOOTS, 0, brim - r * 0.2, z + r * 0.55],
    [new THREE.BoxGeometry(r * 0.36, r * 0.4, r * 0.1), BADGE, 0, brim + r * 0.15, z + r * 1.04],
  ];
  const data = { position: [], normal: [], color: [], skinIndex: [], skinWeight: [] }, index = [];
  for (const key of Object.keys(data)) {
    const a = g.attributes[key], n = key.startsWith('skin') ? 4 : 3;
    for (let i = 0; i < a.count; i++) for (let k = 0; k < n; k++) data[key].push(a[AXES[k]](i));
  }
  for (let i = 1; i < data.position.length; i += 3) data.position[i] = Math.min(data.position[i], brim + r * 0.3); // nothing sticks out on top
  for (let i = 0; i < g.index.count; i++) index.push(g.index.getX(i));
  const paint = new THREE.Color();
  for (const [part, hex, x, y, at] of parts) {
    const base = data.position.length / 3, { position, normal } = part.translate(x, y, at).attributes;
    for (let i = 0; i < position.count; i++) {
      data.position.push(position.getX(i), position.getY(i), position.getZ(i));
      data.normal.push(normal.getX(i), normal.getY(i), normal.getZ(i));
      data.color.push(...paint.set(hex).toArray()); data.skinIndex.push(head, 0, 0, 0); data.skinWeight.push(1, 0, 0, 0);
    }
    for (let i = 0; i < part.index.count; i++) index.push(base + part.index.getX(i));
  }
  for (const [key, list] of Object.entries(data)) {
    g.setAttribute(key, key === 'skinIndex' ? new THREE.Uint16BufferAttribute(list, 4) : new THREE.Float32BufferAttribute(list, key === 'skinWeight' ? 4 : 3));
  }
  g.setIndex(index);
}

function sign(text, color) {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  g.font = '900 54px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 10; g.lineJoin = 'round'; g.strokeStyle = '#0b1020'; g.strokeText(text, 32, 34);
  g.fillStyle = color; g.fillText(text, 32, 34);
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, depthWrite: false, toneMapped: false }));
  sprite.scale.setScalar(0.6); sprite.visible = false; sprite.name = 'police_sign';
  return sprite;
}

/** models: the police glTFs the crowd already loaded. Ids are fixed, so combat registers each person once. */
export function createOfficerViews({ scene, models, max }) {
  const pool = [], signs = { '?': sign('?', '#ffe156'), '!': sign('!', '#ff6b6b') };
  scene.add(signs['?'], signs['!']);
  for (const g of models) uniform(g.scene);
  for (let i = 0; i < max && models.length; i++) {
    const g = models[i % models.length], body = clone(g.scene), holder = new THREE.Group();
    characterBounds(body);
    holder.add(body, contactShadow());
    holder.name = 'police_officer'; holder.visible = holder.matrixWorldAutoUpdate = false;
    scene.add(holder);
    const mixer = new THREE.AnimationMixer(body);
    const action = name => { const clip = g.animations.find(a => a.name.toLowerCase() === name); return clip ? mixer.clipAction(clip).play().setEffectiveWeight(0) : null; };
    const view = { id: 'cop-' + i, name: 'Police officer', police: true, duty: true, holder, mixer,
      walk: action('walk'), run: action('run'), idle: action('idle'), health: 100, used: false };
    giveSidearm(view); pool.push(view);
  }
  return {
    list: pool,
    spawn(o) {
      const v = pool.find(p => p.id === o.id && !p.used);
      if (!v) return null;
      Object.assign(v, { used: true, duty: true, intent: 'duty', provoked: false, health: 100, dead: false, incapacitated: false, aiming: false, fall: 0, flinch: 0, gait: 0, yaw: o.yaw });
      v.mixer.timeScale = 1;
      v.holder.position.set(o.x, onRoad(o.x, o.z) ? ROAD_Y : PAVEMENT_Y, o.z); v.holder.rotation.set(0, o.yaw, 0);
      v.holder.visible = v.holder.matrixWorldAutoUpdate = true;
      return v;
    },
    free(v) { v.used = false; v.incapacitated = true; v.holder.visible = v.holder.matrixWorldAutoUpdate = false; },
    /** Once a frame, after everybody has moved: up and down kerbs, and the signs. */
    draw(officers, dt) {
      for (const o of officers) {
        if (!o.view || o.state === 'down') continue;
        o.view.aiming = o.aim > 0 || o.cooldown > 0;
        o.view.sidearm?.sync();
        const p = o.view.holder.position;
        p.y += ((onRoad(p.x, p.z) ? ROAD_Y : PAVEMENT_Y) - p.y) * Math.min(1, 12 * dt);
      }
      for (const key of ['!', '?']) {
        const o = officers.find(q => q.sign === key && q.view), s = signs[key];
        s.visible = !!o;
        if (o) s.position.set(o.view.holder.position.x, o.view.holder.position.y + 2.3, o.view.holder.position.z);
      }
    },
  };
}
