// Neon City world: streams the split city tiles around the player.
import * as THREE from './three.module.js';
import { GLTFLoader } from './GLTFLoader.js';

const loader = new GLTFLoader();
const loaded = new Map(); // key -> { group, dispose }
let manifest = null;
let pending = new Set();

export async function loadManifest() {
  if (manifest) return manifest;
  const r = await fetch('assets/city/city-manifest.json');
  manifest = await r.json();
  return manifest;
}

// Baked signal meshes, by node name as GLTFLoader leaves it (spaces become _, dots are dropped):
// 'Traffic Signal Lamp.004' -> 'Traffic_Signal_Lamp004', 'NC17_Block_-56_112_Signal_1_-1_Lenses'
export function isBakedSignal(name) {
  return /^Traffic[ _]Signal[ _]Lamp(\.?_?\d+)?$|_Signal_-?\d+_-?\d+_Lenses(\.?_?\d+)?$/.test(name || '');
}

function tileKey(tx, tz) { return tx + '_' + tz; }

export class World {
  constructor(scene) {
    this.scene = scene;
    this.tiles = new Map();
    this.radius = 1;
  }
  // loads tiles whose centre is within `radius` tiles of the player
  update(x, z, onDone) {
    const T = manifest.tile;
    const tx = Math.floor(x / T), tz = Math.floor(z / T);
    const want = new Set();
    const r = this.radius;
    for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) want.add(tileKey(tx + dx, tz + dz));
    for (const [key, tile] of this.tiles) {
      if (!want.has(key)) {
        this.scene.remove(tile.group);
        tile.dispose();
        this.tiles.delete(key);
      }
    }
    let started = 0;
    for (const key of want) {
      if (this.tiles.has(key) || pending.has(key) || !manifest.tileSet.has(key)) continue;
      pending.add(key);
      started++;
      loader.load('assets/city/tile_' + key + '.glb', gltf => {
        pending.delete(key);
        gltf.scene.traverse(o => {
          // the city's baked signal lenses never change colour and stand off the stop lines; the
          // live signals are drawn by Traffic (agents.js) at the positions the cars stop at
          if (isBakedSignal(o.name)) { o.visible = false; return; }
          if (o.isMesh) {
            o.matrixAutoUpdate = false;
            o.updateMatrix();
            o.frustumCulled = true;
            const m = o.material;
            if (m) { m.side = THREE.DoubleSide; }
          }
        });
        const group = new THREE.Group();
        group.add(gltf.scene);
        this.scene.add(group);
        this.tiles.set(key, { group, dispose: () => disposeTree(gltf.scene) });
        if (onDone) onDone(key, true);
      }, undefined, err => { pending.delete(key); console.warn('tile failed', key, err); });
    }
    return started;
  }
  get tileCount() { return this.tiles.size; }
}

function disposeTree(root) {
  root.traverse(o => {
    if (o.isMesh) {
      o.geometry.dispose();
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) { if (!m) continue; for (const k of Object.keys(m)) { const v = m[k]; if (v && v.isTexture) v.dispose(); } m.dispose(); }
    }
  });
}

// Night-time lighting. The city tiles use PBR (metal/rough) materials, which look almost black
// with only a dim hemisphere light, so the scene also gets a soft neon environment map, an
// ambient fill and a brighter moon. Background and fog are a lighter dusk blue so building
// silhouettes read against the sky instead of melting into black.
export const SKY_COLOR = 0x1b1a44;
export function addSkyAndFog(scene, renderer) {
  scene.background = new THREE.Color(SKY_COLOR);
  scene.fog = new THREE.Fog(SKY_COLOR, 90, 340);
  scene.add(new THREE.HemisphereLight(0x8a96e0, 0x3a2a55, 2.2));
  scene.add(new THREE.AmbientLight(0x5a5a80, 0.8));
  const moon = new THREE.DirectionalLight(0xb8d0ff, 2.4);
  moon.position.set(60, 120, 40);
  moon.castShadow = false;
  scene.add(moon);
  if (renderer) scene.environment = makeNeonEnvironment(renderer);
}

// A small procedural environment: a dusk gradient dome with a few pink and cyan neon panels,
// pre-filtered once with PMREM. No texture download, about 1 ms to build.
export function makeNeonEnvironment(renderer) {
  const env = new THREE.Scene();
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(50, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false,
      vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'varying vec3 vP; void main(){ float h = vP.y*0.5+0.5; vec3 top = vec3(0.32,0.34,0.62); vec3 mid = vec3(0.30,0.20,0.42); vec3 low = vec3(0.10,0.08,0.16); vec3 c = h > 0.5 ? mix(mid, top, (h-0.5)*2.0) : mix(low, mid, h*2.0); gl_FragColor = vec4(c,1.0); }',
    }),
  );
  env.add(dome);
  const panel = (color, x, y, z, w, h) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.lookAt(0, 0, 0); env.add(m);
  };
  panel(0xff4fd8, 30, 6, 0, 14, 6);
  panel(0x38e8ff, -30, 8, 6, 14, 6);
  panel(0xffb347, 0, 5, 30, 10, 5);
  panel(0x7a6bff, 0, 9, -30, 16, 6);
  panel(0xdde6ff, 0, 40, 0, 30, 30);
  const pm = new THREE.PMREMGenerator(renderer);
  const rt = pm.fromScene(env, 0.04);
  pm.dispose();
  env.traverse(o => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
  return rt.texture;
}
