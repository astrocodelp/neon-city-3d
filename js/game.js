import { bearing } from './case-file.js';
import { ARMORY, CARRY_LIMIT, EQUIPMENT, SUPPLIES, awardWeapon, carry, isShop, nextCarried, readCommerce, transact } from './commerce.js';
import { storefront } from './storefront.js';
import { createTickets, crossedRedSignal, readTickets, ticketLabel } from './traffic-tickets.js';
import { limitAt } from './street-type.js';
import { photoMode } from './photo-mode.js';
import { createProgression } from './progression.js';
import { pixelArenaControls } from './pixel-arena-controls.js';
import { createTvAudio } from './tv-audio.js';
import { adjustApartmentTv, apartmentAssetPath, apartmentOwned, isApartment, manageApartmentPieces, readApartments, saveApartmentFurniture, switchApartmentTv, useApartment } from './apartments.js';
import { propertyPhone } from './property-phone.js';
import { CASINO, createCasino } from './casino.js';
import { casinoPanel } from './casino-ui.js';
import { readVenueState, checkIn, nearestSpeaker } from './venue-state.js';
import {dress,pose} from './street-effects.js';
import { moveActor, onStreet, calmNpcs } from './street-life.js';
import { simulationPaused, venueOpen, FREE_VENUES } from './world-gates.js';
import { buildingName } from './building-names.js';
import { MARKERS } from './places-plan.js';
import { createPlaceFronts } from './place-fronts.js';
import { createServices, GYM, isService, PIT, RING } from './services.js';
import { createBoutBar } from './bout-bar.js';
import { createGear } from './arcade-gear.js';
import { createGunPickups, pickupText } from './gun-pickups.js';
import { createInjections } from './injections.js';
import { createVitals } from './vitals.js';
import { createTouchMenu } from './touch-menu.js';
let gear;
import { guidance, router } from './heist-route.js';
import { createGps, footprintLayer, drawRoute } from './gps.js';
import { RouteChevrons } from './route-chevrons.js';
import { Interiors, doors } from './interiors.js';
let venues;
import { contactShadow } from './agents.js';
// Neon City: player, HUD, story and controls on the real city model.
import * as THREE from './three.module.js';
import { GLTFLoader } from './GLTFLoader.js';
import { PointerLockControls } from './PointerLockControls.js';
import { applyAxisLook, applyKeyboardLook } from './input.js';
import { attachDragLook, attachFloatStick, attachTaps, keepAwake } from './touch.js';
import { createGameSession } from './game-session.js';
import { World, addSkyAndFog, loadManifest } from './world.js';
import { Traffic, Pedestrians } from './agents.js';
import { GeminiNano } from './gemini.js';
import { StoryDirector, heistBriefText, restoreMemory } from './director.js';
import { createCarRecycler, onTrafficLane } from './car-recycle.js';
import { FIRST_NEW } from './car-spawns.js';
import { createHeistSystem, heistById } from './heists.js';
import { alarmText, failText, interruptedText, objectivePrompt, stageToast } from './heist-prompts.js';
import { HeistMarkers } from './heist-view.js';
import { createHeistUI } from './heist-ui.js';
import { prepareCharacter } from './material-fix.js';
import { restriction, vehicleAt, safeExit, dropFromTraffic, takeTraffic } from './vehicle-access.js';
import { PlayerVehicles } from './player-vehicles.js';
import { OLD_CARS, VehicleFleet } from './vehicle-fleet.js';
import { createCruiserViews } from './cruiser-views.js';
import { createVehicleSystem, blockedPose, exitOffsets } from './vehicle-system.js';
import { createCombatSystem } from './combat-system.js';
import { SWING } from './arcade-weapons.js';
import { fallDamage, isBike, spareWalker, throwsRider, tipOver, tumbleAt } from './motorcycle.js';
import { advanceKnockdown, knockDown, sweepPeople } from './pedestrian-impact.js';
// ---- perf lane: graphics quality, perf HUD / ?bench, collision buckets ----
import { createGraphics } from './graphics.js';
import { createPerf, benchSeconds, BENCH_SEED } from './perf-hud.js';
import { createColliderGrid } from './collider-grid.js';
import { createGameEvents } from './game-events.js';
import { createPlatform, presenceText } from './platform.js';
import { activate, createGamepad } from './gamepad.js';
import { createPadUI } from './pad-ui.js';
import { registerPWA } from './pwa.js';
import { createEasterEggSystem } from './easter-eggs.js';
import { createCheatSystem } from './cheat-codes.js';
import { createCheatBuffs } from './cheat-buffs.js';
import { crewServer, REASONS } from './net/link.js';
import { COLORS, readCode, readName } from './net/protocol.js';
import { createCrew } from './net/crew.js';
import { createCrewBank } from './net/crew-bank.js';
import { createCrewPolice } from './net/crew-police.js';
import { createPoliceMirror } from './net/police-mirror.js';
import { createCrewViews } from './net/crew-views.js';
import { CREW_NAME, crewBox, crewHud, crewName, crewPage, roomUrl } from './net/crew-ui.js';
import { createBlackHoleScene } from './black-hole.js';
import { versioned } from './asset-version.js';
import { attachJoystick } from './joystick.js';
import { attachAiMedia } from './ai-media.js';
// wanted-police: stars, cruisers, BUSTED / WASTED (js/wanted-system.js, police-system.js, wanted-game.js, wanted-ui.js)
import { bindSwipeButton, createWheelSteps } from './step-controls.js';
import { CLEAR_AFTER, createWanted, detainedFine } from './wanted-system.js';
import { assessCrime as assessWitness } from './witness-system.js';
import { createPolice } from './police-system.js';
import { createPoliceCombat, shootersOf } from './police-combat.js';
import { createPoliceAir, createHelicopterViews } from './police-air.js';
import { createPoliceFx } from './police-fx.js';
import { createWantedGame } from './wanted-game.js';
import { createWantedUI } from './wanted-ui.js';
// core-feel: feedback channels, game-feel layer and onboarding (all logic lives in these modules)
import { createToasts } from './ui/toasts.js';
import { createJuice } from './fx/juice.js';
import { heard } from './gunshot.js';
import { autoAcceptTarget, hintFor, renderHint } from './onboarding.js';
// jobs-economy: street jobs, garage upgrades and the debt goal (js/jobs.js, js/garage.js, js/jobs-ui.js)
import { createJobsGame, money } from './jobs-ui.js';
import { JobMarker } from './job-marker.js';
import { districtAt, nearestDistrict } from './districts.js';
import { createMapLayers } from './map-layers.js';
import { AREAS, onRoad, outsideCity } from './city-layout.js';
import { drawStreets } from './city-map.js';
// region saves
import { createSaveSlots, hasProgress, parseSave } from './save-slots.js';
import { createSaveStore } from './save-store.js';
import { captureWorld, makeRoom, matchCar, resumePlan } from './save-world.js';
import { createSaveUI } from './save-ui.js';
import { edgePenalty } from './city-layout.js';
import { starsForHeat } from './wanted-system.js';
// endregion saves



// region graphics
// endregion graphics



// region police
import { createIncident } from './police-incident.js';
import { createPoliceUI } from './police-ui.js';
import { createOfficers, MAX_OFFICERS } from './police-officers.js';
import { createOfficerViews } from './officer-views.js';
import { spotFine } from './police-rules.js';
import { drawPolice, POLICE_RED } from './police-ui.js';
import { isLowEnd } from './settings.js';
import { skyAt, createSkyState } from './sky.js';
import { randomFor } from './run-options.js';
// endregion police



// region phone
import { contactsPhone } from './phone/contacts-page.js';
import { createPhonePrefs, settingsPhone } from './phone/settings-page.js';
import { createComms } from './phone/comms.js';
import { messagesPage } from './phone/messages-page.js';
import { feedPage } from './phone/feed-page.js';
import { FEED_NAME } from './phone/people.js';
import { DEBT_GOAL } from './garage.js';
import { weatherAt } from './sky.js';
import { HEISTS } from './heists.js';
// endregion phone



// region map
import { MAP_BOUNDS, clampToRoad } from './city-layout.js';
import { drawDoor, drawNames, drawPark, drawPerson, drawPin, drawSea } from './city-map.js';
import { createMapView, spread } from './map-view.js';
import { createMapScreen } from './map-screen.js';
import { BLOCK } from './gps.js';
// endregion map



// region touch
import { createChaseCamera, fovFor } from './chase-camera.js';
import { createDriveAssist } from './drive-assist.js';
import { createTouchOptions, mountPedals, stickRoute, touchWords } from './touch-options.js';
// endregion touch



// region world
import { setPhase } from './city-layout.js';
import { createCrowdFocus } from './crowd-focus.js';
import { createRingEdge } from './ring-edge.js';
import { createHarbor } from './harbor.js';
import { createPark } from './park.js';
import { createClubSign } from './neon-signs.js';
import { createLapTrial, lapText, lapTime, RING_GATES } from './lap-trial.js';
import { createRingRun } from './ring-run.js';
import { DISTRICTS, OUTER_DISTRICTS } from './districts.js';
import { LANDMARKS } from './city-layout.js';
import { drawDistricts, drawLandmarks } from './city-map.js';
import { isHarborWall } from './harbor-plan.js';
import { STREET_SOLIDS } from './street-solids.js';
import { isParkWall } from './park-plan.js';
import { edgeColliders } from './ring-edge-plan.js';
import { runOptions } from './run-options.js';
import { ROOM_TASKS } from './job-props-plan.js';
import { CarSmoke, wearNote } from './car-wear.js';
import { createJobProps } from './job-props.js';
import { createPlaces, placeNear, PLACES, standOf } from './outer-places.js';
import { createOuterViews } from './outer-views.js';
import { characterBounds } from './agents.js';
// endregion world



// region story
import { createStoryState } from './story-state.js';
import { CALLS, CASE, PEOPLE, planScene } from './story-content.js';
import { playPrologue, wantsPrologue } from './prologue.js';
import { createLessons } from './lessons.js';
import { nextCall, createCallCard } from './story-calls.js';
import { journalPhone } from './journal-phone.js';
// endregion story



// region secrets
import { createCitySecrets, REWARD, SET_BONUS } from './city-secrets.js';
import { createSecretWriter } from './ai/secret-writer.js';
import { secretsPhone, noteFor, drawSecretMark } from './secrets-phone.js';
import { createSecretFx } from './secret-fx.js';
// endregion secrets



// region street
import { createStreetGame } from './street/street-game.js';
// endregion street



// region feel
import { helpShot } from './aim-assist.js';
import { createFeel } from './fx/feel.js';
import { createHaptics, canBuzz } from './fx/haptics.js';
// endregion feel



// region vehicles
import { nounOf } from './vehicle-classes.js';
import { crashDamage, dent, driveStep, roomFor, stepShoves } from './vehicle-contact.js';
// endregion vehicles
const BENCH = benchSeconds(location.search) != null;
const NOGL = /[?&]nogl\b/.test(location.search);
const DEBUG = /[?&]debug\b/.test(location.search);
// A crew room (js/net/crew.js) lasts as long as the page: joining and leaving load it again.
const CREW_AT = crewServer(), ROOM = CREW_AT ? readCode(new URLSearchParams(location.search).get('room')) : null;
const crewBank = createCrewBank(localStorageOrNull());
function localStorageOrNull() { try { return localStorage; } catch { return null; } }
let crewNet = null, crewViews = null, crewSteam = null, crewHudUI = null, crewPageUI = null, crewStart = null, realPolice = null;
const COARSE = matchMedia('(pointer: coarse)');
let pad = null, padUI = null;
// Whose words a prompt uses: the pad while it was the last device used, else touch or keyboard.
const say = () => (pad?.active ? 'pad' : COARSE.matches);
const words = (keyboard, touch, button) => (say() === 'pad' ? button : say() ? fingerWords(touch) : keyboard);
let gfx, perf, mapT = 0;
// HUD text is written only when it changes: every write is a DOM mutation and a style pass,
// and a repeated write to a live region can be announced again.
function setText(el, text) {
  if (typeof el === 'string') el = $(el);
  if (el && el.textContent !== text) el.textContent = text;
}
// ---- end perf lane ----

const loader = new GLTFLoader();
const $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const GROUND = 0.4; // sidewalk height in the city model

// Where the story happens in the real city (metres).
// DISTRICTS moved to js/districts.js (shared with the job generator).
// The story characters and where they stand (in front of their shop).
const NPCS = [
  { name: 'Mara Chen', model: 'NC7_BusinessOwner_23_001.glb', district: 'Neon Strip', x: -10, z: 35, color: 0xff2d7b, personality: 'ambitious nightclub owner, power broker, strategic and ruthless' },
  { name: 'Dex Holloway', model: 'NC7_BusinessOwner_21_001.glb', district: 'Eastside', x: 18, z: 21.6, color: 0xffe156, personality: 'smooth-talking fixer and information broker, cunning and opportunistic' },
  { name: 'Victor Sato', model: 'NC7_BusinessOwner_20_001.glb', district: 'Downtown Core', x: -4, z: 21.6, color: 0x00d4ff, personality: 'corporate executive, cold and calculating but principled, mentor figure' },
  { name: 'Luna Reyes', model: 'NC7_BusinessOwner_22_001.glb', district: 'Old Town', x: -35, z: 62, color: 0xb829dd, personality: 'street artist and community leader, creative and rebellious, warm spirit' },
  { name: 'Patch', model: 'NC7_BusinessOwner_19_001.glb', district: 'The Harbor', x: 75.4, z: -62.5, color: 0xff6b35, personality: 'gruff mechanic with a heart of gold, indebted to the wrong people, honest' },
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
// Desktop/Steam hooks are optional; in a browser this is an inert object.
const platform = createPlatform();
platform.init();
const DESKTOP = platform.kind === 'desktop';
registerPWA({ canReload: () => !started });
let scene, camera, renderer, controls, world, fleet = null, traffic, peds, heistMarkers, heistUI, director, session, playerVehicles;
let combat, vehicleSystem, policeCooldown = 0, pedestrianAccumulator = 0;
let policeCombat = null, policeAir = null, policeFx = null, gunPickups = null, injections = null, lastAirCount = 0;
let juice = null, playStart = 0, moved = false; // core-feel
let jobs, jobMarker; // jobs-economy
const nano = new GeminiNano({ onStatus: updateNanoStatus });
// wanted-police: the one heat value; combat and heists read it instead of keeping their own
const wanted = createWanted({ onChange: c => gameEvents.emit('wanted:change', c) });
let police, wantedGame;
const wantedUI = createWantedUI();
const heists = createHeistSystem({ onChange: onHeistChange, wanted });
let saveTimer = 0, noticeT = 0, platformTimer = 0;
let carRecycler = null;
// Nothing may be written over the stored game before boot() has read it.
let loaded = false;
const npcList = [];
let dialogueOpen = false, nearby = null, started = false;
let easterEggs = null, cheats = null;
const cheatBuffs = createCheatBuffs();
const cheatBuff = name => cheatBuffs.active(name);
const vitals = createVitals();
/** Nothing takes health now: a cheat or an injection. */
const untouchable = () => !!easterEggs?.godMode() || cheatBuff('ghost') || vitals.immune;
let galaxyEnding = false;
let galaxyScene = null;
const keys = { f: false, b: false, l: false, r: false, sprint: false };
const vel = new THREE.Vector3();
const moveDir = new THREE.Vector3(), moveRight = new THREE.Vector3(), moveDelta = new THREE.Vector3(), mapDir = new THREE.Vector3();
const WORLD_UP = new THREE.Vector3(0,1,0);
const player = { x: 0, z: 26 };
let vy = 0, bobT = 0, stepT = 0;

let lightCity, contextLost = false;
function setupScene() {
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, 0.1, 400);
  camera.position.set(PLAYER_SPAWN.x, GROUND + EYE, PLAYER_SPAWN.z);
  camera.rotation.order = 'YXZ';
  camera.rotation.y = START_YAW;
  gfx = createGraphics({ fixed: BENCH });
  renderer = new THREE.WebGLRenderer({ antialias: gfx.antialias, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.4;
  // The game view is keyboard-operated; make it a real focus target so the
  // session can hand focus back after the start/pause overlay closes.
  renderer.domElement.tabIndex = 0;
  renderer.domElement.setAttribute('aria-label', 'Neon City game view. W A S D moves, arrow keys look, E interacts, H opens contracts, F1 opens help.');
  lightCity = addSkyAndFog(scene, renderer);
  lightCity(state.minutes);
  gfx.attach(renderer, camera, scene); // preset: pixel ratio, size, far plane, fog
  perf = createPerf({ renderer, graphics: gfx, onBenchEnd: () => { $('start').hidden = false; },
    extra: () => ({ tiles: world.tileCount, cars: traffic.cars.length, peds: peds.list.length }) });
  document.body.prepend(renderer.domElement);
  // Phones drop the GPU context in the background. three rebuilds its own state on restore;
  // js/city-look.js remakes the environment maps and glow targets, and leaves a room's own map alone.
  const resumeWords = () => (started ? words('Press Resume to go on.', 'Tap Resume.', 'Press A to resume.') : 'You can start now.');
  let kept = false;
  gfx.guardContext({ // graphics
    canvas: renderer.domElement,
    onLost() {
      contextLost = true;
      session?.pause();
      $('graphics-reload').hidden = true;
      setText('start-hint', 'Graphics paused by the device. One moment.');
      kept = started && saveGame();
    },
    onRestored({ heavy, lighter }) {
      contextLost = false;
      $('graphics-reload').hidden = true;
      setText('start-hint', lighter ? 'Graphics are back, a little lighter so the game stays smooth. ' + resumeWords()
        : heavy ? 'Graphics are back. If this happens again, pick a lower quality below. ' + resumeWords()
          : 'Graphics are back. ' + resumeWords());
    },
    onGiveUp() {
      if ($('start').hidden) session?.pause(); // resumed too early: the message and the button are on the menu
      setText('start-hint', 'The device did not give the graphics back.' + (kept ? ' Your progress is saved.' : ''));
      $('graphics-reload').hidden = false;
    },
  });
  addEventListener('resize', onResize);
  addEventListener('orientationchange', () => setTimeout(onResize, 250)); // iOS reports the size late
  world = new World(scene);
  juice = createJuice({ events: gameEvents, camera, weapon: () => combat?.active }); // core-feel
  // Every vehicle is drawn by the fleet; what follows only moves empty holders.
  fleet = OLD_CARS ? null : new VehicleFleet(scene, { look: gfx.look, reduced: () => REDUCED.matches });
  traffic = new Traffic(scene, { ...gfx.trafficOptions(BENCH ? BENCH_SEED.traffic : null), fleet });
  peds = new Pedestrians(scene, gfx.pedOptions(BENCH ? BENCH_SEED.peds : null, camera));
  gfx.attachPeds(peds);
  // ?debug exposes the scene for automated screenshots and checks
  if (/[?&]debug\b/.test(location.search)) window.__nc = { THREE, renderer, scene, camera, fleet, traffic, peds, state, npcs: npcList, freeze: false, gfx, look: gfx.look };
}

// ---- story characters ----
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
    const gltf = await loader.loadAsync(versioned('assets/models/Characters/' + n.model));
    const obj = gltf.scene;
    obj.position.set(n.x, GROUND, n.z);
    obj.rotation.y = Math.PI; // face the street
    prepareCharacter(obj);
    obj.add(contactShadow());
    scene.add(obj);
    const r = ring(n.color, n.x, n.z);
    scene.add(r);
    const mixer = new THREE.AnimationMixer(obj);
    const idle = gltf.animations.find(a => a.name === 'Idle') || gltf.animations[0];
    if (idle) { mixer.clipAction(idle).play(); mixer.setTime(Math.abs(n.x * 0.37) % idle.duration); }
    const walkClip=gltf.animations.find(a=>/walk/i.test(a.name));
    const walk=walkClip ? mixer.clipAction(walkClip).play().setEffectiveWeight(0) : null;
    const runClip=gltf.animations.find(a=>/^run$/i.test(a.name));
    const run=runClip ? mixer.clipAction(runClip).play().setEffectiveWeight(0) : null;
    npcList.push({ def: n, obj, mixer, ring: r, walk, run, idle:idle ? mixer.clipAction(idle) : null });
  }));
}

// ---- movement ----
// Start on the street just south of the central junction. The old spawn
// at (0, 30) was inside solid building colliders and could trap the player.
const PLAYER_SPAWN = { x: 0, z: 26 };
const START_YAW = Math.atan2(0.6, -0.8); // toward the first stretch of the gold route, to Mara
// Axis-aligned building footprints, generated from the tile geometry by
// tools/gen_colliders.py (colliders.json v2: {version, generator, sourceTiles,
// cells:[{x,z,hx,hz,top}]}; v1 files were a bare {cells}). The manifest only carries a bounding-sphere radius,
// which for a 28 m block reports ~19.7 m: as a collision circle that swallowed
// the street and left 11 of 17 contract objectives physically unreachable.
// Real footprints leave 78% of the map walkable instead of 36%.
const PLAYER_RADIUS = 0.45;
let colliders = []; // { x, z, hx, hz, top }
let colliderGrid = null; // 16 m buckets of colliders (js/collider-grid.js)
let bodyGrid = null; // the same with planters, benches and containers: they stop a body, not a look or a shot
async function buildColliders(more = []) {
  colliders = [];
  try {
    const res = await fetch('assets/city/colliders.json');
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    const cells = Array.isArray(data) ? data : data.cells || [];
    colliders = cells.filter(c => c.top >= 2.5 && c.hx >= 0.4 && c.hz >= 0.4 && !isHarborWall(c) && !isParkWall(c)).concat(more);
  } catch (err) {
    console.warn('collision data failed to load; buildings will not block movement', err);
    colliders = [];
  }
  if (window.__nc) window.__nc.colliders = colliders;
  colliderGrid = createColliderGrid(colliders);
  bodyGrid = createColliderGrid(colliders.concat(STREET_SOLIDS));
  return colliders;
}
// Push the player out along the shallowest axis of every footprint it overlaps,
// so sliding along a wall keeps the other axis of movement.
function collide(px, pz) {
  for (let pass = 0; pass < 2; pass++) {
    let moved = false;
    for (const c of bodyGrid ? bodyGrid.near(px, pz) : colliders) {
      const dx = px - c.x, dz = pz - c.z;
      const ox = c.hx + PLAYER_RADIUS - Math.abs(dx);
      const oz = c.hz + PLAYER_RADIUS - Math.abs(dz);
      if (ox <= 0 || oz <= 0) continue;
      if (ox < oz) px = c.x + Math.sign(dx || 1) * (c.hx + PLAYER_RADIUS);
      else pz = c.z + Math.sign(dz || 1) * (c.hz + PLAYER_RADIUS);
      moved = true;
    }
    if (!moved) break;
  }
  return [px, pz];
}
// The same push for the few props standing in the street (js/job-props.js, js/outer-views.js).
function besideProps([x, z]) {
  for (const c of standing()) {
    const ox = c.hx + PLAYER_RADIUS - Math.abs(x - c.x), oz = c.hz + PLAYER_RADIUS - Math.abs(z - c.z);
    if (ox <= 0 || oz <= 0) continue;
    if (ox < oz) x = c.x + Math.sign(x - c.x || 1) * (c.hx + PLAYER_RADIUS);
    else z = c.z + Math.sign(z - c.z || 1) * (c.hz + PLAYER_RADIUS);
  }
  return [x, z];
}
const EYE = 1.7;
function updatePlayer(dt) {
  if (!started || dialogueOpen || window.__nc?.freeze || vehicleSystem?.driving || crewNet?.down || crewNet?.riding) return;
  if (tumble) return stepTumble(dt);
  const speed = keys.sprint ? 8.5 * (progression.has('conditioning') ? 1.1 : 1) : 4.2;
  // A stick gives its angle; keys give eight directions. Speed is the same for both.
  const stick = session?.blocked ? null : session?.axes.move;
  const analogue = !!stick && (stick.x !== 0 || stick.y !== 0);
  const f = analogue ? -stick.y : (keys.f ? 1 : 0) - (keys.b ? 1 : 0);
  const s = analogue ? stick.x : (keys.r ? 1 : 0) - (keys.l ? 1 : 0);
  // A light push walks slowly; near the rim it is the full walking pace.
  const pace = analogue && !keys.sprint ? speed * (0.45 + 0.55 * Math.min(1, Math.hypot(stick.x, stick.y) / 0.8)) : speed;
  const dir = moveDir;
  camera.getWorldDirection(dir);
  dir.y = 0;
  dir.normalize();
  const right = moveRight.crossVectors(dir, WORLD_UP);
  const move = moveDelta.set(0,0,0).addScaledVector(dir, f).addScaledVector(right, s);
  if (move.lengthSq() > 0) move.normalize().multiplyScalar(pace);
  if (venues.current) return venues.move(move.x*dt,move.z*dt);
  vel.x = move.x; vel.z = move.z;
  const p = camera.position;
  let nx = p.x + vel.x * dt, nz = p.z + vel.z * dt;
  [nx, nz] = besideProps(collide(nx, nz));
  p.x = nx; p.z = nz;
  // gravity and jump
  vy -= 22 * dt * (easterEggs?.lowGravity() || cheatBuff('moonjump') ? 0.35 : 1);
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
const apartmentDoors = doors.filter(door => isApartment(door.file));
let phoneUI, propertyGps, propertyTarget = null, propertyDirections = '';
const shopDoors = doors.filter(door => isShop(door.file));
const routeDoors = [...apartmentDoors, ...shopDoors, ...doors.filter(door => !isApartment(door.file) && !isShop(door.file))];
const markerFor = file => MARKERS[file];
let mapCtx = null, guide;
// GPS (js/gps.js): routes, minimap footprint layer and ground chevrons, built after the colliders.
let gps = null, mapLayer = null, chevrons = null;
const heistContext = () => ({ inVehicle: !!vehicleSystem?.driving, speed: vehicleSystem?.driving?.vehicle.speed || 0 });
const outdoors = () => !venues?.current && !venues?.loading;
function streetTask() {
  return outdoors() && !crewNet?.gathering && !heists.stage()?.room && heists.canInteract(player.x, player.z, heistContext());
}
// A door is not an escape: hiding starts only once no officer is watching.
const policeAtDoor = () => wanted.stars >= 2 || (wanted.stars > 0 && !!police?.seen);
// Why the ring under the player cannot be used yet ('need-car' | 'wanted' | 'moving'), or null.
const ringBlock = () => (outdoors() ? heists.block(player.x, player.z, heistContext()) : null);
function ringPrompt(block) {
  const stage = heists.stage();
  return objectivePrompt({ stage, block, touch: say(), driving: !!vehicleSystem?.driving,
    wantedState: wanted.state, clearIn: CLEAR_AFTER - wanted.unseenFor,
    fixer: stage?.kind === 'handover' ? heists.active()?.fixer : undefined });
}
function updateRoute() {
  const driving = !!vehicleSystem?.driving;
  guide = guidance(heists, player, driving, playerVehicles.list.filter(c=>!restriction(c)),
    venues.current, doors, say());
  // Reroutes on a new goal, off the line (3 m on foot, 7 m in a car), or every 0.5 s; the chime
  // plays at most once every few seconds (js/gps.js). Clears itself inside venues.
  if (gps?.update(player, guide, driving, performance.now() / 1000) === 'reroute') sfx.reroute();
}
function updatePropertyRoute() {
  const label = $('phone-navigation');
  if (label.hidden === !!propertyTarget) label.hidden = !propertyTarget;
  if (!propertyTarget) { propertyGps?.clear(); propertyDirections = ''; return; }
  const indoor = Boolean(venues?.current);
  const arrived = Math.hypot(propertyTarget.x - player.x, propertyTarget.z - player.z) < 2.4;
  const driving = Boolean(vehicleSystem?.driving);
  propertyGps.update(player, indoor || arrived ? null : {target: propertyTarget}, driving, performance.now() / 1000);
  const turn = propertyGps.nextTurn(player);
  const next = indoor ? 'Step outside to follow the route'
    : arrived && propertyTarget.waypoint ? 'You are here'
    : arrived ? driving ? 'Arrived · Park and walk to the door' : words('Arrived · E to enter', 'Arrived · E to enter', 'Arrived · A to enter')
    : turn ? `${Math.ceil(propertyGps.remaining(player))} m · ${bearing(camera, turn)}`
    : 'Return to a street or sidewalk';
  propertyDirections = propertyTarget.name + ' · ' + next;
  if (label.textContent !== propertyDirections) label.textContent = propertyDirections;
}

// Both maps draw through these layers (js/map-layers.js); each draw returns how many marks it made.
const mapLayers = createMapLayers();
const mapTransform = (scale, ox, oy) => Object.assign((x, z) => [ox + x * scale, oy + z * scale], { scale });
function dot(g, x, y, r) { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); }
// On the city map the route runs under the doors; on the minimap it is drawn over them, below.
function propertyRoute(g, T) {
  if (!propertyTarget) return 0;
  const line = propertyGps.ahead(player); // empty indoors and on arrival
  drawRoute(g, T, line, '#8cddff');
  return line.length > 1 ? 1 : 0;
}
const routeLegend = { label: 'Your route', color: '#8cddff' };
mapLayers.add({ id: 'route', order: 40, where: 'city', draw: propertyRoute, legend: routeLegend });
// Officers, police cars and the place they are searching (js/police-ui.js).
mapLayers.add({ id: 'police', order: 80, legend: { label: 'Police', color: POLICE_RED }, draw: (g, T, { full }) =>
  drawPolice(g, T, police, peds, { player, stars: wanted.stars, full }) });
