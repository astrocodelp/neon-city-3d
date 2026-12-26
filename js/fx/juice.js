// Game-feel layer (P1-4): camera shake, hitmarker, damage vignette, FOV kick, speed lines,
// speedometer and the "+$X" money count-up. It listens to gameEvents (weapon:fire,
// vehicle:collision) and polls the few numbers it needs from update(), so call sites in
// game.js stay untouched. Every motion effect is off under prefers-reduced-motion; the
// hitmarker, vignette and speedometer are informational and stay (without animation).
import { createCameraShake } from './camera-shake.js';
import { fovKick, speedLineAlpha, toKmh, approach, SPEED_THRESHOLD } from './driving-feel.js';
import { createCountUp } from './count-up.js';

// The view tips up a little with each shot and settles again (radians).
export const KICK = { dusk: 0.038, ion: 0.03, nova: 0.014, courier: 0.02, breaker: 0.013, longshot: 0.039, marshal: 0.034, bulwark: 0.012, other: 0.022 };

const OVERLAYS = [
  ['fx-vignette', 'div'], ['fx-speed', 'div'], ['fx-hitmarker', 'div'],
  ['fx-speedo', 'div'], ['money-pop', 'span'],
];

export function createJuice({ events, camera, doc = document, reducedQuery = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)'), now = () => performance.now(),
  weapon = () => null } = {}) {
  const reduced = () => Boolean(reducedQuery?.matches);
  const shake = createCameraShake({ reduced });
  const count = createCountUp();
  let baseFov = camera.fov; // follows the screen shape (setBaseFov)
  const el = {};
  for (const [id, tag] of OVERLAYS) {
    el[id] = doc.getElementById(id) || Object.assign(doc.createElement(tag), { id });
    el[id].setAttribute('aria-hidden', 'true');
    if (!el[id].isConnected) (id === 'money-pop' ? (doc.getElementById('hud') || doc.body) : doc.body).appendChild(el[id]);
  }
  el['fx-speedo'].setAttribute('aria-hidden', 'false');
  el['fx-speedo'].setAttribute('role', 'status');
  el['fx-speedo'].setAttribute('aria-label', 'Vehicle speed');
  el['fx-speedo'].hidden = true;
  el['money-pop'].hidden = true;

  let vignette = 0, hitUntil = 0, kick = 0, lines = 0, kickPitch = 0, health = null, applied = null, lastSpeedText = '';
  const flash = (node, on) => { node.classList.toggle('on', on); };

  function hitmarker(strong) {
    hitUntil = now() + (strong ? 260 : 150);
    el['fx-hitmarker'].classList.toggle('kill', Boolean(strong));
    flash(el['fx-hitmarker'], true);
  }

  const offs = [];
  if (events) {
    offs.push(events.on('weapon:fire', result => {
      if (!result?.ok) return;
      const force = KICK[weapon()] || KICK.other;
      shake.add(0.12 + force * 6);
      if (result.hit) hitmarker(result.incapacitated);
      if (!reduced()) kickPitch = force;
    }));
    offs.push(events.on('weapon:swing', result => {
      if (!result?.ok || !result.hit) return; // the air pushes nobody
      shake.add(0.2);
      hitmarker(result.incapacitated);
    }));
    offs.push(events.on('vehicle:person', info => shake.add(Math.min(.4, .12 + (info?.impact || 0) / 60))));
    offs.push(events.on('vehicle:collision', info => {
      const impact = Number(info?.impact);
      shake.add(Math.min(0.9, 0.25 + (Number.isFinite(impact) ? impact : 8) / 22));
    }));
  }

  function hurt(amount) {
    vignette = Math.min(1, vignette + 0.35 + Math.min(0.4, amount / 40));
    shake.add(0.3 + Math.min(0.3, amount / 40));
  }

  // Call once per frame. `driving` is { speed } while in a car, else null.
  function update(dt, { started = false, health: hp, driving = null } = {}) {
    const t = now();
    if (!started) { health = null; return; }
    if (Number.isFinite(hp)) {
      if (health !== null && hp < health - 0.01) hurt(health - hp);
      health = hp;
    }
    if (hitUntil && t >= hitUntil) { hitUntil = 0; flash(el['fx-hitmarker'], false); }
    vignette = Math.max(0, vignette - dt * 1.6);
    el['fx-vignette'].style.opacity = String(reduced() ? Math.min(0.35, vignette * 0.5) : vignette.toFixed(3));

    const speed = driving ? driving.speed || 0 : 0;
    const motion = !reduced();
    // Upright the view is already wide: half the kick.
    kick = approach(kick, motion && driving ? fovKick(speed) * (camera.aspect < 1 ? 0.5 : 1) : 0, dt, 5);
    lines = approach(lines, motion && driving ? speedLineAlpha(speed) : 0, dt, 6);
    el['fx-speed'].style.opacity = lines > 0.01 ? lines.toFixed(3) : '0';
    const speedo = el['fx-speedo'];
    const hide = !driving;
    if (speedo.hidden !== hide) speedo.hidden = hide; // an unchanged write still restyles the page
    if (driving) {
      const text = toKmh(speed) + ' km/h';
      if (text !== lastSpeedText) { speedo.textContent = text; lastSpeedText = text; }
      speedo.classList.toggle('fast', Math.abs(speed) > SPEED_THRESHOLD);
    }
    if (!motion) shake.reset();
  }

  // The balance to show in the HUD, counting up on gains, plus the floating "+$X".
  function money(value) {
    const r = count.update(value, now());
    const pop = el['money-pop'];
    if (r.popping) {
      const text = '+$' + r.gain.toLocaleString('en-US');
      if (pop.textContent !== text) { pop.textContent = text; pop.classList.remove('go'); void pop.offsetWidth; }
      if (pop.hidden) pop.hidden = false;
      pop.classList.add('go');
    } else if (!pop.hidden) { pop.hidden = true; pop.classList.remove('go'); }
    return r.display;
  }

  // Wrap the world draw: offset the camera, render, then put it back so look controls and
  // chase-camera lookAt never accumulate the shake.
  function beginRender(dt) {
    const o = shake.update(dt);
    kickPitch = kickPitch > 0.0002 && !reduced() ? kickPitch * Math.exp(-14 * dt) : 0;
    o.pitch += kickPitch;
    const wantFov = baseFov + kick;
    if (Math.abs(camera.fov - wantFov) > 0.01) { camera.fov = wantFov; camera.updateProjectionMatrix(); }
    applied = (o.yaw || o.pitch || o.roll) ? { x: camera.rotation.x, y: camera.rotation.y, z: camera.rotation.z } : null;
    if (applied) { camera.rotation.x += o.pitch; camera.rotation.y += o.yaw; camera.rotation.z += o.roll; }
  }
  function endRender() {
    if (applied) { camera.rotation.x = applied.x; camera.rotation.y = applied.y; camera.rotation.z = applied.z; applied = null; }
  }

  function setBaseFov(fov) {
    baseFov = camera.fov = fov;
    camera.updateProjectionMatrix?.();
  }

  return { update, money, setBaseFov, beginRender, endRender, shake, hurt, dispose() { for (const off of offs) off(); } };
}
