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

// distance-based fog and a ground disc for under the player
export function addSkyAndFog(scene) {
  scene.background = new THREE.Color(0x07071a);
  scene.fog = new THREE.Fog(0x07071a, 60, 260);
  scene.add(new THREE.HemisphereLight(0x4455aa, 0x080811, 0.9));
  const moon = new THREE.DirectionalLight(0x8fb8ff, 1.2);
  moon.position.set(60, 120, 40);
  moon.castShadow = false;
  scene.add(moon);
}
