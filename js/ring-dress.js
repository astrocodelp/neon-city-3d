// What makes the four sides of the ring four places: the buildings right behind the wall. Offices in
// the north, workshops in the south, homes in the west, late shops in the east. Plain boxes in the
// frame of a side (x along it, z out from the centre), merged into two meshes per side.
import * as THREE from './three.module.js';
import { createKit } from './prop-kit.js';

const DARK = 0x1b2230, STEEL = 0x59636f, WARM = 0xffcf8a;
const wave = n => { const v = Math.sin(n * 91.7 + 1.3) * 43758.5453; return v - Math.floor(v); };   // the same city every time
const pick = (list, n) => list[Math.floor(wave(n) * list.length)];
// The five stretches of wall between the streets, in lots.
const lots = (width, from = 0, to = 5) => [-112, -56, 0, 56, 112].slice(from, to).flatMap(mid => {
  const n = Math.floor(43 / width);
  return Array.from({ length: n }, (_, i) => mid + (i - (n - 1) / 2) * width);
});

const LOOKS = {
  // Glass lobbies in a row, white light, thin pylons.
  north(k) {
    lots(14.2).forEach((x, i) => {
      const high = 7 + Math.floor(wave(i) * 3) * 3, tone = pick([0x24405c, 0x2c4a5a, 0x2a3558], i + 9);
      k.box(tone, x, high / 2, 156.6, 12.4, high, 5).box(0xaeb9c4, x, high + 0.2, 156.4, 13.2, 0.4, 5.8);
      for (let f = 3.6; f < high; f += 3) for (let p = -4.9; p < 5; p += 2.45) {
        if (wave(i * 3 + f + p) > 0.28) k.light(pick([0x5f8fc0, 0x3f6fa8, 0x86a4c4, 0xa88c62], i * 7 + f + p), x + p, f, 154.05, 2.1, 1.5, 0.06);
      }
      for (let m = -5; m <= 5; m += 2.5) k.box(0xaeb9c4, x + m, high / 2, 154, 0.14, high, 0.22);
    });
    lots(21.5).forEach(x => k.box(DARK, x, 7, 152.6, 0.3, 14, 0.3).light(0x8fd0ff, x, 8, 152.4, 0.12, 11, 0.06));
  },
  // Saw-tooth roofs, chimneys, tanks and the pipe that joins them.
  south(k) {
    lots(14.2).forEach((x, i) => {
      const brick = pick([0x7a3b2a, 0x5f4a40, 0x6b5a48, 0x4c5358], i);
      if (i % 5 === 3) {
        for (const s of [-3, 3]) k.tube(0x8b949b, x + s, 4, 157, 2.6, 8, null, { sides: 16 }).tube(STEEL, x + s, 8.3, 157, 2.7, 0.6, null, { top: 0.6, sides: 16 }).tube(0xc9672b, x + s, 5.4, 157, 2.64, 0.5, null, { sides: 16 });
        return;
      }
      k.box(brick, x, 2.9, 157, 13, 5.8, 6.6);
      for (const s of [-4.33, 0, 4.33]) {
        k.box(0x39414a, x + s, 6.3, 157, 4.5, 0.25, 6.8, [0, 0, 0.42]).box(brick, x + s + 1.9, 6.4, 157, 0.2, 1.7, 6.6);
        k.light(0xffa64d, x + s, 4.1, 153.66, 2.7, 1.1, 0.06);
        for (const m of [-0.7, 0.7]) k.box(DARK, x + s + m, 4.1, 153.62, 0.1, 1.2, 0.06);
      }
      if (i % 3 === 1) {
        k.tube(0x7a3b2a, x + 4, 12, 159, 1.15, 22, null, { top: 0.8, sides: 10 }).tube(0xd3d9dc, x + 4, 20, 159, 0.93, 1.5, null, { top: 0.88, sides: 10 });
        k.light(0xff3a30, x + 4, 23.2, 159, 0.5, 0.4, 0.5);
      }
    });
    for (const mid of [-112, -56, 0, 56, 112]) k.tube(0xb0642c, mid, 3.4, 152.5, 0.26, 42, [0, 0, Math.PI / 2], { sides: 8 }).tube(STEEL, mid, 2.9, 152.6, 0.18, 42, [0, 0, Math.PI / 2], { sides: 8 });
    lots(10.7).forEach(x => k.box(STEEL, x, 1.7, 152.6, 0.16, 3.4, 0.16));
  },
  // Gabled houses in quiet colours, gardens, and bulbs strung over the wall. The
  // park takes the other two stretches of this side.
  west(k) {
    lots(10.7, 0, 3).forEach((x, i) => {
      if (i % 4 === 2) {
        for (const [dx, dz, r] of [[-2.6, 0, 2.3], [2.4, 1.4, 1.9]]) {
          k.tube(0x5b4030, x + dx, 1.8, 156 + dz, 0.24, 3.6, null, { sides: 6 });
          k.form(pick([0x3f7a4a, 0x56803c, 0x2f6a55], i + dx), new THREE.IcosahedronGeometry(r, 1), x + dx, 4.8, 156 + dz).form(0x4f8a48, new THREE.IcosahedronGeometry(r * 0.66, 1), x + dx + 0.9, 6.3, 156 + dz);
        }
        return;
      }
      const wall = pick([0xc9a184, 0x8ea6a0, 0xb7a7c0, 0xc7b98f, 0x9db0c4], i), high = 5.2 + Math.floor(wave(i + 4) * 2) * 2.6;
      k.box(wall, x, high / 2, 157, 8.6, high, 6);
      for (const s of [-1, 1]) k.box(pick([0x7a3b35, 0x3d4a5a, 0x6a4a3a], i + 2), x + s * 2.4, high + 1.25, 157, 5.6, 0.28, 6.8, [0, 0, -s * 0.5]);
      k.box(wall, x, high + 0.75, 157, 4.6, 1.5, 5.9).box(0x7d4a3a, x + 2.6, high + 2.4, 158, 0.9, 2.6, 0.9);
      for (let y = 3.6; y < high; y += 2.6) for (const s of [-2.6, 0, 2.6]) {
        k.box(0xe9e2d2, x + s, y, 153.96, 1.5, 1.5, 0.1);
        if (wave(i * 5 + s + y) > 0.3) k.light(WARM, x + s, y, 153.9, 1.2, 1.2, 0.06); else k.box(0x223040, x + s, y, 153.9, 1.2, 1.2, 0.06);
      }
    });
    for (const mid of [-112, -56, 0]) for (let p = -21; p < 21; p += 10.5) {
      k.box(DARK, mid + p, 2.6, 151.8, 0.12, 5.2, 0.12);
      for (let b = 0; b <= 10; b++) { const t = b / 10, y = 5 - 5.2 * t * (1 - t); k.light(pick([0xffd08a, 0xff9f6b, 0xfff0c4], b + p), mid + p + t * 10.5, y, 151.8, 0.2, 0.24, 0.2); }
    }
  },
  // Low shops that never close: striped awnings, full windows, a coloured sign on every roof. The
  // quay takes the other two stretches of this side.
  east(k) {
    lots(10.7, 0, 3).forEach((x, i) => {
      const tone = pick([0x2d3550, 0x3f2d4c, 0x274449], i), a = pick([0xd9434e, 0x2f8fa8, 0xe0a030, 0x9a4fc0], i + 3), sign = pick([0xff4fa8, 0x4fe3ff, 0xffd65a, 0x9d7bff, 0x59ffa6], i * 3 + 1);
      k.box(tone, x, 2.8, 156.6, 10, 5.6, 5.4).box(DARK, x, 5.7, 156.6, 10.4, 0.3, 5.8);
      k.light(pick([0xb98a52, 0x5f9cb0, 0xb06a88], i + 5), x, 3.1, 153.86, 8.6, 1.4, 0.06);
      for (let m = -4; m <= 4; m += 2) k.box(DARK, x + m, 3.1, 153.82, 0.12, 1.5, 0.06);
      for (let g = 0; g < 11; g++) k.box(pick([0x2a1f33, 0x3a2a24, 0x1c2f38], g + i), x - 4 + g * 0.8, 2.62 + wave(g * 3 + i) * 0.2, 153.8, 0.45, 0.35 + wave(g + i * 5) * 0.5, 0.05);
      for (let s = 0; s < 8; s++) k.box(s % 2 ? 0xf1ece0 : a, x - 4.55 + s * 1.3, 4.3, 153.2, 1.3, 0.1, 1.7, [0.45, 0, 0]);
      const w = 4 + wave(i + 8) * 3;
      k.box(DARK, x, 7, 155, w + 0.5, 1.9, 0.25);
      k.words.push({ x, y: 7, z: 154.86, w: w - 0.4, h: 1.3, color: sign, row: i });
      for (const y of [6.2, 7.8]) k.light(sign, x, y, 154.84, w + 0.3, 0.12, 0.08);
      for (const s of [-1, 1]) k.light(sign, x + s * (w / 2 + 0.1), 7, 154.84, 0.12, 1.7, 0.08);
    });
  },
};

