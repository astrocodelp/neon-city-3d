// Everything that gives the city its look, in one place: sky, sun and moon, materials, neon light,
// wet streets, glows, signs, rain, video billboards and the final glow pass. settings.js says how
// much of it each preset may spend; world.js creates it and graphics.js draws through it.
//
// It finds what it needs by itself: any object added to the scene is looked at once, so tiles,
// cars and people need no extra calls.
import * as THREE from './three.module.js';
import { createSkyState, skyAt, weatherAt, createSkyDome } from './sky.js';
import { surfaceKind, patchMaterial } from './city-shaders.js';
import { noiseTexture, lightMapTexture, createGlows, chooseSigns, signLights, createSigns, createRain } from './city-glow.js';
import { createPost } from './post.js';
import { createCityScreens, createRoomScreen, ROOM_SCREEN } from './video-screens.js';
import { createStreetTrees } from './street-trees.js';
import { createCarBodies } from './car-body.js';
import { versioned } from './asset-version.js';

const DETAIL = /window frame|window sill|dark equipment|drain|cast iron|utility|^nc17 (wood|black rubber|brushed steel)/i;   // small parts, most of the triangles
const SOLID = /tower|facade panel|residential|commercial blue|industrial steel|concrete(?! window)|roof/i;
const CAR_COLORS = [0x15181f, 0x7c0f22, 0x0d3d57, 0xb9bec6, 0x3a1a5c, 0x0f5a52, 0xb0491a, 0x454c58];

/** Soft surroundings for reflections in glass, paint and puddles: dusk sky, dark street, neon. */
function cityEnvironment(renderer) {
  const env = new THREE.Scene();
  const add = (geometry, material, x = 0, y = 0, z = 0) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    env.add(mesh);
    return mesh;
  };
  add(new THREE.SphereGeometry(50, 24, 12), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    vertexShader: 'varying float vH; void main() { vH = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying float vH; void main() { vec3 c = vH > 0.0 ? mix(vec3(0.20, 0.27, 0.34), vec3(0.09, 0.15, 0.27), sqrt(vH)) : mix(vec3(0.10, 0.10, 0.12), vec3(0.02, 0.02, 0.03), sqrt(-vH)); gl_FragColor = vec4(c, 1.0); }',
  }));
  for (const [color, power, x, y, z, w, h] of [
    [0xff2f8e, 3, 30, 5, 4, 7, 4], [0x25d8ff, 3, -30, 7, 8, 5, 8], [0xffa24a, 2, 6, 4, 30, 9, 3],
    [0x5f5cff, 2, -4, 10, -30, 5, 9], [0xcfe2ff, 1.6, 0, 40, 0, 16, 16],
  ]) {
    const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    material.color.set(color).multiplyScalar(power);
    add(new THREE.PlaneGeometry(w, h), material, x, y, z).lookAt(0, 0, 0);
  }
  const pmrem = new THREE.PMREMGenerator(renderer);
  const target = pmrem.fromScene(env, 0.03);
  pmrem.dispose();
  env.traverse(o => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
  return target;
}

/**
 * @param scene the city
 * @param makeRoomEnvironment (renderer) => texture used by the interiors, rebuilt with the context
 */
