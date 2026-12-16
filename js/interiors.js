import * as THREE from './three.module.js';
import { createWorldRegistry, registerWorldTile } from './render-budget.js';
import { approachFor } from './route-approach.js';

// Sidewalk points outside the V2.1 signs, not the centres of solid buildings.
export const doors = [
  ['BEK_Studios',0,22,0x66ebff,'Work 4h · +$60 · −8 HP'],
  ['Nexus_Cafe',10,22,0xffbc75,'Coffee · $5','Coffee break · +10 health'],
  ['Neon_Bank',10,35,0x76ffcd,'Check balance'],
  ['After_Dark_Nightclub',-22.6,10,0xff48be,'Switch dance lights'],
  ['Neon_Motors_Garage',-22.6,-10,0xff873a,'Read service board','Street parking: leave room on both sides to exit.'],
  ['Player_Apartment',-22.6,46,0xffce98,'Sleep 8 hours','Rested · +40 health'],
  ['Police_Station',-36,10,0x86baff,'Check heat'],
  ['Astrocode_HQ',5.5,-92,0x888aff,'Run diagnostics'],
].map(([file,x,z,color,action,note]) => ({file,x,z,color,action,note,name:file.replaceAll('_',' '),...(approachFor({x,z})?{approach:approachFor({x,z})}:{})}));

function mark(scene,door) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 96;
  const ctx = c.getContext('2d'); ctx.fillStyle = '#080e22'; ctx.fillRect(0,0,512,96);
  ctx.strokeStyle = '#75faff'; ctx.lineWidth = 6; ctx.strokeRect(3,3,506,90);
  ctx.font = 'bold 38px system-ui'; ctx.textAlign = 'center'; ctx.fillStyle = 'white';
  ctx.fillText('↳ '+door.name,256,60,482);
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace;
  const tag = new THREE.Sprite(new THREE.SpriteMaterial({map,toneMapped:false}));
  tag.scale.set(3.7,0.7,1); tag.position.set(door.x,3,door.z);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.69,0.8,32),new THREE.MeshBasicMaterial({color:door.color,side:THREE.DoubleSide}));
  ring.rotation.x = -Math.PI/2; ring.position.set(door.x,0.44,door.z);
  scene.add(tag,ring);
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