mapLayers.add({ id: 'crew', order: 88, legend: { label: 'Crew', color: COLORS[0] }, draw(g, T, { full }) {
  let marks = 0;
  for (const p of crewNet?.peers ?? []) {
    const s = crewNet.where(p.id);
    if (!s) continue;
    const [x, y] = T(s.x, s.z);
    g.fillStyle = COLORS[p.id - 1]; g.strokeStyle = '#0b1120'; g.lineWidth = 2;
    g.beginPath(); g.arc(x, y, full ? 8 : 6, 0, Math.PI * 2); g.fill(); g.stroke(); marks++;
  }
  return marks;
} });
mapLayers.add({ id: 'fixers', order: 50, where: 'mini', draw(g, T) {
  for (const n of NPCS) {
    g.fillStyle = '#' + n.color.toString(16).padStart(6, '0');
    dot(g, ...T(n.x, n.z), 4);
  }
  return NPCS.length;
} });
mapLayers.add({ id: 'doors', order: 50, legend: { label: 'Homes, shops and services', color: '#eac18c' }, draw(g, T, { where, w, h, marks: placed }) {
  if (where === 'city') {
    const seen = placed.filter(m => m.kind === 'door');
    for (const m of seen) drawDoor(g, m.px, m.py, m.r * 2, markerFor(m.door.file), m.door === propertyTarget);
    return seen.length;
  }
  g.textAlign = 'center';
  let marks = 0;
  g.font = 'bold 10px system-ui';
  g.lineWidth = 1;
  g.strokeStyle = '#ffbc64';
  for (const {file, x, z} of routeDoors) {
    const [mx, my] = T(x, z);
    if (mx <= 8 || mx >= w - 8 || my <= 8 || my >= h - 8) continue;
    g.fillStyle = '#251639';
    g.fillRect(mx - 7, my - 7, 14, 14);
    g.strokeRect(mx - 7, my - 7, 14, 14);
    g.fillStyle = '#ffdcaa';
    g.fillText(markerFor(file), mx, my + 3.5);
    marks++;
  }
  return marks;
} });
// Where the contract or job wants you in the city. Indoors the guide points at a spot in the room.
const cityGoal = () => ((heists.active() || jobs?.active) && !guide?.inside ? guide?.target : null);
mapLayers.add({ id: 'objective', order: 50, where: 'mini', draw(g, T, { w, h }) {
  const goal = cityGoal();
  if (!goal) return 0; // jobs-economy: jobs draw their route too
  drawRoute(g, T, gps?.ahead(player) || []);
  const [x, y] = T(goal.x, goal.z);
  if (x > 0 && x < w && y > 0 && y < h) {
    g.fillStyle = '#ffe156'; dot(g, x, y, 4);
    g.strokeStyle = '#ff2d7b'; g.lineWidth = 1.5; g.stroke();
  }
  return 1;
} });
mapLayers.add({ id: 'route-mini', order: 50, where: 'mini', draw: propertyRoute, legend: routeLegend });
mapLayers.add({ id: 'player', order: 90, legend: { label: 'You', color: '#fff' }, draw(g, T, { where }) {
  const [x, y] = T(player.x, player.z);
  g.fillStyle = '#fff';
  // The arrow points where the camera looks, on both maps.
  camera.getWorldDirection(mapDir);
  g.translate(x, y); g.rotate(Math.PI - Math.atan2(mapDir.x, mapDir.z));
  if (where === 'city') { g.scale(1.3, 1.3); g.strokeStyle = '#0b1120'; g.lineWidth = 1.5; }
  g.beginPath(); g.moveTo(0, -8); g.lineTo(5, 6); g.lineTo(-5, 6); g.closePath(); g.fill();
  if (where === 'city') g.stroke();
  return 1;
} });

// The Map page of the phone and the full-screen map (js/map-screen.js, made in boot).
let mapScreen = null;
const drawPhoneMap = () => mapScreen?.render();

function drawMinimap() {
  const c = $('minimap');
  if (!mapCtx) mapCtx = c.getContext('2d');
  const W = c.width, H = c.height, s = W / 240; // 240 m across
  const g = mapCtx;
  g.clearRect(0, 0, W, H);
  g.fillStyle = 'rgba(10,10,18,0.9)'; g.fillRect(0, 0, W, H);
  mapLayers.draw(g, mapTransform(s, W / 2 - player.x * s, H / 2 - player.z * s), { where: 'mini', full: false, w: W, h: H });
}