// The names over the late shops: one picture, one draw call.
const NAMES = ['NOODLES', 'KARAOKE', 'LATE MART', 'RECORDS', 'LAUNDRY 24', 'PAWN', 'DUMPLINGS', 'ARCADE', 'TEA HOUSE', 'KEYS CUT', 'FLOWERS', 'TATTOO'];
function nameBoards(words) {
  const row = 64, canvas = document.createElement('canvas');
  canvas.width = 512; canvas.height = row * NAMES.length;
  const g = canvas.getContext('2d'), position = [], uv = [], index = [];
  g.fillStyle = '#10141d'; g.fillRect(0, 0, canvas.width, canvas.height);
  g.font = '800 46px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const { x, y, z, w, h, color, row: n } of words) {
    const at = position.length / 3, top = 1 - (n % NAMES.length) / NAMES.length, low = top - 1 / NAMES.length;
    g.fillStyle = '#' + color.toString(16).padStart(6, '0');
    g.fillText(NAMES[n % NAMES.length], 256, row * (n % NAMES.length + 0.53), 490);
    // it faces the road, so from there the left end is the one with the larger x
    position.push(x + w / 2, y - h / 2, z, x - w / 2, y - h / 2, z, x - w / 2, y + h / 2, z, x + w / 2, y + h / 2, z);
    uv.push(0, low, 1, low, 1, top, 0, top);
    index.push(at, at + 1, at + 2, at, at + 2, at + 3);
  }
  const map = new THREE.CanvasTexture(canvas), geometry = new THREE.BufferGeometry();
  map.colorSpace = THREE.SRGBColorSpace;
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  return new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ name: 'City shop names', map }));
}

let paint = null, shine = null;
// Lit parts take the colour of each corner too, and follow the time of day like the windows of the city.
export function shineMaterial() {
  if (shine) return shine;
  shine = new THREE.MeshStandardMaterial({ name: 'NC4 Edge Window Light', vertexColors: true, emissive: 0xffffff, emissiveIntensity: 1.15, roughness: 0.5 });
  shine.userData.ncExtendKey = 'edge-light';
  shine.userData.ncExtend = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance *= vColor.rgb;');
  };
  return shine;
}

/** The dressing of one side as a group in the city's own frame. */
export function ringDress(side) {
  const kit = createKit();
  kit.words = [];
  LOOKS[side.id](kit);
  paint ??= new THREE.MeshStandardMaterial({ name: 'NC4 Edge Row Concrete', vertexColors: true, roughness: 0.75 });
  const group = kit.build('edge_' + side.id + '_row', paint, shineMaterial());
  if (kit.words.length) group.add(nameBoards(kit.words));
  group.rotation.y = side.turn * Math.PI / 2;
  return group;
}
