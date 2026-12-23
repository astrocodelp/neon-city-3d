// Two signs the models got wrong. The old club sign was taken down with the old name, so the real one
// hangs over the door here; and one home has a sign that could only be read from behind the wall.
import * as THREE from './three.module.js';

/** VIOLET HOUR in neon tubes over the club door, facing the street. One draw call, near the club only. */
export function createClubSign(scene) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024; canvas.height = 192;
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const g = canvas.getContext('2d');
  const tube = (draw, color) => {                         // a wide glow, the colour, then the hot core
    for (const [width, style, blur] of [[13, color, 34], [9, color, 10], [3, '#fff', 0]]) {
      g.lineWidth = width; g.strokeStyle = style; g.shadowColor = color; g.shadowBlur = blur; draw();
    }
  };
  g.fillStyle = '#0d0716'; g.fillRect(0, 0, 1024, 192);
  g.lineJoin = g.lineCap = 'round'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = '600 112px system-ui';
  if ('letterSpacing' in g) g.letterSpacing = '8px';
  tube(() => g.strokeText('VIOLET HOUR', 516, 102, 900), '#a24dff');
  tube(() => { g.beginPath(); g.roundRect ? g.roundRect(16, 16, 992, 160, 36) : g.rect(16, 16, 992, 160); g.stroke(); }, '#ff3d9a');
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(8.2, 1.54), new THREE.MeshBasicMaterial({ name: 'City signs club', map }));
  sign.position.set(-17.86, 4.95, 10);
  sign.rotation.y = -Math.PI / 2;
  sign.name = 'club sign';
  scene.add(sign);
  return { update({ position }) { sign.visible = position.x < -17 && Math.hypot(position.x + 18, position.z - 10) < 90; } };
}

// The sign over the way out of the loft: small, amber, and turned to the wall.
const HOME = new THREE.Box3(new THREE.Vector3(-0.6, 2.55, 4.3), new THREE.Vector3(0.6, 2.95, 4.5));
/** Turns every triangle that lies wholly in that box half round, in place. Returns how many. */
export function turnHomeSign(model) {
  const at = new THREE.Vector3(), back = new THREE.Matrix4();
  let turned = 0;
  model.updateMatrixWorld(true);
  model.traverse(o => {
    if (!o.isMesh || !o.geometry.index) return;
    const { index, attributes: { position, normal } } = o.geometry, parts = new Set();
    for (let i = 0; i < index.count; i += 3) {
      const three = [0, 1, 2].map(n => index.getX(i + n));
      if (three.every(v => HOME.containsPoint(at.fromBufferAttribute(position, v).applyMatrix4(o.matrixWorld)))) { three.forEach(v => parts.add(v)); turned++; }
    }
    if (!parts.size) return;
    const middle = 2 * 4.42;
    back.copy(o.matrixWorld).invert();
    for (const v of parts) {
      at.fromBufferAttribute(position, v).applyMatrix4(o.matrixWorld);
      at.set(-at.x, at.y, middle - at.z).applyMatrix4(back);
      position.setXYZ(v, at.x, at.y, at.z);
      if (normal) {
        at.fromBufferAttribute(normal, v).transformDirection(o.matrixWorld);
        at.set(-at.x, at.y, -at.z).transformDirection(back);
        normal.setXYZ(v, at.x, at.y, at.z);
      }
    }
    position.needsUpdate = true;
    if (normal) normal.needsUpdate = true;
  });
  return turned;
}
