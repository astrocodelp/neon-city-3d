import * as THREE from './three.module.js';

const KEY_MAP = {
  KeyW: 'forward', KeyS: 'back', KeyA: 'left', KeyD: 'right',
  KeyE: 'rise', KeyQ: 'lower', ArrowUp: 'tiltUp', ArrowDown: 'tiltDown',
  ArrowLeft: 'turnLeft', ArrowRight: 'turnRight',
};
const UP = new THREE.Vector3(0, 1, 0);

export const SCREENSHOT_NOTE = 'Take a screenshot to keep this shot.';
const SHELL_WAIT_MS = 15000;

function base64(blob, win) {
  return new Promise((resolve, reject) => {
    const reader = new win.FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

// An app shell that can save photos says so; it answers with a neon-shell-photo event.
function sendToShell(name, data, win) {
  return new Promise(resolve => {
    const done = ok => { win.removeEventListener('neon-shell-photo', answer); clearTimeout(timer); resolve(ok); };
    const answer = event => done(!!event.detail?.ok);
    const timer = setTimeout(() => done(false), SHELL_WAIT_MS);
    win.addEventListener('neon-shell-photo', answer);
    win.ReactNativeWebView.postMessage(JSON.stringify({type: 'photo', name, data}));
  });
}

// Hand the PNG to whatever can keep it and return the status line. App web views drop a
// download without a word, so they never get one.
export async function deliverPhoto(blob, name, win = window) {
  const coarse = !!win.matchMedia?.('(pointer: coarse)').matches;
  try {
    if (win.ReactNativeWebView && win.NEON_SHELL?.photo) {
      return await sendToShell(name, await base64(blob, win), win) ? 'PNG captured.' : SCREENSHOT_NOTE;
    }
    if (coarse && win.navigator.canShare) {
      const files = [new win.File([blob], name, {type: 'image/png'})];
      if (win.navigator.canShare({files})) {
        await win.navigator.share({files});
        return 'PNG captured.';
      }
    }
  } catch (error) {
    return error?.name === 'AbortError' ? 'Sharing was cancelled.' : SCREENSHOT_NOTE;
  }
  if (win.ReactNativeWebView || win.Capacitor?.isNativePlatform?.()) return SCREENSHOT_NOTE;
  const link = win.document.createElement('a');
  const url = win.URL.createObjectURL(blob);
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => win.URL.revokeObjectURL(url), 10000);
  return 'PNG captured.';
}

export function photoMode(root, {renderer, playerCamera, world, setLight, getMinutes, inside, render = (scene, camera) => renderer.render(scene, camera)}) {
  const camera = new THREE.PerspectiveCamera();
  const relativeX = new THREE.Vector3(), forward = new THREE.Vector3();
  const keys = new Set(), pointers = new Map();
  const fov = root.querySelector('#photo-fov');
  const time = root.querySelector('#photo-time');
  const hideHud = root.querySelector('#photo-hide-hud');
  const captureButton = root.querySelector('#photo-capture');
  const status = root.querySelector('#photo-status');
  let scene = null, origin, indoor, capturePending = false, open = false;
  let lastCapture = null, generation = 0;

  function reset() {
    camera.copy(playerCamera);
    camera.rotation.reorder('YXZ');
    relativeX.set(1, 0, 0);
    origin = camera.position.clone();
    fov.value = Math.round(camera.fov);
    time.value = getMinutes();
    updateTime();
  }

  function updateTime() {
    const value = Number(time.value);
    const hours = Math.floor(value / 60);
    root.querySelector('#photo-time-value').textContent =
      String(hours).padStart(2, '0') + ':' + String(value % 60).padStart(2, '0');
    if (open && !indoor) setLight(value);
  }

  function clear() {
    keys.clear();
    pointers.clear();
  }

  function openMode() {
    open = true;
    generation++;
    scene = world();
    indoor = inside();
    clear();
    reset();
    time.disabled = indoor;
    status.textContent = indoor ? 'Time of day is available outdoors.' : '';
    hideHud.checked = true;
    document.body.classList.add('photo-clean');
  }

  function closeMode() {
    open = false;
    generation++;
    capturePending = false;
    captureButton.disabled = false;
    clear();
    scene = null;
    root.classList.remove('shot');
    document.body.classList.remove('photo-clean');
    setLight(getMinutes());
  }

  function step(dt) {
    if (!open || !scene) return;
    const move = action => keys.has(action) || [...pointers.values()].includes(action);
    const axis = (plus, minus) => Number(move(plus)) - Number(move(minus));
    const speed = indoor ? 4 : 13;
    camera.rotation.y += axis('turnLeft', 'turnRight') * dt * 1.4;
    camera.rotation.x = THREE.MathUtils.clamp(camera.rotation.x + axis('tiltUp', 'tiltDown') * dt * 1.15, -1.45, 1.45);
    forward.set(-Math.sin(camera.rotation.y), 0, -Math.cos(camera.rotation.y));
    relativeX.crossVectors(forward, UP);
    camera.position.addScaledVector(forward, axis('forward', 'back') * dt * speed);
    camera.position.addScaledVector(relativeX, axis('right', 'left') * dt * speed);
    camera.position.y += axis('rise', 'lower') * dt * speed;
    const extent = indoor ? 12 : 210;
    camera.position.x = THREE.MathUtils.clamp(camera.position.x, origin.x - extent, origin.x + extent);
    camera.position.y = THREE.MathUtils.clamp(camera.position.y, .32, indoor ? 3.05 : 95);
    camera.position.z = THREE.MathUtils.clamp(camera.position.z, origin.z - extent, origin.z + extent);
    const aspect = playerCamera.aspect;
    if (camera.aspect !== aspect || camera.fov !== Number(fov.value)) {
      camera.aspect = aspect;
      camera.fov = Number(fov.value);
      camera.updateProjectionMatrix();
    }
    render(scene, camera);
    if (capturePending) {
      capturePending = false;
      // What was in the picture may matter to the game; photos of a room do not.
      const note = (!indoor && api.onCapture?.({camera})) || '';
      const {calls, triangles} = renderer.info.render;
      const started = performance.now();
      const active = generation;
      renderer.domElement.toBlob(blob => {
        if (!open || active !== generation) return;
        captureButton.disabled = false;
        if (!blob) { status.textContent = 'Could not capture the frame.'; return; }
        lastCapture = {calls, triangles, ms: Math.round(performance.now() - started), bytes: blob.size};
        status.textContent = 'Saving…';
        deliverPhoto(blob, 'neon-city-' + Date.now() + '.png').then(message => {
          if (!open || active !== generation) return;
          status.textContent = note ? message + ' ' + note : message;
          if (message !== SCREENSHOT_NOTE) return;
          // Clear the frame for the screenshot; the next touch brings the controls back.
          root.classList.add('shot');
          document.body.classList.add('photo-clean');
          window.addEventListener('pointerdown', () => root.classList.remove('shot'), {once: true});
        });
      }, 'image/png');
    }
  }

  for (const button of root.querySelectorAll('[data-photo-move]')) {
    button.onpointerdown = event => {
      if (event.button !== 0) return;
      event.preventDefault();
      button.setPointerCapture(event.pointerId);
      pointers.set(event.pointerId, button.dataset.photoMove);
    };
    button.onpointerup = button.onpointercancel = button.onlostpointercapture = event => pointers.delete(event.pointerId);
    button.onkeydown = event => {
      if (event.code === 'Enter' || event.code === 'Space') {
        event.preventDefault();
        pointers.set(button, button.dataset.photoMove);
      }
    };
    button.onkeyup = button.onblur = () => pointers.delete(button);
  }
  fov.oninput = () => { root.querySelector('#photo-fov-value').textContent = fov.value + '°'; };
  time.oninput = updateTime;
  hideHud.onchange = () => document.body.classList.toggle('photo-clean', hideHud.checked);
  root.querySelector('#photo-reset').onclick = () => { reset(); fov.oninput(); };
  captureButton.onclick = () => {
    capturePending = true;
    captureButton.disabled = true;
    status.textContent = 'Capturing frame…';
  };
  window.addEventListener('blur', clear);
  document.addEventListener('visibilitychange', clear);

  const api = {
    /** ({ camera }) => a line to add to the status, set by the game. */
    onCapture: null,
    get camera() { return camera; },
    get lastCapture() { return lastCapture; },
    open() { openMode(); fov.oninput(); },
    close: closeMode,
    step,
    key(code, down) {
      if (!open || !Object.hasOwn(KEY_MAP, code)) return false;
      if (down) keys.add(KEY_MAP[code]);
      else keys.delete(KEY_MAP[code]);
      return true;
    },
  };
  return api;
}
