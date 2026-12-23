// Neon City world: streams the split city tiles around the player.
import { replacedSign } from './building-names.js';
import * as THREE from './three.module.js';
import { GLTFLoader } from './GLTFLoader.js';

const loader = new GLTFLoader();
import { cutHarborWall } from './harbor-cut.js';
import { createWorldRegistry, registerWorldTile } from './render-budget.js';
import { createCityLook } from './city-look.js';
import { versioned } from './asset-version.js';
let manifest = null;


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

// Every city material was exported double-sided (Blender's default), which draws the back of
// every closed box too. Only open, card-like surfaces need it: glass panes, neon tubes, signs and
// displays, foliage cards and the skyline backdrop. Everything else renders front faces only.
export const DOUBLE_SIDED = /glass|neon|display|sign|logo|foliage|skyline|window|shelter|light|road markings|road paint/i;
export function isDoubleSided(name) { return DOUBLE_SIDED.test(name || ''); }

function tileKey(tx, tz) { return tx + '_' + tz; }

export class World {
  constructor(scene) {
    this.scene = scene;
    this.tiles = new Map();
    this.registry = createWorldRegistry();
    this.pending = new Set();
    this.warm = new Map();
    this.want = new Set();
    this.failed = new Map();
    this.bytes = new Map(); // asset-pipeline: key -> {loaded,total} for tiles still downloading
    this.loadedBytes = 0;
  }
  // asset-pipeline: resolves once every tile in the current spawn ring has loaded (or failed once),
  // so the loading screen never reveals missing tiles. onProgress(loadedBytes, totalBytes).
  ready(onProgress, timeoutMs = 90000) { // the models share the line with the tiles
    const t0 = performance.now();
    return new Promise(resolve => {
      const tick = () => {
        let loaded = this.loadedBytes, total = this.loadedBytes;
        for (const b of this.bytes.values()) { loaded += b.loaded; total += Math.max(b.total, b.loaded); }
        const waiting = [...this.want].filter(k => !this.tiles.has(k) && !(this.failed.get(k) > performance.now()));
        onProgress?.(loaded, total, waiting.length);
        if (!waiting.length || performance.now() - t0 > timeoutMs) return resolve();
        setTimeout(tick, 100);
      };
      this.pump();
      tick();
    });
  }
  hasTileAt(x, z) {
    if (!manifest) return true;
    return manifest.tileSet.has(tileKey(Math.floor(x / manifest.tile), Math.floor(z / manifest.tile)));
  }
  update(x, z) {
    const tx = Math.floor(x / manifest.tile), tz = Math.floor(z / manifest.tile);
    // 0_0 owns the continuous road surface, even in distant blocks.
    const want = new Set(['0_0']);
    for (const [a,b] of [[0,0],[0,-1],[-1,0],[1,0],[0,1],[-1,-1],[1,-1],[-1,1],[1,1]]) {
      const key = tileKey(tx+a,tz+b);
      if (manifest.tileSet.has(key)) want.add(key);
    }
    this.want = want;
    for (const [key,tile] of this.tiles) if (!want.has(key)) {
      this.scene.remove(tile.group);
      this.tiles.delete(key);
      this.warm.set(key,tile);
    }
    for (const key of want) if (this.warm.has(key)) {
      const tile = this.warm.get(key);
      this.warm.delete(key);
      this.tiles.set(key,tile);
      this.scene.add(tile.group);
    }
    while (this.warm.size > 2) {
      const key = this.warm.keys().next().value;
      this.warm.get(key).owner.release();
      this.warm.delete(key);
    }
    this.pump();
  }
  pump() {
    for (const key of this.want) {
      if (this.pending.size >= 2) break;
      if (this.tiles.has(key) || this.pending.has(key) || this.failed.get(key) > performance.now()) continue;
      this.pending.add(key);
      this.load(key);
    }
  }
  get tileCount() { return this.tiles.size; }
  async load(key) {
    let owner;
    try {
      const {scene: group} = await new Promise((res, rej) => loader.load(versioned('assets/city/tile_' + key + '.glb'), res,
        e => this.bytes.set(key, {loaded: e.loaded, total: e.total || 0}), rej)); // asset-pipeline: byte progress
      owner = registerWorldTile(this.registry,key,group);
      owner.releaseOwned();
      if (!this.want.has(key)) return owner.release();
      const seen = new Set();
      group.traverse(o => {
        if (!o.isMesh) return;
        if (isBakedSignal(o.name) || replacedSign(o.name)) { o.visible = false; return; }
        o.updateMatrix(); o.matrixAutoUpdate = false;
        cutHarborWall(o);
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
          if (seen.has(m)) continue;
          seen.add(m);
          m.side = isDoubleSided(m.name) ? THREE.DoubleSide : THREE.FrontSide;
          if (/asphalt|concrete/i.test(m.name)) { m.roughness = 0.78; m.metalness = 0.04; }
          if (/glass/i.test(m.name)) { m.roughness = 0.28; m.metalness = 0.22; }
          if (m.emissive && /neon|warm window|cool window/i.test(m.name)) {
            if (!m.emissive.getHex()) m.emissive.copy(m.color).multiplyScalar(0.38);
            m.emissiveIntensity = Math.min(2,m.emissiveIntensity);
          }
        }
      });
      group.userData.cityTile = true;
      group.userData.tile = key;                                    // street-trees.js
      this.scene.add(group);
      this.tiles.set(key,{group,owner});
      this.failed.delete(key);
    } catch (err) {
      owner?.release();
      this.failed.set(key,performance.now()+5000);
      console.warn('Tile failed',key,err);
    } finally {
      const b = this.bytes.get(key); if (b) this.loadedBytes += b.loaded;
      this.bytes.delete(key);
      this.pending.delete(key);
      requestAnimationFrame(() => this.pump());
    }
  }
}

// The sky, the lights and everything else that sets the mood live in city-look.js.
// Returns (minutes, day) => void, which moves the light to that time.
export function addSkyAndFog(scene, renderer) {
  const look = createCityLook(scene, renderer, makeNeonEnvironment);
  scene.userData.look = look;
  return look.setLight;
}

// A small procedural environment: a dusk gradient dome with a few pink and cyan neon panels for the interiors,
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