// ---- sound, made in the browser (no audio files) ----
const sfx = (() => {
  let ctx = null;
  const ac = () => (ctx ||= new (window.AudioContext || window.webkitAudioContext)());
  function blip(freq, dur, type, gain) {
    try {
      const c = ac();
      // iOS says 'interrupted' after a call or an app switch, so ask for anything but running.
      if (c.state !== 'running') { c.resume?.()?.catch?.(() => {}); if (document.hidden) return; }
      const o = c.createOscillator(), g = c.createGain();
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
    reroute: () => { blip(520, 0.06, 'sine', 0.05); setTimeout(() => blip(780, 0.08, 'sine', 0.05), 70); },
    unlock: () => ac(),
  };
})();

// ---- AI media hook-in (lane E1): ElevenLabs voices, radio, dispatch, fal.ai cinematics ----
// js/ai-media.js observes the dialogue/narrative DOM and polls this state; game.js only emits
// the events listed in js/game-events.js. See docs/AI_PIPELINE.md.
const gameEvents = createGameEvents();
const media = attachAiMedia({ events: gameEvents, sfx, getState: () => ({
  started, paused: !!session?.blocked, driving: !!vehicleSystem?.driving,
  speed: vehicleSystem?.driving?.vehicle?.speed || 0, heat: combat?.heat || 0,
  district: districtAt(player.x, player.z)?.name || null,
}) });
const tvAudio = createTvAudio(() => media?.audio?.output('ambience'));
document.addEventListener('visibilitychange', () => {
  if (document.hidden) tvAudio.update([]);
});
// ---- end AI media hook-in ----

// ---- HUD ----
// Touch has no key list on screen, so the buttons themselves say what the weapon is doing.
function updateTouchHud() {
  document.body.classList.toggle('driving', !!vehicleSystem?.driving);
  document.body.classList.toggle('hunted', wanted.stars > 0); // a chase clears the extra buttons
  if (!combat) return;
  document.body.classList.toggle('armed', !!combat.equipped);
  if (!COARSE.matches) return;
  const more = commerce.carried.length > 1; // swiping on it changes the weapon
  setText('toggleWeapon', more ? (combat.equipped ? '‹ Holster ›' : '‹ Equip ›') : combat.equipped ? 'Holster' : 'Equip');
  document.body.classList.toggle('melee', combat.melee); // nothing to reload
  setText('fireWeapon', combat.melee ? 'Swing' : combat.ammo ? 'Fire ' + combat.ammo : 'Empty');
  setText('reload', combat.remaining ? 'Reloading' : 'Reload');
  document.body.classList.toggle('can-reload', !combat.melee && combat.ammo < combat.mag);
}
// Two bars, the HUD's and the one indoors, both straight from state.health.
let healthShown = null;
function showHealth() {
  const hp = Math.round(state.health), shots = commerce.bag.shot;
  document.body.classList.toggle('immune', vitals.immune);
  document.body.classList.toggle('mending', vitals.mending);
  document.body.classList.toggle('has-shot', shots > 0 && !vitals.immune);
  setText('health-note', vitals.immune ? vitals.left + ' s' : shots && !COARSE.matches ? (say() === 'pad' ? 'LT' : 'J') + ' ×' + shots : '');
  setText('inject', 'Inject ×' + shots);
  if (hp === healthShown) return;
  const lost = healthShown !== null && hp < healthShown;
  healthShown = hp;
  setText('health', String(hp));
  for (const bar of document.querySelectorAll('.health-bar')) {
    bar.style.setProperty('--hp', hp / 100);
    bar.dataset.level = hp <= 25 ? 'low' : hp <= 55 ? 'mid' : 'good';
    bar.setAttribute('aria-valuenow', hp);
    if (lost && !REDUCED.matches) { bar.classList.remove('hurt'); void bar.offsetWidth; bar.classList.add('hurt'); }
  }
}
function updateHUD() {
  setText('money', '$' + (juice ? juice.money(state.money) : state.money)); // core-feel: count-up
  showHealth();
  setText('weapon', combat?.equipped ? combat.weapons[combat.active].label+(combat.melee?'':' · '+(combat.remaining?'Reloading…':combat.ammo+'/'+combat.mag+(say()==='pad'?' · X reload':say()?'':' · R reload'))) : (say()==='pad'?'Y · Equip':'Q · Equip'));
  updateTouchHud();
  wantedUI.setStars(wanted.stars, wanted.state); // wanted-police
  const h = Math.floor(state.minutes / 60) % 24, m = Math.floor(state.minutes % 60);
  setText('time', 'Day ' + state.day + ' - ' + String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0'));
  const vehicle = vehicleSystem?.driving?.vehicle;
  const speed = vehicle ? Math.round(Math.abs(vehicle.speed) * 3.6) + ' km/h · limit ' + Math.round(limitAt(vehicle.x, vehicle.z) * 3.6) : '';
  setText('vehicle-speed', speed);
  const jumpBrake = $('jump-brake');
  if (jumpBrake) {
    const driving = Boolean(vehicleSystem?.driving);
    const label = !driving ? 'Jump' : touchOptions?.value.drive === 'pedals' ? 'Slide' : 'Brake'; // feel: pedals have their own Brake
    if (jumpBrake.textContent !== label) jumpBrake.textContent = label;
    if (jumpBrake.getAttribute('aria-label') !== label) jumpBrake.setAttribute('aria-label', label);
  }
  const here = districtAt(camera.position.x, camera.position.z);
  const { x, z } = camera.position;
  const outer = here ? null : AREAS.find(a => x >= a.x0 && x <= a.x1 && z >= a.z0 && z <= a.z1);
  setText('location', (here ?? outer ?? nearestDistrict(camera.position.x, camera.position.z)).name); // streets lie between the districts
  jobs?.updateHud(); // jobs-economy: debt goal and job HUD
}
function advanceTime(min) {
  state.minutes += min;
  if (state.minutes >= 24 * 60) { state.minutes -= 24 * 60; state.day++; }
  lightCity?.(state.minutes, state.day);
}

// ---- heist system and persistence ----
let pixelArena, arcadeFov, photo;
const SAVE_KEY = 'neon-city-save-v1';
let saveLocked = false; // the stored game is from a newer version: never write over it
const SAVED = DESKTOP ? 'Progress saved on this computer.' : 'Progress saved in this browser.';
const UNSAVED = DESKTOP ? 'The save could not be written. Check free disk space.' : 'Browser storage is unavailable. Progress cannot be saved here.';
const NEWER = 'This save is from a newer version. Update the game to keep your progress.';
const venueState = readVenueState();
const homes = readApartments();
const commerce = readCommerce();
const tickets = createTickets();
let citations = [], roadViolation = null;
const progression = createProgression();
const casino = createCasino({state, onResult: result => easterEggs?.casinoResult(result), save: () => {
  const saved = saveGame();
  if (saved) updateHUD();
  return saved;
}});
// region saves
let storage = null;
try { storage = localStorage; } catch (e) { /* storage is optional */ }
const saveStore = createSaveStore({ platform, storage });
const slots = createSaveSlots({ store: saveStore });
let saveUI = null, resume = null, freshText = '', lastCarId = null;
let dirty = false;     // played since the last save: a tab left behind must not write over a newer game
let milestone = false; // a contract was finished: an older autosave is due soon
let leaving = false;   // reloading into another game: the unload save must not write the old one back
gameEvents.on('vehicle:enter', ({ vehicle }) => { lastCarId = vehicle.id; });

// The game without the city around it.
function basePayload() {
  return {
    version: 1, venueState, homes, commerce, citations, progression: progression.data, pixelBest: pixelArena?.best, casino: casino.round,
    savedAt: new Date().toISOString(),
    state: { money: state.money, health: state.health, day: state.day, minutes: state.minutes, rep: { ...state.rep } },
    heists: heists.serialize(),
    jobs: jobs?.serialize(), // jobs-economy: upgrades and debt
    memory: director ? director.memory.slice(0, 8) : [],
  };
}
function savePayload() {
  const payload = basePayload();
  // Until the loaded game is put back into the city, its place, heat and job are the stored ones.
  if (resume) return { ...payload, ...resume.raw };
  return {
    ...payload,
    world: captureWorld({
      camera, driving: vehicleSystem?.driving, outside: venues?.saved ?? null,
      place: venues?.current?.door.name ?? null, cars: playerVehicles?.list || [], lastCarId,
    }),
    wanted: { heat: Math.round(wanted.heat * 10) / 10 },
    ...(jobs?.active && { droppedJob: jobs.runner.job?.title }),
  };
}

function autosaveTick(dt, paused) {
  if (!paused) slots.addPlaytime(dt);
  if (!paused || dialogueOpen) dirty = true; // what is said in a conversation counts too
  saveTimer += dt;
  if (saveTimer <= 8 || !dirty) return;
  saveTimer = 0;
  if (saveGame() && !wanted.stars && slots.rotate({ milestone })) { milestone = false; saveUI?.mark('saved'); }
}

// Title screen and boot only: there is no way to reset a city that is in play.
function applySave(text) {
  loadGame(freshText); // nothing from the previous game leaks into the next
  const ok = !!text && loadGame(text);
  if (ok) slots.adopt(text); else slots.startRun();
  resume = ok ? resumePlan(JSON.parse(text), { spawn: PLAYER_SPAWN }) : null;
  placeForResume();
  story.updateRep(); updateHUD(); onHeistChange();
  return ok;
}
function placeForResume() {
  if (BENCH) return; // the benchmark starts from the same place every time
  const known = resume?.known.place && edgePenalty(resume.x, resume.z) === 0;
  const at = known ? resume : { ...PLAYER_SPAWN, yaw: START_YAW };
  const [x, z] = collide(at.x, at.z);
  camera.position.set(x, GROUND + EYE, z);
  camera.rotation.set(0, at.yaw, 0, 'YXZ');
  player.x = x; player.z = z; vy = 0;
  world.update(x, z);
}
// The parked cars go back where they were, and a player who saved at the wheel wakes there.
function resumeSeat(plan) {
  if (BENCH) return;
  // The save may be older than these: they do not count while its cars are put back, and make room afterwards.
  const newer = playerVehicles.list.filter(c => /^car-\d+$/.test(c.id) && Number(c.id.slice(4)) >= FIRST_NEW && !plan.cars.some(s => s.id === c.id));
  const others = playerVehicles.list.filter(c => !newer.includes(c));
  // Positions are stored to 10 cm, which can leave a car that touched a wall just inside it.
  const park = (car, saved) => {
    const old = { x: car.x, z: car.z, heading: car.heading };
    for (const [dx, dz] of [[0, 0], [.1, 0], [-.1, 0], [0, .1], [0, -.1], [.2, 0], [-.2, 0], [0, .2], [0, -.2]]) {
      Object.assign(car, { x: saved.x + dx, z: saved.z + dz, heading: saved.h, speed: 0 });
      if (!blockedPose(car, colliders, others, [])) return true;
    }
    Object.assign(car, old);
    return false;
  };
  lastCarId = plan.cars.find(c => !c.id.startsWith('owned-'))?.id ?? null;
  for (const saved of plan.cars) {
    const car = saved.id !== plan.seat?.id && matchCar(playerVehicles.list, saved);
    if (car && park(car, saved)) car.occupied = false; // only cars you used are saved: taking one back is no theft
  }
  const saved = plan.seat && plan.cars.find(c => c.id === plan.seat.id);
  const car = saved && edgePenalty(saved.x, saved.z) === 0 && matchCar(playerVehicles.list, plan.seat, { seat: true });
  const seated = car && park(car, saved);
  for (const c of newer) if (c !== car) makeRoom(c, v => onTrafficLane(v.x, v.z, v) || blockedPose(v, colliders, playerVehicles.list, []));
  if (seated) {
    car.occupied = false; // so that taking the seat is not reported as a theft
    camera.position.x = car.x; camera.position.z = car.z;
    enterVehicle(car);
    if (vehicleSystem.driving) vehicleSystem.driving.stolen = plan.stolen;
    else placeForResume();
  }
  playerVehicles.sync();
}
// endregion saves



// region graphics
// endregion graphics



// region police
const policeRandom = randomFor('police'); // ?seed= makes warnings, calls and witnesses repeatable
const incident = createIncident({ random: policeRandom });
const policeSky = createSkyState();
let policeNight = 0, policeNightAt = 0;
let crew = null; // the people of the cruisers: officer-views.js
// An alarm is running: a contract getaway or handover, or a job that needs the heat off.
const policeStrict = () => ['getaway', 'handover'].includes(heists.stage()?.kind) || !!(jobs?.active && jobs.runner.stage?.needCalm);
// endregion police



// region phone
// Wallpaper and banners, part 'phone' of the save: they belong to the run, not the device.
const phonePrefs = createPhonePrefs(() => saveGame());
// Messages: the words come from js/phone, the facts from the game. Nothing comes back but words.
const phoneRandom = randomFor('phone');
let phonePlaces = () => null; // set once the doors exist
const comms = createComms({
  prefs: phonePrefs, facts: commsFacts, watch: commsWatch, getNano: () => nano, random: phoneRandom, feedRandom: randomFor('feed'),
  events: { emit: (name, detail) => gameEvents.emit(name, detail) },
  notify(message, person) {
    if (phoneMessages?.thread === person.id && !$('phone').hidden) { phoneMessages.update(); return; }
    phoneUI?.notify({ app: 'messages', title: person.name, text: message.x, face: person.id, detail: person.id });
  },
});
let phoneMessages = null;
// While the phone is open: what arrived since the last look. The pages give it its work.
let phoneStep = () => {};
slots.register('phone', comms);
const ownedHomes = () => apartmentDoors.filter(door => apartmentOwned(door.file, homes)).length;
const doneContracts = () => HEISTS.filter(h => heists.get(h.id).status === 'complete').map(h => h.id);
const nextContract = () => HEISTS.find(h => heists.get(h.id).status === 'available') ?? null;
function commsWatch() {
  return {
    day: state.day, debt: jobs?.economy.debt ?? DEBT_GOAL, homes: ownedHomes(),
    bought: Object.values(commerce.bag).reduce((sum, n) => sum + n, 0),
    stars: wanted.stars, free: !venues?.current && !dialogueOpen,
    active: heists.active(), available: nextContract(), done: doneContracts().length,
    knowsLuna: comms.messages.thread('luna').length > 0,
    // For Kerbglow: where you are, how long you have played, and the police sheet.
    district: districtAt(player.x, player.z)?.name ?? '', minutes: state.minutes, playtime: slots.playtime,
    wanted, strict: policeStrict(), toast: line => story.showNarrative(line),
  };
}
// What a person may be told, asked only when a text or an answer is needed.
function commsFacts(id) {
  const active = heists.active(), next = nextContract(), spot = id && phonePlaces(id);
  const done = doneContracts(), memory = {};
  for (const h of HEISTS) memory[h.fixer] = story?.conversation.memory(h.fixer).memory;
  const metres = spot ? Math.round(Math.hypot(spot.x - player.x, spot.z - player.z)) : 0;
  return {
    day: state.day, minutes: state.minutes, district: districtAt(player.x, player.z)?.name ?? '',
    place: spot?.label ?? '', metres, debt: jobs?.economy.debt ?? 0, stars: wanted.stars,
    active: active ? { id: active.id, title: active.title, fixer: active.fixer, text: heists.stage()?.text ?? '' } : null,
    next: next && !active ? { id: next.id, title: next.title, fixer: next.fixer } : null,
    done, memory, choice: memory['Mara Chen'] === 'clean-job' ? 'They told Mara nobody gets hurt.' : '',
  };
}
const PHONE_FACES = { 'Mara Chen': 'mara', 'Dex Holloway': 'dex', 'Victor Sato': 'victor', 'Luna Reyes': 'luna', Patch: 'patch' };
const PHONE_JOBS = { 'Mara Chen': 'Club owner', 'Dex Holloway': 'Information broker', 'Victor Sato': 'Executive', 'Luna Reyes': 'Street artist', Patch: 'Mechanic', Rook: 'Garage and debts' };
// The picture on the home screen is the minimap's view, larger and always centred on the player:
// the whole city at that size is a pile of door letters.
function drawHomeMap(canvas) {
  const width = canvas.clientWidth || canvas.width, height = canvas.clientHeight || canvas.height;
  const sharp = Math.min(2, devicePixelRatio || 1);
  Object.assign(canvas, { width: Math.round(width * sharp), height: Math.round(height * sharp) });
  const ctx = canvas.getContext('2d'), scale = Math.max(width, height) / 190;
  ctx.scale(sharp, sharp);
  ctx.fillStyle = '#10192a';
  ctx.fillRect(0, 0, width, height);
  mapLayers.draw(ctx, mapTransform(scale, width / 2 - player.x * scale, height / 2 - player.z * scale), { where: 'mini', full: false, w: width, h: height });
}
// endregion phone



// region map
// A route to any spot, not only a door. It clears itself on arrival.
function setWaypoint(spot) {
  propertyTarget = spot ? { name: spot.name, x: spot.x, z: spot.z, waypoint: true } : null;
  updatePropertyRoute();
}
// What stands on the city map, in the order it may claim room: [{ kind, name, x, z, px, py, r, door }].
// Marks that would pile up are pushed apart, and a tap picks them where they are drawn.
function mapMarks(T, w, h) {
  const size = clamp(T.scale * 10, 15, 22);
  const goal = cityGoal();
  const list = [
    ...(propertyTarget?.waypoint ? [{ kind: 'waypoint', name: propertyTarget.name, x: propertyTarget.x, z: propertyTarget.z, r: 9 }] : []),
    ...(goal ? [{ kind: 'goal', name: 'Your job', x: goal.x, z: goal.z, r: 9 }] : []),
    ...LANDMARKS.filter(l => !(propertyTarget?.waypoint && propertyTarget.x === l.x && propertyTarget.z === l.z))
      .map(l => ({ kind: 'sight', name: l.name, x: l.x, z: l.z, r: 9 })),  // drawn by the landmarks layer, picked like a place
    ...routeDoors.map(door => ({ kind: 'door', name: door.name, x: door.x, z: door.z, r: size / 2, door })),
    ...PLACES.map(p => ({ kind: 'place', name: p.name, ...standOf(p), r: size / 2, letter: p.letter })),
    ...NPCS.map(n => ({ kind: 'person', name: n.name, x: n.x, z: n.z, r: 7.5, color: '#' + n.color.toString(16).padStart(6, '0') })),
  ];
  const placed = spread(list.map(m => { const [px, py] = T(m.x, m.z); return { ...m, px, py }; }));
  return placed.filter(m => m.px >= -m.r && m.px <= w + m.r && m.py >= -m.r && m.py <= h + m.r);
}
function drawCityMap(ctx, T, { w, h, full }) {
  ctx.fillStyle = '#0f1728';
  ctx.fillRect(0, 0, w, h);
  const marks = mapMarks(T, w, h);
  mapLayers.draw(ctx, T, { where: 'city', full, w, h, marks });
  return marks;
}
const PLACE_COLOR = '#8ee6b0';
mapLayers.add({ id: 'sea', order: 10, legend: { label: 'Water', color: '#12456a' }, draw: (g, T) => drawSea(g, T, { color: '#12456a' }) });
// Buildings: the small map keeps its bitmap; the city map draws them again at any zoom, so they stay sharp.
mapLayers.add({ id: 'buildings', order: 15, draw(g, T, { where, w, h }) {
  if (where !== 'city') {
    if (!mapLayer) return 0;
    const [x, y] = T(mapLayer.x0, mapLayer.z0), ratio = T.scale / mapLayer.scale;
    g.drawImage(mapLayer.canvas, x, y, mapLayer.canvas.width * ratio, mapLayer.canvas.height * ratio);
    return 1;
  }
  g.beginPath();
  for (const c of colliders) {
    const [x, y] = T(c.x - c.hx, c.z - c.hz), width = 2 * c.hx * T.scale, height = 2 * c.hz * T.scale;
    if (x < w && y < h && x + width > 0 && y + height > 0) g.rect(x, y, width, height);
  }
  // edge first, fill second: only the outline of walls that touch stays visible
  g.strokeStyle = BLOCK.edge; g.lineWidth = 2; g.stroke();
  g.fillStyle = '#1b2a47'; g.fill();
  return 1;
} });
mapLayers.add({ id: 'park', order: 18, legend: { label: 'Park', color: '#1f5a3c' }, draw: (g, T) => drawPark(g, T) });
mapLayers.add({ id: 'streets', order: 20, draw: (g, T, { where }) => drawStreets(g, T,
  where === 'mini' ? { color: 'rgba(0,212,255,0.25)' } : { color: '#2f3f5e', width: Math.max(3, 12 * T.scale) }) });
mapLayers.add({ id: 'places', order: 50, where: 'city', legend: { label: 'Outer places', color: PLACE_COLOR }, draw(g, T, { marks }) {
  const seen = marks.filter(m => m.kind === 'place');
  for (const m of seen) drawDoor(g, m.px, m.py, m.r * 2, m.letter, false, PLACE_COLOR);
  return seen.length;
} });
mapLayers.add({ id: 'people', order: 50, where: 'city', legend: { label: 'People', color: '#ff2d7b' }, draw(g, T, { marks }) {
  const seen = marks.filter(m => m.kind === 'person');
  for (const m of seen) drawPerson(g, m.px, m.py, m.color);
  return seen.length;
} });
mapLayers.add({ id: 'goal', order: 55, where: 'city', legend: { label: 'Your job', color: '#ffe156' }, draw(g, T, { marks }) {
  const goal = marks.find(m => m.kind === 'goal');
  if (!goal && !cityGoal()) return 0;
  drawRoute(g, T, gps?.ahead(player) || []);
  if (!goal) return 0;
  g.strokeStyle = '#ffe156'; g.lineWidth = 3; g.fillStyle = '#0b1120';
  g.beginPath(); g.arc(goal.px, goal.py, 10, 0, Math.PI * 2); g.fill(); g.stroke(); // over the route's end
  g.fillStyle = '#ffe156'; dot(g, goal.px, goal.py, 4);
  return 1;
} });
// A door has its letter on the map; any other spot gets a pin, a ring on the small map.
mapLayers.add({ id: 'waypoint', order: 65, legend: { label: 'Waypoint', color: '#ff4f9a' }, draw(g, T, { where, marks }) {
  if (!propertyTarget?.waypoint) return 0;
  if (where === 'city') {
    const pin = marks.find(m => m.kind === 'waypoint');
    if (pin) drawPin(g, pin.px, pin.py, '#ff4f9a');
    return pin ? 1 : 0;
  }
  g.fillStyle = '#ff4f9a';
  dot(g, ...T(propertyTarget.x, propertyTarget.z), 7);
  g.fillStyle = '#fff';
  dot(g, ...T(propertyTarget.x, propertyTarget.z), 3);
  return 1;
} });
// Names come last, over the streets and routes. The picked place is named at any size.
let namePlates = [];
mapLayers.add({ id: 'names', order: 85, where: 'city', draw(g, T, { full, marks }) {
  const chosen = m => m.kind === 'waypoint' || Boolean(m.door && m.door === propertyTarget);
  const all = full && T.scale >= 1.6, [px, py] = T(player.x, player.z);
  // Every mark is kept clear of, so is your arrow; only the named ones get words.
  namePlates = [];
  return drawNames(g, [{ px, py, r: 9 }, ...marks.map(m => ({ ...m, chosen: chosen(m),
    name: chosen(m) || (all && m.kind !== 'goal') ? m.name : '' }))], namePlates);
} });
// endregion map



// region touch
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)');
const chase = createChaseCamera({ reduced: () => REDUCED.matches });
const assist = createDriveAssist();
let touchOptions = null, sticks = [], upright = innerHeight > innerWidth;
const releaseSticks = () => { for (const stick of sticks) stick(); };
const fingerWords = text => {
  if (!touchOptions || !fingerPlay()) return text;
  const out = touchWords(text, touchOptions.value);
  // At the wheel the button is labelled Brake, not Jump / Brake.
  return vehicleSystem?.driving ? out?.replaceAll('Jump / Brake', 'Brake') : out;
};
const fingerPlay = () => COARSE.matches && !pad?.active;
function onResize() {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  gfx.resize();
  if (juice) {
    const fov = fovFor(camera.aspect), held = camera.fov;
    juice.setBaseFov(fov);
    // A seated arcade game owns the view: keep its fit and hand the new one back afterwards.
    if (arcadeFov !== undefined) { arcadeFov = fov; camera.fov = held; camera.updateProjectionMatrix(); }
  }
  // Turning the phone moves the sticks from under the thumbs: nothing may stay held.
  if (upright !== innerHeight > innerWidth) { upright = !upright; releaseSticks(); session?.held.clear(); }
}
function chaseView(v, dt) {
  const clear = (x, z) => !(colliderGrid?.near(x, z) ?? colliders).some(c => Math.abs(x - c.x) < c.hx + 0.5 && Math.abs(z - c.z) < c.hz + 0.5);
  const view = chase.update(v, dt, { aspect: camera.aspect, clear });
  camera.position.set(view.x, view.y, view.z);
  camera.lookAt(view.lx, view.ly, view.lz);
}
// Touch only: follow the drawn route while the wheel is left alone. A chase is steered by hand.
function steerHelp(v, input, dt) {
  const on = fingerPlay() && touchOptions?.value.steerHelp && !wanted.stars;
  const help = on ? assist.update({ car: v, path: (propertyTarget ? propertyGps : gps)?.ahead(player),
    steer: input.steer || (input.left ? 1 : 0) - (input.right ? 1 : 0), throttle: input.forward, brake: input.brake || input.back, dt }) : null;
  $('fx-speedo')?.classList.toggle('assist', !!help?.slow); // says why the car is slowing
  if (!help) return input;
  return help.slow ? { ...input, steer: help.steer, forward: false, back: false, brake: true } : { ...input, steer: help.steer };
}
// The first drive explains the steering help.
function touchDriveNote() {
  if (!fingerPlay() || !touchOptions) return;
  const { drive, steerHelp: help, steerTold } = touchOptions.value;
  if (help && !steerTold) setTimeout(() => {
    if (!vehicleSystem.driving || session.blocked || !gps?.ahead(player).length) return;
    story.showNarrative((drive === 'pedals' ? 'Hold Gas.' : 'Hold the stick up.') + ` The ${nounOf(vehicleSystem.driving.vehicle)} follows the gold route.`, 'dialogue', { topic: 'drive' });
    touchOptions.set('steerTold', true);
  }, 4500);
}
// endregion touch



// region world
let crowdFocus = null, ringEdge = null, harbor = null, park = null, ringRun = null, clubSign = null, fronts = null, jobProps = null, outerViews = null, carSmoke = null;
const places = createPlaces();
slots.register('places', places);
const services = createServices();                         // the gym and The Pit: once a game day each
slots.register('services', services);
let boutBar = null, boutClock = 0, boutRest = 0;            // the clock stands still while the game is paused
const roomAct = act => venues.current?.model.userData.react?.(act);
function leaveRing() { if (venues.seated) venues.stand(); roomAct('out'); boutRest = 0; }
function useService(file) {
  if (boutRest) { leaveRing(); return 'Good fight. Get some rest.'; }
  return serviceResult(file, file === GYM ? services.train(state) : file === PIT ? services.fight(state, boutClock) : null);
}
function serviceResult(file, result) {
  if (!result) return 'Balance: ' + CUR + state.money + ' · Debt: ' + money(jobs.economy.debt);
  if (result.act === 'start') venues.climb({ ...RING.you, y: RING.deck + EYE });
  if (result.act) { roomAct(result.act); sfx.click(); }
  if (result.over) boutRest = boutClock + 2.6;               // long enough to see how it ended
  if (!result.paid) return result.message;
  if (file === GYM) { advanceTime(60); roomAct('train'); hourPasses(); }
  updateHUD();
  return result.message + (saveGame() ? '' : ' · Not saved');
}
/** The picture goes dark and comes back: time went by. */
function hourPasses() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const fade = $('sleep-fade');
  for (const animation of fade.getAnimations()) animation.cancel();
  fade.animate([{opacity: 0}, {opacity: 1, offset: .25}, {opacity: 1, offset: .60}, {opacity: 0}], 650);
}
function showBout(dt = 0) {
  boutClock += dt;
  const late = venues.current && services.tick(state, boutClock);
  if (late) venues.status.textContent = serviceResult(PIT, late);
  let bout = services.view(boutClock);
  if (bout && !venues.seated) { services.leave(); bout = null; } // arrested or sent out: the stake is gone
  if (!venues.current) boutRest = 0;
  if (boutRest && boutClock > boutRest) leaveRing();
  if (bout) boutBar ??= createBoutBar($('venue'), $('venue-status'));
  boutBar?.(bout);
  if (!bout && !boutRest) return;
  venues.service.textContent = venues.key('E / R · ') + (bout ? 'Strike' : 'Step out');
  venues.lastServiceLabel = null;                          // the usual words come back after the bout
}
const outerPlace = () => (outdoors() && !vehicleSystem?.driving ? placeNear(player.x, player.z) : null);
function usePlace({ id }) {
  const result = places.use(id, { player: state, wanted, cars: playerVehicles.list, at: player });
  if (result.ok) { sfx.click?.(); updateHUD(); saveGame(); }
  story.showNarrative(result.message);
}
// Ring Run: one lap of the ring road against the clock. A street job has the road to itself.
const lap = createLapTrial();
slots.register('laps', lap);
let lapInvited = false;
const lapOpen = () => lap.running || (!jobs?.active && outdoors());
function sayLap(text, kind = 'objective') { toasts.drop('lap'); toasts.push(kind, text, { topic: 'lap' }); }
function updateLap(dt) {
  if (!lapOpen()) return;
  const event = lap.tick(dt, { x: player.x, z: player.z, driving: !!vehicleSystem?.driving, stars: wanted.stars || Number(!!tickets.pending) });
  if (event) {
    sayLap(lapText(event), event.pay ? 'money' : 'objective');
    if (event.type !== 'cancel') sfx.click?.();
    if (event.pay) state.money += event.pay;
    if (event.type === 'finish') { lapInvited = true; updateHUD(); saveGame(); }
    return;
  }
  // Named once each time you come up to it, not while you stand there.
  const away = Math.hypot(RING_GATES[0].x - player.x, RING_GATES[0].z - player.z);
  if (away > 70) lapInvited = false;
  else if (away < 32 && !lap.running && !lapInvited) {
    lapInvited = true;
    sayLap(`Ring Run. Drive through the gold gate to start.${lap.best === null ? '' : ` Your best is ${lapTime(lap.best)}.`}`);
  }
}
mapLayers.add({ id: 'laps', order: 48, legend: { label: 'Ring Run gate', color: '#ffc93c' }, draw(g, T, { where }) {
  if (!lapOpen() || (where === 'city' && !lap.running)) return 0;
  for (const gate of lap.next) {
    const [x, y] = T(gate.x, gate.z);
    g.fillStyle = '#0b1120'; g.beginPath(); g.arc(x, y, 6, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#ffc93c'; g.beginPath(); g.arc(x, y, 4, 0, Math.PI * 2); g.fill();
  }
  return lap.next.length;
} });
// The names on the map are the names in the HUD: both come from js/districts.js.
// Drawn after the marks and their names, because these names make room for them.
mapLayers.add({ id: 'areas', order: 90, where: 'city', draw(g, T, { marks }) {
  if (T.scale < 1) return 0;
  const [px, py] = T(player.x, player.z);
  return drawDistricts(g, T, [...DISTRICTS, ...OUTER_DISTRICTS], [{ px, py, r: 10 }, ...marks], namePlates);
} });
mapLayers.add({ id: 'landmarks', order: 80, where: 'city', legend: { label: 'Sights', color: '#ffbc64' }, draw: (g, T) => drawLandmarks(g, T) });
function enterDistrict(name) {
  const outer = OUTER_DISTRICTS.find(d => d.name === name);
  if (outer) toasts.push('objective', `${name}. ${outer.line}`);
}
// The city's walls plus the solid props standing now. The list is only rebuilt when a prop comes or goes.
let wallList = null, wallsFrom = null, wallsAt = -1, wallCount = 0;
const standing = () => (jobProps ? [...jobProps.solids, ...outerViews.solids, ...(fronts?.solids ?? [])] : []);
function solidWalls() {
  const revision = jobProps ? jobProps.revision + outerViews.revision : 0;
  if (wallsFrom !== colliders || wallCount !== colliders.length || wallsAt !== revision) {
    wallsFrom = colliders; wallCount = colliders.length; wallsAt = revision;
    wallList = colliders.concat(STREET_SOLIDS, standing());
  }
  return wallList;
}
// A person somebody still counts on: hurt, writing a ticket, provoked, on duty, or in a scene.
const busyPerson = v => v.incapacitated || v.ticketing || v.provoked || v.duty || v.intent || v.hostile > 0 || v.engage === true;
function focusCrowd(dt) {
  const tailed = jobs?.active && jobs.runner.stage?.kind === 'tail' ? jobs.markerTarget() : null;
  crowdFocus?.update(dt, {
    player, traffic, peds, vehicles: playerVehicles.list, hide: peds.hideDistance,
    // the wall check last: it walks the whole line
    hidden: (x, z) => !inView(x, z) || !lineOfSight(camera.position, { x, z }, 3),
    keepCar: car => !!tailed && car.x === tailed.x && car.z === tailed.z,
    keepPed: i => busyPerson(peds.list[i]),
    moved: (kind, i) => (kind === 'car' ? traffic : peds).snap(i),
  });
}
// A door sign hangs lower than the camera behind the car: beside the kerb it would cover the road.
// The ring on the ground before a far door is a line of one pixel, and costs a draw call like any other.
function clearView() {
  const { x, z } = camera.position;
  for (const { door, tag, ring } of venues?.markers ?? []) {
    const far = Math.hypot(door.x - x, door.z - z);
    ring.visible = far < 70;
    if (vehicleSystem?.driving && far < 11) tag.visible = false;
    const size = clamp(far / 12, 0.4, 1); // close by, a full-size tag fills half the screen with light
    tag.scale.set(3.7 * size, 0.7 * size, 1);
  }
  // Fixers stay in sight far longer than the crowd, whose people go at 45 to 80 m.
  for (const { obj } of npcList) obj.visible = Math.hypot(obj.position.x - x, obj.position.z - z) < 110;
}
// endregion world



// region story
const caseState = createStoryState({ heists,
  debt: () => ({ left: jobs?.economy.debt ?? DEBT_GOAL, total: DEBT_GOAL, cleared: !!jobs?.economy.cleared }),
  where: fixer => { const npc = NPCS.find(n => n.name === fixer); return npc && districtAt(npc.x, npc.z)?.name; } });
slots.register('story', { serialize: caseState.serialize, restore: caseState.restore });
const lessons = createLessons({ state: caseState });
const MARA = NPCS[0];
const PROLOGUE_SEEN = 'neon-city-prologue-seen';
// The prologue while it runs; the calls; what the lessons and calls have to remember between ticks.
let cine = null, calls = null, walkedM = 0, lastSpot = null;
const callFacts = { since: Infinity, results: null, peak: 0, escaped: false };
const contractsDone = () => heists.HEISTS.filter(h => heists.get(h.id).status === 'complete').length;

// What the lessons look at, four times a second.
function lessonFacts() {
  const car = vehicleSystem?.driving, goal = heists.stage() ?? player; // no job: nowhere is too far to walk
  const metDistance = Math.hypot(player.x - MARA.x, player.z - MARA.z);
  const spot = lastSpot ?? player, moved = Math.hypot(player.x - spot.x, player.z - spot.z);
  if (!car && moved < 10) walkedM += moved;
  lastSpot = { x: player.x, z: player.z };
  return {
    enabled: started && caseState.data.prologue === 'played' && !contractsDone(),
    inRange: !car && nearby?.def.name === MARA.name, metDistance,
    answered: metInPerson || !!heists.active(), // a job taken from the panel needs no talk
    driving: !!car, speed: car ? car.vehicle.speed : 0, stars: wanted.stars, searching: wanted.state === 'search',
    targetDistance: Math.hypot(player.x - goal.x, player.z - goal.z),
    panelOpen: !!(session?.blocked || session?.panel || dialogueOpen || heistUI?.isOpen()),
    indoor: !!venues?.current, touch: COARSE.matches, pad: !!pad?.active, locked: controls.isLocked,
  };
}
// One call at a time, and never on top of a panel, a chase, a card or a fast wheel.
function tickCalls(dt, paused) {
  if (!calls || !started || ROOM) return;
  if (wanted.stars > 0) callFacts.peak = Math.max(callFacts.peak, wanted.stars);
  else { if (callFacts.peak >= 3) callFacts.escaped = true; callFacts.peak = 0; }
  const busy = paused || session?.blocked || session?.panel || heistUI?.isOpen() || venues?.current || venues?.loading;
  callFacts.since += dt;
  if (session?.panel === 'dialogue') calls.hangUp(); // one voice at a time
  if (busy) return;
  if (callFacts.results !== null) callFacts.results += dt;
  const car = vehicleSystem?.driving;
  const index = heists.HEISTS.findIndex(h => heists.get(h.id).status !== 'complete');
  const id = !calls.active && nextCall({
    called: caseState.data.calls, sinceLast: callFacts.since, driveLesson: lessons.current === 'drive',
    escaped: callFacts.escaped, resultsFor: callFacts.results, contract: !!heists.active(), next: index,
    blocked: wanted.stars > 0 || !$('skip-voicemail').hidden || !$('narrative').hidden || $('notice')?.hidden === false
      || (car && Math.abs(car.vehicle.speed) > 15) || lessons.current === 'walk' || lessons.current === 'talk',
  });
  if (!id || !calls.ring(id)) return;
  caseState.mark(id);
  callFacts.since = 0;
  if (id === 'dex-first-star') callFacts.escaped = false;
  if (id.startsWith('lead-') || id === 'luna-final') callFacts.results = null;
  gameEvents.emit('story:call', { id });
}
// Where the case goes next, in words that have no recording.
function nextStep() {
  const h = heists.HEISTS.find(x => heists.get(x.id).status !== 'complete');
  if (!h) return caseState.goal().long;
  const npc = NPCS.find(n => n.name === h.fixer);
  return `Next: talk to ${h.fixer} in ${districtAt(npc.x, npc.z)?.name ?? npc.district}.`;
}
// Only what has already been heard: the voicemail of a job taken, the report of a job done.
function heardMessages() {
  return heists.HEISTS.flatMap((h, i) => {
    const p = heists.get(h.id);
    const done = p.status === 'complete';
    return [
      ...(done || p.attempt > 0 ? [{ label: `${h.fixer} · voicemail: ${h.title}`, clip: 'voicemail.' + h.id }] : []),
      ...(done ? [{ label: `City radio · after ${h.title}`, clip: 'radio.news-' + (i + 1) }] : []),
    ];
  }).concat(caseState.data.calls.map(id => ({ label: `${CALLS[id].from} · call`, clip: CALLS[id].clip, text: CALLS[id].text })));
}
function faceMara() {
  camera.rotation.set(0, Math.atan2(PLAYER_SPAWN.x - MARA.x, PLAYER_SPAWN.z - MARA.z), 0, 'YXZ');
}
let metInPerson = false, goalShort = null; // goalShort: the goal as last announced
// The step of the running contract, for Continue and the start screen.
function contractLine() {
  const h = heists.active(), s = heists.stage();
  return h && s ? `${h.title}, step ${heists.get(h.id).stage + 1} of ${h.stages.length}: ${s.action}.` : null;
}
// Heists is lit only when opening it is the next step, and the goal line says where the case stands.
function updateCase() {
  const { long, short } = caseState.goal();
  const allDone = heists.HEISTS.every(h => heists.get(h.id).status === 'complete');
  const open = !heists.active() && !jobs?.active && !allDone;
  $('heist-open').toggleAttribute('data-next', open && lessons.current !== 'walk' && lessons.current !== 'talk'); // Mara comes first
  setText('goal-line', allDone && !jobs?.economy.cleared ? long + ' Pay it at Torque Works.' : long);
  $('goal-line').hidden = !!venues?.current;
  // A phone has no room for a standing line: it says it when the case moves, not on each payment.
  const key = short.replace(/\$[\d,]+/, '');
  if (goalShort !== null && goalShort !== key && COARSE.matches) contractNote(long);
  goalShort = key; // the first reading after PLAY or a load is not news
}
// The plan is a talk with the fixer, face to face: who is asking, what you take, why you care.
function planTalk(result) {
  const h = result.heist, npc = npcList.find(n => n.def.name === h.fixer);
  const next = () => contractNote(stageToast(result, say()));
  const scene = planScene(h.id);
  toasts.drop('contract');
  $('skip-voicemail')?.click(); // the fixer is here: no voicemail over their own words
  if (!scene || !npc || npc.incapacitated) return next();
  facePerson(npc);
  story.openScene({ ...scene, speaker: h.fixer + ' — ' + story.conversation.scripts[h.fixer].role, onClose: next });
}
function facePerson(npc) {
  if (vehicleSystem.driving) return;
  const x = camera.position.x - npc.obj.position.x, z = camera.position.z - npc.obj.position.z;
  if (Math.hypot(x, z) < 0.3) return; // standing inside them: any turn would be a guess
  npc.obj.rotation.y = Math.atan2(x, z);
  // The talk panel takes the bottom of an upright screen and the right of a sideways one.
  const sideways = innerWidth > innerHeight && innerHeight <= 520;
  camera.rotation.set(sideways ? -0.08 : -0.3, Math.atan2(x, z) - (sideways ? 0.35 : 0), 0, 'YXZ');
}
// endregion story



// region secrets
// Five hidden things a run, different every game. js/city-secrets.js holds every rule; here they
// are paid, told and drawn.
let secretStore = null;
try { secretStore = localStorage; } catch { /* storage is optional */ }
const secrets = createCitySecrets({ storage: secretStore, random: randomFor('secrets'), urlCode: runOptions.city,
  onClue: secretClue, onFound: secretFound });
slots.register('secrets', secrets);
const secretWriter = createSecretWriter({ getNano: () => nano, secrets, isBusy: () => dialogueOpen, playing: () => started && $('start').hidden });
let secretFx = null, secretPage = null, secretRun = null, secretTalk = '', secretNews = 0, secretTick = 0, secretTalking = false;
let lastParked = null, secretPassword = null;
const CLUE_FROM = { text: 'Unknown number', chalk: 'Chalk on the ground', radio: 'Caller on the radio' };
function secretClue(pick, channel, { first }) {
  const from = channel === 'fixer' ? 'Overheard near ' + secretTalk : CLUE_FROM[channel];
  secretNews++;
  sfx.reroute();
  toasts.push('dialogue', [`${from}: ${pick.clue}`, noteFor(pick, words), first ? 'It is saved in Phone, Secrets.' : ''].filter(Boolean).join(' '), { ttl: 12000 });
}
function secretFound(pick, { count, total, all }) {
  const pay = REWARD + (all ? SET_BONUS : 0);
  state.money += pay;
  sfx.money();
  toasts.push('objective', `Secret found: ${pick.name}. +$${pay} (${count} of ${total})${all ? ' That was the last one.' : ''}`);
  toasts.push('dialogue', `${pick.npc || pick.who}: “${pick.line}”`, { ttl: 9000 });
  gameEvents.emit('secret:found', { id: pick.id, n: count, total });
  director?.remember('secret', 'someone found a hidden thing people call ' + pick.name);
  director?.pushNews('city rumour', { force: true });
  updateHUD();
  saveGame();
}
/** The mark or machine the act key would use, on foot in the street. */
function secretHere() {
  if (!secretFx || vehicleSystem.driving || venues.current) return null;
  return secretFx.near(player, secrets.chalkOpen);
}
function useSecret(here) {
  if (here.type === 'chalk') secrets.chalk(here.index);
  else if (secrets.use(here.id) === 'again') story.showNarrative('Nothing more. It has said its piece.');
}
function secretFrame(dt, paused) {
  if (secretRun !== secrets.run) { // a new game or a load
    secretRun = secrets.run;
    secretFx?.setRun(secrets.picks);
    secretPage?.newRun();
    secretNews = 0; secretTalk = ''; lastParked = null;
  }
  if (!secretRun) return;
  const car = vehicleSystem?.driving?.vehicle;
  secrets.tick(dt, {
    active: started && !paused, hold: wanted.stars > 0 || heists.isBusy() || !!jobs?.active,
    onFoot: !car, outdoors: !venues.current && !venues.loading, x: player.x, z: player.z,
    day: state.day, minutes: state.minutes, vehicle: car, parked: lastParked, radioOn: !!media?.radio?.on,
  });
  if (!venues.current) secretFx?.update(player, secrets.chalkOpen);
  // A fixer may let something slip as you turn to go.
  if (secretTalking && !dialogueOpen && secretTalk) secrets.fixer(secretTalk);
  if (dialogueOpen && !secretTalking) secretWriter.cancel(); // the conversation gets the model
  secretTalking = dialogueOpen;
  if (!dialogueOpen) secretTalk = '';
  secretButton();
  if ((secretTick += dt) >= 1) { secretTick = 0; secretWriter.tick(); }
}
// The password, one press away, for whoever cannot or will not type it.
function secretButton() {
  if (!secretPassword) return;
  const pick = dialogueOpen && !$('dialogue-say').hidden && secrets.picks.find(p => p.kind === 'say' && p.shown && !p.found && p.npc === secretTalk);
  secretPassword.hidden = !pick;
  if (pick) setText(secretPassword, `Say “${pick.code}”`);
}
// endregion secrets



// region street
let streetGame;
// endregion street



// region feel
let feel = null, haptics = null, lockAt = 0;
const aimTargets = () => [...npcList, ...riders(), ...peds.list, ...crew.list.filter(v => v.used), ...(crewViews?.people.values() ?? [])].filter(n => !n.incapacitated).map(n => {
  const pos=(n.holder || n.obj).position; n.x=pos.x; n.z=pos.z;
  return n;
});
// Officers count as a threat only while they are after you: help never turns a shot onto a calm one.
const isThreat = n => n.intent === 'fight' || n.hostile > 0 || (!!n.police && wanted.stars > 0);
const helpsAim = () => !!say() && touchOptions?.value.aimHelp !== false; // a mouse aims by itself
function helpAim(targets) {
  return helpShot({ x: player.x, z: player.z, yaw: camera.rotation.y, targets, range: combat.weapons[combat.active].range, swing: combat.melee ? SWING : 0,
    threat: isThreat, losBlocked: target => !lineOfSight(player, target, 0.4) });
}
// The ring turns pink while help holds someone, so the pull is seen before the shot.
function showLock(dt) {
  if ((lockAt -= dt) > 0) return;
  lockAt = 0.1;
  const on = combat.equipped && !vehicleSystem.driving && helpsAim() && !!helpAim(aimTargets()).locked;
  $('crosshair').classList.toggle('locked', on);
}
// endregion feel



function saveGame(showNotice = false) {
  if (!loaded || leaving) return false;
  if (ROOM) { if (showNotice) story.showNarrative('Heist pay is kept. Nothing else from a room changes your own game.'); return true; }
  if (saveLocked) {
    if (showNotice) story.showNarrative(NEWER);
    return false;
  }
  try {
    const ok = slots.writeLive(slots.stamp(savePayload()));
    if (ok) { dirty = false; platform.syncAchievements(progression.data); }
    saveUI?.mark(ok ? 'ok' : 'failed');
    if (showNotice) {
      if (!ok) story.showNarrative(UNSAVED);
      else if (started) story.showNarrative(SAVED);
    }
    return ok;
  } catch (e) {
    console.warn('save failed', e);
    saveUI?.mark('failed');
    if (showNotice) story.showNarrative(UNSAVED);
    return false;
  }
}
function restoreOwnedVehicles() {
  playerVehicles?.restoreGarage(commerce.garage);
  for (const vehicle of playerVehicles?.list || []) if (vehicle.playerOwned) jobs?.applyUpgrades(vehicle);
}
function shopPurchase(kind, id) {
  const result = transact({kind, id, commerce, player: state, save: saveGame});
  if (result.ok) {
    if (kind === 'vehicle') restoreOwnedVehicles();
    if (kind === 'equipment') combat?.select(commerce.selected);
    if (kind === 'consume' && SUPPLIES[id].immunity) vitals.inject();
    if (kind === 'hair' || kind === 'beard') venues?.current?.model.userData.showAppearance?.(commerce);
    updateHUD();
    sfx.money();
  }
  return result;
}
function useInventory(id) {
  if (!EQUIPMENT[id]) return shopPurchase('consume', id);
  if (!commerce.equipment.includes(id)) return {message: `Buy this equipment at ${buildingName(ARMORY)}.`};
  if (!commerce.carried.includes(id)) return {message: `Your ${EQUIPMENT[id].name} is at ${buildingName(ARMORY)}. You carry ${CARRY_LIMIT} at a time.`};
  if (vehicleSystem.driving) return {message: 'Stop and exit the vehicle before changing equipment.'};
  const previous = commerce.selected;
  commerce.selected = id;
  if (!saveGame()) {
    commerce.selected = previous;
    return {message: 'Save unavailable. Equipment selection is unchanged.'};
  }
  combat.select(id);
  updateHUD();
  return {ok: true, message: EQUIPMENT[id].name + words(' selected. Press Q outdoors to equip.', ' selected. Tap Equip outdoors to use it.', ' selected. Press Y outdoors to equip.')};
}
function moveInventory(from, to) {
  const previous = commerce.order;
  if (!Number.isInteger(from) || !Number.isInteger(to) || !previous[from] || !previous[to]) return {message: 'Those slots are unavailable.'};
  commerce.order = [...previous];
  [commerce.order[from], commerce.order[to]] = [commerce.order[to], commerce.order[from]];
  if (saveGame()) return {message: 'Inventory slots swapped.'};
  commerce.order = previous;
  return {message: 'Save unavailable. Slot order is unchanged.'};
}
function useHome(file, action) {
  const previous = progression.data;
  return useApartment({file, action, homes, state, advanceTime, restBonus: progression.has('recovery') ? 10 : 0,
    save() {
      if (action === 'buy') progression.award('property', file, state.day);
      if (saveGame()) return true;
      progression.restore(previous);
      return false;
    },
  });
}

function loadGame(text) {
  try {
    const data = JSON.parse((text === undefined ? localStorage.getItem(SAVE_KEY) : text) || 'null');
    if (!data || data.version !== 1) return false;
    const s = data.state || {};
    if (Number.isFinite(s.money)) state.money = Math.max(0, Math.min(999999, Math.round(s.money)));
    if (Number.isFinite(s.health)) state.health = clamp(s.health, 0, 100);
    if (Number.isFinite(s.day)) state.day = Math.max(1, Math.min(9999, Math.round(s.day)));
    if (Number.isFinite(s.minutes)) state.minutes = Math.max(0, Math.min(24 * 60 - 1, Math.round(s.minutes)));
    for (const k of Object.keys(state.rep)) if (Number.isFinite(s.rep && s.rep[k])) state.rep[k] = clamp(s.rep[k], 0, 99);
    Object.assign(venueState, readVenueState(data.venueState, state.day));
    Object.assign(homes, readApartments(data.homes));
    progression.restore(data.progression);
    Object.assign(commerce, readCommerce(data.commerce)); vitals.reset();
    gunPickups?.reset(); injections?.reset();
    citations = readTickets(data.citations);
    tickets.clear();
    combat?.select(commerce.selected);
    restoreOwnedVehicles();
    lightCity?.(state.minutes);
    casino.restore(data.casino);
    pixelArena?.restore(data.pixelBest);
    heists.restore(data.heists); wanted.reset('load'); // wanted-police: a loaded game starts with a clean sheet
    jobs?.restore(data.jobs); // jobs-economy
    if (director) director.memory = restoreMemory(data.memory);
    return true;
  } catch (e) {
    console.warn('save could not be read', e);
    return false;
  }
}
// Test builds have no Steam DLC: there the pack downloads here and the button shows how far it is.
const aiDownload = { id: '', text: '', done: false };
globalThis.neonDesktop?.ai?.onProgress?.(({ id, state: at, progress = 0, reason }) => {
  aiDownload.id = at === 'failed' ? '' : id;
  aiDownload.done = at === 'done';
  aiDownload.text = at === 'loading' ? `Downloading… ${Math.floor(progress * 100)}%` : at === 'checking' ? 'Checking the download…' : 'Restart the game to use it';
  if (at === 'failed') toasts?.push('news', reason === 'space' ? 'Not enough free disk space for this AI pack.' : 'The download stopped. Press Download to go on where it stopped.');
  if (nano) updateNanoStatus();
});
function onInstallAIPack(pack) {
  if (aiDownload.done) { if (started) saveGame(); globalThis.neonDesktop.ai.restart(); return; }
  if (pack.download) { if (!aiDownload.id) platform.installAIModel(pack.id); return; }
  Promise.resolve(platform.installAIModel(pack.id)).then(opened => {
    if (opened) toasts.push('news', 'Install the free ' + pack.name + ' pack in Steam, then restart Neon City.');
  });
}
function updateNanoInstall(s) {
  const packs = s.local && s.mode === 'unavailable' ? (platform.aiPacks || []) : [];
  for (const id of ['nano-install', 'nano-install-start']) {
    const box = $(id);
    if (!box) continue;
    const signature = packs.map(pack => [pack.id, pack.dlcAppId, pack.name, pack.size].join(':')).join('|') + aiDownload.id + aiDownload.done;
    if (box.dataset.signature !== signature) {
      box.textContent = '';
      for (const pack of packs) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'nano-btn';
        button.dataset.aiPack = pack.id;
        if (aiDownload.id && aiDownload.id !== pack.id) continue; // one at a time
        button.textContent = (pack.download ? 'Download ' : 'Install ') + pack.name + (pack.size ? ' (' + pack.size : '') + (pack.size ? ', restart after)' : '');
        button.addEventListener('click', () => onInstallAIPack(pack));
        box.appendChild(button);
      }
      box.dataset.signature = signature;
    }
    if (aiDownload.id && box.firstElementChild) box.firstElementChild.textContent = aiDownload.text;
    box.hidden = packs.length === 0;
  }
}
function updateNanoStatus() {
  const s = nano.status();
  const canInstall = s.local && s.mode === 'unavailable' && (platform.aiPacks || []).length > 0;
  for (const id of ['nano-status', 'nano-status-start']) { const el = $(id); if (el) el.textContent = s.message; }
  for (const id of ['nano-enable', 'nano-enable-start']) {
    const enable = $(id);
    if (!enable) continue;
    enable.hidden = s.mode === 'ready' || s.mode === 'checking' || canInstall;
    enable.disabled = s.mode === 'downloading';
    enable.textContent = s.mode === 'downloading'
      ? (s.progress ? (s.local ? 'Loading ' : 'Downloading ') + Math.round(s.progress * 100) + '%' : (s.local ? 'Loading…' : 'Downloading…'))
      : s.mode === 'unavailable' ? (s.local ? 'Check local AI again' : 'Check Gemini Nano again')
        : s.local ? 'Load on-device AI' : 'Enable on-device AI';
  }
  updateNanoInstall(s);
  for (const help of document.querySelectorAll('.nano-help')) help.hidden = s.local;
  const source = $('news-source');
  if (source) source.textContent = wireSource(s.ready);
}
// Where the wire's words come from, said plainly.
const wireSource = ai => (ai ? (nano.status().local ? 'AI ON THIS DEVICE' : 'AI BY CHROME') : 'FROM THE GAME');
function onNanoClick() {
  // create() must run inside the click, so enable() is called straight away.
  const run = nano.mode === 'unavailable' ? nano.init() : nano.enable();
  run.then(ok => { if (ok && director) director.pushNews(nano.status().label + ' came online', { force: true }); });
}
function onHeistChange() {
  if (jobs?.active && heists.active()) jobs.abandon(); // jobs-economy: a contract replaces a running street job
  if (!$('heist-hud')) return;
  const h = heists.active(), s = heists.stage();
  const box = $('heist-hud'), show = !!(h && s);
  if (box.hidden === show) box.hidden = !show;
  box.classList.toggle('active-phone', show);
  if (!show) { guide = null; return; }
  updateRoute();
  const busy = heists.isBusy() ? heists.busy : null;
  setText('heist-hud-title', h.title);
  // The percentage stays in the progress bar: this line is a live region.
  setText('heist-stage', `${heists.get(h.id).stage+1}/${h.stages.length} · ${busy ? s.doing : (guide.action.startsWith(guide.key + ' ') ? guide.action : `${guide.action} [${guide.key}]`)}`);
  // Distance and compass follow the route; with no route, never point through buildings.
  const here = streetTask() || ringBlock() || venues?.near === guide.target, turn = gps?.nextTurn(player);
  const left = gps?.remaining(player);
  const location = guide.inside ? venues.current.door.name : here ? 'Here'
    : !turn ? 'Return to the street' : `${Math.ceil(left)} m · ${bearing(camera,turn)}`;
  setText('heist-distance', `${location} · ${h.fixer} · ${money(h.reward)} payout`);
  const bar = $('heist-progress');
  if (bar.hidden === !!busy) bar.hidden = !busy;
  if (busy) {
    const pct = String(Math.round((1 - busy.remaining / busy.total) * 100));
    if (bar.getAttribute('aria-valuenow') !== pct) {
      bar.setAttribute('aria-valuenow', pct);
      bar.firstElementChild.style.width = pct + '%';
    }
  }
}
// Indoors the HUD is away, so the venue panel carries cash, health and stars.
function showVenueStats() {
  const stars = wanted.stars;
  setText('venue-stats', `${money(state.money)}` + (stars ? ` · ${'★'.repeat(stars)}` : ''));
}
// Touch has no room for the contract card indoors, so the venue panel carries the task and its progress.
function updateVenueTask() {
  const box = $('venue-progress');
  const h = heists.active(), s = heists.stage(), busy = heists.isBusy() ? heists.busy : null;
  const show = !!(venues.current && h && s && (busy || s.room === venues.current.door.file));
  if (box.hidden === show) box.hidden = !show;
  if (!show) return;
  const pct = busy ? Math.floor((1 - busy.remaining / busy.total) * 10) * 10 : 0;
  setText('venue-task', busy ? `${s.doing} · ${pct}%` : `${s.title} · ${money(h.reward)} payout`);
  const bar = $('venue-bar');
  if (bar.hidden === !!busy) bar.hidden = !busy;
  if (busy && bar.value !== pct) bar.value = pct;
}
// The alarm: once the tasks are done, the police are looking.
function raiseAlarm() {
  const h = heists.active();
  if (!h || heists.stage()?.kind !== 'getaway') return;
  // The very first chase is a lesson: one star, until the player has lost the police once.
  const first = caseState.data.prologue && !contractsDone() && !caseState.data.lessons.includes('hide');
  wanted.addHeat(Math.max(0, (first ? Math.min(h.alarmHeat, 25) : h.alarmHeat) - wanted.heat), 'heist-alarm');
  contractNote(alarmText(wanted.stars)); // the real count: heat may already be higher
}
// What a toast says about the contract stops being true when the contract changes (js/ui/toasts.js).
const contractNote = (text, kind = 'objective') => story.showNarrative(text, kind, { topic: 'contract' });
// core-feel: the generated (or scripted) briefing is shown when a contract is accepted, not discarded.
function showHeistBrief(h) {
  if (!director) return;
  const { attempt, stage } = heists.get(h.id);
  director.heistHook(h).then(r => {
    // A slow answer must not brief a contract that was dropped or has moved on.
    const now = heists.get(h.id);
    if (heists.activeId !== h.id || now.attempt !== attempt || now.stage !== stage) return;
    // The scripted briefing is already on the voicemail card (touch has no card), and Mara is not its narrator.
    const scripted = (r?.body || r?.line) === h.brief;
    if (scripted && say() !== true) return;
    contractNote(scripted ? h.title + ': ' + h.brief : heistBriefText(h, r), 'dialogue');
  }).catch(() => {});
}
// Every accept path (PLAY, journal, conversation) ends here; a resumed checkpoint brings the chase back.
function contractAccepted(h, text = 'Contract accepted: ' + h.title + '. Follow the gold marker.') {
  if (caseState.data.prologue === 'played' && propertyTarget?.name === MARA.name) setWaypoint(null); // the gold route takes over
  gameEvents.emit('heist:accept', h);
  director?.remember('contract', 'Accepted ' + h.title);
  toasts.drop('contract');
  contractNote(text);
  // The briefing card is up by now (js/ai-media.js listens to heist:accept).
  const card = document.querySelector('.ai-brief:not(.leaving) > div');
  if (card) card.querySelector('.ai-skip').before(Object.assign(document.createElement('p'), { className: 'heist-stake', textContent: 'Why it matters: ' + CASE[h.id].stake }));
  showHeistBrief(h);
  raiseAlarm();
  onHeistChange(); saveGame();
}
function abandonContract(text) {
  const h = heists.active();
  if (!h || !heists.abandon(h.id)) return false;
  gameEvents.emit('heist:abandon', { heist: h });
  toasts.drop('contract');
  contractNote(text || `Contract abandoned. ${h.title} is open again from the first step.`);
  onHeistChange(); saveGame();
  return true;
}
function atTaskDoor() {
  const room = heists.stage()?.room, door = guide?.target;
  if (!room || door?.file !== room) return false;
  return vehicleSystem?.driving ? Math.hypot(door.x - player.x, door.z - player.z) < 8 : venues?.near === door;
}
function updateHint(dt) {
  updateHint.t = (updateHint.t || 0) + dt;
  if (updateHint.t < 0.25) return;
  updateHint.t = 0;
  const v = vehicleSystem?.driving;
  if (!moved && (v || Math.hypot(player.x - PLAYER_SPAWN.x, player.z - PLAYER_SPAWN.z) > 2)) moved = true;
  const facts = lessonFacts();
  lessons.update(facts);
  const lesson = lessons.text(facts);
  renderHint($('hint-line'), lesson ? fingerWords(lesson) : fingerWords(hintFor({
    walked: walkedM > 35 || !!v, started, panelOpen: !!(session?.blocked || session?.panel || dialogueOpen || heistUI?.isOpen()), indoor: !!venues?.current,
    driving: !!v, speed: v ? v.vehicle.speed : 0, moved, hasContract: !!heists.active(), nearObjective: streetTask(),
    elapsed: playStart ? (performance.now() - playStart) / 1000 : Infinity, touch: COARSE.matches, pad: !!pad?.active,
    busy: heists.isBusy(), stageKind: heists.stage()?.kind, atDoor: atTaskDoor(), barred: policeAtDoor(), block: ringBlock(), wantedState: wanted.state,
    firstContract: heists.HEISTS.every(h => heists.get(h.id).status !== 'complete'),
  })));
  updateCase();
}
function awardRep(rep) {
  for (const [k, v] of Object.entries(rep || {})) if (Number.isFinite(state.rep[k])) state.rep[k] = clamp(state.rep[k] + v, 0, 99);
}
function boostVehicles(enabled) {
  for (const vehicle of playerVehicles?.list || []) {
    if (enabled) {
      vehicle.__cheatBaseSpeed ??= vehicle.maxSpeed || vehicle.baseMaxSpeed || 25;
      vehicle.maxSpeed = vehicle.__cheatBaseSpeed * 1.65;
    } else if (vehicle.__cheatBaseSpeed !== undefined) {
      vehicle.maxSpeed = vehicle.__cheatBaseSpeed;
      delete vehicle.__cheatBaseSpeed;
    }
  }
}
function applyCheat(cheat) {
  switch (cheat.effect) {
    case 'spawn-police-helicopter':
      cheatBuffs.set('helicopter', 60);
      policeAir?.summon?.(60);
      break;
    case 'max-wanted-and-weapons':
      wanted.set(100);
      combat?.collect('pulse');
      combat?.equip(true);
      break;
    case 'restore-health':
      state.health = 100;
      break;
    case 'grant-money':
      state.money += 10000;
      sfx.money();
      break;
    case 'god-mode':
      cheatBuffs.set('ghost', cheat.duration / 1000);
      state.health = 100;
      break;
    case 'low-gravity':
      cheatBuffs.set('moonjump', cheat.duration / 1000);
      break;
    case 'time-freeze':
      cheatBuffs.set('timewarp', cheat.duration / 1000);
      break;
    case 'rainbow':
      cheatBuffs.set('rainbow', cheat.duration / 1000);
      break;
    case 'repair-and-boost-vehicle':
      for (const vehicle of playerVehicles?.list || []) vehicle.health = 100;
      cheatBuffs.set('speed', cheat.duration / 1000);
      break;
    case 'vehicle-speed-boost':
      cheatBuffs.set('speed', cheat.duration / 1000);
      break;
    case 'set-wanted-3':
      wanted.set(60);
      break;
    case 'clear-wanted':
      wanted.reset('reset');
      police?.clear();
      wantedGame?.hush?.();
      policeAir?.clear();
      policeCombat?.reset();
      lastAirCount = 0;
      cheatBuffs.clear('helicopter');
      break;
    default:
      break;
  }
  boostVehicles(cheatBuff('speed'));
  updateHUD();
  saveGame();
}
function activateCheat(input) {
  if (ROOM) return { ok: false, reason: 'Codes are off in a crew room.' };
  if (!cheats) return { ok: false, reason: 'Neon Input is not ready yet.' };
  const result = cheats.activate(input);
  if (result.ok) {
    applyCheat(result.cheat);
    toasts.push('objective', 'Neon Input · ' + result.cheat.title);
    gameEvents.emit('cheat:activate', { id: result.cheat.id, code: result.cheat.code, effect: result.cheat.effect });
  }
  return result;
}
function handleEasterEgg(egg) {
  toasts.push('objective', 'Secret found: ' + egg.title);
  gameEvents.emit('easter:unlock', { id: egg.id, title: egg.title });
  switch (egg.id) {
    case 'interstellar':
      showGalaxyEnding();
      break;
    case 'konami':
      state.health = 100;
      sfx.unlock();
      break;
    case 'rosebud':
      state.money += 500;
      sfx.money();
      break;
    case 'iddqd':
      state.health = 100;
      break;
    case 'time-tourist':
      state.money += 111;
      sfx.money();
      break;
    case 'studio-secrets':
      state.money += 250;
      sfx.money();
      story.showNarrative('Astrocode after hours: the night shift left the lights on for you. The studio says thanks for playing.');
      break;
    case 'lucky-seven':
      state.money += 777;
      sfx.money();
      break;
    case 'pixel-legend':
      state.money += 77;
      sfx.money();
      break;
    case 'close-encounter':
      state.money += 300;
      sfx.money();
      showUfo();
      break;
    case 'secret-handshake':
      state.money += 50;
      awardRep({ community: 2 });
      story.updateRep();
      sfx.money();
      break;
    default:
      break;
  }
  updateHUD();
  saveGame();
}
function showGalaxyEnding() {
  galaxyEnding = true;
  $('galaxy-ending').hidden = false;
  galaxyScene ||= createBlackHoleScene($('galaxy-black-hole'), {
    reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
  });
  galaxyScene.start();
  if (DEBUG) window.__nc.galaxyScene = galaxyScene;
  session?.block();
  document.exitPointerLock?.();
  $('galaxy-return').focus({ preventScroll: true });
}
// quiet: Esc is not a gesture the browser accepts for mouse capture, so a refusal must not stick.
function hideGalaxyEnding(quiet = false) {
  if (!galaxyEnding) return;
  galaxyEnding = false;
  galaxyScene?.stop();
  $('galaxy-ending').hidden = true;
  camera.position.set(PLAYER_SPAWN.x, GROUND + EYE, PLAYER_SPAWN.z);
  player.x = PLAYER_SPAWN.x;
  player.z = PLAYER_SPAWN.z;
  vy = 0;
  session?.resume(true, quiet);
}
function showUfo() {
  const ufo = $('ufo');
  if (!ufo) return;
  clearTimeout(showUfo.timer);
  ufo.hidden = false;
  ufo.classList.remove('go');
  void ufo.offsetWidth;
  ufo.classList.add('go');
  showUfo.timer = setTimeout(() => { ufo.hidden = true; ufo.classList.remove('go'); }, 6500);
}
function handleHeistResult(result) {
  if (!result) return;
  if (ROOM) {
    if (result.type === 'stage-complete') crewNet.finished();
    else if (result.type === 'interrupted') contractNote('You walked off. Go back and start again.');
    return onHeistChange();
  }
  gameEvents.emit('heist:' + result.type, result);
  if (result.type === 'interrupted') {
    contractNote(venues?.current ? `You walked off. Go back to ${ROOM_TASKS[venues.current.door.file]?.thing ?? 'the task'} and start again.` : interruptedText(say()));
    return;
  }
  if (result.type === 'heist-complete') {
    milestone = true;
    progression.award('contract', result.heist.id, state.day);
    const after = caseState.settle(result); // null if this contract already had its say
    state.money += result.reward + result.bonus + (after?.cash || 0);
    const prize = awardWeapon(commerce); // saved below, with the pay
    const gift = prize && `${EQUIPMENT[prize.id].name} · ${prize.carried ? 'with you' : 'waits at ' + buildingName(ARMORY)}`;
    awardRep(result.heist.rep);
    awardRep(after?.rep);
    toasts.drop('contract');
    story.showNarrative('HEIST COMPLETE: ' + result.heist.title + ' +' + money(result.reward) + (gift ? ' · ' + gift : ''), 'money'); // the next lead calls by itself
    sfx.money();
    heistUI.showResult(result, { rep: result.heist.rep, moneyTotal: state.money, found: after, weapon: gift }); // the frame loop opens it
    showDebtStep();
    if (director) {
      director.remember('heist', 'Completed ' + result.heist.title + '.');
      if (after) director.publish(after.news);
    }
  } else if (result.type === 'stage-complete') {
    if (result.stage.kind === 'prepare') planTalk(result);
    else contractNote(stageToast(result, say()));
    if (director) director.remember('objective', result.stage.title + ' · ' + result.heist.title);
    if (result.next.kind === 'getaway') raiseAlarm();
  } else if (result.type === 'failed') {
    // A failure raised inside tick() carries neither reason nor checkpoint.
    toasts.drop('contract');
    contractNote(failText({ heist: result.heist, reason: result.reason || 'You were incapacitated',
      checkpoint: result.checkpoint ?? heists.get(result.heist.id).checkpoint }));
    sfx.hurt();
    if (director) director.remember('failed', 'Failed contract: ' + result.heist.title);
  }
  story.updateRep(); updateHUD(); onHeistChange(); saveGame();
}
// After the first pay, say where the debt is paid. After the last contract, route there too.
function showDebtStep() {
  if (jobs?.economy.cleared) return;
  const done = doneContracts().length;
  if (done !== 1 && done !== HEISTS.length) return;
  story.showNarrative('Pay off your debt at Torque Works or the Meridian Trust bank.', 'objective');
  const garage = done === HEISTS.length && doors.find(d => d.file === 'Neon_Motors_Garage');
  if (garage) setWaypoint({ name: 'Torque Works', x: garage.x, z: garage.z });
}
function openHeists() {
  if (ROOM) { if (!venues?.current && !session.panel && !session.blocked) { session.openPhone(); phoneUI?.openAt('crew'); } return false; }
  if (venues?.current || venues?.loading) return;
  return session?.openHeists() ?? false;
}
function closeHeists() {
  heistUI.hide();
}
function talk() {
  if (!started || session.blocked || session.panel || vehicleSystem.driving || venues.loading || heists.isBusy()) return;
  if (venues.current) return venues.talkStaff();
  const target = nearestSpeaker(npcList, camera.position);
  if (target) { secretTalk = target.def.name; story.openDialogue(target); }
}
function carAccess() {
  return vehicleAt(camera.position, playerVehicles.list, traffic.sim?.cars || []);
}
function interact() {
  if (!started || session?.blocked || session?.panel || heists.isBusy() || crewNet?.down || tumble) return;
  if (crewNet?.riding) { if (Math.abs(crewNet.lift?.speed || 0) < 3) crewNet.stepOut(); else story.showNarrative('Wait for the car to stop.'); return; }
  if (venues.canExit) return venues.interact();
  if (venues.station) return venues.activate();
  if (venues.current) return venues.interact();
  const block = ringBlock();
  if (streetTask()) { const result = heists.begin(player.x, player.z, heistContext()); if (result?.type) handleHeistResult(result); }
  // A chase must not throw the driver out of the car. At the handover E still exits.
  else if (block && vehicleSystem?.driving && heists.stage().kind === 'getaway') contractNote(ringPrompt(block));
  else if (vehicleSystem?.driving) exitVehicle();
  else if (crewNet?.offer(camera.position)) { resetMotion(); crewNet.getIn(crewNet.offer(camera.position)); }
  else if (venues?.near) return venues.interact();
  else if (!block && outerPlace()) usePlace(outerPlace());
  else if (!block && secretHere()) useSecret(secretHere());
  else if (gunHere) takeGun(gunHere);
  else {
    const {target, reason} = carAccess();
    if (target) enterVehicle(target);
    else if (block) contractNote(ringPrompt(block)); // T still talks to the fixer
    else if (nearestSpeaker(npcList, camera.position)) talk();
    else if (reason) story.showNarrative(reason);
  }
}
function useTv(id, step = 0) {
  const file = venues.current.door.file;
  const {powered, channel, message} = switchApartmentTv(file, id, homes, saveGame, step);
  if (powered !== undefined) {
    venues.setTvPower(id, powered, channel);
    sfx.click();
  }
  return message;
}

