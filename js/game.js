// Neon City: player, HUD, story and controls on the real city model.
import * as THREE from './three.module.js';
import { GLTFLoader } from './GLTFLoader.js';
import { PointerLockControls } from './PointerLockControls.js';
import { World, addSkyAndFog, loadManifest } from './world.js';
import { Traffic, Pedestrians } from './agents.js';

const loader = new GLTFLoader();
const $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const GROUND = 0.4; // sidewalk height in the city model

// Where the story happens in the real city (metres).
const DISTRICTS = [
  { name: 'Old Town', x: -50, z: 60, r: 50, danger: 1, theme: 'Residential, community', color: 0x4a4a6a },
  { name: 'Neon Strip', x: -10, z: 38, r: 26, danger: 2, theme: 'Entertainment, nightlife', color: 0xff2d7b },
  { name: 'The Harbor', x: 66, z: -72, r: 46, danger: 2, theme: 'Industrial, docks', color: 0x3a5a7a },
  { name: 'Downtown Core', x: 0, z: 0, r: 34, danger: 1, theme: 'Corporate, finance', color: 0x00d4ff },
  { name: 'The Heights', x: -56, z: -74, r: 40, danger: 1, theme: 'Elite, mansions', color: 0xb829dd },
  { name: 'Eastside', x: 56, z: 10, r: 44, danger: 3, theme: 'Working-class, markets', color: 0xffe156 },
  { name: 'The Void', x: -84, z: -84, r: 40, danger: 4, theme: 'Abandoned, black market', color: 0x2a0a2a },
];
// The story characters and where they stand (in front of their shop).
const NPCS = [
  { name: 'Mara Chen', model: 'NC7_BusinessOwner_19_001.glb', district: 'Neon Strip', x: -10, z: 29, color: 0xff2d7b, personality: 'ambitious nightclub owner, power broker, strategic and ruthless' },
  { name: 'Dex Holloway', model: 'NC7_BusinessOwner_20_001.glb', district: 'Eastside', x: 20, z: 20, color: 0xffe156, personality: 'smooth-talking fixer and information broker, cunning and opportunistic' },
  { name: 'Victor Sato', model: 'NC7_BusinessOwner_21_001.glb', district: 'Downtown Core', x: 0, z: 22, color: 0x00d4ff, personality: 'corporate executive, cold and calculating but principled, mentor figure' },
  { name: 'Luna Reyes', model: 'NC7_BusinessOwner_22_001.glb', district: 'Old Town', x: -34, z: 62, color: 0xb829dd, personality: 'street artist and community leader, creative and rebellious, warm spirit' },
  { name: 'Patch', model: 'NC7_BusinessOwner_23_001.glb', district: 'The Harbor', x: 62, z: -66, color: 0xff6b35, personality: 'gruff mechanic with a heart of gold, indebted to the wrong people, honest' },
];
const DIALOGUE = {
  'Mara Chen': { text: "Welcome to my club, darling. You look like someone with... potential. What do you want?", choices: [
    { text: "I'm looking for work.", rep: { trust: 5 }, money: 0, response: "I might have something for you. Come back later." },
    { text: "Just checking the place out.", rep: {}, money: 0, response: "Enjoy the show. But remember - everything has a price here." },
    { text: "I heard you know things.", rep: { influence: 5 }, money: 0, response: "Information is currency. What are you offering?" },
  ] },
  'Dex Holloway': { text: "Well, well. Fresh face in the neighborhood. You need something... discrete?", choices: [
    { text: "I need a job, any job.", rep: { notoriety: 5 }, money: 50, response: "I might know someone. Here's a little something to get you started." },
    { text: "What's the word on the street?", rep: { trust: 3 }, money: 0, response: "Word is, you're either a player or a pawn. Which are you?" },
    { text: "I'll find my own way.", rep: {}, money: 0, response: "Suit yourself. But remember - I'm the one who makes things happen around here." },
  ] },
  'Victor Sato': { text: "You're not from around here. I can tell. What brings you to the corporate district?", choices: [
    { text: "I'm looking for legitimate work.", rep: { prestige: 5, trust: 3 }, money: 100, response: "Good. Legitimate work builds character. Here's your first payment." },
    { text: "Just exploring.", rep: {}, money: 0, response: "This district isn't for tourists. Be careful where you wander." },
    { text: "I want to be like you.", rep: { prestige: 3 }, money: 0, response: "Ambition is admirable. But it must be tempered with discipline." },
  ] },
  'Luna Reyes': { text: "Hey there, newcomer! Welcome to the neighborhood. You like art?", choices: [
    { text: "I love it! What are you working on?", rep: { community: 5 }, money: 0, response: "A mural about hope. This place needs more of that. Stick around, maybe you'll inspire me." },
    { text: "I need to to make some cash.", rep: { trust: 3 }, money: 25, response: "I know a few people who could use help. Here's something to start." },
    { text: "This place needs work.", rep: { community: 3 }, money: 0, response: "That's what I keep saying! We're trying to change things from the ground up." },
  ] },
  'Patch': { text: "What do you want? I'm busy fixing this engine.", choices: [
    { text: "I'm looking for work.", rep: { trust: 5 }, money: 75, response: "I could use an extra pair of hands. Here's your cut." },
    { text: "Nice ride. What is it?", rep: {}, money: 0, response: "She's a beauty. My pride and joy. Don't touch her." },
    { text: "I heard you're in trouble.", rep: { notoriety: 3, trust: 2 }, money: 0, response: "Who's asking? Mind your own business, kid." },
  ] },
};

