// Glowing video screens in the world: billboards on buildings and the wall in the casino.
//
//   const screen = createVideoScreen({ sources: ['clip.mp4'], poster: 'clip.webp', width: 8, height: 4.5 });
//   scene.add(screen.mesh);
//   screen.update(dt, camera, active);   // every frame; active = the game is running, not paused
//   screen.dispose();
//
// Nothing is downloaded until the player is close. A screen plays only while it is near, in view
// and the game runs, and a shared pool limits how many videos decode at once. The rest of the
// time it shows its still picture, or moving neon bars drawn by the shader when there is none.
// The rules are in nextState(), which has no DOM and no three.js, so node tests cover them.
import * as THREE from './three.module.js';

export const ROOM_SCREEN = 'casino-video-wall';
const POSTER_AT = 95, PLAY_AT = 48, KEEP_TO = 58, RELEASE_AFTER = 2.5, RETRY_AFTER = 20;

/**
 * The screen's state machine. States: 'off' (nothing loaded), 'still' (poster or bars),
 * 'loading' (video requested), 'playing', 'held' (video kept, paused).
 * @param state   the current state
 * @param see     { distance, inView, active, slot, failed, ready, motion, hidden }
 *                hidden: seconds since the screen last was in view and near
 */
export function nextState(state, see, { posterAt = POSTER_AT, playAt = PLAY_AT, keepTo = KEEP_TO, releaseAfter = RELEASE_AFTER } = {}) {
  const has = state === 'loading' || state === 'playing' || state === 'held';
  const idle = see.distance <= posterAt ? 'still' : 'off';
  if (see.failed || !see.motion) return idle;
  const near = see.distance <= (has ? keepTo : playAt);
  if (has && !see.slot) return idle;                                   // a closer screen took the place
  if (!near) return idle;
  if (!see.inView) return has && see.hidden < releaseAfter ? 'held' : idle;
  if (!see.active) return has ? 'held' : idle;                         // paused: keep the frame, start nothing
  if (!see.slot) return idle;
  return see.ready ? 'playing' : 'loading';
}

/** Who may decode video. A clearly closer screen takes the place of the farthest one. */
export function createSlots(limit = 1) {
  const holders = new Map();
  return {
    get size() { return holders.size; },
    get limit() { return limit; },
    setLimit(n) { limit = n; while (holders.size > limit) holders.delete(farthest(holders)); },
    has: screen => holders.has(screen),
    ask(screen, distance) {
      if (holders.has(screen)) { holders.set(screen, distance); return true; }
      if (limit < 1) return false;
      if (holders.size >= limit) {
        const last = farthest(holders);
        if (distance > holders.get(last) * 0.75) return false;
        holders.delete(last);
      }
      holders.set(screen, distance);
      return true;
    },
    leave: screen => holders.delete(screen),
  };
}
function farthest(holders) {
  let last = null, most = -1;
  for (const [screen, distance] of holders) if (distance > most) { most = distance; last = screen; }
  return last;
}

