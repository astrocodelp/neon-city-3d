// The seat at a game: a second camera that eases from the player's eyes to a machine or table
// and back. The player's own camera is never touched, so leaving restores it exactly.
import * as THREE from './three.module.js';
import { easeInOut } from './casino-kit.js';

const FOV = 50, TRAVEL = 1.0, STEP_AWAY = .55, NEAR = .05, HEADROOM = .35;
const still = () => Boolean(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

export function createStage({games, bulbs}) {
  const camera = new THREE.PerspectiveCamera(FOV, 1, NEAR, 60);
  const from = {position: new THREE.Vector3(), quaternion: new THREE.Quaternion(), fov: 72, shift: 0};
  const goal = {position: new THREE.Vector3(), quaternion: new THREE.Quaternion(), fov: FOV, shift: 0, near: NEAR};
  const right = new THREE.Vector3(), up = new THREE.Vector3(), forward = new THREE.Vector3(), centre = new THREE.Vector3(), point = new THREE.Vector3();
  const euler = new THREE.Euler(0, 0, 0, 'YXZ'), ray = new THREE.Raycaster(), pointer = new THREE.Vector2(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  let mode = 'off', game = null, travel = 1, span = TRAVEL, shift = 0, light = 0;
  const frame = {width: 1, height: 1, top: 0, bottom: 0};   // CSS pixels; top and bottom are covered by the controls
  let viewKey = '';

  // Where the seat camera must stand so that every point of interest fits the free part of the screen.
  function aim() {
    const free = Math.max(80, frame.height - frame.top - frame.bottom);
    const shape = {portrait: frame.width / free < 1.05, short: free < 330 || frame.width < 430 && free < 420};
    const {yaw, pitch, points} = games[game].focus(shape);
    goal.quaternion.setFromEuler(euler.set(pitch, yaw, 0));
    right.set(1, 0, 0).applyQuaternion(goal.quaternion);
    up.set(0, 1, 0).applyQuaternion(goal.quaternion);
    forward.set(0, 0, -1).applyQuaternion(goal.quaternion);
    const tall = Math.tan(FOV * Math.PI / 360), ty = tall * free / frame.height * .95, tx = tall * frame.width / frame.height * .96;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const p of points) { point.fromArray(p); const a = point.dot(right), b = point.dot(up); x0 = Math.min(x0, a); x1 = Math.max(x1, a); y0 = Math.min(y0, b); y1 = Math.max(y1, b); }
    // Two rounds: centre the box, find the distance, then recentre for perspective.
    let cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, near = -Infinity;
    for (let round = 0; round < 4; round++) {
      near = Infinity;
      for (const p of points) { point.fromArray(p); near = Math.min(near, point.dot(forward) - Math.max(Math.abs(point.dot(right) - cx) / tx, Math.abs(point.dot(up) - cy) / ty)); }
      let low = Infinity, high = -Infinity, left = Infinity, far = -Infinity;
      for (const p of points) {
        point.fromArray(p);
        const depth = point.dot(forward) - near, a = (point.dot(right) - cx) / depth, b = (point.dot(up) - cy) / depth;
        left = Math.min(left, a); far = Math.max(far, a); low = Math.min(low, b); high = Math.max(high, b);
      }
      point.fromArray(points[0]);
      const depth = point.dot(forward) - near;
      cx += (left + far) / 2 * depth; cy += (low + high) / 2 * depth;
    }
    goal.position.copy(centre.copy(right).multiplyScalar(cx).addScaledVector(up, cy).addScaledVector(forward, near));
    // Skip whatever hangs between a high seat and the table: signs, beams, the results board.
    let reach = Infinity;
    for (const p of points) reach = Math.min(reach, point.fromArray(p).dot(forward) - near);
    goal.near = Math.max(NEAR, reach - HEADROOM);
    goal.fov = FOV;
    goal.shift = (frame.bottom - frame.top) / 2;
  }
  function depart(seconds) {
    from.position.copy(camera.position);
    from.quaternion.copy(camera.quaternion);
    from.fov = camera.fov;
    from.shift = shift;
    travel = 0;
    span = still() ? 0 : seconds;
  }
  function apply() {
    camera.aspect = frame.width / frame.height;
    if (shift) camera.setViewOffset(frame.width, frame.height, 0, shift, frame.width, frame.height);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }

  const stage = {
    games,
    // The camera to draw with, or null while the player looks through their own eyes.
    get view() { return mode === 'off' ? null : camera; },
    get game() { return mode === 'seated' ? game : null; },
    get settled() { return travel >= 1; },
    get camera() { return camera; },
    get still() { return still(); },
    // How much of the screen the controls cover.
    setFrame(width, height, top, bottom) { Object.assign(frame, {width, height, top, bottom}); },
    enter(next, player) {
      if (mode === 'off') {
        camera.position.copy(player.position);
        camera.quaternion.copy(player.quaternion);
        camera.fov = player.fov;
        shift = 0;
        games.slots.choose(player.position.x);
        apply();
      }
      if (mode === 'seated' && next === game) return;
      mode = 'seated';
      game = next;
      viewKey = '';
      depart(TRAVEL);
    },
    leave() {
      if (mode !== 'seated') return;
      games[game].settle();
      games.roulette.hover(null);
      mode = 'leaving';
      depart(STEP_AWAY);
      if (!span) mode = 'off';
    },
    update(dt, player) {
      for (const entry of Object.values(games)) entry.update(dt);
      if (!still()) { light += dt; bulbs.offset.x = Math.floor(light * 5) % 4 / 4; }
      if (mode === 'off') return;
      if (mode === 'seated') {
        // Aim again when the screen, the controls or the subject changes.
        const key = [game, frame.width, frame.height, frame.top, frame.bottom, games.roulette.watching, games.slots.cabinet].join();
        if (key !== viewKey) {
          if (viewKey) depart(.7);
          viewKey = key;
          aim();
        }
      } else {
        goal.position.copy(player.position);
        goal.quaternion.copy(player.quaternion);
        goal.fov = player.fov;
        goal.shift = 0;
        goal.near = NEAR;
      }
      if (travel >= 1 && mode === 'leaving') { mode = 'off'; return; }
      if (travel >= 1) return;
      travel = span ? Math.min(1, travel + dt / span) : 1;
      const u = easeInOut(travel);
      camera.position.lerpVectors(from.position, goal.position, u);
      camera.quaternion.slerpQuaternions(from.quaternion, goal.quaternion, u);
      camera.fov = from.fov + (goal.fov - from.fov) * u;
      shift = from.shift + (goal.shift - from.shift) * u;
      camera.near = NEAR + (goal.near - NEAR) * u ** 6;
      apply();
    },
    // The betting place under a screen point, or null.
    pick(clientX, clientY) {
      if (mode !== 'seated' || game !== 'roulette') return null;
      const table = games.roulette;
      if (table.watching) return null;
      plane.constant = -table.height;
      ray.setFromCamera(pointer.set(clientX / frame.width * 2 - 1, 1 - clientY / frame.height * 2), camera);
      return ray.ray.intersectPlane(plane, point) ? table.spotAt(point.x, point.z) : null;
    },
  };
  return stage;
}