function tvRemote(action, value) {
  if (!started || session?.blocked || session?.panel || !isApartment(venues?.current?.door.file)) return false;
  const tv = venues.remoteTv();
  if (!tv) return false;
  if (['volume', 'louder', 'quieter', 'mute'].includes(action)) {
    const mode = action === 'louder' || action === 'quieter' ? 'volume-step' : action;
    const amount = action === 'louder' ? 10 : action === 'quieter' ? -10 : value;
    const result = adjustApartmentTv(venues.current.door.file, tv.pieceId, homes, saveGame, mode, amount);
    venues.refreshTvChannels();
    venues.refreshRemote(venues.station, true);
    venues.status.textContent = result.message;
  } else {
    venues.status.textContent = action === 'face' ? venues.faceTv(tv)
      : useTv(tv.pieceId, action === 'next' ? 1 : action === 'previous' ? -1 : 0);
  }
  return true;
}

function seatedArcadeTv() {
  if (!venues?.seated || !venues.current) return null;
  const file = venues.current.door.file;
  const station = venues.remoteTv();
  const tv = homes.pieces[file]?.find(piece => piece.id === station?.pieceId);
  return tv?.powered && tv.channel === 2 ? {file, id: tv.id} : null;
}

function jump() {
  if (venues?.current || venues?.loading) return;
  if (!started || session?.blocked || vehicleSystem?.driving || tumble || camera.position.y > GROUND + EYE + 0.05) return;
  vy = 7;
  easterEggs?.jump();
  secrets.jump({ outdoors: true, x: player.x, z: player.z, day: state.day, minutes: state.minutes });
}
function syncPlayerInput(dt) {
  const held = session?.held || new Set();
  keys.f = held.has('KeyW'); keys.b = held.has('KeyS');
  keys.l = held.has('KeyA'); keys.r = held.has('KeyD');
  keys.sprint = held.has('ShiftLeft') || held.has('ShiftRight');
  if (session?.blocked) for (const key of Object.keys(keys)) keys[key] = false;
  if (vehicleSystem?.driving || !controls) return;
  const rotation = controls.camera.rotation;
  const stick = !session?.blocked && !session?.panel && !dialogueOpen && session?.axes.look;
  if ((stick && applyAxisLook(rotation, stick, fingerPlay() ? dt * (touchOptions?.value.look ?? 1) : dt)) || applyKeyboardLook(rotation, held, dt)) {
    controls.camera.quaternion.setFromEuler(rotation);
  }
}

// ---- jobs-economy: street jobs, garage upgrades and the debt goal ----
function setupJobs() {
  let storage = null;
  try { storage = localStorage; } catch (e) { /* storage is optional */ }
  jobs = createJobsGame({
    state, storage,
    // wanted-police: getaway jobs start at 3 stars (startHeat 60) and finish only at 0 stars.
    getStars: () => wanted.stars,
    getPlayer: () => player,
    getContext: () => {
      const v = vehicleSystem?.driving?.vehicle;
      return { inVehicle: !!v, vehicleModel: v?.model || null, health: state.health, heat: combat?.heat || 0 };
    },
    getTraffic: () => traffic?.sim?.cars || [],
    canStart: () => heists.active() ? 'Finish or abandon your active contract first.'
      : venues?.current || venues?.loading ? 'Step outside to start a job.' : null,
    hooks: {
      inputBlocked: () => !!(session?.blocked || session?.panel || dialogueOpen),
      contractActive: () => !!heists.active(),
      abandonContract: () => abandonContract('Contract abandoned. Street jobs are open.'),
      notify: text => story.showNarrative(text),
      cash: () => sfx.money(), fail: () => sfx.hurt(),
      save: () => saveGame(), refreshHud: () => { updateHUD(); },
      rerender: () => { if (heistUI?.isOpen()) heistUI.render(); },
      venueStatus: text => { if (venues?.status) venues.status.textContent = text; },
      applyUpgrades: () => { for (const v of playerVehicles?.list || []) jobs.applyUpgrades(v); },
      onStart: job => {
        if (job.startHeat && combat) combat.setHeat(Math.max(combat.heat, job.startHeat)); // getaway: start hot
        gameEvents.emit('job:start', job);
        director?.remember('job', 'Started street job: ' + job.title);
      },
      onEnd: result => {
        gameEvents.emit('job:end', result);
        if (result.status !== 'complete') return;
        progression.award('job', result.template, state.day);
        director?.remember('job', `Finished ${result.title}${result.medal ? ' with a ' + result.medal + ' medal' : ''}.`);
      },
      summary: () => [`Contracts completed: ${heists.HEISTS.filter(h => heists.get(h.id).status === 'complete').length} of ${heists.HEISTS.length}`],
      get nano() { return nano; },
    },
  });
  gameEvents.on('wanted:change', c => jobs?.wantedChanged(c)); // a reset (arrest, death, load) is not an evasion
}
function jobTick(dt) {
  if (!jobs) return;
  jobs.tick(dt);
  // GPS route for the active job; a running contract owns `guide`.
  if (jobs.active && !heists.active()) {
    guide = jobs.guide();
    if (guide) { if (gps?.update(player, guide, !!vehicleSystem?.driving, performance.now() / 1000) === 'reroute') sfx.reroute(); }
    else gps?.clear();
  }
  jobMarker?.update(performance.now() / 1000, jobs.markerTarget(), camera.position);
  // A finished job (or the debt ending) opens its screen as soon as the game allows it.
  if (jobs.wantsPanel() && !heistUI?.isOpen() && started && !session?.blocked) openHeists();
}
function jobCollision(impact = 0) {
  const v = vehicleSystem?.driving?.vehicle;
  const hit = jobs ? jobs.absorb(crashDamage(v, impact)) : 0; // armor soaks part of every crash
  if (v && hit > 0) {
    const before = v.health ?? 100;
    v.health = Math.max(0, before - hit);
    const note = wearNote(before, v.health);
    if (note) story.showNarrative(note);
  }
  jobs?.addDamage(hit);
  if (impact > 12 && jobs && !vitals.immune) state.health = Math.max(1, state.health - jobs.absorb(crashDamage(v, impact - 9) * 0.5));
}
// ---- crime witnesses ----
// A crime is no longer an automatic wanted level. Police or bystanders must actually see it;
// an official sighting adds full heat, a civilian report adds the reduced amount, and a crime
// nobody reports leaves the stars alone.
let lastCrimeReport = null;
function witnessPoint(entry) {
  const p = entry?.holder?.position || entry?.obj?.position || entry;
  return p && Number.isFinite(p.x) && Number.isFinite(p.z) ? { x: p.x, z: p.z } : null;
}
function assessCrime(crime, { x, z, officerVictim = false } = {}) {
  const policeWitnesses = [], civilianWitnesses = [];
  for (const view of peds?.list || []) {
    const p = witnessPoint(view);
    if (!p || view.incapacitated || view.health <= 0) continue; // the dead phone nobody, not even about this shot
    if (view.police) policeWitnesses.push(p); else civilianWitnesses.push(p);
  }
  for (const cruiser of police?.cruisers || []) {
    if (cruiser.mode === 'chase') policeWitnesses.push({ x: cruiser.x, z: cruiser.z });
  }
  for (const o of police?.officers.list || []) if (o.kind === 'crew' && o.state !== 'down') policeWitnesses.push({ x: o.x, z: o.z });
  for (const npc of npcList) {
    const p = witnessPoint(npc);
    if (p) civilianWitnesses.push(p);
  }
  const at = Number.isFinite(x) && Number.isFinite(z) ? { x, z } : witnessPoint(crime) || player;
  return assessWitness({
    type: crime.type, x: at.x, z: at.z, police: policeWitnesses, civilians: civilianWitnesses,
    lineOfSight, officerVictim, random: policeRandom,
  });
}
// Stars are not instant: the officer reacts first, a witness has to phone (js/police-incident.js).
const applyCrimeReport = (type, report, extra = {}) => wantedGame.crime({ type, report, ...extra });