const VERTEX = /* glsl */`
varying vec2 vUv;
varying float vDist;
void main() {
  vUv = uv;
  vec4 view = modelViewMatrix * vec4(position, 1.0);
  vDist = length(view.xyz);
  gl_Position = projectionMatrix * view;
}`;
const FRAGMENT = /* glsl */`
varying vec2 vUv;
varying float vDist;
uniform sampler2D still, moving;
uniform vec4 mixes;                  // still, moving, level, time
uniform vec2 metres;
uniform vec3 tint;
uniform vec4 ncAir;
uniform vec3 ncHorizon;
vec3 toLinear(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
void main() {
  vec2 frame = 0.14 / metres;                                   // a dark metal frame with a lit inner edge
  vec2 uv = (vUv - frame) / (1.0 - 2.0 * frame);
  vec2 inside = step(vec2(0.0), uv) * step(uv, vec2(1.0));
  float on = inside.x * inside.y;
  // moving neon bars, for a screen without a picture
  float wave = sin(uv.x * 9.0 + mixes.w * 0.7) * sin(uv.x * 23.0 - mixes.w * 1.1) * 0.5 + 0.5;
  float bars = smoothstep(wave * 0.8, wave * 0.8 - 0.04, uv.y) * step(0.18, fract(uv.x * 28.0));
  vec3 color = mix(tint * 0.10, mix(tint, vec3(0.1, 0.75, 1.0), uv.y), bars * 0.8);
  color = mix(color, toLinear(texture2D(still, uv).rgb), mixes.x);
  color = mix(color, toLinear(texture2D(moving, uv).rgb), mixes.y);
  // LED rows, faded out before they shimmer
  float rows = uv.y * metres.y * 22.0, blur = fwidth(rows);
  color *= 1.0 - 0.22 * step(0.6, fract(rows)) * smoothstep(0.5, 0.15, blur);
  vec2 edge = min(uv, 1.0 - uv) * metres;
  color *= 0.75 + 0.25 * smoothstep(0.0, 0.5, min(edge.x, edge.y));
  vec2 rim = min(vUv, 1.0 - vUv) * metres;
  vec3 metal = vec3(0.012, 0.014, 0.02) + tint * 0.5 * smoothstep(0.09, 0.13, min(rim.x, rim.y));
  color = mix(metal, color * mixes.z, on);
  float air = exp(-pow(vDist * ncAir.x, 1.5));
  gl_FragColor = vec4(mix(ncHorizon, color, air), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
let blank = null;
const blankTexture = () => {
  if (!blank) { blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); blank.needsUpdate = true; }
  return blank;
};
const CLEAR_AIR = { ncAir: { value: new THREE.Vector4(0, 0, 0, 1) }, ncHorizon: { value: new THREE.Color(0) } };

/**
 * @param sources  video URLs, played one after the other; a single one loops
 * @param poster   still picture URL, or null
 * @param slots    shared pool from createSlots(); screens without one get a pool of their own
 * @param uniforms haze from js/city-look.js, so far screens sink into the mist like the walls do
 * @param mesh     an existing mesh to turn into a screen instead of making a new plane
 */
export function createVideoScreen({
  sources = [], poster = null, width = 8, height = 4.5, tint = 0xff2f8e, level = 1, slots = createSlots(1),
  uniforms = CLEAR_AIR, reduced = false, mesh = null, ranges = {}, doc = globalThis.document,
} = {}) {
  const material = new THREE.ShaderMaterial({
    name: 'Video screen', vertexShader: VERTEX, fragmentShader: FRAGMENT, fog: false,
    uniforms: {
      still: { value: blankTexture() }, moving: { value: blankTexture() }, mixes: { value: new THREE.Vector4(0, 0, level, 0) },
      metres: { value: new THREE.Vector2(width, height) }, tint: { value: new THREE.Color(tint) },
      ncAir: uniforms.ncAir, ncHorizon: uniforms.ncHorizon,
    },
  });
  const own = !mesh, was = mesh?.material;
  if (own) mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material);
  else mesh.material = material;
  mesh.name ||= 'Video screen';
  const mixes = material.uniforms.mixes.value;

  let state = 'off', video = null, videoMap = null, stillMap = null, stillFor = null, clip = 0;
  let hidden = Infinity, failures = 0, retry = 0, ready = false, disposed = false;
  const dead = new Set(), centre = new THREE.Vector3(), normal = new THREE.Vector3(), frustum = new THREE.Frustum(), matrix = new THREE.Matrix4(), ball = new THREE.Sphere();
  const reach = Math.hypot(width, height) / 2;

  function wantStill() {
    if (!poster || stillFor === poster) return;
    stillFor = poster;
    new THREE.TextureLoader().load(poster, texture => {
      if (disposed || stillFor !== poster) { texture.dispose(); return; }
      stillMap = texture;
      material.uniforms.still.value = texture;
    }, undefined, () => {});                              // no picture: the bars stay
  }
  function dropStill() {
    stillMap?.dispose();
    stillMap = null; stillFor = null;
    material.uniforms.still.value = blankTexture();
  }
  // A clip that cannot be loaded is skipped; when none is left the screen stays on its picture.
  function onError() {
    if (!video) return;
    dead.add(clip);
    if (dead.size >= sources.length) { fail(Infinity); return; }
    advance();
  }
  function fail(wait) { failures++; retry = wait; }
  function advance() {
    do clip = (clip + 1) % sources.length; while (dead.has(clip) && dead.size < sources.length);
    play();
  }
  const onReady = () => { ready = true; };
  function play() {
    ready = false;
    video.loop = sources.length - dead.size < 2;
    video.src = sources[clip];
    start();
  }
  function start() {
    const asked = video, promise = video.play();
    // The browser may refuse to autoplay (battery saver, policy). Keep the still, ask again later.
    promise?.catch(err => { if (asked === video && err?.name !== 'AbortError' && err?.name !== 'NotSupportedError') fail(RETRY_AFTER); });
  }
  function openVideo() {
    video = doc.createElement('video');
    video.muted = video.defaultMuted = true;
    video.playsInline = true;
    video.setAttribute('playsinline', '');
    video.setAttribute('muted', '');
    video.disablePictureInPicture = true;
    video.preload = 'auto';
    video.addEventListener('playing', onReady);
    video.addEventListener('error', onError);
    video.addEventListener('ended', advance);
    videoMap = new THREE.VideoTexture(video);
    material.uniforms.moving.value = videoMap;
    if (dead.has(clip)) advance(); else play();
  }
  function closeVideo() {
    slots.leave(api);
    if (!video) return;
    const old = video;
    video = null; ready = false;
    old.removeEventListener('playing', onReady);
    old.removeEventListener('error', onError);
    old.removeEventListener('ended', advance);
    old.pause();
    old.removeAttribute('src');                           // stops the download and frees the decoder
    old.load();
    videoMap.dispose();
    videoMap = null;
    material.uniforms.moving.value = blankTexture();
    mixes.y = 0;
  }

  const see = { distance: Infinity, inView: false, active: false, slot: false, failed: false, ready: false, motion: !reduced, hidden: Infinity };
  const api = {
    mesh, slots,
    get state() { return state; },
    get video() { return video; },
    get failures() { return failures; },
    set level(value) { mixes.z = value; },
    /** Stop decoding now, keeping the frame: a hidden page draws no frames to say so. */
    hold() { if (state === 'playing' || state === 'loading') enter('held'); },
    update(dt, camera, active = true) {
      if (disposed) return;
      mesh.updateWorldMatrix(true, false);
      centre.setFromMatrixPosition(mesh.matrixWorld);
      normal.setFromMatrixColumn(mesh.matrixWorld, 2).normalize();
      see.distance = Infinity;
      see.inView = false;
      if (camera) {                                      // no camera: the player is somewhere else entirely
        const eye = camera.matrixWorld.elements, eyeX = eye[12] - centre.x, eyeY = eye[13] - centre.y, eyeZ = eye[14] - centre.z;
        see.distance = Math.hypot(eyeX, eyeY, eyeZ);
        const front = eyeX * normal.x + eyeY * normal.y + eyeZ * normal.z > 0;
        see.inView = front && see.distance < 200 && frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)).intersectsSphere(ball.set(centre, reach));
      }
      hidden = see.inView ? 0 : hidden + dt;
      if (retry > 0 && retry !== Infinity) retry = Math.max(0, retry - dt);
      see.hidden = hidden;
      see.active = active;
      see.failed = retry > 0 || !sources.length;
      see.ready = ready;
      const near = see.distance <= (ranges.playAt ?? PLAY_AT);
      see.slot = slots.has(api) || (near && see.inView && active && !see.failed && see.motion && slots.ask(api, see.distance));
      if (slots.has(api)) slots.ask(api, see.distance);
      const next = nextState(state, see, ranges);
      if (next !== state) enter(next);
      if (!reduced) mixes.w = (mixes.w + dt) % 1000;
      // Cross-fade, so neither the picture nor the video pops in.
      const step = Math.min(1, dt * 4);
      mixes.x += ((stillMap ? 1 : 0) - mixes.x) * step;
      mixes.y += ((ready && video ? 1 : 0) - mixes.y) * step;
    },
    dispose() {
      if (disposed) return;
      closeVideo();
      dropStill();
      disposed = true;
      state = 'off';
      material.dispose();
      if (own) { mesh.geometry.dispose(); mesh.removeFromParent(); } else mesh.material = was;
    },
  };
  function enter(next) {
    const had = state;
    state = next;
    if (next === 'off') { closeVideo(); dropStill(); return; }
    wantStill();
    if (next === 'still') closeVideo();
    else if (next === 'held') video?.pause();
    else if (!video) openVideo();
    else if (had === 'held') start();
  }
  return api;
}

/** Clips by name into the arguments a screen needs. Unknown names are skipped. */
export function clipSources(data, names) {
  const clips = (names ?? []).map(name => data.clips?.[name]).filter(clip => clip?.video);
  return { sources: clips.map(clip => clip.video), poster: clips[0]?.poster ?? null };
}

/** All billboards of assets/city/video-screens.json, sharing one pool of videos. */
export function createCityScreens(data, { uniforms, reduced = false } = {}) {
  const slots = createSlots(0), group = new THREE.Group();
  group.name = 'Video billboards';
  const list = (data.screens ?? []).map(place => {
    const screen = createVideoScreen({ ...clipSources(data, place.clips), width: place.width, height: place.height, tint: place.tint, slots, uniforms, reduced });
    screen.mesh.position.set(place.x, place.y, place.z);
    screen.mesh.rotation.y = place.yaw;
    screen.mesh.name = 'Billboard ' + place.name;
    group.add(screen.mesh);
    return screen;
  });
  return {
    group, list, slots, wallClips: clipSources(data, data.casinoWall),
    setLimit: n => slots.setLimit(n),
    setLevel(level) { for (const screen of list) screen.level = level; },
    hold() { for (const screen of list) screen.hold(); },
    update(dt, camera, active) { for (const screen of list) screen.update(dt, camera, active); },
    dispose() { for (const screen of list) screen.dispose(); group.removeFromParent(); },
  };
}

/** Turn a 16:9 mesh in a scene (by default the casino's video wall) into a playing screen. */
export function createRoomScreen(root, { clips, name = ROOM_SCREEN, reduced = false, level = 1.1 } = {}) {
  const mesh = root.getObjectByName(name);
  if (!mesh?.isMesh || !clips) return null;
  mesh.geometry.computeBoundingBox();
  const { min, max } = mesh.geometry.boundingBox;
  const scale = mesh.getWorldScale(new THREE.Vector3());
  return createVideoScreen({ ...clips, mesh, reduced, level, width: (max.x - min.x) * scale.x || 16, height: (max.y - min.y) * scale.y || 9 });
}
