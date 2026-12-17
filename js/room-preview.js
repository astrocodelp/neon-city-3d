import * as THREE from './three.module.js';
import { createPlacedFurniture } from './placed-furniture.js';
import { createWorldRegistry, registerWorldTile } from './render-budget.js';
import { furnitureFootprint } from './furniture-layout.js';
import { applyFurniture } from './furniture.js';

export function roomPreview(canvas, {loadRoom, move, unavailable, ready}) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x101a2b);
  const camera = new THREE.OrthographicCamera();
  const ray = new THREE.Raycaster();
  const floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const hit = new THREE.Vector3();
  const registry = createWorldRegistry();
  const cut = new THREE.Plane(new THREE.Vector3(0, -1, 0), 1.35);
  const light = new THREE.DirectionalLight(0xffdcc4, 2.6);
  light.position.set(5, 9, 6);
  scene.add(light, new THREE.HemisphereLight(0xd5e8ff, 0x64618c, 2.3));
  let renderer, shell, shellOwner, model, modelOwner, highlight, revision = 0, frame = 0;
  let heading = Math.PI / 4, activePiece = null, shape = '', pointer = null;
  let currentFile = null, choices;

  function requestDraw() {
    if (renderer && currentFile && !frame) {
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (currentFile && canvas.getClientRects().length) renderer.render(scene, camera);
      });
    }
  }

  function orbit(radians) {
    heading += radians;
    camera.position.set(9 * Math.sin(heading), 17, 9 * Math.cos(heading));
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    requestDraw();
  }

  function init() {
    if (renderer) return true;
    try {
      renderer = new THREE.WebGLRenderer({canvas, antialias: true});
    } catch {
      return false;
    }
    renderer.setSize(640, 450, false);
    renderer.localClippingEnabled = true;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    camera.left = -9.25;
    camera.right = 9.25;
    camera.top = 6.5;
    camera.bottom = -6.5;
    camera.near = .1;
    camera.far = 70;
    camera.updateProjectionMatrix();
    orbit(0);
    return true;
  }

  function attach(root, key) {
    const owner = registerWorldTile(registry, key, root);
    owner.releaseOwned();
    scene.add(root);
    return owner;
  }

  function discard(root, owner) {
    root?.removeFromParent();
    owner?.release();
  }

  function baseRoom(layout) {
    const root = new THREE.Group();
    const slab = new THREE.MeshStandardMaterial({color: 0x34455a, roughness: .88});
    const zone = new THREE.MeshBasicMaterial({color: 0x58cfc1, transparent: true, opacity: .21, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2});
    const wall = new THREE.MeshStandardMaterial({color: 0x6c7c8e, roughness: .8});
    function floorBox(x, z, w, d, h, material) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
      mesh.position.set(x, material === slab ? -.11 : h / 2 + .03, z);
      root.add(mesh);
      return mesh;
    }
    floorBox(0, 0, layout.width * 2, layout.depth * 2, .2, slab);
    for (const [label, x, z, w, d] of layout.fixtures) {
      const mesh = floorBox(x, z, w, d, label.includes('wall') || label === 'Divider' ? .95 : .66, wall);
      mesh.userData.fixture = true;
    }
    for (const [left, right, back, front] of layout.zones) {
      const mesh = floorBox((left + right) / 2, (back + front) / 2, right - left, front - back, .004, zone);
      mesh.renderOrder = 1;
    }
    return root;
  }

  function open(file, layout, finishes) {
    if (!init()) { unavailable('3D is unavailable. Use the floor plan to place furniture.'); return false; }
    if (currentFile === file) { requestDraw(); return true; }
    close();
    currentFile = file;
    choices = finishes;
    const generation = ++revision;
    const base = baseRoom(layout);
    shell = base;
    shellOwner = attach(base, 'base');
    requestDraw();
    loadRoom(file).then(room => {
      if (generation !== revision) {
        const discarded = registerWorldTile(registry, 'stale:' + generation, room);
        discarded.release();
        return;
      }
      room.traverse(object => {
        if (!object.isMesh) return;
        for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
          material.clippingPlanes = [cut];
        }
      });
      applyFurniture(room, choices);
      const zones = new THREE.Group();
      const retained = base.children.filter(child => child.renderOrder === 1);
      // Move the overlays out of the fallback before giving the detailed shell ownership.
      zones.add(...retained);
      zones.add(room);
      const detailedOwner = attach(zones, 'apartment');
      discard(shell, shellOwner);
      shell = zones;
      shellOwner = detailedOwner;
      ready();
      requestDraw();
    }).catch(() => {
      if (generation === revision) unavailable('Detailed room unavailable. You can still move furniture in the 3D layout.');
    });
    return true;
  }

  function sync(items, piece, draft, valid) {
    if (!currentFile) return;
    const visible = items.filter(other => other.pose && other.id !== piece?.id);
    if (piece && Number.isFinite(draft?.x) && Number.isFinite(draft?.z)) visible.push({...piece, id: piece.id ?? 0, pose: draft});
    const signature = visible.map(item => item.id + ':' + item.type).join('|');
    if (shape !== signature) {
      discard(model, modelOwner);
      model = createPlacedFurniture(visible);
      modelOwner = attach(model, 'furniture');
      shape = signature;
    }
    activePiece = piece ? model?.getObjectByName('Furniture ' + (piece.id ?? 0)) : null;
    for (const item of visible) {
      const child = model.getObjectByName('Furniture ' + item.id);
      child.position.set(item.pose.x, 0, item.pose.z);
      child.rotation.y = -item.pose.turn * Math.PI / 2;
    }
    if (piece && Number.isFinite(draft?.x) && Number.isFinite(draft?.z)) {
      if (!highlight) {
        highlight = new THREE.Mesh(new THREE.PlaneGeometry(1, 1),
          new THREE.MeshBasicMaterial({transparent: true, opacity: .48, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4}));
        highlight.rotation.x = -Math.PI / 2;
        highlight.renderOrder = 2;
        scene.add(highlight);
      }
      const {minX, maxX, minZ, maxZ} = furnitureFootprint(piece.type, draft, .045);
      highlight.scale.set(maxX - minX, maxZ - minZ, 1);
      highlight.position.set(draft.x, .057, draft.z);
      highlight.material.color.setHex(valid ? 0x6cf2bc : 0xff826d);
      highlight.visible = true;
    } else if (highlight) highlight.visible = false;
    requestDraw();
  }

  function close() {
    revision++;
    currentFile = null;
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    discard(shell, shellOwner);
    discard(model, modelOwner);
    shell = shellOwner = model = modelOwner = null;
    if (highlight) {
      scene.remove(highlight);
      highlight.geometry.dispose();
      highlight.material.dispose();
      highlight = null;
    }
    pointer = null;
    shape = '';
    activePiece = null;
  }

  function project(event) {
    const bounds = canvas.getBoundingClientRect();
    ray.setFromCamera({
      x: (event.clientX - bounds.left) / bounds.width * 2 - 1,
      y: 1 - (event.clientY - bounds.top) / bounds.height * 2,
    }, camera);
    return ray.ray.intersectPlane(floor, hit);
  }

  canvas.onpointerdown = event => {
    if (!activePiece || !event.isPrimary || event.button !== 0 || !project(event)) return;
    activePiece.updateWorldMatrix(true, true);
    const grabbed = ray.intersectObject(activePiece, true).length > 0;
    pointer = {
      id: event.pointerId,
      fromX: event.clientX,
      fromY: event.clientY,
      grabbed,
      moved: false,
      x: grabbed ? activePiece.position.x - hit.x : 0,
      z: grabbed ? activePiece.position.z - hit.z : 0,
    };
    canvas.setPointerCapture(pointer.id);
    if (!grabbed) move(hit.x, hit.z);
  };
  canvas.onpointermove = event => {
    if (event.pointerId !== pointer?.id) return;
    if (Math.hypot(event.clientX - pointer.fromX, event.clientY - pointer.fromY) > 3) pointer.moved = true;
    if (pointer.moved && project(event)) move(hit.x + pointer.x, hit.z + pointer.z);
  };
  canvas.onpointerup = event => {
    if (event.pointerId !== pointer?.id) return;
    if (!pointer.moved && pointer.grabbed && project(event)) move(hit.x, hit.z);
    pointer = null;
  };
  canvas.onpointercancel = canvas.onlostpointercapture = () => { pointer = null; };
  return {open, sync, orbit, close};
}