// ---- driving and non-graphic combat ----
function setupGameplaySystems() {
  vehicleSystem = createVehicleSystem({
    brakingScale: () => progression.has('brake-control') ? 1.2 : 1,
    onCrime: crime => {
      // The car the getaway step points at is the crew's: taking it is what the objective asks for.
      if (heists.stage()?.kind === 'getaway' && crime.vehicle === guide?.target) return;
      const report = assessCrime(crime);
      const outcome = applyCrimeReport('vehicle-theft', report, { x: crime.x, z: crime.z });
      state.rep.notoriety = clamp(state.rep.notoriety + 3, 0, 99);
      story.showNarrative(outcome === 'seen'
        ? 'VEHICLE THEFT · An officer saw you take it. Heat and notoriety increased.'
        : outcome === 'reported'
          ? 'VEHICLE THEFT · A witness is calling it in. Leave the area. Notoriety increased.'
          : 'VEHICLE THEFT · Nobody reported it. Notoriety increased.');
      gameEvents.emit('crime', { ...crime, type: 'vehicle-theft', witnessed: report.seen, reported: report.reported });
      if (director) director.remember('crime', outcome === 'none' ? 'Stole a vehicle without a police report.' : 'Stole an occupied vehicle.');
      story.updateRep();
    },
    onCollision: info => { dent(info.vehicle, info.zone, info.impact); if (info.impact >= 6) { roadViolation = 'collision'; if (!wanted.stars) story.showNarrative('Crash. Ease off before the next one.'); } gameEvents.emit('vehicle:collision', info); jobCollision(info?.impact); bikeCrash(info); }, // core-feel payload { type, impact }; jobs-economy damage
  });
  gear = createGear(scene,camera);
  combat = createCombatSystem({
    wanted, // wanted-police
    onCrime: crime => {
      const p = witnessPoint(crime.target);
      const report = assessCrime(crime, {
        x: p?.x, z: p?.z, officerVictim: Boolean(crime.target?.police),
      });
      lastCrimeReport = { id: crime.target?.id, report };
      applyCrimeReport(crime.type, report, { ...(p || player), targetId: crime.target?.id, officer: Boolean(crime.target?.police) });
      gameEvents.emit('crime', { ...crime, witnessed: report.seen, reported: report.reported });
    },
    onDefeated: ({ npc }) => {
      npc.fleeing = false;
      state.rep.notoriety = clamp(state.rep.notoriety + 5, 0, 99);
      state.rep.trust = clamp(state.rep.trust - 3, 0, 99);
      const p = witnessPoint(npc);
      const report = lastCrimeReport?.id === npc.id ? lastCrimeReport.report
        : assessCrime({ type: 'death' }, { x: p?.x, z: p?.z });
      const outcome = applyCrimeReport('death', report, { ...(p || player), targetId: npc.id, officer: Boolean(npc.police) });
      const response = outcome === 'seen' ? 'police are responding.'
        : outcome === 'reported' ? 'a witness is calling the police.' : 'nobody reported it to police.';
      story.showNarrative(npc.name + ' died. Civilians are fleeing; ' + response);
      gameEvents.emit('crime', { type: 'death', witnessed: report.seen, reported: report.reported });
      if (director) director.remember('crime', 'Death of ' + npc.name + (outcome === 'none' ? ' went unreported.' : '.'));
      story.updateRep();
    },
  });
  crew = createOfficerViews({ scene, models: peds.officerModels?.length ? peds.officerModels : peds.peopleModels || [], max: isLowEnd(gfx.preset.id) ? 2 : MAX_OFFICERS });
  for (const view of crew.list) combat.register(view.id, view);
  police = createPolice({ ...(fleet ? { spawn: createCruiserViews(scene, fleet).spawn } : { scene, THREE, loadModel: url => loader.loadAsync(versioned(url)), prepare: prepareCharacter }), random: policeRandom, // wanted-police
    officers: createOfficers({ random: policeRandom, views: crew, max: crew.list.length, collide }) });
  policeCombat = createPoliceCombat();
  const airViews = createHelicopterViews({ scene, THREE });
  policeAir = createPoliceAir({ spawn: airViews.spawn });
  policeFx = createPoliceFx({ scene, camera });
  gunPickups = createGunPickups({ scene, ground: GROUND, reduced: REDUCED.matches });
  injections = createInjections({ scene, ground: GROUND, reduced: REDUCED.matches });
  wantedGame = createWantedGame({ wanted, police, events: gameEvents, story, state, sfx, clamp, onBusted: detain, onFined: fined, incident, words,
    ui: createPoliceUI({ words }), godMode: untouchable });
  if (ROOM) setupCrew(airViews);
  for (const n of npcList) {
    n.nonLethal = true; // core-feel: fixers flee and turn hostile for 3 minutes instead of dying
    n.health = 100; n.id = 'story-' + n.def.name; n.name = n.def.name; n.x = n.def.x; n.z = n.def.z;
    combat.register(n.id, n);
  }
  for (const [i, ped] of (peds.sim?.peds || []).entries()) {
    const view = peds.list[i];
    if (!view) continue;
    view.route = ped; view.health = 100; view.id = 'ped-' + i; view.name = 'Pedestrian ' + (i + 1); view.police = i % 6 === 0;
    if (view.police) { view.name = 'Patrol officer'; view.engage = false; } // police-officers.js decides who closes in
    dress(view,i); combat.register(view.id, view);
  }
  // region saves
  // endregion saves



  // region graphics
  // endregion graphics



  // region police
  // Released or patched up with the weapon away, or the next officer warns at once.
  for (const name of ['police:fined', 'police:detained', 'police:flatlined']) gameEvents.on(name, () => { combat.equip(false); $('crosshair').classList.remove('combat-hit'); });
  // Arrested at the wheel of a stolen car: the police keep it. busted is told before the player is moved.
  let seized = null;
  gameEvents.on('police:busted', () => { seized = vehicleSystem.driving?.stolen ? vehicleSystem.driving.vehicle : null; });
  gameEvents.on('police:detained', () => {
    if (seized && carRecycler?.impound(seized, player)) story.showNarrative(`The police kept the stolen ${nounOf(seized)}.`, 'dialogue', { wait: 15000 }); // third in line after an arrest
    seized = null;
  });
  // endregion police



  // region phone
  // endregion phone



  // region map
  // endregion map



  // region touch
  // endregion touch



  // region world
  // endregion world



  // region story
    // The start screen names the contract and step that Continue goes back to.
    const stepLine = () => {
      const line = $('continue-line').hidden ? null : contractLine();
      setText('continue-step', line || '');
      $('continue-step').hidden = !line;
    };
    new MutationObserver(stepLine).observe($('continue-line'), { attributes: true, childList: true, characterData: true, subtree: true });
    // endregion story



  // region secrets
  secretFx = createSecretFx({ scene, ground: GROUND, spawn: PLAYER_SPAWN });
  secretRun = null; // the next frame hands it this run's picks
  // endregion secrets



  // region street
  streetGame = createStreetGame({
    state, wanted, wantedGame: () => wantedGame, events: gameEvents, toasts, words, venues: () => venues,
    say: text => story.showNarrative(text, 'objective'), sfx: name => media?.audio?.play('sfx.' + name),
    save: () => saveGame(), awardRep: rep => { awardRep(rep); story.updateRep(); },
    remember: text => director?.remember('crime', text), hud: () => updateHUD(),
    view: {
      scene, pos: () => camera.position, peds: () => peds?.list ?? [], lineOfSight, onStreet,
      onFoot: () => !vehicleSystem?.driving, armed: () => !!combat?.equipped,
      stageRoom: () => heists.stage()?.room, contractRooms: () => (heists.active()?.stages ?? []).map(stage => stage.room), playtime: () => slots.playtime,
      // Nothing is offered over a panel, a conversation, the arrest meter or the wheel.
      hidden: () => !started || session.blocked || !!session.panel || story.active()
        || !!vehicleSystem?.driving || $('arrest')?.hidden === false,
      quiet: () => started && !session.blocked && !session.panel && !story.active()
        && !heists.active() && $('hint-line')?.hidden !== false,
    },
  });
  slots.register('street', streetGame);
  gameEvents.on('clip:posted', detail => comms.event('clip', detail)); // the phone hears it as 'clip'
  // endregion street



  // region feel
  feel = createFeel({ events: gameEvents, scene, getCar: () => vehicleSystem.driving?.vehicle || null,
    getCars: () => traffic.sim?.cars || [], getCruisers: () => police?.cruisers || [],
    low: () => isLowEnd(gfx.preset.id), reduced: () => REDUCED.matches,
    teach: {
      due: () => touchOptions && !touchOptions.value.slideTold && !wanted.stars,
      show: () => story.showNarrative(words('Hold Space while you steer to slide. Let go for a boost.',
        `Hold ${touchOptions.value.drive === 'pedals' ? 'Slide' : 'Brake'} while you steer to slide. Let go for a boost.`,
        'Hold LB while you steer to slide. Let go for a boost.'), 'dialogue', { topic: 'drive' }),
      done: () => touchOptions.set('slideTold', true),
    } });
  gameEvents.on('flow:bank', ({ pay }) => { state.money += pay; });
  haptics = createHaptics({ events: gameEvents, enabled: () => touchOptions?.value.buzz !== false });
  // endregion feel



  if (DEBUG) window.__ncGameplay = { vehicleSystem, combat, playerVehicles, heists, peds, player, state, enterVehicle, exitVehicle, updateVehicle, updateCombat, fireWeapon, toggleWeapon, vitals, vitalsStep, inject, commerce, gunPickups, injections, lookForGuns };
}
function resetMotion() {
  session.held.clear();
  for (const key of Object.keys(keys)) keys[key] = false;
  vel.set(0,0,0); vy = 0;
}
function enterVehicle(vehicle) {
  if (vehicleSystem.driving || carAccess().target !== vehicle) return;
  if (!playerVehicles.list.includes(vehicle)) {
    vehicle = takeTraffic(traffic, vehicle, playerVehicles.list);
    if (!vehicle) return;
    if (isBike(vehicle)) riderFalls(vehicle, 3); // pulled off, not vanished
    playerVehicles.sync();
  }
  const result = vehicleSystem.enter(vehicle, { x: camera.position.x, z: camera.position.z });
  if (!result.ok) { story.showNarrative(result.reason); return; }
  jobs?.applyUpgrades(vehicle); // jobs-economy: garage upgrades follow the player into any car
  resetMotion();
  camera.position.set(vehicle.x-7*Math.sin(vehicle.heading),4.2,vehicle.z-7*Math.cos(vehicle.heading));
  camera.lookAt(vehicle.x,1.1,vehicle.z);
  player.x = vehicle.x; player.z = vehicle.z;
  vehicle.occupied = false; // The original driver is gone, including on re-entry.
  updateHUD();
  story.showNarrative((result.stolen ? `You stole the ${nounOf(vehicle)}. ` : 'Driver seat. ') +
    words('W/S accelerate/reverse · A/D steer · Space brake · E exit.',
      'Left stick drives · right stick steers · Jump / Brake brakes · Exit gets you out.',
      'RT accelerates · LT brakes and reverses · left stick steers · LB handbrake · A exits.'));
  gameEvents.emit('vehicle:enter', { vehicle, stolen: result.stolen });
}
function exitPoint(v) {
  const people = [...npcList, ...peds.list].filter(n => !n.incapacitated).map(n => (n.holder || n.obj).position);
  return safeExit(v, exitOffsets(v), solidWalls(), playerVehicles.list, traffic.sim?.cars || [], people);
}
function exitVehicle(respawn = false, quiet = false) {
  const v = vehicleSystem.driving?.vehicle; if (!v) return;
  if (Math.abs(v.speed)>1) return story.showNarrative('Brake to a stop before exiting');
  const result = vehicleSystem.exit(v, player, () => respawn ? PLAYER_SPAWN : exitPoint(v));
  if (!result.ok) { story.showNarrative(result.reason); return; }
  resetMotion();
  camera.position.set(result.position.x, GROUND + EYE, result.position.z);
  camera.lookAt(v.x,GROUND + EYE,v.z);
  player.x = result.position.x; player.z = result.position.z;
  if (!quiet) story.showNarrative('Exited safely. On-foot controls restored.');
  gameEvents.emit('vehicle:exit', { vehicle: v });
}
// Somebody ran under the car: they get up again (js/pedestrian-impact.js). Costs heat if it was seen, never money.
function ranInto({ target, type, x, z, impact, counts }) {
  gameEvents.emit('vehicle:person', { impact, x, z });
  if (!counts) return;
  const officer = !!target.police, report = assessCrime({ type }, { x, z, officerVictim: officer });
  const outcome = applyCrimeReport(type, report, { x, z, targetId: target.id, officer });
  state.rep.notoriety = clamp(state.rep.notoriety + 2, 0, 99);
  story.updateRep();
  story.showNarrative((officer ? 'You knocked down an officer. ' : 'You knocked somebody down. ') + (outcome === 'seen' ? 'The police saw it.'
    : outcome === 'reported' ? 'A witness is calling the police.' : 'They got away with a scare.'));
  gameEvents.emit('crime', { type, x, z, witnessed: report.seen, reported: report.reported });
}
// ---- motorcycles (js/motorcycle.js): riders can be shot off and come off in a crash, the player too ----
const falls = [];           // decided in the middle of a crash, done when the step is over
let tumble = null, riderCount = 0;
/** Whoever rides a motorcycle in the traffic, as somebody to aim at. */
function riders() {
  const out = [];
  traffic?.sim?.cars.forEach((bike, i) => {
    if (!isBike(bike)) return;
    if (!bike.rider) combat.register('rider-' + riderCount, bike.rider = { id: 'rider-' + riderCount++, name: 'The rider', health: 100, bike });
    bike.rider.holder = traffic.cars[i].holder;
    out.push(bike.rider);
  });
  return out;
}
/** A walker nobody sees takes the rider's place and falls. Returns who, or null when the crowd has nobody to spare. */
function riderFalls(bike, impact, { health = 100, dead = false } = {}) {
  const view = spareWalker(peds.list, player, p => p.holder.visible && lineOfSight(player, p.holder.position));
  if (!view) return null;
  const fx = Math.sin(bike.heading), fz = Math.cos(bike.heading);
  view.holder.position.set(bike.x, 0, bike.z); view.holder.rotation.y = view.yaw = bike.heading;
  Object.assign(view, { health, dead });
  peds.sim.relocate(view.route, (x, z) => Math.hypot(x - bike.x, z - bike.z) < 50); // so they walk on from here
  knockDown(view, fx, fz, Math.random() < .5 ? -1 : 1, impact);
  return view;
}
/** A rider in the traffic comes off; the motorcycle slides on alone and can be taken. */
function unseat(car, impact, how) {
  const { v, hx, hz } = car, bike = dropFromTraffic(traffic, car, playerVehicles.list);
  if (!bike) return null;
  tipOver(bike, hx * v, hz * v, Math.random() < .5 ? -1 : 1);
  playerVehicles.sync();
  return riderFalls(bike, impact, how);
}
function bikeCrash({ type, impact, vehicle, car }) {
  if (isBike(vehicle) && throwsRider(impact, { scrape: type === 'vehicle-scrape' })) falls.push({ impact });
  if (car && isBike(car) && traffic.sim?.cars.includes(car) && throwsRider(impact + 3)) falls.push({ impact, car });
}
function comeOff(before) {
  for (const { impact, car } of falls.splice(0)) {
    if (!car) { fallOff(before, impact); continue; }
    const target = traffic.sim.cars.includes(car) && unseat(car, impact);
    if (target) ranInto({ target, type: 'ped-hit', x: car.x, z: car.z, impact, counts: true });
  }
}
/** The player flies on where the motorcycle stopped. */
function fallOff({ heading, speed }, impact) {
  const v = vehicleSystem.driving?.vehicle;
  if (!v) return;
  const fx = Math.sin(heading) * Math.sign(speed || 1), fz = Math.cos(heading) * Math.sign(speed || 1), side = Math.random() < .5 ? -1 : 1;
  const ways = [5, 3.5, 2.4].map(far => [fx * far * Math.min(1, impact / 14), fz * far * Math.min(1, impact / 14)]);
  const people = [...npcList, ...peds.list].filter(n => !n.incapacitated).map(n => (n.holder || n.obj).position);
  const spot = safeExit(v, [...ways, ...exitOffsets(v)], solidWalls(), playerVehicles.list, traffic.sim?.cars || [], people) ?? { x: v.x, z: v.z };
  const { vx, vz } = { vx: Math.sin(v.heading) * v.speed, vz: Math.cos(v.heading) * v.speed };
  vehicleSystem.exit(v, player, () => spot);
  tipOver(v, vx, vz, side);
  resetMotion(); playerVehicles.sync();
  camera.position.set(spot.x, GROUND + EYE, spot.z);
  camera.lookAt(spot.x + fx, GROUND + EYE - .25, spot.z + fz);
  tumble = { t: 0, side };
  const hurt = jobs ? jobs.absorb(fallDamage(impact)) : fallDamage(impact);
  if (!untouchable()) state.health = Math.max(1, state.health - hurt);
  sfx.hurt(); updateHUD();
  story.showNarrative('You came off the motorcycle. ' + words('E gets you back on.', 'Tap Use to get back on.', 'A gets you back on.'));
  gameEvents.emit('vehicle:exit', { vehicle: v });
}
function stepTumble(dt) {
  const down = tumbleAt(tumble.t += dt);
  if (down === null) return standUp();
  camera.position.y = GROUND + EYE - 1.3 * down;
  camera.rotation.z = REDUCED.matches ? 0 : tumble.side * .9 * down;
}
function standUp() {
  if (!tumble) return;
  tumble = null; vy = 0; camera.rotation.z = 0; camera.position.y = GROUND + EYE;
}
function updateVehicle(dt) {
  if (!vehicleSystem || session.blocked || session.panel) return;
  // A car that was run into rolls on, also after the driver got out.
  if (playerVehicles.list.some(c => c.push)) {
    stepShoves(playerVehicles.list, dt, roomFor(solidWalls(), playerVehicles.list, traffic.sim?.cars || []));
    playerVehicles.sync();
  }
  if (!vehicleSystem.driving) return;
  const v = vehicleSystem.driving.vehicle;
  const before = {x:v.x,z:v.z,heading:v.heading,speed:v.speed}, walls = solidWalls();
  const own={forward:keys.f,back:keys.b,left:keys.l||session.held.has('ArrowLeft'),right:keys.r||session.held.has('ArrowRight'),brake:session.held.has('Space'),
    steer:-(session.axes.move.x+session.axes.look.x)}; // + is left
  const input=steerHelp(v, own, dt);
  if(input.brake && !own.brake) input.assisted=true; // the help brakes for a corner: that is no slide
  driveStep(vehicleSystem, input, dt, { walls, parked: playerVehicles.list, traffic: traffic.sim?.cars || [], bump: (...hit) => traffic.sim?.bump?.(...hit) });
  if (falls.length) comeOff(before);
  if (vehicleSystem.driving?.vehicle !== v) return;
  sweepPeople(before, v, peds.list, lineOfSight, ranInto);
  if (Math.abs(v.speed) > 2 && crossedRedSignal(before, v, traffic.sim)) roadViolation = 'signal';
  player.x = v.x; player.z = v.z; playerVehicles.sync();
  chaseView(v, dt);
}
function toggleWeapon() {
  if (venues?.current || venues?.loading) return;
  if (!started || session?.blocked) return;
  const equipped = combat.equip(); $('crosshair').classList.toggle('combat-hit', equipped);
  story.showNarrative(!equipped ? 'Weapon holstered.' : combat.weapons[combat.active].label + (combat.melee ? words(' equipped. Get close; F or click swings.',
    ' equipped. Get close and tap Swing.', ' equipped. Get close; RT swings.') : words(
    ' equipped. Aim with the camera; F or click fires. R reloads.',
    ' equipped. Aim with the right stick. Tap Fire to shoot, Reload to reload.',
    ' equipped. Aim with the right stick. RT fires, X reloads.')));
  updateHUD();
}
function reload(){if(!vehicleSystem.driving && !session.blocked && combat.reload()) gameEvents.emit('weapon:reload');}
// ---- where a shot goes ----
const _muzzle = new THREE.Vector3(), _aim = new THREE.Vector3();
/** Follows a shot until a wall or the street stops it: { at, wall } with wall null for open sky. */
function shotEnd(from, way, range, step = .2) {
  for (let d = step; d <= range; d += step) {
    const x = from.x + way.x * d, y = from.y + way.y * d, z = from.z + way.z * d;
    const floor = onRoad(x, z) ? 0.02 : GROUND + 0.01;
    if (y <= floor) return { at: { x, y: floor, z }, wall: { kind: 'ground' } };
    const w = (colliderGrid?.near(x, z) ?? colliders).find(c => Math.abs(x - c.x) < c.hx && Math.abs(z - c.z) < c.hz);
    if (!w) continue;
    // Out through the side it came in by.
    const ox = Math.max(0, w.hx - Math.abs(x - w.x)), oz = Math.max(0, w.hz - Math.abs(z - w.z));
    const back = Math.min(way.x ? ox / Math.abs(way.x) : Infinity, way.z ? oz / Math.abs(way.z) : Infinity, step);
    const side = (way.x ? ox / Math.abs(way.x) : Infinity) < (way.z ? oz / Math.abs(way.z) : Infinity);
    return { at: { x: x - way.x * back, y: y - way.y * back, z: z - way.z * back }, wall: { normal: side ? { x: -Math.sign(way.x), y: 0, z: 0 } : { x: 0, y: 0, z: -Math.sign(way.z) } } };
  }
  return { at: { x: from.x + way.x * range, y: from.y + way.y * range, z: from.z + way.z * range }, wall: null };
}
/** The player's own shot: from the muzzle in the picture to the person hit, or on to a wall. Returns how that wall sounds. */
function showShot(target, yaw, range) {
  const from = gear.muzzle(_muzzle);
  if (!from) return null;
  if (target) { policeFx?.spawn(from, { x: target.x, y: 1.35, z: target.z }, { hit: true, flash: false }); return null; }
  const pitch = camera.rotation.x, pellets = combat.active === 'dusk' ? 5 : 1;
  let sound = null;
  for (let i = 0; i < pellets; i++) {
    const spread = pellets > 1 ? .07 : .008, y = yaw + (Math.random() - .5) * spread, p = pitch + (Math.random() - .5) * spread;
    _aim.set(-Math.sin(y) * Math.cos(p), Math.sin(p), -Math.cos(y) * Math.cos(p));
    const { at, wall } = shotEnd(camera.position, _aim, range);
    policeFx?.spawn(from, at, { wall, flash: false });
    if (wall && at.y < 9) sound ??= heard(at, player, camera.rotation.y); // roofs: no height known
  }
  return sound;
}
/** Somebody else's shot: what is seen of it, and the bang from there. A burst comes in one frame and is heard one by one. */
function shotSeen(from, to, { hit = false, wall = null, gun = 'officer', nth = 0 } = {}) {
  policeFx?.spawn(from, to, { hit, wall });
  const where = heard(from, player, camera.rotation.y);
  where.delay += nth * .1;
  gameEvents.emit('shot:heard', { gun, where });
}
/** Someone fires at the player. A miss goes past and hits what is behind. */
function showShotAt(from, hit, gun, nth) {
  if (hit) return shotSeen(from, { x: player.x, y: 1.2, z: player.z }, { hit, gun, nth });
  const side = Math.random() < .5 ? -1 : 1, off = .6 + Math.random() * .8;
  _aim.set(player.x - from.x, 1.3 + Math.random() * .5 - from.y, player.z - from.z);
  const flat = Math.hypot(_aim.x, _aim.z) || 1, x = _aim.x, z = _aim.z;
  _aim.x += side * off * -z / flat; _aim.z += side * off * x / flat; _aim.normalize();
  const { at, wall } = shotEnd(from, _aim, flat + 30);
  shotSeen(from, at, { wall, gun, nth });
}
/** The mouse wheel, a swipe on Equip, or the pad's left: the next of the weapons carried, taken out if none is. */
function switchWeapon(step) {
  if (!started || session?.blocked || session?.panel || dialogueOpen || heistUI.isOpen() || heists.isBusy() || vehicleSystem.driving
    || venues?.current || venues?.loading || crewNet?.riding || crewNet?.down || tumble) return false;
  if (!combat.equipped) return toggleWeapon(), true;
  if (commerce.carried.length < 2) return false;
  commerce.selected = nextCarried(commerce, step); // saved with the next save
  combat.select(commerce.selected); trigger = false; sfx.click(); updateHUD();
  return true;
}
let gunHere = null; // at the player's feet while the hands are full
/** Guns lying about: walking over one keeps it, in the hand if a gun is out already. The fourth one is a swap, so that asks first. */
function lookForGuns(dt) {
  // The tip waits for the first steps and while a hint shows: on a phone it would cover the way to the first contract.
  const found = gunPickups?.update(dt, player, commerce, started && !vehicleSystem.driving && !venues.current && !venues.loading && !crewNet?.riding && !crewNet?.down, moved && $('narrative').hidden && $('hint-line').hidden);
  if (found?.near) story.showNarrative('Something is glowing nearby. Someone left a weapon.');
  findInjection(dt);
  gunHere = found?.taken && commerce.carried.length >= CARRY_LIMIT ? found.taken : null;
  if (found?.taken && !gunHere) takeGun(found.taken);
}
function findInjection(dt) {
  const room = commerce.bag.shot < SUPPLIES.shot.limit, found = injections?.update(dt, player, {},
    room && started && !vehicleSystem.driving && !venues.current && !venues.loading && !crewNet?.riding && !crewNet?.down, false);
  if (!found?.taken) return;
  const { bag } = commerce;
  commerce.bag = { ...bag, shot: bag.shot + 1 };
  if (!saveGame()) { commerce.bag = bag; return; }
  injections.take(found.taken);
  sfx.money(); updateHUD();
  story.showNarrative('Adrenaline injection found. ' + words('Press J', 'Tap Inject', 'Pull LT') + ' and nothing hurts you for 30 seconds.');
}
function inject() {
  if (!started || session?.blocked || session?.panel || dialogueOpen || crewNet?.down || !commerce.bag.shot) return;
  if (vitals.immune) return story.showNarrative('The last injection still works.');
  story.showNarrative(shopPurchase('consume', 'shot').message);
}
// Once a frame while the game runs.
function vitalsStep(dt) {
  if (crewNet?.down) return vitals.reset();
  const was = vitals.immune;
  state.health += vitals.update(dt, state.health);
  if (was && !vitals.immune) story.showNarrative('The injection wears off.');
  showHealth();
}
function takeGun(view) {
  const { id } = view, { equipment, selected, carried } = commerce;
  commerce.equipment = Object.keys(combat.weapons).filter(w => w === id || equipment.includes(w));
  const left = carry(commerce, id); commerce.selected = id; gunHere = null;
  if (!saveGame()) { Object.assign(commerce, { equipment, selected, carried }); return; }
  gunPickups.take(view); combat.select(id); sfx.money(); updateHUD();
  story.showNarrative(pickupText(id) + (left ? ` Your ${combat.weapons[left].label} is kept at ${buildingName(ARMORY)}.` : '') + (combat.equipped ? '' : words(' Press Q to take it out.', ' Tap Equip to take it out.', ' Press Y to take it out.')));
}
let trigger = false; // held down (on touch: by which finger), the automatic guns go on
for (const type of ['mouseup', 'pointerup', 'pointercancel', 'blur']) addEventListener(type, event => { if (trigger === true || event.pointerId === trigger || type === 'blur') trigger = false; });
addEventListener('keyup', event => { if (event.code === 'KeyF') trigger = false; });
function pullTrigger(finger = true) { trigger = finger; fireWeapon(); }
function keepFiring() {
  if (combat?.equipped && combat.weapons[combat.active].auto && !combat.cooldown && !combat.remaining && !vehicleSystem.driving) fireWeapon();
}
function fireWeapon() {
  if (venues?.current || venues?.loading) return;
  if (!started || session?.blocked || dialogueOpen || heistUI.isOpen()) return;
  if (!combat.equipped) { const held = combat.weapons[combat.active].label.toLowerCase(); story.showNarrative(words(`Press Q to equip the ${held} first.`, 'Tap Equip first.', `Press Y to equip the ${held} first.`)); return; }
  if (crewNet?.down || tumble) return;
  if (vehicleSystem.driving || crewNet?.riding) { story.showNarrative('Holster while driving. Exit the vehicle to aim.'); return; }
  const everyone = aimTargets();
  const { yaw, targets } = helpsAim() ? helpAim(everyone) : { yaw: camera.rotation.y, targets: everyone };
  const result = combat.fire({ x: player.x, z: player.z, yaw, targets, blocked: session.blocked,
    losBlocked: target => !lineOfSight(player, target, 0.4) });
  const { cooldown, range } = combat.weapons[combat.active];
  const shot = result.hit && everyone.find(p => p.id === result.id);
  if (shot?.bike) unseat(shot.bike, Math.max(6, shot.bike.v), shot);
  if (crewNet && result.ok) {
    crewNet.fired(combat.active, yaw + Math.PI, result.peer);
    if (result.hit && !result.peer) crewNet.hitOfficer(result.id, combat.weapons[combat.active].damage);
  }
  if (combat.melee) gameEvents.emit('weapon:swing', { ...result, weight: cooldown });
  else {
    const target = result.hit && everyone.find(p => p.id === (result.id ?? result.peer));
    const wall = result.ok ? showShot(target, yaw, range) : null;
    gameEvents.emit('weapon:fire', { ...result, gun: combat.active, wall });
    if (result.ok) wantedGame.shot(); // after the crime it may have caused; a miss is heard too
  }
  if (result.hit) {
    $('crosshair').classList.add('combat-hit'); setTimeout(()=>$('crosshair').classList.remove('combat-hit'),130);
    const report = lastCrimeReport?.id === result.id ? lastCrimeReport.report : null;
    const policeNote = !report ? '' : report.seen ? ' Police are responding.'
      : report.reported ? ' A witness is calling the police.' : ' No police report.';
    if (result.peer) story.showNarrative('You hit ' + crewNet.nameOf(result.peer) + '.');
    else story.showNarrative((shot?.bike ? (result.incapacitated ? 'You shot the rider dead.' : 'You shot the rider off the motorcycle.') : result.incapacitated ? 'Target down.'
      : result.nonLethal ? (result.melee ? 'You hit' : 'You shot') + ' a contact. They run, then hunt you for three minutes.'
      : 'Hit confirmed · target health '+result.health) + policeNote);
  } else if (result.reason === 'R · Reload') { gameEvents.emit('weapon:empty'); reload(); } // an empty gun reloads itself
  else if (!result.ok && result.reason !== 'Recharging') story.showNarrative(result.reason);
}
// ---- wanted-police: chase step and BUSTED ----
const _fwd = new THREE.Vector3();
function inView(x, z) { // cruisers spawn outside this cone, so they never pop in on screen
  camera.getWorldDirection(_fwd);
  const dx = x - camera.position.x, dz = z - camera.position.z, len = Math.hypot(dx, dz) || 1, f = Math.hypot(_fwd.x, _fwd.z) || 1;
  return (dx * _fwd.x + dz * _fwd.z) / (len * f) > 0.4;
}
// Walls block police sight. Used for cruiser pursuit, on-foot responders and crime witnesses.
// Shots pass a finer step, so a thin wall is not stepped over.
function lineOfSight(a, b, step = 1.5) {
  const dx = b.x - a.x, dz = b.z - a.z;
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / step));
  const walls = colliderGrid ? null : colliders;
  for (let i = 1; i < steps; i++) {
    const t = i / steps, x = a.x + dx * t, z = a.z + dz * t;
    const near = colliderGrid ? colliderGrid.near(x, z) : walls;
    if (near.some(w => Math.abs(x - w.x) < w.hx && Math.abs(z - w.z) < w.hz)) return false;
  }
  return true;
}
function updatePolice(dt) {
  const obstacles = [
    ...(traffic.sim?.cars || []),
    ...playerVehicles.list.filter(vehicle => !vehicle.playerDriving),
  ];
  if (performance.now() > policeNightAt) { policeNightAt = performance.now() + 500; policeNight = skyAt(state.minutes, policeSky).night; }
  const losBlocked = (a, b) => !lineOfSight(a, b);
  const driving = vehicleSystem.driving?.vehicle || null;
  const playerSpeed = driving ? Math.abs(driving.speed || 0) : Math.hypot(vel.x, vel.z);
  const air = policeAir?.update(dt, {
    stars: wanted.stars,
    player: { x: player.x, y: 0, z: player.z, speed: playerSpeed, driving: !!driving, health: state.health },
    losBlocked, radio: !!police?.seen,
  });
  if (air?.lost) story.showNarrative('The helicopter lost you. Get away from the light and stay out of sight.', 'objective');
  const airCount = air?.count ?? policeAir?.count ?? 0;
  if (airCount > lastAirCount) story.showNarrative('Police helicopter inbound · break line of sight', 'objective');
  lastAirCount = airCount;
  let nth = 0;
  for (const shot of air?.shots || []) {
    const from = shot.from || shot.heli || { x: player.x, y: 28, z: player.z };
    showShotAt({ x: from.x, y: from.y ?? 26, z: from.z }, shot.hit, 'helicopter', nth++);
    gameEvents.emit('police:shot', { source: 'helicopter', hit: shot.hit, damage: shot.damage });
    if (shot.hit) { damagePlayer(shot.damage, 'Police helicopter'); if (!wanted.stars) break; }
  }
  wantedGame?.update(dt, {
    player, driving, speed: playerSpeed,
    inView, obstacles, losBlocked, seenByAir: !!air?.seen,
    night: policeNight, armed: !!combat?.equipped && !vehicleSystem.driving, strict: policeStrict(),
    patrols: peds.list.filter(v => v.police), civilians: peds.list,
  });
  // Gunfire: active officers with a clear view aim, then fire bursts. Surrender still
  // works: a player standing still with the gun away is arrested, not shot.
  if (wanted.stars >= 2 && !wantedGame?.yields) {
    const shooters = shootersOf(police?.officers?.list || []);
    const fire = policeCombat?.update(dt, {
      stars: wanted.stars, officers: shooters,
      player: { x: player.x, z: player.z, driving: !!driving, speed: playerSpeed, health: state.health },
      losBlocked,
    });
    let nth = 0;
    for (const shot of fire?.shots || []) {
      const from = shot.from || shot.officer || { x: player.x, z: player.z };
      showShotAt(shot.officer?.view?.sidearm?.muzzle(new THREE.Vector3()) ?? { x: from.x, y: 1.35, z: from.z }, shot.hit, 'officer', nth++);
      gameEvents.emit('police:shot', { source: 'officer', hit: shot.hit, damage: shot.damage });
      if (shot.hit) { damagePlayer(shot.damage, 'Officer gunfire'); if (!wanted.stars) break; }
    }
  } else {
    policeCombat?.reset();
  }
}
function updateCitations(dt) {
  // Nobody writes tickets on a timed lap; one already asked for keeps the lap from starting.
  const vehicle = lap.running ? null : vehicleSystem.driving?.vehicle;
  const limit = vehicle ? limitAt(vehicle.x, vehicle.z) : undefined;
  let officer, distance = 26;
  if (vehicle && !tickets.pending && (roadViolation || Math.abs(vehicle.speed) > limit)) {
    for (const npc of peds.list) {
      if (!npc.police || npc.incapacitated) continue;
      const pos = npc.holder.position;
      const nearby = Math.hypot(pos.x - player.x,pos.z - player.z);
      if (nearby >= distance) continue;
      let visible = true;
      for (let t = .15; t < 1; t += .15) {
        const x = pos.x + (player.x-pos.x)*t, z = pos.z + (player.z-pos.z)*t;
        if (colliderGrid?.near(x,z).some(wall => Math.abs(wall.x-x) < wall.hx && Math.abs(wall.z-z) < wall.hz)) {
          visible = false; break;
        }
      }
      if (visible) { officer = npc; distance = nearby; }
    }
  }
  const result = tickets.update(dt, {speed: vehicle?.speed ?? Math.hypot(vel.x,vel.z), driving: Boolean(vehicle),
    heat: wanted.heat, violation: roadViolation, officer, player, limit});
  if (result?.type === 'pull-over') story.showNarrative(result.label + ' · An officer is following you. Pull over and stop.', 'objective');
  if (result?.type === 'evaded') {
    wanted.set(Math.max(wanted.heat, 22));
    story.showNarrative('You evaded a traffic stop. Police are pursuing you.', 'objective');
  }
  if (result?.type === 'ticket') {
    const fine = Math.min(result.fine, Math.max(0, Math.floor(state.money)));
    state.money -= fine;
    citations = [...citations, {rule: result.rule, day: state.day, fine}].slice(-20);
    story.showNarrative(result.label + ' ticket · $' + fine + ' deducted.', 'objective');
    saveGame();
    updateHUD();
  }
}
function detain() {
  const fine = detainedFine(state.money, wanted.stars); state.money -= fine;
  if (ROOM) heists.cancel(); // the crew carries on
  else if (heists.activeId) handleHeistResult(heists.fail('Busted by the police'));
  jobs?.fail('detained'); // a running street job ends as a failure before the sheet is wiped
  if (!ROOM) { wanted.reset('detained'); police.clear(); policeAir?.clear(); policeCombat?.reset(); lastAirCount = 0; }
  calmNpcs(npcList); standUp();
  if (vehicleSystem.driving) { vehicleSystem.driving.vehicle.speed = 0; exitVehicle(true, true); }
  const door = doors.find(d => d.file === 'Police_Station');
  camera.position.set(door.x, GROUND + EYE, door.z); player.x = door.x; player.z = door.z; vy = 0;
  wantedUI.showScreen('detained', 'Fine $' + fine + ' · released at South Precinct');
  story.showNarrative('BUSTED · fine $' + fine + '. Released at South Precinct.');
  gameEvents.emit('police:detained', { fine }); updateHUD();
  saveGame(); // a reload must not bring the stars or the fine back
}
// One star: a fine on the spot, and play goes on where it is. The officer walks off by himself.
function fined() {
  const amount = spotFine(state.money, wantedGame?.hurt); state.money -= amount;
  if (!ROOM) { wanted.reset('reset'); policeAir?.clear(); policeCombat?.reset(); lastAirCount = 0; }
  story.showNarrative(amount ? 'Fined $' + amount + '. You are free to go.' : 'Let off with a warning. You are free to go.', 'objective');
  gameEvents.emit('police:fined', { amount }); updateHUD();
  saveGame(); // a reload must not bring the star or the fine back
}
function flatlinePlayer() {
  standUp();
  if (crewNet) return crewNet.goDown();
  if (heists.activeId) handleHeistResult(heists.fail('Incapacitated by police'));
  vitals.reset(); state.health=50; state.money=Math.max(0,state.money-100); jobs?.fail('flatlined'); wanted.reset('flatlined'); police?.clear(); policeAir?.clear(); policeCombat?.reset(); lastAirCount=0; calmNpcs(npcList);
  wantedUI.showScreen('flatlined','Medical fee $100 · you wake in a clinic'); gameEvents.emit('police:flatlined'); // wanted-police
  if (vehicleSystem.driving) { vehicleSystem.driving.vehicle.speed=0; exitVehicle(true); }
  camera.position.set(PLAYER_SPAWN.x,GROUND+EYE,PLAYER_SPAWN.z);
  story.showNarrative('WASTED · you wake in a clinic. Medical fee $100.');
  saveGame(); // as in detain()
}
function damagePlayer(amount, label) {
  if (!(amount > 0) || (session?.blocked && !ROOM) || crewNet?.down) return false;
  if (untouchable()) return false;
  state.health = clamp(state.health - amount, 0, 100);
  if (label) story.showNarrative(label + ' · −' + amount + ' HP');
  sfx.hurt();
  if (state.health <= 0) flatlinePlayer();
  return true;
}
// paused: nobody moves, reloads or cools down, but poses and the weapon's visibility stay right.
function updateCombat(dt, paused) {
  if (!combat) return;
  if (!paused) { combat.tick(dt); policeCooldown = Math.max(0, policeCooldown-dt); lookForGuns(dt); }
  if (paused) trigger = false; else if (trigger) keepFiring();
  gear.update(combat,!vehicleSystem.driving && !paused,dt);
  const neighbors = [...peds.list, ...npcList, ...crew.list.filter(v => v.used)];
  for (const view of neighbors) {
    if (view.knockdown) { if (!paused) advanceKnockdown(view, dt, collide, REDUCED.matches); continue; }
    pose(view,dt,scene);
    if(paused || view.incapacitated) continue;
    const attacking=moveActor(view,view.def || view.route,player,combat.heat,dt,collide,traffic.sim?.cars,neighbors);
    const pos=(view.holder || view.obj).position;
    pos.y=onStreet(pos) ? 0 : GROUND;
    if (view.ring) view.ring.visible=!view.intent;
    if (attacking && policeCooldown<=0 && !(view.police && wantedGame?.yields)) {
      const cost=view.police ? 8 : 5;
      policeCooldown=2.4; // A patrol only stuns: his pulses alone never put the player down.
      if (!untouchable()) state.health=clamp(state.health-cost,view.police?Math.min(5,state.health):0,100);
      story.showNarrative((view.police?'Patrol stun pulse':'Counterattack')+' · −'+cost+' HP'
        +(view.police && wanted.stars && !vehicleSystem.driving ? ' · To give up, stand still with the gun away' : '')); sfx.hurt();
      if (state.health<=0) flatlinePlayer();
    }
  }
}