export function createCityLook(scene, renderer, makeRoomEnvironment) {
  const v3 = () => ({ value: new THREE.Vector3() }), v4 = (x = 0, y = 0, z = 0, w = 0) => ({ value: new THREE.Vector4(x, y, z, w) });
  const color = () => ({ value: new THREE.Color() });
  const uniforms = {
    ncZenith: color(), ncHorizon: color(), ncGlow: color(), ncGlowDir: v4(1, 0, 0, 0.5),
    ncSky: v4(), ncSun: v3(), ncKey: color(), ncNoise: { value: null }, ncSurface: { value: null }, ncShops: { value: null }, ncLights: { value: null },
    ncAir: v4(0.0062, 0.03, 1, 1), ncWeather: v4(),
  };
  const blank = new THREE.DataTexture(new Uint8Array(4), 1, 1);
  blank.needsUpdate = true;
  uniforms.ncLights.value = blank;
  uniforms.ncNoise.value = blank;
  const even = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
  even.needsUpdate = true;
  uniforms.ncSurface.value = even;
  uniforms.ncShops.value = blank;

  const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const tierState = { tier: 0, mirror: false, uniforms };
  const sky = createSkyState();
  const dome = createSkyDome(uniforms);
  scene.add(dome);
  const trees = createStreetTrees(scene, { reduced });
  scene.background = new THREE.Color(0x101a2b);                     // covered by the dome
  scene.fog = new THREE.Fog(0x101a2b, 90, 340);

  const fill = new THREE.HemisphereLight(0xffffff, 0xffffff, 1);
  const key = new THREE.DirectionalLight(0xffffff, 1);
  scene.add(fill, key, key.target);
  // The scene itself never moves either. Left on, three.js works out every matrix in it again each frame.
  scene.updateMatrix();
  scene.matrixAutoUpdate = false;

  let trim = {}, shadowTick = 0;      // what graphics.js takes away while frames come late
  let options = null, present = null, minutes = 480, day = 1, forced = null;
  const staleEnvs = new WeakSet();
  let cityEnv = null, roomEnv = null, post = null, postFailed = false, checkPost = false;
  let glows = null, rain = null, signs = null, screens = null, signSpots = [], lamps = [];
  let fleet = null;                   // js/vehicle-fleet.js draws the vehicles
  let room = null, roomScreen = null, lost = false, start = 0, last = 0, slow = 0, firstFrames = 0;
  let noise = null, lightMap = null, disposed = false, active = true;
  const pictures = [];                // real surfaces and shop interiors, for the shaders
  const materials = new Set(), seen = new WeakSet(), vehicles = [], people = [], details = [], carBodies = createCarBodies(surfaceKind);
  const box = new THREE.Box3(), size = new THREE.Vector3(), point = new THREE.Vector3();

  function buildEnvironments() {
    const oldCity = cityEnv, oldRoom = roomEnv;
    if (oldRoom) staleEnvs.add(oldRoom);
    cityEnv = cityEnvironment(renderer);
    roomEnv = makeRoomEnvironment(renderer);
    scene.environment = roomEnv;                                    // the interiors copy it from here
    if (room && room.environment === oldRoom) room.environment = roomEnv;
    oldCity?.dispose();
    oldRoom?.dispose();
  }

  // ---- one look at every new object ---------------------------------------------------------
  function tuneMaterial(m, mesh, tile, car) {
    if (materials.has(m) || !m.isMeshStandardMaterial) return;
    let kind = surfaceKind(m.name);
    const glowing = m.emissive && Math.max(m.emissive.r, m.emissive.g, m.emissive.b) > 0.02;
    if (tile && kind === 'plain' && glowing) kind = 'neon';           // 'NC4 Cyan' and friends
    if (tile && kind === 'glass') kind = 'shopglass';
    const own = m.userData;
    own.ncKind = kind;
    own.ncEmissive = m.emissiveIntensity;
    own.ncGlowing = glowing ? (/window/i.test(m.name) ? 'window' : /storefront|display/i.test(m.name) ? 'shop' : 'neon') : '';
    if (kind === 'shopglass') { m.roughness = 0.12; m.metalness = 0.5; }
    // People get some even light and less of the coloured kind, so faces stay readable.
    patchMaterial(m, kind, tierState, tile ? {} : car ? { poolGain: 0.8 } : { poolGain: 0.6, fill: 0.09 });
    materials.add(m);
    m.addEventListener('dispose', () => materials.delete(m));
    levelMaterial(m);
  }
  // Neon, windows and lamps follow the time of day. With the glow pass they may exceed white.
  function levelMaterial(m) {
    const { ncGlowing, ncEmissive, ncBeam } = m.userData, hdr = Boolean(options?.bloom);
    if (ncBeam) { m.color.copy(ncBeam).multiplyScalar(hdr ? 0.3 : 1); return; }
    m.envMapIntensity = hdr ? 0.35 + 0.65 * (1 - sky.night) : 0.55 + 0.45 * (1 - sky.night);
    if (!ncGlowing) return;
    if (ncGlowing === 'window') m.emissiveIntensity = ncEmissive * (hdr ? 1.1 : 0.8) * (0.25 + 0.75 * sky.night);
    else if (ncGlowing === 'shop') m.emissiveIntensity = ncEmissive * (hdr ? 1.2 : 0.95) * (0.5 + 0.5 * sky.night);
    else m.emissiveIntensity = ncEmissive * sky.neon * (hdr ? 1.55 : 1);
  }
  function look(object) {
    seen.add(object);
    if (object === dome || object.isLight) return;
    const tile = object.userData.cityTile === true;
    if (tile) {
      object.updateMatrixWorld(true);                               // not drawn yet, so nobody has done it
      object.matrixWorldAutoUpdate = false;                         // tiles never move; what does is a child of the scene
    }
    let car = object.userData.fleet === true, police = false;
    object.traverse(o => {
      if (o.name === 'car_body' || (o.isMesh && /^headlights/i.test(o.material?.name || ''))) car = true;
      if (o.isMesh && /police/i.test(o.material?.name || '')) police = true;
    });
    if (car && !object.isInstancedMesh) {
      // Traffic is mostly white in the models; hand out a palette. Police and parked cars keep theirs.
      const repaint = object.name === 'traffic_car' && !police;
      carBodies.join(object, repaint ? CAR_COLORS[vehicles.length % CAR_COLORS.length] : null);
    }
    object.traverse(o => {
      if (!o.isMesh) return;
      if (o.name === 'contact_shadow') { o.visible = false; people.push(object); return; }
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (m) tuneMaterial(m, o, tile, car);
      // Objective beams are blended in linear light with the glow pass, which would bury the person inside.
      if (!tile && o.material?.isMeshBasicMaterial && o.material.transparent && o.geometry.type === 'CylinderGeometry' && !o.material.userData.ncBeam) {
        const m = o.material;
        m.userData.ncBeam = m.color.clone();
        materials.add(m);
        m.addEventListener('dispose', () => materials.delete(m));
        levelMaterial(m);
      }
      if (tile) {
        if (DETAIL.test(o.material.name || '')) {
          o.geometry.boundingSphere ?? o.geometry.computeBoundingSphere();
          const centre = o.geometry.boundingSphere.center.clone().applyMatrix4(o.matrixWorld);
          details.push({ mesh: o, x: centre.x, y: centre.y, z: centre.z, r: o.geometry.boundingSphere.radius * o.matrixWorld.getMaxScaleOnAxis(), tile: object });
        }
        o.receiveShadow = true;
        o.castShadow = SOLID.test(o.material.name || '');
      } else if (o.material?.isMeshStandardMaterial) {
        o.receiveShadow = true;
        o.castShadow = car || o.isSkinnedMesh || o.userData.castShadow === true;
      }
    });
    if (!car || object.isInstancedMesh) return;
    // Its size on the ground, measured in its own frame.
    const { x, y, z } = object.rotation;
    object.rotation.set(0, 0, 0);
    object.updateMatrixWorld(true);
    box.setFromObject(object).getSize(size);
    object.rotation.set(x, y, z);
    vehicles.push({ holder: object, far: false, halfLength: Math.min(3.2, size.x / 2), halfWidth: Math.min(1.4, size.z / 2) });
  }

  /**
   * A vehicle the fleet draws: its holder is empty, so nothing here can recognise it. head, tail: where
   * its lamps are, z 0 for a single one. Returns the entry; the fleet keeps lit, brake, front, rear, lift.
   */
  function addVehicle(holder, { length, width, head = null, tail = null }) {
    seen.add(holder);
    const entry = { holder, far: false, halfLength: Math.min(4.5, length / 2), halfWidth: Math.min(1.5, width / 2), head, tail, lit: true, brake: 0, front: 1, rear: 1, lift: 0 };
    vehicles.push(entry);
    return entry;
  }
  function dropVehicle(holder) {
    const i = vehicles.findIndex(v => v.holder === holder);
    if (i >= 0) vehicles.splice(i, 1);
    seen.delete(holder);
  }

  // ---- the city's own dressing ----------------------------------------------------------------
  function buildLights() {
    noise ??= noiseTexture();
    uniforms.ncNoise.value = noise;
    if (options.shaders && !pictures.length) {
      for (const [name, uniform] of [['surfaces', uniforms.ncSurface], ['shops', uniforms.ncShops]]) {
        const picture = new THREE.TextureLoader().load(versioned(`assets/city/${name}.webp`), t => { if (!disposed) uniform.value = t; },
          undefined, () => console.warn('City picture not loaded', name));
        if (name === 'surfaces') picture.wrapS = picture.wrapT = THREE.RepeatWrapping;
        picture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
        pictures.push(picture);
      }
    }
    if (!lamps.length) return;
    if (options.shaders && !lightMap) {
      lightMap = lightMapTexture([...lamps, ...signLights(signSpots)]);
      uniforms.ncLights.value = lightMap;
    }
  }
  const ready = Promise.all(['assets/city/city-lights.json', 'assets/city/video-screens.json']
    .map(url => fetch(url).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .catch(err => { console.warn('City lights not loaded', url, err.message); return null; })))
    .then(([lights, billboards]) => {
      if (disposed) return;
      if (billboards) {
        screens = createCityScreens(billboards, { uniforms, reduced });
        scene.add(screens.group);
        screens.setLimit(trim.videos ? 0 : options?.videos ?? 0);
      }
      if (!lights) return;
      const places = billboards?.screens ?? [];
      signSpots = chooseSigns(lights.signs).filter(s => places.every(p => Math.hypot(p.x - s.x, p.z - s.z) > p.width / 2 + 2.5));
      lamps = lights.lights;
      signs = createSigns(signSpots);
      signs.material.userData.base = 1;
      patchMaterial(signs.material, 'sign', tierState);
      seen.add(signs);
      scene.add(signs);
      if (options) buildLights();
      setLight(minutes, day);
    })
    .then(() => { api.onArrive?.(); });

  // ---- time and weather -------------------------------------------------------------------------
  function setLight(m, d = day) {
    minutes = m; day = d;
    skyAt(m, sky);
    const weather = weatherAt(m, day);
    const wet = forced == null ? weather.wet : forced ? 1 : Math.min(weather.wet, 0.62);
    const falling = forced == null ? weather.rain : forced;
    uniforms.ncZenith.value.copy(sky.zenith);
    uniforms.ncHorizon.value.copy(sky.horizon);
    uniforms.ncGlow.value.copy(sky.glow);
    if (falling) uniforms.ncHorizon.value.lerp(sky.zenith, falling * 0.15);
    const flat = Math.hypot(sky.sun.x, sky.sun.z) || 1;
    uniforms.ncGlowDir.value.set(sky.sun.x / flat, 0, sky.sun.z / flat, (sky.daylight ? 0.85 : 0.8) * (options?.shaders ? 1 : 0.5));
    uniforms.ncSky.value.set(sky.stars * (1 - falling), sky.night, uniforms.ncSky.value.z, falling);
    uniforms.ncSun.value.copy(sky.sun);
    uniforms.ncKey.value.copy(sky.key);
    uniforms.ncAir.value.set(0.0050 + 0.0018 * sky.night + 0.0026 * falling, 0.022, 1, sky.neon);
    uniforms.ncWeather.value.x = wet;
    uniforms.ncWeather.value.y = falling;
    uniforms.ncWeather.value.w = sky.night;
    scene.background.copy(sky.horizon);
    scene.fog.color.copy(sky.horizon).lerp(sky.glow, options?.shaders ? 0.25 : 0.14);
    key.color.copy(sky.key);
    key.intensity = sky.keyPower * (1 - falling * 0.5);
    key.position.copy(sky.sun).multiplyScalar(100).add(key.target.position);
    fill.color.copy(sky.ambient);
    fill.groundColor.copy(sky.bounce);
    // Without the light map (Low) the streets need a little more even light after dark.
    fill.intensity = sky.fill * (options?.shaders ? 1.7 : 2.1 + 1.9 * sky.night);
    for (const m2 of materials) levelMaterial(m2);
    carBodies.setLamps(...(options?.bloom ? [0.4 + 5 * sky.night, 0.5 + 2.6 * sky.night] : [0.3 + 1.2 * sky.night, 0.4 + 1.1 * sky.night]));
    fleet?.setLamps(sky.night, Boolean(options?.bloom));
    if (signs) signs.material.color.setScalar(options?.bloom ? 0.5 + 1.5 * sky.neon : 0.6 + 0.4 * sky.neon);
    screens?.setLevel(options?.bloom ? 0.95 + 0.5 * sky.neon : 0.95);
    if (rain) rain.visible = falling > 0.01 && !reduced;
  }

  // ---- per frame ----------------------------------------------------------------------------------
  function drawGlows(eye) {
    glows.begin();
    const night = Math.max(0, (sky.night - 0.12) / 0.88), wet = uniforms.ncWeather.value.x, lit = options.carLights && night > 0;
    for (let i = vehicles.length - 1; i >= 0; i--) {
      const v = vehicles[i], h = v.holder;
      if (h.parent !== scene) { vehicles.splice(i, 1); seen.delete(h); if (v.far) h.visible = true; continue; }
      if (!h.visible) continue;
      const dx = h.position.x - eye.x, dz = h.position.z - eye.z, far2 = dx * dx + dz * dz;
      if (far2 > 130 * 130) continue;
      const yaw = h.rotation.y, c = Math.cos(yaw), s = Math.sin(yaw), x = h.position.x, z = h.position.z, L = v.halfLength, W = v.halfWidth, up = v.lift ?? 0;
      glows.add(x, 0.035 + up, z, 0, 0, 0, v.head ? 0.85 : 0.62, L * 1.2, W * 1.5, yaw, 1);
      if (!lit || v.lit === false) continue;
      const reach = 5.5, ahead = L + reach, beam = v.front ?? 1, red = (v.rear ?? 1) * (1 + 0.8 * (v.brake ?? 0)), throwing = v.head ? 0.75 * night : night;
      if (beam) glows.add(x + c * ahead, 0.045 + up, z - s * ahead, 0.46 * throwing, 0.41 * throwing, 0.32 * throwing, 0, reach, v.head && !v.head.z ? 1.5 : 2.3, yaw, 2);
      if (red) glows.add(x - c * (L + 0.9), 0.04 + up, z + s * (L + 0.9), 0.20 * night * red, 0.008 * night, 0.02 * night, 0, 2.4, 1.9, yaw, 1);
      if (far2 > 95 * 95) continue;
      // Lamps glow towards whoever they face.
      const drawn = v.head, facing = -(dx * c - dz * s) / (Math.sqrt(far2) + 1e-3);
      const front = facing > 0.05, tone = Math.min(1, Math.abs(facing) * 1.3) * (drawn ? 0.3 + 0.7 * Math.min(1, far2 / 900) : 1) * night * (front ? beam : Math.min(1.7, red));
      if (!tone) continue;
      const at = front ? v.head : v.tail, y = (at ? at.y : 0.72) + up, wide = at ? at.z : W * 0.68;
      const end = at ? at.x + (front ? 0.06 : -0.06) : front ? L * 0.97 : -L * 0.98, r = front ? 0.95 : 0.8, g = front ? 0.82 : 0.05, b = front ? 0.62 : 0.08;
      // Close up the lamp itself is drawn, and the halo must neither hide the car nor cut into the road.
      const big = Math.min(front ? 0.75 : 0.5, at ? at.y * 0.85 : 1);
      for (let side = wide ? -1 : 1; side <= 1; side += 2) {
        const o = side * wide;
        glows.add(x + c * end + s * o, y, z - s * end + c * o, r * tone, g * tone, b * tone, 0, big, big, 0, 0);
        // the same lamp drawn out on a wet road
        if (wet > 0.3) glows.add(x + c * end + s * o, -0.55, z - s * end + c * o, r * tone * wet * 0.35, g * tone * wet * 0.35, b * tone * wet * 0.35, 0, 0.35, 1.25, 0, 0);
      }
    }
    for (let i = people.length - 1; i >= 0; i--) {
      const p = people[i];
      if (p.parent !== scene) { people.splice(i, 1); seen.delete(p); continue; }
      const dx = p.position.x - eye.x, dz = p.position.z - eye.z;
      if (p.visible && dx * dx + dz * dz < 60 * 60) glows.add(p.position.x, (p.userData.impactGround ?? p.position.y) + 0.02, p.position.z, 0, 0, 0, 0.75, 0.62, 0.45, p.rotation.y, 1);
    }
    if (lit) for (const l of lamps) {
      if (l[7] !== 1) continue;
      const dx = l[0] - eye.x, dz = l[2] - eye.z, d2 = dx * dx + dz * dz;
      if (d2 > 85 * 85) continue;
      glows.add(l[0], l[1], l[2], l[3] * 0.34 * night, l[4] * 0.34 * night, l[5] * 0.34 * night, 0, 1.5, 1.5, 0, 0);
    }
    glows.end();
  }
  function update(cam, now) {
    if (!start) start = now;
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
    last = now;
    for (const child of scene.children) if (!seen.has(child)) look(child);
    const eye = point.setFromMatrixPosition(cam.matrixWorld);
    const time = ((now - start) / 1000) % 1200;
    uniforms.ncWeather.value.z = reduced ? 0 : time;
    uniforms.ncSky.value.z = reduced ? 0 : time * 0.0009;
    trees.wind(time);
    fleet?.draw(cam);
    if ((slow -= dt) <= 0) {
      slow = 0.25;
      const reach = options.detail * (trim.reach ? 0.6 : 1), carHide = options.carHide * (trim.reach ? 0.7 : 1);
      for (let i = details.length - 1; i >= 0; i--) {
        const d = details[i];
        if (!materials.has(d.mesh.material)) { details.splice(i, 1); continue; }
        d.mesh.visible = Math.hypot(d.x - eye.x, d.y - eye.y, d.z - eye.z) - d.r < reach;
      }
      // Far cars are mostly fog. The police pool turns its own cars on and off.
      for (const v of vehicles) {
        const { holder } = v, far = Math.hypot(holder.position.x - eye.x, holder.position.z - eye.z) > carHide;
        if (far === v.far || holder.name === 'police_cruiser') continue;
        v.far = far;
        holder.visible = !far;
      }
      trees.cull(eye);
      trees.setWet(uniforms.ncWeather.value.x);
    }
    if (glows) drawGlows(eye);
    if (rain) rain.eye.copy(eye);
    if (options.shadow) {
      // Follow the player in whole shadow texels, or the edges would crawl while walking.
      const step = options.shadowRange * 2 / options.shadow * 8;
      key.target.position.set(Math.round(eye.x / step) * step, 0, Math.round(eye.z / step) * step);
      key.position.copy(sky.sun).multiplyScalar(100).add(key.target.position);
    }
    screens?.update(dt, cam, active);
  }

  function dropPost() { post?.dispose(); post = null; }
  function buildPost() {
    dropPost();
    if (!options?.bloom || lost) return;
    try {
      noise ??= noiseTexture();
      post = createPost(renderer, { bloom: options.bloom, mirror: options.mirror, noise });
    } catch (err) { console.warn('Glow pass unavailable, drawing directly', err); post = null; }
    postFailed = !post;
    checkPost = Boolean(post);
  }

  function applyPreset(preset) {
    const next = preset.look;
    present = preset;
    fleet?.setPreset(preset);
    if (next === options) return;
    const before = options;
    options = next;
    if (tierState.tier !== next.shaders || tierState.mirror !== (next.mirror && Boolean(next.bloom)) || !before) {
      tierState.tier = next.shaders;
      tierState.mirror = next.mirror && Boolean(next.bloom);
      for (const m of materials) m.needsUpdate = true;
      if (signs) signs.material.needsUpdate = true;
    }
    dome.setFull(next.shaders > 1);
    const shadows = next.shadow > 0;
    if (key.castShadow !== shadows || (shadows && key.shadow.mapSize.x !== next.shadow)) {
      renderer.shadowMap.enabled = shadows;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      key.castShadow = shadows;
      key.shadow.map?.dispose();
      key.shadow.map = null;
      if (shadows) {
        const r = next.shadowRange;
        key.shadow.mapSize.set(next.shadow, next.shadow);
        Object.assign(key.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 10, far: 200 });
        key.shadow.camera.updateProjectionMatrix();
        key.shadow.bias = -0.0004;
        key.shadow.normalBias = 0.06;
        key.shadow.radius = 2.5;
      }
      for (const m of materials) m.needsUpdate = true;
    }
    if (!before || before.glows !== next.glows) {
      if (glows) { scene.remove(glows.mesh); glows.dispose(); glows = null; }
      if (next.glows) { glows = createGlows(uniforms, next.glows); seen.add(glows.mesh); scene.add(glows.mesh); }
    }
    if (!before || before.rain !== next.rain) {
      if (rain) { scene.remove(rain); rain.dispose(); rain = null; }
      if (next.rain) { rain = createRain(uniforms, next.rain); seen.add(rain); scene.add(rain); }
    }
    buildLights();
    setTrim(trim);
    trees.setDetail(next.trees);
    slow = 0;
    firstFrames = 2;
    buildPost();
    setLight(minutes, day);
  }

  /** A lighter picture without compiling anything: { mirror, shadow, rain, videos, reach }, each true or false. */
  function setTrim(next) {
    trim = next;
    slow = 0;
    if (fleet) fleet.short = trim.reach ? 0.7 : 1;
    screens?.setLimit(trim.videos ? 0 : options?.videos ?? 0);
    if (rain) rain.geometry.instanceCount = Math.round(options.rain * (trim.rain ? 0.5 : 1));
  }

  /**
   * Compile what the city needs with the present preset, also what is behind the camera. The
   * browser does most of it beside the game; the promise ends when it is done, or after 2.5 s.
   */
  async function prewarm(cam) {
    if (lost || !options) return;
    cam.updateMatrixWorld();
    active = false;                                                 // no video starts behind the menu
    update(cam, performance.now());                                 // new things get their materials first
    const target = renderer.getRenderTarget(), environment = scene.environment, wasRain = rain?.visible;
    // compile() reads the target, the environment and the lights as they are now.
    renderer.setRenderTarget(post?.sceneTarget ?? null);
    scene.environment = cityEnv.texture ?? cityEnv;
    if (rain) rain.visible = true;
    try { renderer.compile(scene, cam); }
    finally {
      renderer.setRenderTarget(target);
      scene.environment = environment;
      if (rain) rain.visible = wasRain;
    }
    // Not compileAsync: it throws when a material goes away while it waits.
    const until = performance.now() + 2500;
    while (!lost && performance.now() < until && !renderer.info.programs.every(p => p.isReady())) await new Promise(done => setTimeout(done, 30));
  }

  // The interiors are drawn through the same glow pass. A room with a mesh called
  // 'casino-video-wall' gets a playing screen on it while the player is inside.
  function enterRoom(next) {
    if (next === room) return;
    roomScreen?.dispose();
    roomScreen = null;
    room = next;
    if (!room) return;
    // After a lost context, rooms built earlier still hold the old map. One a room made for itself stays.
    if (staleEnvs.has(room.environment)) room.environment = roomEnv;
    if (screens && room.getObjectByName(ROOM_SCREEN)) roomScreen = createRoomScreen(room, { clips: screens.wallClips, reduced });
    screens?.update(0, null, false);
  }

  /** Draw the city or a room. Everything on screen goes through here. */
  function render(target, cam, { playing = true } = {}) {
    if (lost || !options) return;
    const now = performance.now();
    active = playing && !(typeof document === 'object' && document.hidden);
    const city = target === scene;
    cam.updateMatrixWorld();
    if (city) { enterRoom(null); update(cam, now); scene.environment = cityEnv.texture ?? cityEnv; }
    else { enterRoom(target); roomScreen?.update(1 / 60, cam, active); }
    // Rain and mirror shaders compile with the first pictures, not in the middle of the first shower.
    const warm = city && firstFrames > 0;
    if (warm) { firstFrames--; if (rain) rain.visible = true; }
    // A trimmed shadow map is drawn every third time. The rooms have their own.
    const rare = city && trim.shadow && options.shadow > 0;
    renderer.shadowMap.autoUpdate = !rare;
    if (rare && (shadowTick++ % 3 === 0 || !key.shadow.map)) renderer.shadowMap.needsUpdate = true;
    if (post) {
      post.wet = city && !trim.mirror ? Math.max(uniforms.ncWeather.value.x, warm ? 0.02 : 0) : 0;
      post.time = uniforms.ncWeather.value.z;
      post.bloomScale = city ? 1 : 0.35;      // rooms are small and full of glowing panels
      try { post.render(target, cam); }
      catch (err) { console.warn('Glow pass failed, drawing directly', err); dropPost(); postFailed = true; renderer.render(target, cam); }
      if (checkPost) {
        checkPost = false;
        if (post && !post.complete()) { dropPost(); postFailed = true; renderer.render(target, cam); }
      }
    } else renderer.render(target, cam);
    if (warm && rain) rain.visible = uniforms.ncWeather.value.y > 0.01 && !reduced;
    if (city) scene.environment = roomEnv;
  }

  const canvas = renderer.domElement;
  const hold = () => { screens?.hold(); roomScreen?.hold(); };
  const onLost = () => { lost = true; hold(); };
  const onHidden = () => { if (document.hidden) hold(); };
  document.addEventListener('visibilitychange', onHidden);
  const onRestored = () => {
    // three.js has rebuilt its own state by now; pictures that only lived on the GPU are ours to redo.
    lost = false;
    buildEnvironments();
    buildPost();
    if (key.shadow.map) { key.shadow.map.dispose(); key.shadow.map = null; }
    for (const texture of [noise, lightMap, blank]) if (texture) texture.needsUpdate = true;
    if (options?.shadow) renderer.shadowMap.enabled = true;
    setLight(minutes, day);
  };
  canvas.addEventListener('webglcontextlost', onLost);
  canvas.addEventListener('webglcontextrestored', onRestored);
  buildEnvironments();
  setLight(minutes, day);

  const api = {
    ready, setLight, applyPreset, setTrim, prewarm, render, uniforms, trees, addVehicle, dropVehicle,
    setFleet(next) {
      fleet = next;
      if (!fleet) return;
      if (present) fleet.setPreset(present);
      fleet.short = trim.reach ? 0.7 : 1;
      fleet.setLamps(sky.night, Boolean(options?.bloom));
    },
    /** The street trees are not needed to start, so game.js asks for them once the streets are in. */
    loadTrees() { return trees.load().then(() => { slow = 0; api.onArrive?.(); }); },
    /** Called when signs or trees arrive after the first frames: graphics.js draws them once behind the menu. */
    onArrive: null,
    get post() { return post; },
    get fallback() { return postFailed; },
    get screens() { return screens; },
    get roomScreen() { return roomScreen; },
    get glowCount() { return glows?.count ?? 0; },
    /** Tests and pictures: 1 rains now, 0 stays dry overhead, null follows the clock. */
    forceRain(value) { forced = value; setLight(minutes, day); },
    /** Tests: drop the glow pass, as if the browser had refused it. */
    dropPost() { dropPost(); postFailed = true; },
    dispose() {
      disposed = true;
      document.removeEventListener('visibilitychange', onHidden);
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
      enterRoom(null);
      dropPost();
      screens?.dispose();
      trees.dispose();
      carBodies.dispose();
      glows?.dispose();
      rain?.dispose();
      if (signs) { signs.geometry.dispose(); signs.material.map.dispose(); signs.material.dispose(); }
      for (const t of [noise, ...pictures, even, lightMap, blank, cityEnv, roomEnv]) t?.dispose();
      key.shadow.map?.dispose();
      dome.geometry.dispose();
      dome.material.dispose();
      scene.remove(dome, fill, key, key.target);
    },
  };
  return api;
}
