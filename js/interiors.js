import { loadGuests, loadVenueWorker, placeVenueWorker } from './venue-workers.js';
import { createRoomShell } from './room-shell.js';
import { buildProp } from './job-props.js';
import { atRoomTask, ROOM_TASKS, TASK_REACH } from './job-props-plan.js';
import { buildingName } from './building-names.js';
import { isShop, SHOPS, shopStation } from './commerce.js';
import { createArmPose } from './street/pose.js';
import { createShopRoom } from './shop-room.js';
import { createServiceRoom, hasServiceRoom } from './service-rooms.js';
import { FRONTS, spotOf } from './places-plan.js';
import { isService, SERVICES, serviceStation } from './services.js';
import { createApartmentBroadcast } from './apartment-broadcast.js';
import { furnitureFootprint } from './furniture-layout.js';
import { readTvChannel, readTvVolume, TV_CHANNELS, tvChannelLabel } from './tv-channels.js';
import { createPlacedFurniture, setTvDisplay } from './placed-furniture.js';
import { applyFurniture } from './furniture.js';
import { turnHomeSign } from './neon-signs.js';
import { APARTMENTS, apartmentAssetPath, apartmentCool, apartmentOwned, apartmentStation, isApartment } from './apartments.js';
import { CASINO, casinoStationAt } from './casino.js';
import * as THREE from './three.module.js';
import { createWorldRegistry, registerWorldTile } from './render-budget.js';
import { approachFor } from './route-approach.js';
import { findClearSpot } from './unstick.js';
import { versioned } from './asset-version.js';

// Sidewalk points outside the V2.1 signs, not the centres of solid buildings.
export const doors = [
  ['BEK_Studios',0x66ebff,'Work 4h · +$60 · −8 HP'],
  ['Nexus_Cafe',0xffbc75,'Coffee · $5','Coffee break · +10 health'],
  ['Neon_Bank',0x76ffcd,'Check balance'],
  ['After_Dark_Nightclub',0xff48be,'Switch dance lights'],
  ['Neon_Motors_Garage',0xff873a,'Read service board','Street parking: leave room on both sides to exit.'],
  ...Object.entries(APARTMENTS).map(([file, {color}]) => [file,color,'Home stations']),
  ['Police_Station',0x86baff,'Check heat'],
  [CASINO,FRONTS[CASINO].color,'Play casino games'],
  ...Object.entries({...SHOPS,...SERVICES}).map(([file,{color,action}])=>[file,color,action]),
  ['Astrocode_HQ',0x888aff,'Run diagnostics'],
].map(([file,color,action,note]) => {
  const at = spotOf(file), approach = approachFor(at);
  return {file,...at,color,action,note,name:buildingName(file),...(approach?{approach}:{})};
});

function mark(scene,door) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 96;
  const ctx = c.getContext('2d'); ctx.fillStyle = '#080e22'; ctx.fillRect(0,0,512,96);
  ctx.strokeStyle = '#75faff'; ctx.lineWidth = 6; ctx.strokeRect(3,3,506,90);
  ctx.font = 'bold 38px system-ui'; ctx.textAlign = 'center'; ctx.fillStyle = 'white';
  ctx.fillText('↳ '+door.name,256,60,482);
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace;
  const tag = new THREE.Sprite(new THREE.SpriteMaterial({map,toneMapped:false}));
  tag.scale.set(3.7,0.7,1); tag.position.set(door.x,3,door.z);
  scene.add(tag);
  return tag;
}
/** The rings before all doors, drawn in one call. A hidden one has no size; `visible` works as on a mesh. */
export function doorRings(scene, list) {
  const flat = new THREE.RingGeometry(0.69,0.8,32).rotateX(-Math.PI/2);
  const mesh = new THREE.InstancedMesh(flat,new THREE.MeshBasicMaterial({side:THREE.DoubleSide}),list.length);
  mesh.name = 'door rings'; mesh.frustumCulled = false;
  const at = new THREE.Matrix4(), color = new THREE.Color();
  let shown = list.length;
  const rings = list.map((door,i) => {
    let on = true;
    const put = () => { mesh.setMatrixAt(i,on ? at.makeTranslation(door.x,0.44,door.z) : at.makeScale(0,0,0)); mesh.instanceMatrix.needsUpdate = true; };
    put(); mesh.setColorAt(i,color.setHex(door.color));
    return {
      get visible() { return on; },
      set visible(v) {
        if (v === on) return;
        on = v; shown += v ? 1 : -1; mesh.visible = shown > 0; put();
      },
    };
  });
  scene.add(mesh);
  return rings;
}