// ---- story wiring ----
import { createStory } from './story.js';
// core-feel: priority toast queue; news has its own ticker element (never #narrative)
const toasts = createToasts({ narrative: $('narrative'), ticker: $('news-ticker') });
const story = createStory({
  $, clamp, state, DIALOGUE, sfx, toasts, advanceTime, updateHUD,
  getControls: () => controls, isStarted: () => started,
  setDialogueOpen: v => { dialogueOpen = v; }, isDialogueOpen: () => dialogueOpen,
  getStoryDirector: () => director,
  getHeistStatus: id => heists.get(id)?.status,
  onHeist: id => {
    if (ROOM) { story.showNarrative('In a crew room the host picks the contract: phone, Crew.'); return; }
    if (heists.get(id)?.status === 'complete') { story.showNarrative('Already paid. Another fixer has work.'); return; }
    if (!heists.accept(id)) { contractNote('Finish or abandon your active contract first.', 'dialogue'); return; }
    const h = heistById(id);
    if (!h) return;
    metInPerson = true;
    if (propertyTarget?.name === h.fixer) setWaypoint(null); // you are standing with them
    contractAccepted(h);
    $('skip-voicemail')?.click(); // you just heard it from them
  },
  onBeforeOpen: () => session?.beforeDialogue(),
  onAfterClose: () => {
    // Taking a job from the fixer in person goes straight on to the plan.
    const meet = metInPerson && heists.stage()?.kind === 'prepare' && streetTask();
    metInPerson = false;
    if (meet) handleHeistResult(heists.begin(player.x, player.z, heistContext()));
    if (started && !dialogueOpen && !heistUI.isOpen()) session?.resume(); // no plan talk opened: back to the city
  },
  onQuestion(name) {
    // After the fixer's hello has been queued (js/ai-media.js reads the panel a moment later).
    setTimeout(() => { if (dialogueOpen) media?.audio?.say(['conv.' + name.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '.trust'], { priority: 'dialogue' }); }, 0);
  },
  onChoice(npc, text, memory) {
    media?.audio?.stopVoice('dialogue'); // an answer cuts off the question still being read
    if (npc === MARA.name) { caseState.learn('walk'); caseState.learn('talk'); }
    const job = HEISTS.find(h => h.fixer === npc);
    if (job && memory && caseState.choose(job.id, memory)) gameEvents.emit('story:choice', { heist: job.id, memory });
    director?.remember('dialogue', npc + ': ' + text);
    if (progression.award('contact', npc, state.day)) {
      if (progression.has('goodwill')) { awardRep({community: 2}); story.updateRep(); }
      saveGame();
    }
  },
  onSay: (text, name) => easterEggs?.phrase(text, name),
});
let easterStorage = null;
try { easterStorage = localStorage; } catch { /* storage is optional */ }
easterEggs = createEasterEggSystem({ storage: easterStorage, onUnlock: handleEasterEgg });
cheats = createCheatSystem({ storage: easterStorage });
// Dialogue reads the director lazily, so it is ready before the player enters.
const CUR = String.fromCharCode(36);
// core-feel: the free 1-4 work/hustle/scavenge/rest actions were removed; money comes from contracts.

// Gameplay keyboard input is owned by game-session.js. Do not add parallel global shortcuts.
// The only writer of #interact-prompt: it decides once per frame and touches the DOM on change.
function promptText() {
  if (!started || session.blocked || session.panel || dialogueOpen || heistUI.isOpen()) return null;
  if (heists.isBusy()) return null; // the heist HUD owns progress
  if (crewNet?.down) return null;
  if (crewNet?.riding) return Math.abs(crewNet.lift?.speed || 0) < 3 ? words('Press E', 'Tap Use', 'Press A') + ' to get out' : null;
  const driving = !!vehicleSystem.driving, block = ringBlock();
  if (streetTask()) return ringPrompt(null);
  if (block && driving) return ringPrompt(block);
  const use = words('Press E', 'Tap Use', 'Press A');
  if (driving) {
    const v = vehicleSystem.driving.vehicle;
    if (say() === true && Math.abs(v.speed) > 4) return null; // on a phone the line would sit there all drive
    return Math.abs(v.speed)>1 ? 'Brake before exiting' : exitPoint(v) ? words('Press E to exit', 'Tap Exit to get out', 'Press A to exit') : 'Move to a clear spot to exit';
  }
  const ride = crewNet?.offer(camera.position);
  if (ride) return `${use} to ride with ${ride.name}`;
  if (venues.near) return null; // the venue panel speaks at a door
  const place = !block && outerPlace();
  if (place) { const { action, price } = places.offer(place.id, state.day, wanted); return `${use} to ${action}${price ? ` · $${price}` : ''}`; }
  const hidden = !block && secretHere();
  if (hidden) return use + (hidden.type === 'chalk' ? ' to read the chalk' : ' to press the button');
  if (gunHere) return `${use} to swap your ${combat.weapons[commerce.selected].label} for the ${combat.weapons[gunHere.id].label}`;
  const { target, reason } = carAccess();
  if (target) return use+(target.occupied?' to steal occupied ':' to enter parked ')+nounOf(target);
  if (block) return ringPrompt(block);
  if (nearby) return use+' to talk to ' + nearby.def.name;
  return reason || null;
}
function updatePrompt() {
  const prompt = $('interact-prompt'), text = promptText();
  if (text) setText(prompt, text);
  if (prompt.hidden !== !text) prompt.hidden = !text;
  // Touch: Use is there when it would do something (a door counts), and always in a car, where it gets you out.
  setText('interact', vehicleSystem.driving && !(text?.startsWith('Tap Use')) ? 'Exit' : 'Use');
  document.body.classList.toggle('can-use', (!!text?.startsWith('Tap') && !(vehicleSystem.driving && wanted.stars)) || (!!venues.near && !vehicleSystem.driving));
}

// ---- crew rooms (js/net/) ----
function setupCrew(airViews) {
  realPolice = police;
  const cars = fleet ? createCruiserViews(scene, fleet) : { spawn: c => realPolice.views?.spawn(c) ?? null };
  const mirror = createPoliceMirror({ officers: crew, car: cars.spawn, heli: airViews.spawn });
  const hunt = createCrewPolice({ wanted, police: realPolice, combat: policeCombat, air: policeAir,
    hit: (...a) => crewNet.police.hit(...a), bust: (...a) => crewNet.police.bust(...a), tell: (...a) => crewNet.police.tell(...a) });
  const models = peds.peopleModels || [];
  crewViews = createCrewViews({ scene, models, vehicles: playerVehicles, me: () => crewNet?.me });
  police = mirror; // until the room says who is the host
  heists.restore({ progress: Object.fromEntries(HEISTS.map(h => [h.id, { status: 'available', stage: 0 }])) });
  let seat = null;
  try { seat = sessionStorage; } catch { /* the seat is lost with the page */ }
  crewNet = createCrew({ server: CREW_AT, code: ROOM, name: crewName(localStorageOrNull()), session: seat, bank: crewBank, views: crewViews, hunt, mirror, wanted, heists,
    onChange: () => { if (session?.panel === 'phone' && phoneUI?.page === 'crew') crewPageUI?.render(); },
    game: {
      say: (text, kind = 'objective') => story.showNarrative(text, kind),
      refused(reason) {
        const text = REASONS[reason] ?? REASONS.server;
        crewStart?.say(text); story.showNarrative(text);
        if (started) session.pause();
      },
      seated(id) { if (!started) { camera.position.x = PLAYER_SPAWN.x + (id - 2) * 1.6; player.x = camera.position.x; } },
      setPolice: mine => { police = mine ? realPolice : mirror; },
      where: () => ({ x: player.x, z: player.z }),
      self() {
        const v = vehicleSystem.driving?.vehicle, held = session.blocked || !!session.panel;
        return { x: player.x, z: player.z, y: v || crewNet.riding || venues.current ? 0 : Math.max(0, camera.position.y - GROUND - EYE), yaw: camera.rotation.y + Math.PI,
          v: held ? 0 : v ? v.speed : Math.hypot(vel.x, vel.z), hp: state.health, gun: combat.equipped && !v ? combat.active : null,
          in: venues.current?.door.file ?? null, car: v ? { id: v.id, model: v.model || 'NormalCar1', h: v.heading, hp: v.health ?? 100 } : null };
      },
      target: v => combat.register(v.id, v),
      tracer: (from, to, hit, color, gun) => shotSeen(from, to, { hit, gun }),
      damage: damagePlayer,
      slow: k => { if (vehicleSystem.driving) vehicleSystem.driving.vehicle.speed *= k; },
      bust: fine => { if (fine) fined(); else detain(); },
      pay(money_, rep) { state.money += money_; awardRep(rep); sfx.money(); story.updateRep(); updateHUD(); },
      jobChanged: () => onHeistChange(),
      fell(friends) {
        state.health = 0; combat.equip(false); resetMotion();
        if (vehicleSystem.driving) stepOutHere();
        camera.position.y = GROUND + 0.5;
        $('crew-down').hidden = false;
        $('crew-down').lastElementChild.textContent = friends ? 'A friend who stays close gets you back up.' : 'You wake at the clinic in a moment.';
        updateHUD();
      },
      woke(clinic) {
        state.health = 50; vy = 0;
        camera.position.y = GROUND + EYE;
        if (clinic) { camera.position.set(PLAYER_SPAWN.x, GROUND + EYE, PLAYER_SPAWN.z); story.showNarrative('You wake in a clinic.'); }
        $('crew-down').hidden = true;
        updateHUD();
      },
      leftLift(car) {
        const at = (car && exitPoint(car)) || { x: player.x, z: player.z }, [x, z] = collide(at.x, at.z);
        resetMotion(); camera.position.set(x, GROUND + EYE, z);
        if (car) camera.lookAt(car.x, GROUND + EYE, car.z);
      },
    } });
  crewHudUI = crewHud($('crew-hud'), { crew: crewNet });
  crewPageUI = crewPage($('phone-crew-app'), { crew: crewNet, leave: leaveCrew, steam: { on: () => !!crewSteam, invite: () => crewSteam?.invite() } });
}
// Out of the car where it stands, even with no clear spot beside it.
function stepOutHere() {
  const v = vehicleSystem.driving.vehicle;
  v.speed = 0;
  exitVehicle(false, true);
  if (!vehicleSystem.driving) return;
  vehicleSystem.reset();
  camera.position.set(v.x, GROUND + EYE, v.z);
}
// Before anything in frame() can return early: a crew's city never stands still.
function crewTick(dt) {
  if (!crewNet) return;
  const mine = vehicleSystem.driving?.vehicle;
  // Two took the same car at once: the lower seat has it.
  if (mine && crewNet.peers.some(p => p.id < crewNet.me && p.track.last?.car?.id === mine.id)) stepOutHere();
  crewNet.tick(dt, { playing: started, inside: !!venues?.current,
    obstacles: [...(traffic.sim?.cars || []), ...playerVehicles.list.filter(v => !v.playerDriving && !v.net)],
    losBlocked: (a, b) => !lineOfSight(a, b), night: policeNight, patrols: peds.list.filter(v => v.police) });
  if (!started) return;
  wantedGame.indoor(dt, player, crewNet.arrest);
  crewHudUI.update({ health: state.health });
}
function leaveCrew() { crewNet?.leave(); leaving = true; location.assign(roomUrl(null)); }
function setupCrewBox() {
  if (!CREW_AT) return;
  const go = code => { if (started) saveGame(); location.assign(roomUrl(code)); };
  const store = localStorageOrNull();
  const show = () => { crewStart = crewBox($('crew-box'), { server: CREW_AT, storage: store, room: ROOM, go, leave: leaveCrew, steam: crewSteam }); };
  show();
  const steam = globalThis.neonDesktop?.steam;
  if (steam?.inviteCrew) steam.available().then(async on => {
    if (!on) return;
    crewSteam = { invite: async () => {
      const how = await steam.inviteCrew(ROOM);
      if (how === 'overlay') return;
      const text = how === 'chat' ? 'Invitation copied. Paste it in a Steam chat with your friend.' : 'Steam could not open the invitation. Share the code instead: ' + ROOM;
      crewStart.say(text);
      if (started) story.showNarrative(text);
    } };
    if (!ROOM) steam.leaveCrew();
    else show();
    if (crewName(store) === 'Player') { try { store.setItem(CREW_NAME, readName(await steam.name())); if (!ROOM) show(); } catch { /* optional */ } }
    crewPageUI?.render();
  }).catch(() => {});
  if (crewNet?.refused) crewStart.say(REASONS[crewNet.refused] ?? REASONS.server);
}
// What crews earned since this game was last played.
function payCrew() {
  const due = crewBank.read();
  if (!due.money) return;
  state.money += due.money; awardRep(due.rep);
  if (!saveGame()) { state.money -= due.money; return; }
  crewBank.clear();
  story.updateRep(); updateHUD();
  story.showNarrative(`Crew pay: +$${due.money.toLocaleString('en-US')} from ${due.jobs} heist${due.jobs === 1 ? '' : 's'}.`, 'money');
}

// ---- controller and desktop ----
function desktopChrome() {
  setText('start-hint', 'The city loads the streets around you as you walk. Progress saves on this computer.');
  setText('help-note', 'When a menu opens, the mouse is released. Close it to resume mouse look. If mouse capture is declined, choose Resume; arrow-key camera and WASD still work.');
  const full = $('desktop-fullscreen'), quit = $('desktop-quit');
  full.hidden = quit.hidden = false;
  full.onclick = () => platform.toggleFullscreen();
  quit.onclick = () => { if (started) saveGame(); platform.quit(); };
  // The Keratsini DLC: play it, or see it on Steam. Asked again on return from the Steam window.
  const dlc = $('dlc-keratsini');
  const showDlc = async () => {
    const found = await platform.dlcState();
    dlc.hidden = found === 'none';
    dlc.textContent = found === 'store' ? 'Get Keratsini' : 'Play Keratsini';
  };
  dlc.onclick = async () => { dlc.disabled = true; await platform.openDlc(); dlc.disabled = false; };
  addEventListener('focus', showDlc);
  showDlc();
}
// A: a highlighted venue button, then the room's contract task, then the same as E.
function padInteract() {
  const choice = padUI.venueChoice();
  if (choice) return activate(choice);
  if (venues?.current) {
    if (heists.stage()?.room === venues.current.door.file && !heists.isBusy()) return venues.activate();
    if (venues.station || venues.canExit) return interact();
    return venues.activate();
  }
  interact();
}
// L or a tap on the minimap opens the phone on its full map; leaving then closes the phone too.
function openFullMap() {
  if (session.panel === 'phone') { phoneUI.openAt('gps'); mapScreen.full(true); return; }
  session.openPhone();
  if (session.panel !== 'phone') return; // not started, paused or another panel in front
  phoneUI.openAt('gps');
  mapScreen.full(true, { play: true });
}
function toggleFullMap() {
  if (!mapScreen?.isFull) openFullMap();
  else if (!mapScreen.leave()) session.close();
}

function padContext() {
  const where = padUI.scope();
  if (where?.id === 'phone' && mapScreen?.isFull) return { mode: 'map' };
  if (where) return where.id === 'photo' ? { mode: 'photo' } : { mode: 'ui', id: where.id };
  if (!started || session.blocked) return { mode: 'ui' };
  if (pixelArena?.view?.run?.shields) return { mode: 'arcade' };
  return { mode: 'play', driving: !!vehicleSystem?.driving, indoor: !!venues?.current };
}
function startGamepad() {
  if (!navigator.getGamepads) return;
  padUI = createPadUI({ session, isStarted: () => started });
  pad = createGamepad({
    getPads: () => navigator.getGamepads(),
    held: session.held, axes: session.axes, context: padContext,
    onActive(active) {
      document.body.classList.toggle('pad', active);
      if (combat) updateHUD();
      if (active) padUI.focusDefault();
    },
    actions: {
      interact: padInteract, back: padUI.back, confirm: padUI.confirm, start: padUI.start,
      navigate: padUI.navigate, scroll: padUI.scroll, walk: padUI.dropVenueFocus,
      map: { pan: (x, y) => mapScreen.move(x, y), zoom: factor => mapScreen.zoom(factor), pick: () => mapScreen.choose(),
        centre: () => mapScreen.centreOnYou(), clear: () => $('phone-clear').click() },
      view: () => { if (session.panel === 'phone') session.openPhone(); },
      reload: () => (venues?.current ? venues.activate() : reload()), inject,
      // indoors Y is the street action first: the till
      equip: () => { if (!(venues?.current && streetGame?.act())) toggleWeapon(); },
      street: () => !!streetGame?.act(), nextWeapon: () => combat.equipped && !venues?.near && switchWeapon(1), fire: fireWeapon, firing: keepFiring, jump,
      pause: () => session.pause(), phone: () => session.openPhone(), photo: () => session.openPhoto(),
      heists: openHeists, radio: step => (step ? media?.tuneRadio(step) : media?.toggleRadio()),
      skip() {
        const chip = $('skip-voicemail');
        if (!chip || chip.hidden) return !!calls?.hangUp();
        chip.click();
        return true;
      },
      photoKey: (code, down) => photo?.key(code, down),
      arcadeKey: (code, down) => pixelArena?.key(code, down),
      arcadeStop: () => pixelArena?.key('Escape', true),
    },
  });
  // Its own loop: menus, the loading film and a lost graphics context still need the pad.
  let last = performance.now(), screen = '';
  (function poll(now) {
    requestAnimationFrame(poll);
    pad.update(Math.min(Math.max(0, now - last) / 1000, 0.1));
    last = now;
    const front = pad.active ? padUI.scope()?.id || '' : '';
    if (front && front !== screen) padUI.focusDefault();
    screen = front;
  })(last);
  // Any other device takes the words and the ring back.
  const other = () => pad.otherInput();
  for (const type of ['keydown', 'mousedown', 'touchstart']) addEventListener(type, event => { if (event.isTrusted) other(); }, { capture: true, passive: true });
  addEventListener('mousemove', event => { if (Math.abs(event.movementX) + Math.abs(event.movementY) > 2) other(); }, { passive: true });
  for (const type of ['blur', 'gamepaddisconnected']) addEventListener(type, () => pad.release());
  document.addEventListener('visibilitychange', () => { if (document.hidden) pad.release(); });
}