// ---- game state ----
const state = { money: 500, health: 100, day: 1, minutes: 8 * 60, rep: { trust: 0, prestige: 0, notoriety: 0, influence: 0, community: 0 } };
let scene, camera, renderer, controls, world, traffic, peds;
let dialogueOpen = false, nearby = null, started = false;
const keys = { f: false, b: false, l: false, r: false, sprint: false };
const vel = new THREE.Vector3();
let vy = 0, bobT = 0, stepT = 0;

function setupScene() {
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, 0.1, 400);
  camera.position.set(PLAYER_SPAWN.x, GROUND + EYE, PLAYER_SPAWN.z);
  camera.rotation.order = 'YXZ';
  renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(innerWidth, innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.4;
  addSkyAndFog(scene, renderer);
  document.body.prepend(renderer.domElement);
  addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
  world = new World(scene);
  traffic = new Traffic(scene);
  peds = new Pedestrians(scene);
  // ?debug exposes the scene for automated screenshots and checks
  if (/[?&]debug\b/.test(location.search)) window.__nc = { THREE, renderer, scene, camera, traffic, peds, state };
}

// ---- story characters ----
const npcList = [];
function ring(color, x, z) {
  const g = new THREE.RingGeometry(0.9, 1.2, 48);
  const m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(g, m);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(x, GROUND + 0.02, z);
  return mesh;
}
async function loadNpcs() {
  await Promise.all(NPCS.map(async (n, i) => {
    const gltf = await loader.loadAsync('assets/models/Characters/' + n.model);
    const obj = gltf.scene;
    obj.position.set(n.x, GROUND, n.z);
    obj.rotation.y = Math.PI; // face the street
    obj.traverse(o => { if (o.isMesh) { o.frustumCulled = true; } });
    scene.add(obj);
    const r = ring(n.color, n.x, n.z);
    scene.add(r);
    const mixer = new THREE.AnimationMixer(obj);
    const idle = gltf.animations.find(a => a.name === 'Idle') || gltf.animations[0];
    mixer.clipAction(idle).play();
    npcList.push({ def: n, obj, mixer, ring: r });
  }));
}