// A single bounding box would block whole rooms in the batched HQ.
function obstacles(root) {
  const boxes = [], point = new THREE.Vector3();
  root.updateMatrixWorld(true);
  root.traverse(o => {
    if (!o.isMesh) return;
    const {index,attributes:{position}} = o.geometry;
    const count = index?.count ?? position.count;
    for (let i=0;i<count;i+=3) {
      const box = new THREE.Box3();
      for (let k=i;k<i+3;k++) box.expandByPoint(point.fromBufferAttribute(position,index ? index.getX(k) : k).applyMatrix4(o.matrixWorld));
      if (box.max.y > 0.22 && box.min.y < 1.84) boxes.push(box.expandByScalar(0.27));
    }
  });
  return boxes;
}

const standStation = {id: 'stand', label: 'Stand up'};
const tvLabel = powered => powered ? 'Turn TV off' : 'Turn TV on';

// Hands go up over whatever the body was doing, and come down the same way.
function raise(person, dt) {
  person.after?.();
  person.arms ??= createArmPose(person.model, 'hands');
  person.arms.restore();
  person.mixer?.update(dt);
  person.raised = Math.max(0, Math.min(1, (person.raised ?? 0) + (person.handsUp ? dt : -dt) / 0.35));
  person.arms.apply(person.raised);
}