export class Interiors {
  constructor({city,loader,camera,session,canvas,use,allowed,talk,venueState,permitted,task,busy}) {
    Object.assign(this,{city,loader,camera,session,canvas,use,allowed,talk,venueState,permitted,task,busy});
    this.registry = createWorldRegistry();
    this.panel = document.querySelector('#venue');
    this.toggle = document.querySelector('#door');
    this.service = document.querySelector('#service');
    this.status = document.querySelector('#venue-status');
    this.speak = document.querySelector('#speak');
    this.speak.onclick = talk;
    this.toggle.onclick = () => this.interact();
    this.service.onclick = () => this.activate();
    doors.forEach(d => mark(city,d));
  }
  refresh(player, speaker) {
    if (this.current || this.loading) return;
    const next = this.allowed() && doors.find(d => this.permitted(d) && Math.hypot(d.x-player.x,d.z-player.z)<2.4);
    const label = speaker ? `T · Talk to ${speaker}` : '';
    if (label !== this.speakerLabel) {
      this.speakerLabel = label;
      this.speak.textContent = label;
      this.speak.hidden = !speaker;
    }
    if (next !== this.near) {
      this.near = next;
      this.panel.hidden = !next;
      this.status.textContent = '';
      if (next) this.toggle.textContent = `E · Enter ${next.name}`;
    }
  }
  async interact() {
    if (this.session.blocked || this.session.panel || this.loading) return;
    if (this.current) return this.busy() ? undefined : this.exit();
    const door = this.near;
    if (!door || !this.allowed()) return;
    this.loading = true;
    this.speak.hidden = true;
    this.speakerLabel = null;
    this.status.textContent = 'Opening '+door.name+'…';
    this.session.held.clear();
    try {
      const {scene:model} = await this.loader.loadAsync(`assets/models/Interiors/${door.file}.glb`);
      this.owner = registerWorldTile(this.registry,door.file,model);
      this.owner.releaseOwned();
      if (this.session.blocked || this.session.panel || !this.allowed()) {
        this.owner.release(); this.status.textContent = ''; return;
      }
      const room = new THREE.Scene();
      room.background = new THREE.Color(0x111429); room.environment = this.city.environment;
      const key = new THREE.PointLight(door.color,28,14);
      key.position.set(-2,2.8,-1);
      const fill = new THREE.PointLight(0xffddbe,21,12); fill.position.set(2,2.6,3);
      room.add(model,key,fill,new THREE.HemisphereLight(0xe8edff,0x785880,2.15));
      const hq = door.file === 'Astrocode_HQ';
      this.width = hq ? 6.56 : 5.56; this.depth = hq ? 6.56 : 4.56;
      this.boxes = obstacles(model);
      const spawn = new THREE.Vector3(0,1.7,this.depth-0.33);
      for (let i=0; this.blocked(spawn.x,spawn.z); i++) {
        if (i>90) throw Error('No clear entry');
        spawn.x = (i%13-6)*0.6; spawn.z = this.depth-0.33-Math.floor(i/13)*0.5;
      }
      this.saved = {position:this.camera.position.clone(),rotation:this.camera.rotation.clone(),focus:document.activeElement};
      this.camera.position.copy(spawn); this.camera.rotation.set(0,0,0,'YXZ');
      this.current = {door,room,key,spawn};
      document.body.classList.add('inside');
      this.toggle.textContent = 'E · Exit '+door.name;
      this.service.hidden = false; this.service.textContent = 'R · '+(this.task() ? 'Task: '+this.task() : door.action);
      this.status.textContent = door.name;
      if (door.file === 'After_Dark_Nightclub') {
        if (this.venueState.ice) key.color.setHex(0x20ffff);
        this.status.textContent = this.venueState.ice ? 'Ice lights' : 'Rose lights';
      }
      if (door.file === 'BEK_Studios') this.status.textContent = 'Studio desk · One shift per day';
      if (this.task()) this.status.textContent = 'Contract task ready';
      this.session.held.clear(); this.canvas.focus({preventScroll:true});
    } catch (err) {
      this.owner?.release(); this.status.textContent = 'Room unavailable. Try again.';
      console.warn('Interior',err);
    } finally { this.loading = false; }
  }
  blocked(x,z) {
    return Math.abs(x)>this.width || Math.abs(z)>this.depth || this.boxes.some(b => x>=b.min.x && x<=b.max.x && z>=b.min.z && z<=b.max.z);
  }
  move(x,z) {
    const p = this.camera.position;
    const steps = Math.ceil(Math.hypot(x,z)/0.14);
    for (let i=0;i<steps;i++) {
      if (!this.blocked(p.x+x/steps,p.z)) p.x += x/steps;
      if (!this.blocked(p.x,p.z+z/steps)) p.z += z/steps;
    }
  }
  activate() {
    if (this.current && !this.service.hidden && !this.busy() && !this.session.blocked && !this.session.panel) this.status.textContent = this.use(this.current);
  }
  exit() {
    this.camera.position.copy(this.saved.position); this.camera.rotation.copy(this.saved.rotation);
    this.session.held.clear(); this.owner.release(); this.owner = this.current = this.boxes = null;
    document.body.classList.remove('inside');
    this.service.hidden = true; this.status.textContent = '';
    this.toggle.textContent = 'E · Enter '+this.near.name;
    const focus = this.saved.focus;
    (focus?.isConnected && focus !== document.body ? focus : this.canvas).focus({preventScroll:true});
    this.saved = null;
  }
}