// ---- movement ----
// Start on the street just south of the central junction. The old spawn
// at (0, 30) was inside solid building colliders and could trap the player.
const PLAYER_SPAWN = { x: 0, z: 26 };
let colliders = []; // { x, z, r } around solid building pieces only
function buildColliders(manifest) {
  colliders = [];
  for (const p of manifest.pieces) {
    if (!/^NC\d+_Block/.test(p.n)) continue;
    const half = p.r;
    if (half < 1.5) continue;
    // Manifest y is the piece's highest point. Flat roads and sidewalks
    // top out at 4.2 m; treating those as walls gave them huge collision
    // circles that pushed every WASD step straight back.
    if (p.y <= 5) continue;
    colliders.push({ x: p.c[0], z: p.c[2], r: half, y: p.y, name: p.n });
  }
}
function collide(px, pz) {
  for (const c of colliders) {
    const dx = px - c.x, dz = pz - c.z;
    const d = Math.hypot(dx, dz), min = c.r + 0.5;
    if (d < min && d > 0.0001) { px = c.x + dx / d * min; pz = c.z + dz / d * min; }
  }
  return [px, pz];
}
const EYE = 1.7;
function updatePlayer(dt) {
  if (!started || dialogueOpen) return;
  const speed = keys.sprint ? 8.5 : 4.2;
  const f = (keys.f ? 1 : 0) - (keys.b ? 1 : 0);
  const s = (keys.r ? 1 : 0) - (keys.l ? 1 : 0);
  const dir = new THREE.Vector3();
  camera.getWorldDirection(dir);
  dir.y = 0;
  dir.normalize();
  const right = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0));
  const move = new THREE.Vector3().addScaledVector(dir, f).addScaledVector(right, s);
  if (move.lengthSq() > 0) move.normalize().multiplyScalar(speed);
  vel.x = move.x; vel.z = move.z;
  const p = camera.position;
  let nx = p.x + vel.x * dt, nz = p.z + vel.z * dt;
  [nx, nz] = collide(nx, nz);
  p.x = nx; p.z = nz;
  // gravity and jump
  vy -= 22 * dt;
  p.y += vy * dt;
  const floor = GROUND + EYE;
  if (p.y <= floor) { p.y = floor; vy = 0; }
  // head bob
  const moving = move.lengthSq() > 0 && p.y <= floor + 0.001;
  if (moving) { bobT += dt * (keys.sprint ? 13 : 9); stepT += dt; } else bobT *= 0.8;
  camera.position.y = p.y + Math.sin(bobT) * (moving ? 0.035 : 0);
  // footstep sound timing
  if (moving && stepT > (keys.sprint ? 0.3 : 0.45)) { stepT = 0; sfx.step(); }
}

// ---- minimap ----
let mapCtx = null;
function drawMinimap() {
  const c = $('minimap');
  if (!mapCtx) mapCtx = c.getContext('2d');
  const W = c.width, H = c.height, s = W / 240; // 240 m across
  const g = mapCtx;
  g.clearRect(0, 0, W, H);
  g.fillStyle = 'rgba(10,10,18,0.9)'; g.fillRect(0, 0, W, H);
  const px = camera.position.x, pz = camera.position.z;
  const T = (x, z) => [W / 2 + (x - px) * s, H / 2 + (z - pz) * s];
  // roads
  g.strokeStyle = 'rgba(0,212,255,0.25)'; g.lineWidth = 3;
  for (const L of [-84, -28, 28, 84]) {
    let a = T(L, -112), b = T(L, 112); g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke();
    a = T(-112, L); b = T(112, L); g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke();
  }
  // story characters
  for (const n of NPCS) {
    const [x, y] = T(n.x, n.z);
    g.fillStyle = '#' + n.color.toString(16).padStart(6, '0');
    g.beginPath(); g.arc(x, y, 4, 0, Math.PI * 2); g.fill();
  }
  // player arrow
  const d = new THREE.Vector3(); camera.getWorldDirection(d);
  const a = Math.atan2(d.x, d.z);
  g.save(); g.translate(W / 2, H / 2); g.rotate(-a);
  g.fillStyle = '#fff'; g.beginPath(); g.moveTo(0, -8); g.lineTo(5, 6); g.lineTo(-5, 6); g.closePath(); g.fill();
  g.restore();
}