const TO_COUNTER = 'Walk to the counter to shop.', TO_DESK = 'Walk to the counter.';
export class Interiors {
  constructor({quality,city,loader,camera,session,canvas,use,allowed,talk,venueState,homes,commerce,permitted,task,busy,touch=()=>false,refused=()=>false}) {
    Object.assign(this,{quality,city,loader,camera,session,canvas,use,allowed,talk,venueState,homes,commerce,permitted,task,busy,touch,refused});
    this.registry = createWorldRegistry();
    this.pieceBoxes = [];
    this.pieceStations = [];
    this.broadcasts = [];
    this.arcadeBroadcast = null;
    this.activeChannels = new Set();
    this.poweredTvs = [];
    this.remote = document.querySelector('#tv-remote');
    this.remoteLabel = document.querySelector('#tv-channel');
    this.remoteVolume = document.querySelector('#tv-volume');
    this.remoteVolumeValue = document.querySelector('#tv-volume-value');
    this.remoteMute = document.querySelector('#tv-mute');
    this.panel = document.querySelector('#venue');
    this.toggle = document.querySelector('#door');
    this.service = document.querySelector('#service');
    this.status = document.querySelector('#venue-status');
    this.speak = document.querySelector('#speak');
    this.speak.onclick = talk;
    this.toggle.onclick = () => this.interact();
    this.service.onclick = () => this.activate();
    const rings = doorRings(city,doors);
    this.markers = doors.map((door,i) => ({door, tag: mark(city,door), ring: rings[i]}));
  }
  // Key names are for keyboards; a touch button already is the control.
  key(prefix) {
    const mode = this.touch?.();
    if (mode === 'pad') return prefix.startsWith('E') ? 'A · ' : ''; // X and Y have no panel button
    return mode ? '' : prefix;
  }
  refresh(player, speaker) {
    if (this.current || this.loading) return;
    // Two doors can share a stretch of pavement: the one the contract asks for wins anywhere in its ring.
    const near = (d, reach) => this.permitted(d) && Math.hypot(d.x-player.x,d.z-player.z)<reach;
    const next = this.allowed() && (doors.find(d => this.task?.(d) && near(d, 4)) || doors.find(d => near(d, 2.4)));
    for (const {door,tag} of this.markers) {
      tag.visible = door !== next && Math.hypot(door.x-player.x,door.z-player.z) < 24;
    }
    const label = speaker ? `${this.key('T · ')}Talk to ${speaker}` : '';
    if (label !== this.speakerLabel) {
      this.speakerLabel = label;
      this.speak.textContent = label;
      this.speak.hidden = !speaker;
    }
    if (next !== this.near) {
      this.near = next;
      this.panel.hidden = !next;
      this.status.textContent = '';
    }
    if (!next) return;
    // A refused door says why before it is pressed, and no key is offered for it.
    const prompt = this.refused(true) ? `Lose the police to enter ${next.name}` : `${this.key('E · ')}Enter ${next.name}`;
    if (this.toggle.textContent !== prompt) this.toggle.textContent = prompt;
  }
  async interact() {
    if (this.session.blocked || this.session.panel || this.loading) return;
    if (this.current) {
      if (!this.busy() && this.canExit) return this.exit();
      if (!this.busy()) this.status.textContent = 'Return to the lit entrance to exit.';
      return;
    }
    const door = this.near;
    if (!door || !this.allowed() || this.refused?.()) return;
    this.loading = true;
    this.speak.hidden = true;
    this.speakerLabel = null;
    this.status.textContent = 'Opening '+door.name+'…';
    this.session.held.clear();
    try {
      const model = door.file === CASINO
        ? (await import('./casino-room.js')).createCasinoRoom({quality: this.quality?.()})
        : door.file === 'After_Dark_Nightclub' ? (await import('./club-room.js')).createClubRoom({quality: this.quality?.()})
        : hasServiceRoom(door.file) ? createServiceRoom(door.file, {quality: this.quality?.()})
        : isShop(door.file) ? await createShopRoom(door.file, this.loader)
        : (await this.loader.loadAsync(isApartment(door.file) ? apartmentAssetPath(door.file) : versioned(`assets/models/Interiors/${door.file}.glb`))).scene;
      this.owner = registerWorldTile(this.registry,door.file,model);
      this.owner.releaseOwned();
      const [asset, guests] = await Promise.all([loadVenueWorker(this.loader, door.file), loadGuests(door.file, this.loader)]);
      if (this.session.blocked || this.session.panel || !this.allowed()) {
        this.owner.release();
        for (const {model} of [asset, ...guests]) registerWorldTile(this.registry,'unused-worker',model).release();
        this.status.textContent = '';
        return;
      }
      const room = new THREE.Scene();
      room.background = new THREE.Color(0x111429); room.environment = this.city.environment;
      const key = new THREE.PointLight(door.color,28,14);
      key.position.set(-2,2.8,-1);
      const fill = new THREE.PointLight(0xffddbe,21,12); fill.position.set(2,2.6,3);
      const apartment = isApartment(door.file);
      if (apartment) turnHomeSign(model);
      room.add(model,key,fill,new THREE.HemisphereLight(0xe8edff,0x785880,apartment ? .85 : 2.15));
      model.userData.light?.(room, key, fill);
      if (apartment) {
        const windowLight = new THREE.PointLight(0x68a3ff, 18, 11);
        windowLight.position.set(0, 2.55, -3.95);
        room.add(windowLight);
      }
      const hq = door.file === 'Astrocode_HQ';
      this.width = hq ? 6.56 : 5.56; this.depth = hq ? 6.56 : 4.56;
      this.boxes = obstacles(model.userData.solids ?? model); // detailed rooms bring plain boxes
      this.shut = model.userData.blocks ?? null; // the vault door, until it is open
      // A contract task in here has its own thing to work on, with a gold ring in front of it.
      const plan = this.task(door) ? ROOM_TASKS[door.file] : null;
      const job = plan ? {plan, prop: buildProp(plan), at: false, progress: null} : null;
      const solid = (x, z, hx, hz) => this.boxes.push(new THREE.Box3(new THREE.Vector3(x-hx-.27,0,z-hz-.27), new THREE.Vector3(x+hx+.27,2,z+hz+.27)));
      if (job?.prop.solid) solid(plan.x, plan.z, job.prop.solid.hx, job.prop.solid.hz);
      for (const guest of guests) solid(guest.x, guest.z, .1, .1);
      const spawn = new THREE.Vector3(0,1.7,this.depth-(apartment ? 0.72 : 0.33));
      for (let i=0; this.blocked(spawn.x,spawn.z); i++) {
        if (i>90) throw Error('No clear entry');
        spawn.x = (i%13-6)*0.6; spawn.z = this.depth-0.33-Math.floor(i/13)*0.5;
      }
      this.saved = {position:this.camera.position.clone(),rotation:this.camera.rotation.clone(),focus:document.activeElement};
      this.camera.position.copy(spawn); this.camera.rotation.set(0,0,0,'YXZ');
      this.camera.updateMatrixWorld(); // the camera hangs in the city scene: the first picture in here must not use the place outside
      const worker = placeVenueWorker(door,asset,spawn,(x,z)=>this.blocked(x,z));
      const extras = new THREE.Group();
      extras.add(worker.model, ...guests.map(guest => guest.model));
      const shell = createRoomShell(door.file, model, door.color);
      if (shell) { extras.add(shell); key.position.y = fill.position.y = 2; } // clear of the new ceiling
      if (job) {
        const ring = new THREE.Mesh(new THREE.RingGeometry(.62,.8,36),new THREE.MeshBasicMaterial({color:0xffe156,side:THREE.DoubleSide}));
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(plan.stand.x,.03,plan.stand.z);
        extras.add(job.prop.group, ring);
        job.ring = ring;
      }
      const exit = new THREE.Mesh(new THREE.RingGeometry(.56,.64,28),new THREE.MeshBasicMaterial({color:0x8fe7fc,side:THREE.DoubleSide}));
      exit.rotation.x = -Math.PI / 2;
      exit.position.set(spawn.x,.026,spawn.z);
      extras.add(exit);
      this.extrasOwner = registerWorldTile(this.registry,'extras:'+door.file,extras);
      this.extrasOwner.releaseOwned();
      room.add(extras);
      model.userData.cast?.(guests);
      this.current = {door,room,key,fill,spawn,model,worker,guests,job};
      model.userData.showAppearance?.(this.commerce);
      if (apartment) {
        this.lightApartment();
        this.updateFurniture();
        this.updatePlacedFurniture();
      }
      document.body.classList.add('inside');
      this.toggle.textContent = this.key('E · ')+'Exit '+door.name;
      this.service.hidden = false; this.service.textContent = this.key('R · ')+(this.task(door) ? 'Task: '+this.task(door) : door.action);
      this.status.textContent = door.name;
      if (door.file === 'After_Dark_Nightclub') {
        if (this.venueState.ice) key.color.setHex(0x20ffff);
        this.status.textContent = 'PULSE · ' + (this.venueState.ice ? 'Ice lights' : 'Rose lights');
      }
      if (door.file === 'BEK_Studios') this.status.textContent = 'Studio desk · One shift per day';
      if (this.task(door)) this.status.textContent = job ? 'Walk to ' + plan.thing : 'Contract task ready';
      this.session.held.clear(); this.canvas.focus({preventScroll:true});
    } catch (err) {
      this.owner?.release(); this.extrasOwner?.release(); this.status.textContent = 'Room unavailable. Try again.';
      console.warn('Interior',err);
    } finally { this.loading = false; }
  }
  get canExit() {
    const spawn = this.current?.spawn;
    return Boolean(spawn && !this.seated && Math.hypot(spawn.x-this.camera.position.x,spawn.z-this.camera.position.z) < 1.55);
  }
  workerNearby() {
    const worker = this.current?.worker;
    return worker && Math.hypot(worker.x-this.camera.position.x,worker.z-this.camera.position.z) < 2.15 ? worker : null;
  }
  talkStaff() {
    const worker = this.workerNearby();
    if (worker) this.status.textContent = worker.name + ' · ' + worker.role + ' — ' + worker.tip;
  }
  // At the thing the contract task is about. While the task runs the player may shift about a little.
  atTask(slack = 0) {
    const {x, z} = this.camera.position;
    return !this.current || atRoomTask(this.current.door.file, x, z, TASK_REACH + slack);
  }
  // progress: null before the task, 0 to 1 while it runs, 1 once it is done.
  updateTask(progress) {
    const {job, door} = this.current;
    if (!job) return;
    job.prop.set(progress ?? 0, performance.now() / 1000);
    job.ring.visible = progress === null;
    const at = progress === null && this.atTask();
    if (progress === null && (at !== job.at || job.progress !== null)) {
      this.status.textContent = at ? 'Contract task ready' : 'Walk to ' + job.plan.thing;
    }
    job.at = at; job.progress = progress;
    this.service.toggleAttribute('data-far', progress === null && !at && !!this.task(door));
  }
  updateEntrance(dt, progress = null) {
    const worker = this.current.worker;
    raise(worker, dt);
    for (const guest of this.current.guests) raise(guest, dt);
    this.updateTask(progress);
    this.current.model.userData.stage?.update(dt, this.camera);
    if (!this.canExit && document.activeElement === this.toggle) this.canvas.focus({preventScroll:true});
    this.toggle.hidden = !this.canExit;
    const nearby = this.workerNearby();
    this.speak.hidden = !nearby;
    if (nearby) {
      const label = this.key('T · ') + 'Talk to ' + nearby.name;
      if (this.speak.textContent !== label) this.speak.textContent = label;
    }
  }
  blocked(x,z,ignorePiece) {
    return Math.abs(x)>this.width || Math.abs(z)>this.depth || this.shut?.(x,z) || this.boxes.some(b => x>=b.min.x && x<=b.max.x && z>=b.min.z && z<=b.max.z) ||
      this.pieceBoxes.some(b => b.id !== ignorePiece && x>=b.minX && x<=b.maxX && z>=b.minZ && z<=b.maxZ);
  }
  // If a saved furniture layout or a collision edit left the player inside a solid, ordinary
  // axis-separated movement can never get out: every small step is still inside. Move to the
  // nearest clear point first (and never while seated on a sofa). The entry spawn is the fallback.
  keepPlayerClear() {
    if (this.seated) return false;
    const p = this.camera.position;
    if (!this.blocked(p.x, p.z)) return false;
    const spawn = this.current?.spawn;
    const spot = findClearSpot((x, z) => this.blocked(x, z), p.x, p.z) ||
      (spawn && findClearSpot((x, z) => this.blocked(x, z), spawn.x, spawn.z, { maxRadius: 2 }));
    if (!spot) return false;
    p.x = spot.x; p.z = spot.z;
    return true;
  }
  move(x,z) {
    if (this.seated) return;
    const p = this.camera.position;
    this.keepPlayerClear();
    const steps = Math.ceil(Math.hypot(x,z)/0.14);
    for (let i=0;i<steps;i++) {
      if (!this.blocked(p.x+x/steps,p.z)) p.x += x/steps;
      if (!this.blocked(p.x,p.z+z/steps)) p.z += z/steps;
    }
  }
  get station() {
    const file = this.current?.door.file;
    if (file === CASINO) return casinoStationAt(this.camera.position);
    if (isShop(file)) return shopStation(file, this.camera.position);
    if (isService(file)) return this.seated ? SERVICES[file].station : serviceStation(file, this.camera.position);
    if (this.seated) return standStation;
    return this.nearPlacedFurniture() ?? apartmentStation(file, this.homes, this.camera.position);
  }
  nearPlacedFurniture() {
    const {x, z} = this.camera.position;
    let nearest, best = 1.05;
    for (const station of this.pieceStations) {
      const {bounds, pieceId} = station;
      const atX = THREE.MathUtils.clamp(x, bounds.minX, bounds.maxX);
      const atZ = THREE.MathUtils.clamp(z, bounds.minZ, bounds.maxZ);
      const distance = Math.hypot(atX - x, atZ - z);
      if (distance >= best) continue;
      const steps = Math.ceil(distance / .23);
      let clear = true;
      for (let i = 1; i <= steps; i++) {
        if (this.blocked(x + (atX - x) * i / steps, z + (atZ - z) * i / steps, pieceId)) {
          clear = false;
          break;
        }
      }
      if (clear) { nearest = station; best = distance; }
    }
    return nearest;
  }
  sit(station) {
    const {x, z, turn} = station.pose;
    this.seated = {id: station.pieceId, standing: this.camera.position.clone()};
    const angle = turn * Math.PI / 2;
    this.camera.position.set(x - .10 * Math.sin(angle), 1.23, z + .10 * Math.cos(angle));
    this.camera.rotation.set(0, Math.PI - angle, 0, 'YXZ');
    const tv = this.closestTvForSofa();
    if (tv) {
      this.seated.tvId = tv.pieceId;
      this.faceTv(tv);
    }
    this.session.held.clear();
    const mode = this.touch?.();
    return mode === 'pad' ? 'Seated · Press A to stand' : mode ? 'Seated · Tap Stand up' : 'Seated · Press E or R to stand';
  }
  stand() {
    this.camera.position.copy(this.seated.standing);
    if (this.seated.looked) this.camera.rotation.copy(this.seated.looked);
    this.seated = null;
    this.session.held.clear();
    return 'Stood up';
  }
  /** Into the ring for a bout: you stand there until it is over, then stand() puts you back. */
  climb({x, y, z}) {
    this.seated = {id: 'ring', standing: this.camera.position.clone(), looked: this.camera.rotation.clone()};
    this.camera.position.set(x, y, z);
    this.camera.rotation.set(-.06, 0, 0, 'YXZ');
    this.session.held.clear();
  }
  closestTvForSofa() {
    const {x, z} = this.camera.position;
    let nearest, best = Infinity;
    for (const tv of this.pieceStations) {
      if (tv.id !== 'tv') continue;
      const dx = x - tv.pose.x, dz = z - tv.pose.z;
      const turn = tv.pose.turn * Math.PI / 2;
      const front = dz * Math.cos(turn) - dx * Math.sin(turn);
      const distance = Math.hypot(dx, dz) + (front > 0 ? 0 : 20);
      if (distance < best) { nearest = tv; best = distance; }
    }
    return nearest;
  }
  remoteTv(station = this.station) {
    if (!this.seated) return station?.id === 'tv' ? station : null;
    return this.pieceStations.find(entry => entry.id === 'tv' && entry.pieceId === this.seated.tvId) ?? this.closestTvForSofa();
  }
  faceTv(tv) {
    this.camera.lookAt(tv.pose.x, .95, tv.pose.z);
    return 'Facing TV';
  }
  refreshRemote(station, force = false) {
    const target = this.remoteTv(station);
    this.remote.hidden = !target;
    if (!target) { this.remoteSettings = null; return; }
    const tv = this.homes.pieces[this.current.door.file].find(piece => piece.id === target.pieceId);
    const label = (tv.powered ? '' : 'TV off · ') + tvChannelLabel(readTvChannel(tv.channel));
    if (this.remoteLabel.textContent !== label) this.remoteLabel.textContent = label;
    const volume = readTvVolume(tv.volume);
    const muted = tv.muted === true;
    const settings = [this.current.door.file, tv.id, volume, muted].join(':');
    if (force || settings !== this.remoteSettings) {
      this.remoteSettings = settings;
      this.remoteVolume.value = volume;
      this.remoteVolumeValue.textContent = volume + '%';
      this.remoteMute.textContent = muted ? 'Unmute' : 'Mute';
      this.remoteMute.setAttribute('aria-pressed', String(muted));
    }
  }
  setTvPower(id, powered, channel) {
    const unit = this.pieceModel?.getObjectByName('Furniture ' + id);
    if (!unit) return;
    setTvDisplay(unit, powered, channel);
    const station = this.pieceStations.find(entry => entry.pieceId === id);
    if (station) station.label = tvLabel(powered);
    this.refreshTvChannels();
    this.refreshRemote(this.station);
  }
  refreshTvChannels() {
    this.activeChannels.clear();
    this.poweredTvs = this.homes.pieces[this.current.door.file].filter(piece => piece.type === 'tv' && piece.pose && piece.powered);
    for (const piece of this.poweredTvs) this.activeChannels.add(readTvChannel(piece.channel));
  }
  updateBroadcasts(now, headline, time, cars) {
    for (const channel of this.activeChannels) this.broadcasts[channel].draw(now, headline, time, cars);
  }
  updateArcadeScreen(now, id, arcade) {
    if (this.arcadeScreenId !== id) {
      const previous = this.pieceModel?.getObjectByName('Furniture ' + this.arcadeScreenId)?.getObjectByName('Pixel Arena screen');
      if (previous) previous.visible = false;
      this.arcadeScreenId = id;
    }
    if (!arcade) return;
    const screen = this.pieceModel?.getObjectByName('Furniture ' + id)?.getObjectByName('Pixel Arena screen');
    if (screen) {
      screen.visible = true;
      this.arcadeBroadcast.draw(now, '', '', [], arcade);
    }
  }
  updateFurniture() {
    const file = this.current?.door.file;
    if (isApartment(file)) applyFurniture(this.current.model, this.homes.furniture[file]);
  }
  updatePlacedFurniture() {
    const {door, room} = this.current;
    const pieces = this.homes.pieces[door.file].filter(piece => piece.pose);
    this.removePlacedFurniture();
    if (!pieces.length) return;
    if (pieces.some(piece => piece.type === 'tv')) {
      this.broadcasts = TV_CHANNELS.map((_, channel) => createApartmentBroadcast(channel));
      this.arcadeBroadcast = createApartmentBroadcast(2);
    }
    this.pieceModel = createPlacedFurniture(pieces, this.broadcasts.map(broadcast => broadcast.texture),
      this.arcadeBroadcast?.texture);
    this.refreshTvChannels();
    this.pieceOwner = registerWorldTile(this.registry, 'furniture:' + door.file, this.pieceModel);
    this.pieceOwner.releaseOwned();
    room.add(this.pieceModel);
    this.pieceBoxes = pieces.map(piece => ({id: piece.id, ...furnitureFootprint(piece.type, piece.pose, .27)}));
    for (const piece of pieces) {
      const action = piece.type === 'bed' ? {id: 'rest', label: 'Sleep ' + APARTMENTS[door.file].hours + ' hours'}
        : piece.type === 'sofa' ? {id: 'sit', label: 'Sit on sofa'}
        : piece.type === 'tv' ? {id: 'tv', label: tvLabel(piece.powered)} : null;
      if (action) this.pieceStations.push({...action, pieceId: piece.id, pose: piece.pose,
        bounds: furnitureFootprint(piece.type, piece.pose)});
    }
    // A restored layout can overlap where the player is standing. Free them now, not on the
    // first movement key (which would otherwise look like "the game froze").
    this.keepPlayerClear();
  }
  removePlacedFurniture() {
    this.pieceModel?.removeFromParent();
    this.pieceOwner?.release();
    this.pieceModel = this.pieceOwner = null;
    this.broadcasts = [];
    this.arcadeBroadcast = null;
    this.arcadeScreenId = undefined;
    this.poweredTvs = [];
    this.activeChannels.clear();
    this.pieceBoxes = [];
    this.pieceStations = [];
  }
  lightApartment() {
    const {door, key, fill} = this.current;
    const cool = apartmentCool(door.file, this.homes);
    key.color.setHex(cool ? 0x6bc7ff : 0xffb477);
    key.intensity = cool ? 22 : 20;
    fill.color.setHex(cool ? 0x988aff : 0xffdec0);
    fill.intensity = cool ? 11 : 14;
  }
  refreshApartmentService() {
    const station = this.station;
    this.refreshRemote(station);
    if (station === this.lastStation && station?.label === this.lastServiceLabel && this.lastServiceRoom === this.current) return;
    this.lastServiceLabel = station?.label;
    const previousRoom = this.lastServiceRoom;
    this.lastStation = station;
    this.lastServiceRoom = this.current;
    if (!station && document.activeElement === this.service) this.canvas.focus({preventScroll:true});
    this.service.hidden = !station;
    this.toggle.textContent = this.key('E · ') + 'Exit ' + this.current.door.name;
    if (station) this.service.textContent = this.key('E / R · ') + station.label;
    if (station && [TO_COUNTER, TO_DESK].includes(this.status.textContent)) this.status.textContent = 'You are at the counter.';
    if (!station || previousRoom !== this.current) {
      this.status.textContent = apartmentOwned(this.current.door.file, this.homes)
        ? 'Walk up to furniture or a home station to use it.'
        : isShop(this.current.door.file) ? TO_COUNTER : isService(this.current.door.file) ? TO_DESK : 'Viewing · Purchase at the entry desk';
    }
  }
  refreshCasinoService() {
    const station = this.station;
    // The label follows the last device used, even while the player stands still.
    const label = station ? this.key('E / R · ') + 'Play ' + station.label : this.key('R · ') + 'Casino games';
    if (this.service.textContent !== label) this.service.textContent = label;
    if (station === this.lastStation && this.lastServiceRoom === this.current) return;
    this.lastStation = station;
    this.lastServiceRoom = this.current;
    this.status.textContent = station ? '' : 'Walk up to a table or open Casino games.';
  }
  activate() {
    if (this.current && (!this.service.hidden || this.station) && !this.busy() && !this.session.blocked && !this.session.panel) this.status.textContent = this.blockedUse?.(this.current.door) ?? this.use(this.current);
  }
  exit() {
    this.seated = null;
    this.camera.position.copy(this.saved.position); this.camera.rotation.copy(this.saved.rotation);
    this.session.held.clear(); this.removePlacedFurniture(); this.extrasOwner?.release(); this.extrasOwner = null; this.current.model.userData.dispose?.(); this.owner.release(); this.owner = this.current = this.boxes = this.shut = null;
    document.body.classList.remove('inside');
    this.service.hidden = this.remote.hidden = true; this.status.textContent = '';
    this.service.removeAttribute('data-far');
    this.speak.hidden = true; this.toggle.hidden = false;
    this.toggle.textContent = this.key('E · ')+'Enter '+this.near.name;
    const focus = this.saved.focus;
    (focus?.isConnected && focus !== document.body ? focus : this.canvas).focus({preventScroll:true});
    this.saved = this.lastServiceRoom = null;
  }
}