// ---- engines and tyres: js/vehicle-sound.js ----
// Called before anything in frame() can return early, so every pause also silences them.
function hearVehicles() {
  if (!started) return;
  const vehicle = vehicleSystem?.driving?.vehicle ?? null;
  media?.vehicles({
    vehicle, forward: keys.f, back: keys.b, brake: session.held.has('Space'),
    traffic: traffic.sim?.cars, listener: vehicle ?? camera.position, voices: COARSE.matches || isLowEnd(gfx.preset.id) ? 1 : 3,
    quiet: contextLost || galaxyEnding || document.hidden || !!venues?.current || !!venues?.loading
      || simulationPaused({ blocked: session.blocked, panel: session.panel, dialogueOpen, startVisible: !$('start').hidden }),
  });
}

// ---- main loop ----
const clock = new THREE.Clock();
let tileT = 0, timeAcc = 0;
function frame(now) {
  requestAnimationFrame(frame);
  if (!gfx.pace(now, !$('start').hidden)) return; // graphics: the menu runs at 30 fps
  perf.beginFrame(now);
  hearVehicles();
  if (contextLost) return;
  document.body.classList.toggle('easter-rainbow', Boolean(easterEggs?.rainbow() || cheatBuff('rainbow')));
  document.body.classList.toggle('easter-pixel', Boolean(easterEggs?.pixelParty()));
  boostVehicles(cheatBuff('speed'));
  if (galaxyEnding) return;
  const dt = Math.min(clock.getDelta(), 0.1);
  // ?nogl: run every update but skip the WebGL draw (software-GL test machines).
  const draw = !NOGL && gfx.shouldDraw(!$('start').hidden); // graphics: nothing behind the menu
  // Debug freeze applies only to the 3D world draw; the real player loop still runs.
  pixelArena?.update(dt, Boolean(session.blocked || session.panel || document.hidden));
  crewTick(dt);
  const listening = venues.current && !session.blocked && !session.panel && !document.hidden;
  tvAudio.update(listening ? venues.poweredTvs : [], camera.position);
  if (session.panel === 'photo') {
    gfx.setPlaying(false);
    photo?.step(dt);
    return;
  }
  if (venues.loading) return;
  // One answer per frame for the clock, police, contracts, jobs and combat.
  const paused = !ROOM && simulationPaused({ blocked: session.blocked, panel: session.panel, dialogueOpen, startVisible: !$('start').hidden });
  gfx.setPlaying(started && !paused); // city-look: video screens hold while paused
  syncPlayerInput(dt);
  updatePlayer(dt);
  easterEggs?.tick({
    started,
    active: started && !session?.blocked && !session?.panel && !dialogueOpen,
    dt,
    outdoors: !venues?.current && !venues?.loading,
    onFoot: !vehicleSystem?.driving,
    outsideMap: outsideCity(camera.position.x, camera.position.z), // the city plan, not which tiles exist
    distance: Math.hypot(camera.position.x, camera.position.z),
    moving: Boolean(keys.f || keys.b || keys.l || keys.r),
    minutes: state.minutes,
    venue: venues?.current?.door?.file || null,
    harborDistance: Math.hypot(camera.position.x - 75.4, camera.position.z + 62.5),
    pixelScore: pixelArena?.view?.run?.score || 0,
  });
  jobs?.syncVenue(streetGame?.robbing ? null : venues.current?.door.file ?? null); // jobs-economy: garage and bank menus
  secretFrame(dt, paused); // paused too: a talk shows the password, and the menu is time to write clues
  // ?bench drives the camera along a fixed route (js/perf-hud.js); streaming follows it.
  if (perf.driveBench(camera, now, world.pending.size === 0)) { player.x = camera.position.x; player.z = camera.position.z; }
  if (boutBar && !venues.current) showBout();              // walking out ends a bout
  if (venues.current) {
    // The thing the task is about moves with it, and stays finished until the player leaves.
    const busyIn = heists.isBusy() ? heists.busy : null;
    venues.updateEntrance(dt, busyIn ? 1 - busyIn.remaining / busyIn.total : venues.task(venues.current.door) ? null : 1);
    showVenueStats();
    if (propertyTarget) updatePropertyRoute();
    const file = venues.current.door.file;
    if (file === CASINO) venues.refreshCasinoService();
    if (isShop(file) || isService(file)) venues.refreshApartmentService();
    if (file === PIT) showBout(paused ? 0 : dt);
    if (isApartment(file)) {
      venues.refreshApartmentService();
      venues.updateArcadeScreen(now, pixelArena?.tvId ?? undefined, pixelArena?.view);
      if (venues.activeChannels.size) venues.updateBroadcasts(now, $('news-headline').textContent,
        $('time').textContent, traffic.sim?.cars || []);
    }
    if (!paused) {
      const {door} = venues.current;
      // Hiding indoors runs the normal search and clear clock; nobody waits frozen at the door.
      if (!ROOM) wanted.update(dt, { seenByPolice: false });
      if (!ROOM && (police?.count || police?.officers.list.length)) police.clear();
      // A street job's clock keeps running; a tail needs moving traffic, which holds still indoors.
      if (jobs?.active && jobs.runner.job?.template !== 'tail') jobs.tick(dt);
      const here = venues.atTask(1) ? door.x : door.x + 99; // walking off breaks the task, as in the street
      const result = heists.tick(dt, {x:here,z:door.z,playerHealth:state.health});
      if (result) {
        handleHeistResult(result);
        if (result.type === 'stage-complete') {
          if (document.activeElement === venues.service) venues.toggle.focus();
          venues.service.hidden = true;
          venues.status.textContent = 'Task complete · Exit to continue';
        }
      }
      if (heists.active() || result) onHeistChange();
      // region saves
      autosaveTick(dt, false);
      // endregion saves



      // region graphics
      // endregion graphics



      // region police
      if (!ROOM) wantedGame?.indoor(dt, door);
      // endregion police



      // region phone
      // endregion phone



      // region map
      // endregion map



      // region touch
    // endregion touch



      // region world
      // endregion world



      // region story
      // endregion story



      // region secrets
      // endregion secrets



      // region street
      const held = streetGame?.tickIndoors(paused ? 0 : dt);
      if (held?.hold) wanted.update(0, { seenByPolice: true }); // they are outside: no hiding in here
      if (held?.storm) { venues.exit(); detain(); perf.endFrame(); return; }
      // endregion street



      // region feel
      // endregion feel
    }
    updateVenueTask();
    if (draw) perf.render(venues.current.room, venues.current.model.userData.stage?.view ?? camera);
    perf.endFrame(); // graphics
    return;
  }
  if (heistMarkers) heistMarkers.update(performance.now() / 1000, guide?.target, camera.position);
  jobProps?.update(player, performance.now() / 1000);
  outerViews?.update(player);
  if (!paused) carSmoke?.update(dt, playerVehicles.list, 0, camera.position);
  const routeGps = propertyTarget ? propertyGps : (heists.active() || jobs?.active) && !guide?.inside ? gps : null;
  chevrons?.mesh.material.color.setHex(propertyTarget ? 0x5cc8ff : 0xffd23f); // blue on the street as on the map; gold is the job
  chevrons?.update(routeGps?.ahead(player) || [], performance.now() / 1000);
  if (started) {
    const seat = vehicleSystem?.driving?.vehicle ?? crewNet?.lift ?? camera.position;
    player.x = seat.x; player.z = seat.z;
    roadViolation = null;
    updateVehicle(dt);
    if (crewNet?.lift) chaseView(crewNet.lift, dt);
    if (propertyTarget) updatePropertyRoute();
    updateCombat(dt, paused);
    if (easterEggs?.godMode() || cheatBuff('ghost')) state.health = 100;
    if (!paused) { // paused or in a panel: police, wanted, contracts and jobs hold still
      const district = districtAt(player.x, player.z);
      if (district && progression.award('district', district.name, state.day)) { enterDistrict(district.name); saveGame(); }
      if (!ROOM) { updateCitations(dt); updatePolice(dt); } // wanted-police; a crew's police: crewTick()
      handleHeistResult(heists.tick(dt, { x: player.x, z: player.z, inVehicle: !!vehicleSystem?.driving, playerHealth: ROOM ? 100 : state.health, incapacitated: !ROOM && state.health <= 0 }));
      onHeistChange();
      jobTick(dt); // jobs-economy
      // Abandoned cars leave the traffic lanes where the player cannot see it happen.
      carRecycler?.update(dt, { player, inView, keep: (v, i) => !!jobs?.active && jobs.runner.job?.carIndex === i });
      // Contract results. The journal keeps its old scroll position, and the results sit at the top.
      if (heistUI.wantsPanel() && !heistUI.isOpen()) { openHeists(); heistUI.root.scrollTop = 0; }
      // region saves
      // endregion saves



      // region graphics
      // endregion graphics



      // region police
      // endregion police



      // region phone
      // endregion phone



      // region map
      if (propertyTarget?.waypoint && Math.hypot(propertyTarget.x - player.x, propertyTarget.z - player.z) < (vehicleSystem.driving ? 9 : 4)) {
        const person = propertyTarget.name === MARA.name && lessons.current; // the talk prompt says it
        setWaypoint(null);
        if (!person) story.showNarrative('You are here.');
      }
      // endregion map



      // region touch
    // endregion touch



      // region world
      focusCrowd(dt);
      updateLap(dt);
      // endregion world



      // region story
      // endregion story



      // region secrets
      // endregion secrets



      // region street
      streetGame?.tick(dt);
      // endregion street



      // region feel
      feel.update(dt, session.held.has('Space') || keys.b);
      showLock(dt);
      // endregion feel
    }
  }
  // Traffic yields to parked cars, the player's car and police cruisers alike; previously
  // cruisers were invisible to the traffic sim and AI cars could drive through them.
  // Behind the start screen the street is ambience; once playing, a pause holds it too.
  if (!(started && paused)) {
    traffic.update(dt, vehicleSystem.driving || cine ? null : camera.position,
      [...playerVehicles.list, ...(police?.cruisers || [])]);
    pedestrianAccumulator += dt;
    if (pedestrianAccumulator >= 1/20) { peds.update(pedestrianAccumulator, camera.position); pedestrianAccumulator = 0; }
  }
  const previousSpeaker = nearby;
  nearby = nearestSpeaker(npcList, camera.position);
  if (nearby && nearby !== previousSpeaker && started && !session.blocked && !session.panel && !vehicleSystem.driving && !venues.near && !lessons.current) {
    const contact = heists.HEISTS.find(h => h.fixer === nearby.def.name);
    if (contact && heists.get(contact.id).status === 'available' && !heists.active()) {
      story.showNarrative(nearby.def.name + ': “I have a lead on your signature. Check Heists for ' + contact.title + '.”', 'dialogue', { topic: 'contract' });
    }
  }
  for (const n of npcList) {
    n.mixer.update(dt);
    if (n.incapacitated || n.intent) continue;
    if (nearby === n && !vehicleSystem.driving && !session.blocked) {
      const angle = Math.atan2(camera.position.x-n.obj.position.x,camera.position.z-n.obj.position.z);
      const delta = angle-n.obj.rotation.y;
      n.obj.rotation.y += Math.atan2(Math.sin(delta), Math.cos(delta))*Math.min(1,dt*6);
    }
    n.ring.material.opacity = 0.5 + 0.35 * Math.sin(performance.now() / 300);

  }
  venues.refresh(player, vehicleSystem.driving ? null : nearby?.def.name);
  updatePrompt();
  updateVenueTask(); // hides the line once the player is outside
  tileT += dt;
  if (tileT > 0.5) { tileT = 0; world.update(player.x, player.z); }
  if (started && !paused && !easterEggs?.timeFrozen() && !cheatBuff('timewarp')) { timeAcc += dt; if (timeAcc > 1) { timeAcc = 0; advanceTime(1); } }
  if (started) {
    updateHUD();
    mapT += dt; if (mapT >= 1 / 15) { mapT = 0; drawMinimap(); } // minimap at 15 Hz
    autosaveTick(dt, paused);
    platformTimer += dt;
    if (platformTimer > 5) {
      platformTimer = 0;
      platform.syncAchievements(progression.data);
      platform.setRichPresence(presenceText({
        district: districtAt(player.x, player.z)?.name || 'Neon City',
        driving: Boolean(vehicleSystem?.driving), stars: wanted.stars,
      }));
    }
    if (director && started && !paused && !lessons.current && Math.random() < dt / 35) director.pushNews('ambient city update');
  }
  // region saves
  // endregion saves



  // region graphics
  // endregion graphics



  // region police
  // endregion police



  // region phone
  if (started && !paused) comms.tick(dt);
  if (started && !paused) vitalsStep(dt);
  phoneUI?.tickBanner(dt);
  // endregion phone



  // region map
  // endregion map



  // region touch
  // endregion touch



  // region world
  ringEdge?.update(camera);
  harbor?.update(camera);
  park?.update(camera);
  clubSign?.update(camera);
  fronts?.update(camera, state.minutes, { dt, still: REDUCED.matches });
  ringRun?.update(lap, player, lapOpen());
  clearView();
  // endregion world



  // region story
  cine?.tick(dt);
  tickCalls(dt, paused);
  // endregion story



  // region secrets
  // endregion secrets



  // region street
  streetGame?.frame();
  // endregion street



  // region feel
  // endregion feel



  // core-feel: shake, FOV kick and overlays wrap the world draw; the camera is restored afterwards.
  policeFx?.update(dt);
  juice.update(dt, { started, health: state.health, driving: vehicleSystem.driving ? { speed: vehicleSystem.driving.vehicle.speed } : null });
  if (started) updateHint(dt);
  juice.beginRender(dt);
  if (!paused || !started) fleet?.update(dt);          // city-look.js draws it with every picture of the city
  if (draw) perf.render(scene, camera);
  juice.endRender();
  perf.endFrame(); // graphics
}

