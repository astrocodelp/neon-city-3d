// Small props built from boxes and tubes, merged into one lit and one glowing mesh: two draw calls each.
import * as THREE from './three.module.js';

const at = new THREE.Matrix4(), turn = new THREE.Quaternion(), spin = new THREE.Euler();
const place = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), point = new THREE.Vector3(), tint = new THREE.Color();
let litMaterial = null, glowMaterial = null;
const lit = () => (litMaterial ??= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .62, metalness: .12 }));
const glow = () => (glowMaterial ??= new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }));

function layer() { return { position: [], normal: [], color: [] }; }
function geometryOf({ position, normal, color }) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  return geometry;
}

/** Colours are hex numbers; turns are radians [x, y, z]; every y is the middle of the part. */
export function createKit() {
  const layers = { lit: layer(), glow: layer() };
  function add(geometry, color, x, y, z, rotation, bright) {
    const { position, normal, color: colors } = layers[bright ? 'glow' : 'lit'];
    const flat = geometry.index ? geometry.toNonIndexed() : geometry;
    turn.setFromEuler(spin.set(...(rotation || [0, 0, 0])));
    at.compose(place.set(x, y, z), turn, one);
    tint.setHex(color);
    const { position: p, normal: n } = flat.attributes;
    for (let i = 0; i < p.count; i++) {
      point.fromBufferAttribute(p, i).applyMatrix4(at); position.push(point.x, point.y, point.z);
      point.fromBufferAttribute(n, i).applyQuaternion(turn); normal.push(point.x, point.y, point.z);
      colors.push(tint.r, tint.g, tint.b);
    }
    if (flat !== geometry) flat.dispose();
    geometry.dispose();
    return kit;
  }
  const kit = {
    box: (color, x, y, z, w, h, d, rotation, bright = false) => add(new THREE.BoxGeometry(w, h, d), color, x, y, z, rotation, bright),
    tube: (color, x, y, z, radius, h, rotation, { top = radius, sides = 12, bright = false } = {}) =>
      add(new THREE.CylinderGeometry(top, radius, h, sides), color, x, y, z, rotation, bright),
    /** Any other geometry, which the kit then frees. */
    form: (color, geometry, x, y, z, rotation, bright = false) => add(geometry, color, x, y, z, rotation, bright),
    light: (color, x, y, z, w, h, d, rotation) => kit.box(color, x, y, z, w, h, d, rotation, true),
    /** One group with at most two meshes. `paint` and `shine` are other materials for them. */
    build(name = 'prop', paint = lit(), shine = glow()) {
      const group = new THREE.Group();
      group.name = name;
      for (const [key, material] of [['lit', paint], ['glow', shine]]) {
        if (!layers[key].position.length) continue;
        const mesh = new THREE.Mesh(geometryOf(layers[key]), material);
        mesh.name = name + ' ' + key;
        group.add(mesh);
      }
      return group;
    },
  };
  return kit;
}

/** A flat board with words on it. set() redraws only when the words change. */
export function createBoard(w, h, { color = '#8cf3ff', back = '#07131f' } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = 384; canvas.height = Math.max(32, Math.round(384 * h / w));
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map, toneMapped: false }));
  let last = null;
  return {
    mesh,
    set(text) {
      if (text === last) return;
      last = text;
      const g = canvas.getContext('2d'), lines = text.split('\n'), row = canvas.height / lines.length;
      g.fillStyle = back; g.fillRect(0, 0, canvas.width, canvas.height);
      g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle';
      lines.forEach((line, i) => {
        g.font = `700 ${Math.floor(Math.min(row * .72, 1.7 * canvas.width / Math.max(4, line.length)))}px system-ui`;
        g.fillText(line, canvas.width / 2, row * (i + .54), canvas.width * .92);
      });
      map.needsUpdate = true;
    },
    dispose() { map.dispose(); mesh.material.dispose(); mesh.geometry.dispose(); },
  };
}

/** Frees what a prop owns. The two shared materials stay for the next prop. */
export function disposeProp(group) {
  group.removeFromParent();
  group.traverse(o => o.isMesh && o.geometry.dispose());
}