// ---- sound, made in the browser (no audio files) ----
const sfx = (() => {
  let ctx = null;
  const ac = () => (ctx ||= new (window.AudioContext || window.webkitAudioContext)());
  function blip(freq, dur, type, gain) {
    try {
      const c = ac(), o = c.createOscillator(), g = c.createGain();
      o.type = type; o.frequency.value = freq;
      g.gain.setValueAtTime(gain, c.currentTime);
      g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + dur);
      o.connect(g).connect(c.destination);
      o.start(); o.stop(c.currentTime + dur);
    } catch (e) { /* sound is optional */ }
  }
  return {
    step: () => blip(90 + Math.random() * 30, 0.07, 'triangle', 0.05),
    click: () => blip(880, 0.05, 'square', 0.04),
    money: () => { blip(660, 0.08, 'sine', 0.08); setTimeout(() => blip(990, 0.12, 'sine', 0.08), 80); },
    hurt: () => blip(140, 0.2, 'sawtooth', 0.08),
    unlock: () => ac(),
  };
})();

// ---- HUD ----
function districtAt(x, z) {
  let best = null, bestD = Infinity;
  for (const d of DISTRICTS) {
    const dd = Math.hypot(x - d.x, z - d.z);
    if (dd < d.r && dd < bestD) { best = d; bestD = dd; }
  }
  return best;
}
function updateHUD() {
  $('money').textContent = '$' + state.money;
  $('health').textContent = Math.round(state.health);
  const h = Math.floor(state.minutes / 60) % 24, m = Math.floor(state.minutes % 60);
  $('time').textContent = 'Day ' + state.day + ' - ' + String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0');
  const here = districtAt(camera.position.x, camera.position.z);
  $('location').textContent = here ? here.name : 'Neon City';
}
function advanceTime(min) {
  state.minutes += min;
  if (state.minutes >= 24 * 60) { state.minutes -= 24 * 60; state.day++; }
}

// ---- story wiring ----
import { createStory } from './story.js';
const story = createStory({
  $, clamp, state, DIALOGUE, sfx, advanceTime, updateHUD,
  getControls: () => controls, isStarted: () => started,
  setDialogueOpen: v => { dialogueOpen = v; }, isDialogueOpen: () => dialogueOpen,
});
const CUR = String.fromCharCode(36);
const ACTIONS = {
  work: () => { advanceTime(240); state.money += 60; state.health -= 8; state.rep.prestige += 1; return 'You work a shift in the city. +' + CUR + '60'; },
  hustle: () => {
    advanceTime(120);
    if (Math.random() < 0.6) { state.money += 90; state.rep.notoriety += 2; return 'The hustle pays off. +' + CUR + '90'; }
    state.health -= 15; state.rep.notoriety += 1; return 'The deal goes bad. You get hurt.';
  },
  scavenge: () => { advanceTime(90); const f = 10 + Math.floor(Math.random() * 40); state.money += f; return 'You find something worth selling. +' + CUR + f; },
  rest: () => { advanceTime(480); state.health = Math.min(100, state.health + 40); return 'You sleep in your apartment. Health restored.'; },
};
function doAction(a) {
  if (!started || dialogueOpen) return;
  const msg = ACTIONS[a]();
  state.health = clamp(state.health, 0, 100);
  if (state.health <= 0) {
    state.health = 50; state.money = Math.max(0, state.money - 100);
    story.showNarrative('You black out and wake up in a clinic. -' + CUR + '100');
  } else story.showNarrative(msg);
  if (/hurt/.test(msg)) sfx.hurt(); else sfx.money();
  story.updateRep(); updateHUD();
}
document.querySelectorAll('[data-act]').forEach(b => b.addEventListener('click', () => doAction(b.dataset.act)));