async function boot() {
  const fill = $('loader-fill'), text = $('load-text');
  let found; // the stored game, read before the city so that its streets load first
  const setP = (p, t) => { fill.style.width = p + '%'; if (t) text.textContent = t; window.__neonBoot?.progress(); };
  loader.manager.onProgress = () => window.__neonBoot?.progress(); // every model and texture that arrives
  try {
    setupScene();
    controls = new PointerLockControls(camera, renderer.domElement);
    heistMarkers = new HeistMarkers(scene, heists, GROUND);
    jobProps = createJobProps(scene, heists, GROUND);
    outerViews = createOuterViews(scene, GROUND);
    carSmoke = new CarSmoke(scene, { low: () => isLowEnd(gfx.preset.id) });
    jobMarker = new JobMarker(scene, GROUND); // jobs-economy
    setupJobs();
    chevrons = new RouteChevrons(scene);
    heistUI = createHeistUI({
      root: $('heist-journal'), system: heists, extra: jobs.panel, // jobs-economy
      getTouch: say,
      onAbandon: () => abandonContract(),
      onAccept: h => {
        contractAccepted(h);
        director?.pushNews('New contract: ' + h.title, { force: true });
      },
      onClose: () => { if (started) session?.resume(); },
    });
    if (DESKTOP) desktopChrome();
    session = createGameSession({
      usingPad: () => !!pad?.active,
      controls, canvas: renderer.domElement, story, heists: heistUI,
      start: $('start'), casino: $('casino'), shop: $('shop'), phone: $('phone'), photo: ROOM ? null : $('photo'), help: $('keyboard-help'),
      onPhoto: () => photo?.open(), onPhotoClose: () => photo?.close(), photoKey: (...args) => photo?.key(...args),
      onPhone: () => { updatePropertyRoute(); phoneUI?.open(); comms.open(() => phoneStep()); },
      onPhoneClose: () => { comms.close(); phoneUI?.close(); },
      onPhoneBack: () => (mapScreen?.isFull ? mapScreen.leave() : phoneUI?.back() ?? false),
      onMap: toggleFullMap,
      saves: $('saves'), savesBack: () => saveUI?.back() ?? false,
      stats: () => perf.toggle(),
      interact, talk, tvRemote, arcadeKey: (...args) => pixelArena?.key(...args), indoor: () => venues?.current || venues?.loading, notice: text => story.showNarrative(text), service: () => venues.activate(), jump, save: () => saveGame(true), toggleWeapon, fireWeapon: () => pullTrigger(), reload,
      // A code typed on the loading screen would be spent on a game that is not there yet.
      onKey: event => {
        const n = /^Digit([1-4])$/.exec(event.code)?.[1];
        if (ROOM) { if (n && !event.repeat && started && !session.panel && !session.blocked) crewNet?.signal(n - 1); return; }
        if (loaded) easterEggs?.key(event.code, event.key);
      },
      onHardEscape: () => hideGalaxyEnding(true),
      street: () => streetGame?.act(), inject,
    });
    director = new StoryDirector({
      nano, getState: () => state, getHeists: () => heists,
      onNews: item => {
        $('news-headline').textContent = item.headline;
        $('news-body').textContent = item.body;
        $('news-source').textContent = wireSource(item.source === 'nano') + (item.tag ? ' · ' + item.tag : '');
        toasts.push('news', item.headline); // core-feel: news never goes through showNarrative
      },
    });
    if (DEBUG) window.__ncDirector = director;
    nano.init().catch(e => { console.warn('Gemini Nano check failed', e); nano.markUnavailable(); });
    for (const id of ['nano-enable', 'nano-enable-start']) { const b = $(id); if (b) b.addEventListener('click', onNanoClick); }
    createTouchMenu({ root: $('actions'), button: $('more-open') });
    $('heist-open').addEventListener('click', openHeists);
    $('galaxy-return').addEventListener('click', () => hideGalaxyEnding());
    $('help-open').addEventListener('click', () => session.openHelp());
    $('pause-game').addEventListener('click', () => session.pause());
    $('save-game').addEventListener('click', () => saveGame(true));
    // A phone can end a backgrounded page without beforeunload, so save as soon as it hides.
    const saveNow = () => { if (started && dirty) saveGame(); };
    for (const type of ['beforeunload', 'pagehide']) addEventListener(type, saveNow);
    document.addEventListener('visibilitychange', () => { if (document.hidden) saveNow(); });
    $('pause-save').addEventListener('click', () => setText('start-hint', saveGame() ? SAVED : saveLocked ? NEWER : UNSAVED));
    $('venue-pause').addEventListener('click', () => session.pause());
    document.addEventListener('gesturestart', e => e.preventDefault()); // iOS pinch ignores the viewport
    found = slots.boot();
    setP(10, 'Reading the city map...');
    setPhase(runOptions.phase); // before anything asks where the streets are
    const manifest = await loadManifest();
    manifest.tileSet = new Set(manifest.tiles.map(t => t.k));
    await buildColliders(edgeColliders());
    const walk = router(colliders.concat(STREET_SOLIDS)), drive = router(colliders, true);
    gps = createGps({walk, drive});
    propertyGps = createGps({walk, drive});
    mapLayer = footprintLayer(colliders, $('minimap').width / 240);
    setP(25, 'Building the streets...');
    const early = resumePlan(parseSave(found.text).data, { spawn: PLAYER_SPAWN });
    if (!BENCH && edgePenalty(early.x, early.z) === 0) { player.x = early.x; player.z = early.z; }
    if (!BENCH) traffic.near = peds.near = { x: player.x, z: player.z };
    world.update(player.x, player.z);
    // Characters and cars do not depend on the tiles, so they load beside them.
    playerVehicles = new PlayerVehicles(scene, loader, fleet);
    const locals = loadNpcs();
    const street = Promise.all([traffic.init().catch(e => console.warn('traffic', e)), peds.init().catch(e => console.warn('peds', e)), playerVehicles.init()]);
    for (const load of [locals, street]) load.catch(() => {}); // reported by the await below, not as unhandled
    // asset-pipeline: hold the loading screen until the spawn ring of tiles is in, with byte progress
    let bytes = -1; // only new bytes count as progress, or a stuck download looks alive for ever
    await world.ready((got, all) => {
      if (got === bytes) return;
      bytes = got;
      setP(25 + 45 * (all ? got / all : 0), 'Building the streets... ' + (got / 1048576).toFixed(1) + ' MB');
    });
    setP(70, 'Meeting the locals...');
    await locals;
    setP(80, 'Starting the traffic...');
    await street;
    carRecycler = createCarRecycler({ vehicles: playerVehicles.list, traffic });
    if (!BENCH) crowdFocus = createCrowdFocus();
    ringEdge = createRingEdge(scene);
    harbor = createHarbor(scene);
    park = createPark(scene);
    ringRun = createRingRun(scene);
    clubSign = createClubSign(scene);
    fronts = createPlaceFronts(scene);
    for (const n of npcList) characterBounds(n.obj); // so the fixers cost nothing behind the player
    setP(90, 'Almost there...');
    setupGameplaySystems();
    await (realPolice ?? police).init().catch(e => console.warn('police', e)); // wanted-police
    const casinoScreen = casinoPanel($('casino'), casino, () => state.money, {
      stage: () => venues?.current?.model.userData.stage, eyes: camera, audio: () => media?.audio});
    $('casino-close').onclick = () => session.close();
    const shopScreen = storefront($('shop'), {commerce, balance: () => state.money, purchase: shopPurchase});
    $('shop-close').onclick = session.close;
    phoneUI = propertyPhone($('phone'), {
      properties: apartmentDoors, destinations: routeDoors, shops: shopDoors, commerce, progression,
      useItem: useInventory, moveSlot: moveInventory,
      ticketHistory: () => citations.map(entry => ticketLabel(entry.rule) + ' · $' + entry.fine + ' · Day ' + entry.day),
      unlockPerk: id => progression.unlock(id, state.day, saveGame),
      balance: () => state.money,
      owned: file => apartmentOwned(file, homes),
      furniture: file => homes.furniture[file],
      buy(file) {
        const message = useHome(file, 'buy');
        updateHUD();
        return message;
      },
      customize(file, choices) {
        const message = saveApartmentFurniture(file, choices, homes, saveGame);
        if (venues.current?.door.file === file) venues.updateFurniture();
        return message;
      },
      loadRoom: async file => (await loader.loadAsync(apartmentAssetPath(file))).scene,
      pieces: file => homes.pieces[file],
      manage(file, action, key, pose) {
        const current = venues.current?.door.file === file;
        if (current && action !== 'buy' && key === venues.seated?.id) return {message: 'Stand up before moving this sofa.'};
        const player = current ? venues.seated?.standing ?? camera.position : null;
        const result = manageApartmentPieces({file, homes, state, action, key, pose, player, save: saveGame});
        if (result.id && current && action !== 'buy') venues.updatePlacedFurniture();
        if (result.id && action === 'buy') updateHUD();
        return result;
      },
      navigate(file) {
        // 'waypoint' is the picked spot, listed in the destinations so the list shows where the route goes.
        propertyTarget = file === 'waypoint' ? propertyTarget : routeDoors.find(door => door.file === file) ?? null;
        updatePropertyRoute();
      },
      navigation: () => ({target: propertyTarget, directions: propertyDirections}),
      drawMap: drawPhoneMap, drawHomeMap,
      prefs: phonePrefs,
      info: () => ({ day: state.day, minutes: state.minutes, cash: state.money,
        weather: weatherAt(state.minutes, state.day).rain > 0.2 ? 'rain' : 'clear', district: districtAt(player.x, player.z)?.name,
        followers: comms.feed.followers }),
      dismiss: () => session.close(),
      openPhone: () => session.openPhone(),
      openKey: () => (say() === 'pad' ? 'View' : 'P'),
      sound: () => (media?.audio?.unlocked ? media.audio.play('sfx.phone', { gain: 0.25 }) : sfx.click()),
      cheats,
      activateCheat,
    });
    $('phone-open').onclick = $('venue-phone').onclick = session.openPhone;
    $('phone-close').onclick = session.close;
    for (const button of $('tv-remote').querySelectorAll('[data-tv]')) {
      button.onclick = () => tvRemote(button.dataset.tv);
    }
    const tvVolume = $('tv-volume');
    tvVolume.oninput = () => { $('tv-volume-value').textContent = tvVolume.value + '%'; };
    tvVolume.onchange = () => tvRemote('volume', tvVolume.valueAsNumber);
    venues = new Interiors({quality: () => gfx.preset.id, city:scene,camera,session,loader,canvas:renderer.domElement,
      touch: say,
      // `quiet` only asks, so the door prompt can give the reason before it is pressed.
      refused: quiet => {
        if (!policeAtDoor()) return false;
        if (!quiet) story.showNarrative('Lose the police before going inside');
        return true;
      },
      allowed: () => started && !session.blocked && !session.panel && !vehicleSystem.driving && Math.abs(camera.position.y-GROUND-EYE)<0.06,
      talk, venueState, homes, commerce,
      permitted: door => venueOpen(door.file, { contractActive: !!heists.active(), stageRoom: heists.stage()?.room }),
      task: door => heists.stage()?.room === door.file ? heists.stage().action : null,
      busy: () => heists.isBusy(),
      use({door,key}) {
        // The stage room comes first: the bank is also a free venue and would answer with its balance.
        if (door.file === heists.stage()?.room && !venues.atTask()) return 'Walk to ' + ROOM_TASKS[door.file].thing + ' first';
        if (door.file === heists.stage()?.room && heists.begin(door.x,door.z)) return 'Working…';
        if (heists.active() && !FREE_VENUES.includes(door.file)) return 'Task complete · Exit to continue';
        if (isShop(door.file)) {
          if (!venues.station) return 'Walk to the counter to shop.';
          shopScreen.open(door);
          session.openShop();
          return door.name;
        }
        if (isService(door.file)) return venues.station ? useService(door.file) : 'Walk to the counter first.';
        if (isApartment(door.file)) {
          const station = venues.station;
          const action = station?.id;
          if (action === 'sit') return venues.sit(station);
          if (action === 'stand') return venues.stand();
          if (action === 'tv') return useTv(station.pieceId);
          const beforeRest = state.minutes;
          const message = useHome(door.file, action);
          if (action === 'lights') venues.lightApartment();
          if (action === 'rest' || action === 'meal') lightCity?.(state.minutes);
          if (action === 'rest' && state.minutes !== beforeRest) hourPasses();
          updateHUD();
          return message;
        }
        switch (door.file) {
          case CASINO:
            casinoScreen.refresh(venues.station?.game);
            session.openCasino();
            return door.name;
          case 'BEK_Studios': {
            const previous = venueState.shiftDay;
            const message = checkIn(state, venueState);
            if (previous === venueState.shiftDay) return message;
            progression.award('shift', null, state.day);
            advanceTime(240);
            updateHUD();
            return saveGame() ? message : message+' · Not saved';
          }
          case 'Neon_Bank': return 'Balance: '+CUR+state.money+' · Debt: '+money(jobs.economy.debt); // jobs-economy
          case 'Neon_Motors_Garage': return 'Upgrades and debt payments are in the menu above.' + words(' Keys 1-6.', '', ''); // jobs-economy
          case 'Police_Station': return 'Wanted level: '+wanted.stars+(wanted.stars===1?' star':' stars');
          case 'Astrocode_HQ': return world.tileCount+' city tiles loaded';
          case 'After_Dark_Nightclub':
            venueState.ice = !venueState.ice;
            key.color.setHex(venueState.ice ? 0x20ffff : door.color);
            return (venueState.ice ? 'Ice lights' : 'Rose lights') + (saveGame() ? '' : ' · Not saved');
          case 'Nexus_Cafe':
            if (state.health >= 100) return 'Already at full health';
            if (state.money < 5) return 'Not enough cash';
            state.money -= 5; state.health = Math.min(100,state.health+10); break;
          default: return door.note;
        }
        updateHUD(); return door.note + (saveGame() ? '' : ' · Not saved');
      },
    });
    photo = photoMode($('photo'), {
      renderer, playerCamera: camera,
      world: () => venues.current?.room ?? scene,
      inside: () => Boolean(venues.current),
      getMinutes: () => state.minutes, setLight: lightCity,
      render: (room, view) => gfx.render(room, view, { playing: false }), // city-look: same picture as the game
    });
    $('photo-open').onclick = $('venue-photo').onclick = session.openPhoto;
    $('photo-close').onclick = session.close;
    if (DEBUG) window.__ncPhoto = photo;
    pixelArena = pixelArenaControls({
      target: seatedArcadeTv,
      focusTv(id) {
        const tv = venues.pieceStations.find(station => station.pieceId === id);
        if (!tv) return;
        venues.faceTv(tv);
        session.held.clear();
        arcadeFov ??= camera.fov;
        const distance = Math.hypot(camera.position.x - tv.pose.x, camera.position.y - .95, camera.position.z - tv.pose.z);
        const fit = THREE.MathUtils.radToDeg(2 * Math.atan(.72 / (distance * camera.aspect)));
        camera.fov = Math.max(44, Math.min(140, fit));
        camera.updateProjectionMatrix();
        renderer.domElement.focus({preventScroll: true});
      },
      restoreView() {
        if (arcadeFov === undefined) return;
        camera.fov = arcadeFov;
        arcadeFov = undefined;
        camera.updateProjectionMatrix();
      },
      startingShields: () => progression.has('shield-buffer') ? 4 : 3,
      saveBest: () => {
        progression.award('arcade', pixelArena.best, state.day);
        saveGame();
      },
    });
    let storage = null;
    try { storage = localStorage; } catch (e) { /* storage is optional */ }
    touchOptions = createTouchOptions({ root: $('touch-box'), storage, body: document.body, touch: COARSE.matches,
      onChange: key => { if (!key.endsWith('Told')) releaseSticks(); } });
    const mirrored = () => document.body.classList.contains('hand-left');
    const route = vector => stickRoute(vector, touchOptions.value, !!vehicleSystem?.driving);
    sticks = [attachJoystick($('stick-move'), 'move', session.held, session.axes.move, { route, lookAxis: session.axes.look }),
      attachJoystick($('stick-look'), 'look', session.held, session.axes.look)];
    mountPedals(document.querySelector('#walking .street-buttons')); // before the held-button wiring below
    attachTaps(['walking', 'actions', 'hud', 'venue', 'heist-hud', 'interact-prompt'].map($));
    const free = () => started && !session.blocked && !session.panel && !dialogueOpen;
    attachDragLook(renderer.domElement, camera, () => free() && !vehicleSystem?.driving, undefined,
      { mirrored, gain: () => touchOptions.value.look });
    attachFloatStick(renderer.domElement, sticks[0], free, { mirrored });
    for (const button of document.querySelectorAll('[data-walk]')) {
      const code = button.dataset.walk;
      const press = () => {
        session.held.add(code);
        // Touch has no keydown: the same Space button is jump on foot and brake in a car.
        if (code === 'Space') jump();
      };
      button.onpointerdown = e => {
        if (!started || session.panel || session.blocked) return;
        e.preventDefault();
        button.setPointerCapture(e.pointerId);
        press();
      };
      button.onlostpointercapture = () => session.held.delete(code);
      button.onpointercancel = () => session.held.delete(code);
      button.oncontextmenu = e => e.preventDefault();
      button.onclick = e => { if (!e.detail && !session.blocked && !session.panel) {
        press(); setTimeout(() => session.held.delete(code),180);
      }};
    }
    const mayTune = () => started && !session.blocked && !session.panel;
    bindSwipeButton($('radio-toggle'), {
      onTap: () => { if (mayTune()) media?.cycleRadio(); },
      onSwipe: step => { if (mayTune()) media?.tuneRadio(step); },
    });
    const wheelSteps = createWheelSteps();
    addEventListener('wheel', e => {
      if (e.ctrlKey || !mayTune()) return;
      const step = wheelSteps(e, performance.now() / 1000);
      if (step) vehicleSystem.driving ? media?.tuneRadio(step) : switchWeapon(step);
    }, { passive: true });
    // Fires when it is pressed, not when it is let go; a keyboard click has no pointer.
    const mayFire = () => started && !session.blocked && !session.panel && !venues.current;
    $('fireWeapon').onpointerdown = e => { if (e.button === 0 && mayFire()) pullTrigger(e.pointerId); };
    $('fireWeapon').onclick = e => { if (!e.detail && mayFire()) fireWeapon(); };
    bindSwipeButton($('toggleWeapon'), { onTap: () => { if (mayTune() && !venues.current) toggleWeapon(); }, onSwipe: step => { if (mayTune()) switchWeapon(step); } });
    for(const [name,action] of Object.entries({interact,reload,inject})){
      $(name).onclick=()=>{if(started&&!session.blocked&&!session.panel&&!venues.current)action()};
    }
    const reloadGame = () => { if (started) saveGame(); location.reload(); }; // graphics
    gfx.bindUI($('gfx-box'), { reload: reloadGame });
    $('graphics-reload').onclick = reloadGame;
    startGamepad();
    // region saves
    // endregion saves



    // region graphics
    // endregion graphics



    // region police
    (realPolice ?? police).officers.setNav(walk); // the same paths the walking route uses
    // endregion police



    // region phone
    // Nothing pops up over talk, a panel, a room or a chase.
    phoneUI.setFree(() => started && !session.blocked && !session.panel && !wanted.stars && !dialogueOpen && !venues.current
      // At a wheel the exit prompt never goes away, so it only holds the banner back on foot.
      && (vehicleSystem.driving || $('interact-prompt').hidden));
    const rook = doors.find(door => door.file === 'Neon_Motors_Garage');
    const contacts = contactsPhone($('phone-contacts-app'), {
      people: [...NPCS.map(n => ({ name: n.name, face: PHONE_FACES[n.name], job: PHONE_JOBS[n.name], place: districtAt(n.x, n.z)?.name ?? n.district, x: n.x, z: n.z })),
        ...(rook ? [{ name: 'Rook', face: 'rook', job: PHONE_JOBS.Rook, place: 'Torque Works', x: rook.x, z: rook.z }] : [])],
      status(name) {
        const theirs = HEISTS.filter(h => h.fixer === name);
        if (!theirs.length) return '';
        if (heists.active()?.fixer === name) return 'Contract running';
        return theirs.every(h => heists.get(h.id).status === 'complete') ? 'Paid in full' : 'Has a contract for you';
      },
      route(person) { setWaypoint(person); phoneUI.openAt('gps'); },
      message: person => phoneUI.openAt('messages', person.name),
    });
    const market = shopDoors.find(door => /market/i.test(door.file));
    phonePlaces = id => {
      if (id === 'rook') return rook ? { x: rook.x, z: rook.z, name: 'Rook', label: 'Torque Works' } : null;
      if (id === 'rin') return market ? { x: market.x, z: market.z, name: 'Rin', label: 'the market counter' } : null;
      const npc = NPCS.find(n => PHONE_FACES[n.name] === id);
      return npc ? { x: npc.x, z: npc.z, name: npc.name, label: districtAt(npc.x, npc.z)?.name ?? 'the city' } : null;
    };
    const phoneRoute = id => { const spot = phonePlaces(id); if (spot) { setWaypoint(spot); phoneUI.openAt('gps'); } };
    phoneMessages = messagesPage($('phone-messages-app'), {
      messages: comms.messages, today: () => state.day, label: () => nano.status().label,
      place: id => phonePlaces(id)?.label ?? '', metres: id => commsFacts(id).metres, wanted: () => wanted.stars > 0,
      routed: id => { const spot = phonePlaces(id); return Boolean(spot && propertyTarget && Math.hypot(propertyTarget.x - spot.x, propertyTarget.z - spot.z) < 1); },
      status: id => { const label = phonePlaces(id)?.label; return label ? 'At ' + label.replace(/^The /, 'the ') : 'Somewhere in the city'; },
      onRoute: phoneRoute,
      onOffer: () => session.swap(openHeists),
      onContacts: () => phoneUI.openAt('contacts'),
    });
    phoneUI.addPage({ id: 'messages', label: 'Messages', order: 2, render: phoneMessages.render, open: phoneMessages.open,
      back: phoneMessages.back, leave: phoneMessages.leave, unread: () => comms.messages.unread() });
    const phoneFeed = feedPage($('phone-feed-app'), {
      feed: comms.feed, post: draft => { const result = comms.post(draft); if (result.ok) saveGame(); return result; },
      careless: show => comms.careless(show), wary: () => comms.wary,
      district: () => districtAt(player.x, player.z)?.name ?? '', label: () => nano.status().label,
    });
    phoneUI.addPage({ id: 'feed', label: FEED_NAME, order: 3, render: phoneFeed.render, open: phoneFeed.open,
      back: phoneFeed.back, leave: phoneFeed.leave, unread: () => comms.feed.unread() });
    phoneStep = () => { phoneMessages.update(); phoneFeed.update(); phoneUI.refresh(); };
    gameEvents.on('*', (detail, name) => comms.event(name, detail));
    if (ROOM) phoneUI.addPage({ id: 'crew', label: 'Crew', order: 1.5, render: () => crewPageUI?.render() });
    phoneUI.addPage({ id: 'contacts', label: 'Contacts', order: 6, render: contacts.render });
    const phoneSettings = settingsPhone($('phone-settings-app'), {
      prefs: phonePrefs,
      followers: () => comms.feed.best,
      onChange: () => phoneUI.setWall(),
      pauseMenu: () => { session.swap(session.pause); if ($('settings').hidden) $('settings-jump').click(); },
    });
    phoneUI.addPage({ id: 'camera', label: 'Camera', order: 11, run: () => session.swap(session.openPhoto) });
    phoneUI.addPage({ id: 'settings', label: 'Settings', order: 12, render: phoneSettings.render });
    gameEvents.on('heist:heist-complete', () => {
      const next = HEISTS.find(h => heists.get(h.id).status === 'available');
      if (next) phoneUI.notify({ app: 'contacts', title: next.fixer, face: PHONE_FACES[next.fixer], text: 'Has a contract for you.' });
    });
    phoneUI.refresh();
    // endregion phone



    // region map
    // A spot picked on the map: a door or a person keeps its name, anything else becomes a waypoint
    // on the nearest place that can be reached. Picking the chosen one again clears it.
    function pickSpot(spot) {
      const same = propertyTarget && (spot.kind === 'waypoint' || (spot.door && spot.door === propertyTarget)
        || (propertyTarget.waypoint && spot.name === propertyTarget.name && spot.x === propertyTarget.x));
      if (same) setWaypoint(null);
      else if (spot.door) { propertyTarget = spot.door; updatePropertyRoute(); }
      else if (spot.kind) setWaypoint(spot);
      else {
        const path = vehicleSystem.driving ? [] : walk({ x: player.x, z: player.z }, spot);
        setWaypoint({ name: 'Waypoint', ...(path.length > 1 ? path.at(-1) : clampToRoad(spot)) });
      }
    }
    let listed = null;
    mapScreen = createMapScreen({
      root: $('phone'),
      view: createMapView({ bounds: MAP_BOUNDS }),
      draw: drawCityMap,
      onPick: pickSpot,
      here: () => player,
      legend: () => mapLayers.legend(),
      hasTarget: () => !!propertyTarget,
      status: full => (propertyTarget ? propertyDirections : !full ? 'Select a home to get directions.'
        : words('Click a place to set a route.', 'Tap a place to set a route.', 'Move the map, then press A.')),
      // The list of destinations names where the route goes, a picked spot included.
      changed() {
        if (propertyTarget === listed) return;
        listed = propertyTarget;
        const select = $('phone-destination');
        select.querySelector('[value="waypoint"]')?.remove();
        if (listed?.waypoint) select.add(new Option(listed.name, 'waypoint'));
        if (listed) select.value = listed.waypoint ? 'waypoint' : listed.file;
      },
      close: () => session.close(),
    });
    $('minimap').addEventListener('click', openFullMap);
    $('minimap').dataset.tap = 'up';
    attachTaps([$('minimap')]); // also with the other thumb on the stick
    // endregion map



    // region touch
    onResize(); // the first field of view, now the effects layer exists
    gameEvents.on('vehicle:enter', ({ vehicle }) => {
      chase.reset(); chaseView(vehicle, 0);
      for (const stick of sticks) stick.refresh(); // a held thumb changes meaning at once
      touchDriveNote();
    });
    gameEvents.on('vehicle:exit', () => {
      chase.reset();
      toasts.drop('drive'); // driving advice still queued is stale on foot
      for (const stick of sticks) stick.refresh();
    });
    if (COARSE.matches) {
      const prompt = $('interact-prompt'); // on touch the line is a button too
      prompt.setAttribute('role', 'button');
      prompt.dataset.tap = 'up';
      prompt.addEventListener('click', () => { if (started && !session.blocked && !session.panel && !venues.current) interact(); });
      const tip = document.querySelector('#start .tip-line.touch-only');
      if (tip) tip.textContent = 'Touch: one thumb moves, the other looks. Use lights up when it can do something.';
    }
    // endregion touch



    // region world
    // endregion world



    // region story
    const startStory = () => {
      const fresh = !started && isFresh();
      const show = (id, on) => { if ($(id).hidden === on) $(id).hidden = !on; };
      show('premise', fresh);
      show('prologue-toggle', fresh);
      show('previously', !fresh);
      if (fresh) setText('prologue-toggle', wantsNow() ? 'Skip the prologue' : 'Play the prologue · 30 s');
      else {
        setText('previously-title', started ? 'Your case so far' : 'Previously in Neon City');
        const lines = caseState.recap();
        setText('previously-text', lines.slice(0, -1).join(' '));
        setText('previously-goal', lines.at(-1));
      }
    };
    $('prologue-toggle').onclick = () => enter({ prologue: !wantsNow() });
    // save-ui.js writes this line every time it redraws the menu.
    new MutationObserver(startStory).observe($('continue-line'), { attributes: true, childList: true });
    startStory();
    calls = createCallCard({ doc: document, audio: () => media?.audio });
    for (const name of ['crime', 'heist:accept', 'police:detained', 'police:flatlined']) gameEvents.on(name, () => calls.hangUp());
    for (const name of ['police:detained', 'police:flatlined']) gameEvents.on(name, () => { lessons.caught(); callFacts.peak = 0; });
    gameEvents.on('heist:heist-complete', () => { callFacts.results = 0; });
    const journal = journalPhone($('phone-journal-app'), {
      journal: () => ({ ...caseState.journal(), messages: heardMessages() }),
      people: () => NPCS.map(n => ({ name: n.name, role: PEOPLE[n.name][0], line: PEOPLE[n.name][1],
        district: districtAt(n.x, n.z)?.name ?? n.district,
        met: heists.HEISTS.some(h => h.fixer === n.name && (heists.get(h.id).attempt > 0 || heists.get(h.id).status === 'complete')) })),
      play(clip) { media?.audio?.stopVoice('brief'); return !!media?.audio?.say([clip], { priority: 'brief' }); },
      route(name) { const n = NPCS.find(p => p.name === name); setWaypoint({ name, x: n.x, z: n.z }); phoneUI.openAt('gps'); },
      onOpen: () => caseState.seen(), // the shell repaints the badges after render
    });
    phoneUI.addPage({ id: 'journal', label: 'Journal', order: 4, render: journal.render,
      unread: () => caseState.unread(), leave: () => media?.audio?.stopVoice('brief') });
    // endregion story



    // region secrets
    secretPage = secretsPhone($('phone-secrets-app'), {
      secrets, writer: secretWriter, words, ai: () => nano, enableAI: onNanoClick, click: () => sfx.click(),
      legends: () => easterEggs.definitions.map(d => ({ ...d, found: easterEggs.has(d.id) })),
      shareUrl: () => (location.protocol === 'https:' && location.hostname !== 'localhost' ? location.origin : ''),
      onFound: () => setText($('secrets-note'), 'Secret found. Close the phone and carry on.'),
    });
    secretRun = null;
    phoneUI.addPage({ id: 'secrets', label: 'Secrets', order: 5, unread: () => secretNews,
      render: () => { secretNews = 0; secretPage.render(); }, leave: () => secretPage.pause() });
    mapLayers.add({ id: 'secrets', order: 70, legend: { label: 'Secret hint', color: '#5fe3a1' }, draw(g, T) {
      const marks = secrets.run ? secrets.marks() : [];
      for (const m of marks) drawSecretMark(g, ...T(m.x, m.z));
      return marks.length;
    } });
    photo.onCapture = ({ camera: view }) => (secretFx && secrets.photo(place => secretFx.framed(view, place)) ? 'Something was in that picture. Secret found.' : '');
    gameEvents.on('vehicle:enter', () => { lastParked = null; });
    gameEvents.on('vehicle:exit', ({ vehicle }) => { lastParked = vehicle; });
    gameEvents.on('game:start', () => {
      secretWriter.cancel();
      // ?city= has done its work: a reload must not roll the same set over a later game.
      if (secrets.begin()) { const url = new URL(location.href); url.searchParams.delete('city'); history.replaceState(null, '', url); }
    });
    secretPassword = document.createElement('button');
    secretPassword.type = 'button';
    secretPassword.id = 'dialogue-password';
    secretPassword.className = 'choice';
    secretPassword.hidden = true;
    secretPassword.onclick = () => { secretPassword.hidden = true; sfx.click(); secrets.say(secretTalk, secretPassword.textContent); $('dialogue-choices').querySelector('button')?.focus(); };
    $('dialogue-say').before(secretPassword);
    // Capture: read the words before the conversation takes them out of the field.
    $('dialogue-say').addEventListener('submit', () => { if (secretTalk) secrets.say(secretTalk, $('dialogue-say-input').value); }, true);
    // endregion secrets



    // region street
    if (venues) venues.blockedUse = door => streetGame.useBlocked(door.file);
    for (const id of ['hold-up', 'street-act']) if ($(id)) $(id).onclick = () => streetGame.act();
    if ($('street-act')) attachTaps([$('street-act')]);
    // The caller blinks on the minimap: find them before the call is through.
    mapLayers.add({ id: 'caller', order: 60, where: 'mini', legend: { label: 'Witness calling', color: '#ffe156' }, draw(g, T) {
      const at = streetGame?.callerPoint();
      if (!at) return 0;
      const [x, y] = T(at.x, at.z);
      if (Math.floor(performance.now() / 350) % 2) { g.fillStyle = '#ffe156'; g.fillRect(x - 5, y - 5, 10, 10); }
      return 1;
    } });
    // endregion street



    // region feel
    $('touch-buzz-row').hidden = !canBuzz();
    $('touch-buzz').addEventListener('change', () => haptics?.buzz('tap')); // turned on: this is how it feels
    $('pad-aim').checked = touchOptions.value.aimHelp;
    $('pad-aim').addEventListener('change', () => { $('touch-aim').checked = $('pad-aim').checked; touchOptions.set('aimHelp', $('pad-aim').checked); });
    $('touch-aim').addEventListener('change', () => { $('pad-aim').checked = touchOptions.value.aimHelp; }); // a phone with a controller shows both
    // One button opens and closes the settings; they are closed again at the next pause.
    const showSettings = on => { $('settings').hidden = !on; $('settings-jump').setAttribute('aria-expanded', on); };
    gameEvents.on('game:start', () => showSettings(false));
    $('settings-jump').addEventListener('click', () => {
      showSettings($('settings').hidden);
      if ($('settings').hidden) return;
      $('settings').scrollIntoView({ block: 'start', behavior: REDUCED.matches ? 'auto' : 'smooth' });
      $('gfx-quality').focus({ preventScroll: true });
    });
    // endregion feel
    setP(100, 'Ready');
    gfx.look?.loadTrees(); // not awaited: the trees appear a moment later
  } catch (err) {
    console.error(err);
    const reason = !/WebGL/.test(err.message) ? 'Could not load the city: ' + err.message
      : DESKTOP ? 'The game could not start 3D graphics. Update your graphics driver and restart.'
        : 'Your browser could not start 3D graphics (WebGL). Try Chrome or Edge with hardware acceleration on.';
    text.textContent = reason;
    window.__neonBoot?.fail(reason);
    return;
  }
  freshText = JSON.stringify(basePayload()); // before anything is loaded: what a new game is
  saveLocked = found.newer;
  if (ROOM) document.body.classList.add('in-crew');
  if (!applySave(found.text) && found.text && !found.newer) saveStore.keepBroken(found.text);
  if (saveLocked) setText('start-hint', NEWER);
  loaded = true; // also for a new player: there was nothing to read
  director = director || new StoryDirector({ nano, getState: () => state, getHeists: () => heists, onNews: () => {} });
  // Route dialogue through the director without rebuilding the story module.
  window.__neonBoot?.ready();
  if (!NOGL && !BENCH) gfx.menuReady(); // graphics: shaders, then the device test
  $('loading').hidden = true;
  if (BENCH) $('start').hidden = true; // the benchmark measures the city, not the menu
  const btn = $('startBtn');
  btn.disabled = false; // core-feel: one button, PLAY or Continue
  setupCrewBox();
  saveUI = createSaveUI({
    root: $('saves'), slots, damaged: found.damaged, words: { unsaved: UNSAVED, newer: NEWER },
    actions: {
      started: () => started,
      stars: () => (started ? wanted.stars : starsForHeat(resume?.heat ?? 0)),
      current: () => ({ ...savePayload(), playtime: slots.playtime }),
      load(record) {
        const saved = slots.fork(record);
        slots.shelve();
        if (started) return reloadInto(saved);
        if (!applySave(saved)) { applySave(slots.read('live')); return 'This save could not be read.'; }
        saveGame(); // it is the current game from here on
        session.closeSaves(); enter();
        return null;
      },
      // claim false: the player chose "Start without a slot". replace: the slot given up for it.
      newGame({ claim = true, replace = null } = {}) {
        slots.shelve();
        if (started) {
          const error = reloadInto(claim ? JSON.stringify({ ...JSON.parse(freshText), run: { claim: true } }) : freshText);
          if (!error && replace) slots.remove(replace);
          return error;
        }
        if (replace) slots.remove(replace);
        applySave(null);
        slots.run.claim = claim;
        if (!claim) saveGame();
        session.closeSaves(); enter();
        return null;
      },
      open: () => session.openSaves(),
      close: () => session.closeSaves(),
      toast: message => story.showNarrative(message),
    },
  });
  // A game in play cannot be reset, so another one is written as the live save and the page reloads.
  function reloadInto(saved) {
    if (slots.persistent && !slots.makeLive(saved)) return UNSAVED;
    leaving = true;
    requestAnimationFrame(() => location.reload());
    return null;
  }
  saveUI.title();
  // Pausing stores the game, so that a question on the pause screen changes nothing when cancelled.
  new MutationObserver(() => {
    if (started && !$('start').hidden && dirty) saveGame();
    saveUI.title();
  }).observe($('start'), { attributes: true, attributeFilter: ['hidden'] });
  // The screen stays on while the city is in play, not on the menu.
  const awake = keepAwake(() => started && $('start').hidden);
  // The privacy link leaves the page: an old app shell has no way back from it. A current shell
  // announces itself late on Android, so ask again whenever the menu shows.
  const shellLink = () => { if (window.ReactNativeWebView) $('privacy-link').hidden = !window.NEON_SHELL; };
  shellLink();
  setTimeout(shellLink, 2000);
  new MutationObserver(() => { awake(); shellLink(); }).observe($('start'), { attributes: true, attributeFilter: ['hidden'] });
  btn.addEventListener('click', () => enter());
  function enter({ prologue: play } = {}) {
    if (cine) return;
    try { sfx.unlock(); } catch (e) { /* sound is optional */ }
    const fresh = !started && isFresh();
    if (fresh && (play ?? wantsNow())) return openPrologue(fresh);
    begin(null, fresh);
  }
  // A run that has had its opening is not new, even before anything counts as progress.
  function isFresh() { return !caseState.data.prologue && !hasProgress({ ...savePayload(), playtime: slots.playtime }); }
  function wantsNow() {
    if (ROOM) return false;
    return wantsPrologue({ fresh: true, seen: prologueSeen() && !slots.run.claim, // New game always opens with it
       force: /[?&]prologue=1\b/.test(location.search), debug: DEBUG, nogl: NOGL,
      bench: BENCH, skip: false });
  }
  function prologueSeen() { try { return localStorage.getItem(PROLOGUE_SEEN) === '1'; } catch { return false; } }
  function openPrologue(fresh) {
    $('start').hidden = true;
    document.body.classList.add('in-prologue');
    cine = playPrologue({ doc: document, win: window, audio: media?.audio, camera,
      spawn: { x: PLAYER_SPAWN.x, y: GROUND + EYE, z: PLAYER_SPAWN.z }, mara: MARA,
      reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
      onEnd(reason) {
        cine = null;
        document.body.classList.remove('in-prologue');
        try { localStorage.setItem(PROLOGUE_SEEN, '1'); } catch { /* storage is optional */ }
        camera.position.set(PLAYER_SPAWN.x, GROUND + EYE, PLAYER_SPAWN.z);
        faceMara();
        begin(reason, fresh);
      } });
  }
  function begin(reason, fresh) { // reason: how the prologue ended
    if (reason) caseState.data.prologue = reason === 'done' ? 'played' : 'skipped';
    else if (fresh && !DEBUG && !NOGL && !BENCH) caseState.data.prologue = 'skipped';
    const first = !started;
    started = true;
    gameEvents.emit('game:start');
    gfx.playStarted(); // graphics
    $('start').hidden = true;
    session.begin();
    $('pause-save').hidden = false;
    for (const id of ['hud', 'reputation', 'story-panel', 'actions', 'minimap', 'crosshair']) $(id).hidden = false;
    onHeistChange();
    session.resume(true, !!reason); // Esc, or a film that ends alone, is no gesture for the mouse
    if (first) {
      playStart = performance.now(); // core-feel
      const blank = !hasProgress({ ...savePayload(), playtime: slots.playtime });
      if (ROOM) { resume = null; $('crew-hud').hidden = false; return; }
      payCrew();
      const plan = resume;
      if (plan) resumeSeat(plan);
      resume = null; // from here the city is what gets saved
      if (plan?.heat) wanted.addHeat(plan.heat, 'resume'); // loading wiped the sheet
      const open = autoAcceptTarget({ get: heists.get, activeId: heists.active()?.id });
      // After the prologue the job is taken from Mara herself: a route to her, not a contract.
      const meet = !!open && caseState.data.prologue === 'played';
      if (meet) setWaypoint({ name: MARA.name, x: MARA.x, z: MARA.z });
      const auto = meet ? null : open;
      const chased = wanted.stars > 0 && plan?.heat >= 10;
      if (auto && heists.accept(auto.id)) contractAccepted(auto, 'Contract accepted: ' + auto.title + '. Follow the gold route to the marker.');
      // In a contract, the first thing said after Continue is that contract and its step.
      else if (contractLine()) contractNote(contractLine());
      // Said in unvoiced words: a recorded lead played again on every Continue.
      else if (!meet && !chased && !plan?.droppedJob) story.showNarrative(nextStep() + words(' · H / Heists', ' · Open Heists', ' · D-pad up / Heists'));
      if (chased) story.showNarrative('The police are still after you. Break line of sight.', 'objective');
      if (plan?.droppedJob) story.showNarrative('Your street job was dropped. Open Heists to start it again.', 'objective');
      // An older save has no stars in it: a saved getaway must not become a free one.
      if (!plan?.known.wanted) raiseAlarm();
      if (places.tellMoved() && !blank) toasts.push('objective', 'The shops have moved. Open the map to find them.');
      if (blank) director.pushNews('A newcomer arrived in Neon City with $500 and a small apartment.', { force: true });
      if (slots.run.claim) {
        const id = slots.claim(savePayload());
        if (id) story.showNarrative(`New game in Slot ${id.slice(-1)}.`, 'objective');
      }
      if (blank) gameEvents.emit('run:new', { slot: slots.run.slot });
    }
  }
  if (/[?&]debug\b/.test(location.search)) {
    window.__nc.jobs = jobs; // jobs-economy
    Object.assign(window.__nc, { wanted, police, wantedUI, gameEvents, toasts, juice, venues, tickets, heists, director, nano, easterEggs, heistUI, saveGame, loadGame, story, openHeists, closeHeists, session, controls, interact, keys, vehicleSystem, combat, playerVehicles, player, camera, renderer, world, peds, traffic, platform });
    // region saves
    Object.assign(window.__nc, { slots, saveUI, applySave });
    // endregion saves
    // region graphics
    // endregion graphics



    // region police
    Object.assign(window.__nc, { incident, wantedGame, jobProps, places, fronts, policeCombat, policeAir, policeFx, cheats, cheatBuffs, activateCheat, crewNet, crewViews, realPolice, crewBank, crewPolice: () => police, damagePlayer, fireWeapon, enterVehicle, exitVehicle });
    // endregion police



    // region phone
    if (window.__nc) Object.assign(window.__nc, { phoneUI, phonePrefs, comms, messages: comms.messages, feed: comms.feed, setWaypoint, waypoint: () => propertyTarget });
    // endregion phone



    // region map
    if (window.__nc) Object.assign(window.__nc, { mapScreen });
    // endregion map



    // region touch
    if (DEBUG) {
      window.__nc.route = () => (propertyTarget ? propertyGps : gps)?.ahead(player);
      window.__nc.touch = () => touchOptions;
      window.__nc.held = () => [...session.held];
    }
    // endregion touch



    // region world
    window.__nc.crowd = () => crowdFocus;
    window.__nc.lap = lap;
    // endregion world



    // region story
    Object.assign(window.__nc, { caseState, lessons, calls: () => calls, cine: () => cine });
    // endregion story



    // region secrets
    window.__nc.secrets = secrets;
    window.__nc.secretWriter = secretWriter;
    window.__nc.secretFx = () => secretFx;
    // endregion secrets



    // region street
    if (window.__nc) window.__nc.street = streetGame;
    // endregion street



    // region feel
    Object.assign(window.__nc, { feel, haptics, flow: feel?.flow });
    // endregion feel
  }
  frame();
}
boot();