// ---- keys ----
const KEYMAP = { KeyW: 'f', ArrowUp: 'f', KeyS: 'b', ArrowDown: 'b', KeyA: 'l', ArrowLeft: 'l', KeyD: 'r', ArrowRight: 'r', ShiftLeft: 'sprint', ShiftRight: 'sprint' };
addEventListener('keydown', e => {
  if (KEYMAP[e.code]) keys[KEYMAP[e.code]] = true;
  if (e.code === 'Space' && started && !dialogueOpen && camera.position.y <= GROUND + EYE + 0.05) vy = 7;
  if (e.code === 'KeyE' && nearby && !dialogueOpen && started) story.openDialogue(nearby);
  const act = { Digit1: 'work', Digit2: 'hustle', Digit3: 'scavenge', Digit4: 'rest' }[e.code];
  if (act) doAction(act);
});
addEventListener('keyup', e => { if (KEYMAP[e.code]) keys[KEYMAP[e.code]] = false; });

// ---- main loop ----
const clock = new THREE.Clock();
let tileT = 0, timeAcc = 0;
function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(clock.getDelta(), 0.1);
  updatePlayer(dt);
  traffic.update(dt, camera.position); peds.update(dt, camera.position);
  nearby = null;
  for (const n of npcList) {
    n.mixer.update(dt);
    const d = Math.hypot(camera.position.x - n.def.x, camera.position.z - n.def.z);
    n.ring.material.opacity = 0.5 + 0.35 * Math.sin(performance.now() / 300);
    if (d < 3.2 && !nearby) nearby = n;
  }
  const prompt = $('interact-prompt');
  prompt.hidden = !(nearby && started && !dialogueOpen);
  if (nearby) prompt.textContent = 'Press E to talk to ' + nearby.def.name;
  tileT += dt;
  if (tileT > 0.5) { tileT = 0; world.update(camera.position.x, camera.position.z); }
  if (started && !dialogueOpen) { timeAcc += dt; if (timeAcc > 1) { timeAcc = 0; advanceTime(1); } }
  if (started) { updateHUD(); drawMinimap(); }
  renderer.render(scene, camera);
}

async function boot() {
  const fill = $('loader-fill'), text = $('load-text');
  const setP = (p, t) => { fill.style.width = p + '%'; if (t) text.textContent = t; };
  try {
    setupScene();
    controls = new PointerLockControls(camera, renderer.domElement);
    controls.addEventListener('unlock', () => {
      if (started && !dialogueOpen) { $('start').hidden = false; $('startBtn').textContent = 'RESUME'; }
    });
    setP(10, 'Reading the city map...');
    const manifest = await loadManifest();
    manifest.tileSet = new Set(manifest.tiles.map(t => t.k));
    buildColliders(manifest);
    setP(25, 'Building the streets...');
    world.update(camera.position.x, camera.position.z);
    setP(45, 'Meeting the locals...');
    await loadNpcs();
    setP(70, 'Starting the traffic...');
    await Promise.all([traffic.init().catch(e => console.warn('traffic', e)), peds.init().catch(e => console.warn('peds', e))]);
    setP(100, 'Ready');
  } catch (err) {
    console.error(err);
    text.textContent = /WebGL/.test(err.message) ? 'Your browser could not start 3D graphics (WebGL). Try Chrome or Edge with hardware acceleration on.' : 'Could not load the city: ' + err.message;
    return;
  }
  story.updateRep(); updateHUD();
  $('loading').hidden = true;
  const btn = $('startBtn');
  btn.disabled = false; btn.textContent = 'ENTER NEON CITY';
  btn.addEventListener('click', () => {
    sfx.unlock();
    const first = !started;
    started = true;
    $('start').hidden = true;
    for (const id of ['hud', 'reputation', 'actions', 'minimap', 'crosshair']) $(id).hidden = false;
    try { controls.lock(); } catch (e) { /* pointer lock may be refused */ }
    if (first) story.showNarrative('You have ' + CUR + '500, a basic car and a small apartment. Your city. Your decisions. Your story.');
  });
  frame();
}
boot();
