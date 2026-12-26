// Shader detail for the city's own materials on Medium and High: neon light pools, wet streets,
// lived-in windows, weathered walls, car paint and a haze that matches the sky.
//
// Nothing here adds a draw call. Each material keeps its MeshStandardMaterial shader and gets a few
// lines spliced into it, and every patched material reads the same uniform objects, so changing
// the time of day is a handful of writes. On Low (tier 0) the splice returns at once and
// three.js compiles exactly the shader it had before.
import { SKY_GLSL } from './sky.js';
import { QUAY_LAMPS } from './harbor-plan.js';
import { PARK_LAMPS } from './park-plan.js';

// What a material is, from its name in the tiles and models. Order matters.
const KINDS = [
  ['water', /harbor water/i],
  ['quay', /harbor works/i],
  ['parkwater', /park water/i],
  ['park', /park concrete/i],
  ['road', /asphalt/i],
  ['pavement', /pavement|sidewalk/i],
  ['window', /(warm|cool) window/i],
  ['glass', /glass|^windows\b/i],
  ['brick', /tower (grey|purple)|residential concrete/i],
  ['wall', /tower|facade panel|residential|commercial blue|industrial steel|concrete|roof|storefront sign background|skyline$/i],
  ['neon', /neon|display|storefront/i],
  ['paint', /^(white|blue|lightblue|yellow|orange|darkorange)\.\d+$/i],
];
export function surfaceKind(name) {
  for (const [kind, pattern] of KINDS) if (pattern.test(name || '')) return kind;
  return 'plain';
}

const VERTEX_HEAD = 'varying vec3 vNcPos;\n';
const VERTEX_BODY = `
  vec4 ncWorld = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
  ncWorld = instanceMatrix * ncWorld;
#endif
  vNcPos = (modelMatrix * ncWorld).xyz;
`;

// The harbor lies past the edge of the light map, so its few lamps are written into its own shaders.
const vec3 = list => `vec3(${list.map(n => n.toFixed(3)).join(', ')})`;
const lampList = lamps => `
const vec3 ncLampAt[${lamps.length}] = vec3[${lamps.length}](${lamps.map(l => vec3(l.slice(0, 3))).join(', ')});
const vec3 ncLampLight[${lamps.length}] = vec3[${lamps.length}](${lamps.map(l => vec3(l.slice(3, 6).map(n => n * l[6]))).join(', ')});
`;
const LAMPS = { water: lampList(QUAY_LAMPS), quay: lampList(QUAY_LAMPS), parkwater: lampList(PARK_LAMPS), park: '' };   // the park's ground has its lamp light in its corners
const HEAD = /* glsl */`
varying vec3 vNcPos;
uniform sampler2D ncLights;          // rgb: neon that falls on this square metre, a: how high it hangs
uniform sampler2D ncNoise;
uniform sampler2D ncSurface;          // real surfaces, grey around the middle. r: brick, g: asphalt, b: concrete
uniform sampler2D ncShops;            // eight shops, two by four
uniform vec4 ncAir;                  // haze: distance scale, height falloff, strength, neon level
uniform vec4 ncWeather;              // wet, rain, time, night
${SKY_GLSL}
vec2 ncMapUv(vec2 xz) { return xz * ${(1 / 288).toFixed(8)} + 0.5; }
vec3 ncPool(vec4 t) { return t.rgb * t.rgb * 6.0; }
float ncAirAmount(vec3 ray, float dist) {
  // Beer-Lambert through air that is thicker near the ground.
  float low = exp(-max(vNcPos.y, 0.0) * ncAir.y);
  return 1.0 - exp(-pow(dist * ncAir.x, 1.5) * (0.55 + 0.75 * low));
}
`;

// The same picture read as height: the light catches the edges of bricks, stones and cracks. Far away the small
// versions of the picture are even, so the relief ends by itself. AT: where, IN: channel, DEEP: metres.
const relief = (at, channel, deep) => /* glsl */`
  {
    vec2 ncAt = ${at}, ncAx = dFdx(ncAt), ncAy = dFdy(ncAt);
    float ncH = texture2D(ncSurface, ncAt).${channel};
    float ncHx = (texture2D(ncSurface, ncAt + ncAx).${channel} - ncH) * ${deep}, ncHy = (texture2D(ncSurface, ncAt + ncAy).${channel} - ncH) * ${deep};
    vec3 ncSx = dFdx(-vViewPosition), ncSy = dFdy(-vViewPosition), ncR1 = cross(ncSy, normal), ncR2 = cross(normal, ncSx);
    float ncDet = dot(ncSx, ncR1);
    normal = normalize(abs(ncDet) * normal - sign(ncDet) * (ncHx * ncR1 + ncHy * ncR2) + 1e-9 * normal);
  }
`;
const ROAD_AT = 'vNcPos.xz * 0.36', PAVEMENT_AT = 'ncGround * 0.45', WALL_AT = 'ncWall * 0.31', BRICK_AT = 'ncWall * 0.52';

// After the base colour is known.
const COLOR = {
  quay: /* glsl */`
  vec3 ncFlat = normalize(cross(dFdx(vNcPos), dFdy(vNcPos)));
  vec2 ncWall = abs(ncFlat.x) > abs(ncFlat.z) ? vNcPos.zy : vNcPos.xy;
  bool ncTop = abs(ncFlat.y) > 0.7;
  if (ncTop) ncWall = vNcPos.xz;
  float ncBlotch = texture2D(ncNoise, ncWall * vec2(0.05, 0.04)).r;
  float ncStreak = texture2D(ncNoise, ncWall * (ncTop ? vec2(0.21) : vec2(0.27, 0.02)) + 0.37).g;
  diffuseColor.rgb *= (0.55 + 0.6 * ncBlotch) * (0.70 + 0.5 * ncStreak);
  if (ncTop && vNcPos.y < 0.42) {                      // the deck: slabs, and dark when it is wet
    vec2 ncCell = ncWall / 5.0, ncWidth = fwidth(ncCell);
    vec2 ncJoint = smoothstep(ncWidth * 1.5 + 0.008, ncWidth * 0.5 + 0.003, abs(fract(ncCell) - 0.5));
    diffuseColor.rgb *= (1.0 - 0.4 * max(ncJoint.x, ncJoint.y) * smoothstep(0.3, 0.06, max(ncWidth.x, ncWidth.y))) * mix(1.0, 0.6, ncWeather.x);
  }
`,
  // grass is grown in patches and blades, the rest is worn by the weather
  park: /* glsl */`
  vec3 ncFlat = normalize(cross(dFdx(vNcPos), dFdy(vNcPos)));
  vec2 ncWall = abs(ncFlat.y) > 0.5 ? vNcPos.xz : abs(ncFlat.x) > abs(ncFlat.z) ? vNcPos.zy : vNcPos.xy;
  float ncGreen = smoothstep(1.15, 1.5, diffuseColor.g / max(diffuseColor.r, diffuseColor.b));
  float ncBlotch = texture2D(ncNoise, ncWall * 0.043).r, ncBlade = texture2D(ncNoise, ncWall * 0.37 + 0.21).g, ncFine = texture2D(ncNoise, ncWall * 1.9).b;
  diffuseColor.rgb *= mix((0.72 + 0.42 * ncBlotch) * (0.84 + 0.3 * ncBlade), (0.55 + 0.8 * ncBlotch) * (0.6 + 0.5 * ncBlade + 0.32 * ncFine), ncGreen);
  if (ncFlat.y > 0.7) diffuseColor.rgb *= mix(1.0, mix(0.62, 0.8, ncGreen), ncWeather.x);
`,
  road: /* glsl */`
  vec4 ncN1 = texture2D(ncNoise, vNcPos.xz * 0.021);
  vec4 ncN2 = texture2D(ncNoise, vNcPos.xz * 0.17);
  // tyre tracks, patches and cracks break up the repeating asphalt
  diffuseColor.rgb *= 0.62 + 0.55 * ncN1.r + 0.22 * (ncN2.g - 0.5);
  // stones up close, and the same picture turned and larger, so that its repeats do not line up
  diffuseColor.rgb *= max(0.12, 1.0 + 1.5 * (texture2D(ncSurface, ${ROAD_AT}).g - 0.5) + 1.3 * (texture2D(ncSurface, vNcPos.zx * vec2(0.083, -0.083)).g - 0.5));
  float ncPuddle = smoothstep(0.60, 0.74, ncN1.g * 0.72 + ncN2.b * 0.16 + ncWeather.x * 0.20) * smoothstep(0.25, 0.7, ncWeather.x);
  diffuseColor.rgb *= mix(1.0, 0.42, ncWeather.x);
`,
  pavement: /* glsl */`
  vec3 ncFlat = normalize(cross(dFdx(vNcPos), dFdy(vNcPos)));     // the side of a kerb has no picture from above
  vec2 ncGround = abs(ncFlat.y) > 0.5 ? vNcPos.xz : abs(ncFlat.x) > abs(ncFlat.z) ? vNcPos.zy : vNcPos.xy;
  vec4 ncN1 = texture2D(ncNoise, vNcPos.xz * 0.033);
  vec4 ncN2 = texture2D(ncNoise, vNcPos.xz * 0.19);
  diffuseColor.rgb *= 0.60 + 0.42 * ncN1.r + 0.24 * (ncN2.g - 0.5);
  diffuseColor.rgb *= max(0.2, 1.0 + 0.9 * (texture2D(ncSurface, ${PAVEMENT_AT}).b - 0.5) + 0.7 * (texture2D(ncSurface, ncGround.yx * vec2(0.13, -0.13)).b - 0.5));
  float ncPuddle = smoothstep(0.66, 0.78, ncN1.g * 0.72 + ncN2.b * 0.16 + ncWeather.x * 0.18) * smoothstep(0.35, 0.8, ncWeather.x);
  diffuseColor.rgb *= mix(1.0, 0.55, ncWeather.x);
`,
  wall: /* glsl */`
  vec3 ncFlat = normalize(cross(dFdx(vNcPos), dFdy(vNcPos)));
  vec2 ncWall = abs(ncFlat.x) > abs(ncFlat.z) ? vNcPos.zy : vNcPos.xy;
  if (abs(ncFlat.y) > 0.7) ncWall = vNcPos.xz;
  float ncBlotch = texture2D(ncNoise, ncWall * vec2(0.031, 0.027)).r;
  float ncStreak = texture2D(ncNoise, ncWall * vec2(0.23, 0.012) + 0.37).g;
  float ncGrain = texture2D(ncNoise, ncWall * 0.41).b;
  diffuseColor.rgb *= (0.50 + 0.62 * ncBlotch) * (0.72 + 0.46 * ncStreak) * (0.90 + 0.2 * ncGrain);
  NC_FACE
  // cladding joints, faded out before they can shimmer
  vec2 ncCell = ncWall / vec2(2.4, 1.6);
  vec2 ncWidth = fwidth(ncCell);
  vec2 ncJoint = smoothstep(ncWidth * 1.5 + 0.012, ncWidth * 0.5 + 0.004, abs(fract(ncCell) - 0.5));
  diffuseColor.rgb *= 1.0 - 0.42 * max(ncJoint.x, ncJoint.y) * smoothstep(0.35, 0.08, max(ncWidth.x, ncWidth.y));
  // soot and shade gather where a wall meets the pavement
  diffuseColor.rgb *= mix(0.6, 1.0, smoothstep(0.3, 2.4, vNcPos.y));
`,
};
// Brick has joints of its own, the other walls are cast slabs.
COLOR.brick = COLOR.wall.replace(/ {2}\/\/ cladding joints[\s\S]*?(?= {2}\/\/ soot)/, '')
  .replace('NC_FACE', `diffuseColor.rgb *= 0.35 + 1.25 * texture2D(ncSurface, ${BRICK_AT}).r;`);
COLOR.wall = COLOR.wall.replace('NC_FACE', `diffuseColor.rgb *= max(0.2, 1.0 + 1.1 * (texture2D(ncSurface, ${WALL_AT}).b - 0.5));`);
const ROUGHNESS = {
  road: '\n  roughnessFactor = max(roughnessFactor, 0.86);   // dry stones do not glitter\n  roughnessFactor = mix(roughnessFactor, 0.34, ncWeather.x);\n  roughnessFactor = mix(roughnessFactor, 0.07, ncPuddle);\n',
  pavement: '\n  roughnessFactor = mix(roughnessFactor, 0.42, ncWeather.x);\n  roughnessFactor = mix(roughnessFactor, 0.09, ncPuddle);\n',
};
const NORMAL = {
  // Two sets of ripples crossing each other, and a slow swell. Far ones fade, or they would shimmer.
  water: /* glsl */`
  vec2 ncAcross = vNcPos.xz;
  vec2 ncRipple = texture2D(ncNoise, ncAcross * 0.055 + ncWeather.z * vec2(0.010, 0.006)).rg
    + texture2D(ncNoise, ncAcross.yx * 0.093 - ncWeather.z * vec2(0.008, 0.013)).gr
    + 0.8 * texture2D(ncNoise, ncAcross * 0.014 + ncWeather.z * 0.003).rg - 1.4;
  float ncCalm = 1.0 / (1.0 + distance(vNcPos, cameraPosition) * 0.012);
  vec3 ncWave = normalize(vec3(ncRipple.x * 0.30 * ncCalm, 1.0, ncRipple.y * 0.30 * ncCalm));
  normal = normalize((viewMatrix * vec4(ncWave, 0.0)).xyz);
`,
  wall: relief(WALL_AT, 'b', '0.012'),
  brick: relief(BRICK_AT, 'r', '0.022'),
  road: relief(ROAD_AT, 'g', '0.0045') + '\n  normal = normalize(mix(normal, nonPerturbedNormal, max(ncPuddle, ncWeather.x * 0.35)));\n',
  pavement: relief(PAVEMENT_AT, 'b', '0.006') + '\n  normal = normalize(mix(normal, nonPerturbedNormal, max(ncPuddle, ncWeather.x * 0.35)));\n',
};

// A wet floor mirrors a sign at height h from a point `h * distance / eye height` further on. Four
// heights cover shop fronts to blade signs; the map says which heights are really lit there.
const WET = /* glsl */`
  {
    vec3 ray = vNcPos - cameraPosition;
    float flatDist = length(ray.xz) + 1e-4;
    vec2 along = ray.xz / flatDist;
    float eye = max(cameraPosition.y - vNcPos.y, 0.4);
    float graze = eye / length(ray);
    float fresnel = 0.05 + 0.95 * pow(1.0 - graze, 4.0);
    vec2 wobble = (texture2D(ncNoise, vNcPos.xz * 0.33 + ncWeather.z * 0.05 * ncWeather.y).rg - 0.5) * (1.0 - ncPuddle * 0.8);
    vec3 seen = vec3(0.0);
    float reach = flatDist / eye;
    for (int i = 0; i < 4; i++) {
      float h = i == 0 ? 1.2 : i == 1 ? 3.0 : i == 2 ? 5.5 : 9.5;
      float step_ = min(h * reach, 90.0);
      vec4 t = texture2D(ncLights, ncMapUv(vNcPos.xz + along * step_ + wobble * (0.6 + step_ * 0.10)));
      float match = exp(-pow((t.a * 24.0 - h) / (1.6 + h * 0.45), 2.0));
      seen += ncPool(t) * match;
    }
    // Without the mirror pass this is all there is, so squeeze the peaks and let dry patches break it up.
    if (NC_WET_GAIN > 0.5) seen = seen / (1.0 + 1.6 * max(seen.r, max(seen.g, seen.b))) * (0.35 + 1.1 * ncN2.g);
    float shine = ncWeather.x * mix(NC_WET_GAIN > 0.5 ? 0.35 : 0.55, 1.0, ncPuddle);
    totalEmissiveRadiance += seen * fresnel * shine * ncAir.w * NC_WET_GAIN;
    totalEmissiveRadiance += ncHaze(vec3(along.x, 0.0, along.y)) * fresnel * shine * 0.20;
  }
`;
// Seen from close by, a lit sign fills the picture: it gets darker as you walk up to it.
const NEAR = '\n  LIGHT *= mix(0.42, 1.0, smoothstep(2.0, 15.0, distance(vNcPos, cameraPosition)));\n';
const OFFICES = [[-36, 10], [10, 35], [47.2, -131.5]];   // the doors of the police and the two banks, js/interiors.js
const EMISSIVE = {
  // Water shows the sky and, drawn out by the ripples, every lamp over it.
  water: /* glsl */`
  {
    vec3 ray = normalize(vNcPos - cameraPosition), bounce = reflect(ray, ncWave);
    bounce.y = abs(bounce.y);
    float fresnel = 0.03 + 0.97 * pow(1.0 - max(-dot(ray, ncWave), 0.0), 4.0);
    vec3 seen = mix(ncHaze(bounce), ncZenith, 1.0 - exp(-bounce.y * 3.4)) * 0.8;
    for (int i = 0; i < ${QUAY_LAMPS.length}; i++) {
      float s = max(dot(bounce, normalize(ncLampAt[i] - vNcPos)), 0.0);
      seen += ncLampLight[i] * (pow(s, 420.0) * 1.8 + pow(s, 60.0) * 0.05) * ncWeather.w;
    }
    totalEmissiveRadiance += seen * fresnel;
  }
`,
  quay: /* glsl */`
  {
    vec3 ncN = inverseTransformDirection(normal, viewMatrix), pool = vec3(0.0);
    for (int i = 0; i < ${QUAY_LAMPS.length}; i++) {
      vec3 to = ncLampAt[i] - vNcPos;
      float d2 = dot(to, to);
      pool += ncLampLight[i] * (0.35 + 0.65 * max(dot(ncN, to) / sqrt(d2 + 0.01), 0.0)) / (1.0 + d2 * 0.035);
    }
    totalEmissiveRadiance += (diffuseColor.rgb + 0.01) * pool * 1.5 * ncWeather.w;
  }
`,
  road: '\n  { vec4 t = texture2D(ncLights, ncMapUv(vNcPos.xz)); totalEmissiveRadiance += (diffuseColor.rgb + 0.012) * ncPool(t) * ncAir.w * 1.0; }\n' + WET,
  pavement: '\n  { vec4 t = texture2D(ncLights, ncMapUv(vNcPos.xz)); totalEmissiveRadiance += (diffuseColor.rgb + 0.012) * ncPool(t) * ncAir.w * 0.8; }\n' + WET,
  // Some roofs are one glowing slab in the models; seen from above they would burn out the picture.
  neon: '\n  totalEmissiveRadiance *= mix(1.0, 0.10, smoothstep(0.7, 0.95, normalize(cross(dFdx(vNcPos), dFdy(vNcPos))).y));\n' + NEAR.replace('LIGHT', 'totalEmissiveRadiance'),
  // Street-level glass: a real shop behind it, 3 m deep, and the signs across the street in the pane.
  shopglass: /* glsl */`
  {
    vec3 ncN = normalize(cross(dFdx(vNcPos), dFdy(vNcPos)));
    float wallward = step(abs(ncN.y), 0.5) * smoothstep(5.6, 5.0, vNcPos.y);
    bool sideways = abs(ncN.x) > abs(ncN.z);
    float along = sideways ? vNcPos.z : vNcPos.x;
    vec3 ray = normalize(vNcPos - cameraPosition);
    float shop = floor(along / 5.6);
    float id = fract(sin(shop * 91.7 + floor(vNcPos.x * 0.02) * 13.1 + floor(vNcPos.z * 0.02) * 7.3) * 43758.5453);
    // The picture stands behind the pane like a stage: what the eye sees through this point of the glass.
    float slant = max(abs(dot(ray, ncN)), 0.22);
    vec2 to = vec2(sideways ? ray.z : ray.x, ray.y) / slant * 1.1;
    vec2 at = vec2(fract(along / 5.6) + to.x / 5.6, (vNcPos.y + to.y - 0.1) / 3.6);
    vec2 over = max(abs(at - 0.5) - 0.5, 0.0);                       // past the picture: the side walls, the ceiling and the floor
    at = 1.0 - abs(1.0 - mod(at, 2.0));                              // mirrored there, and darker
    // neighbours never sell the same; behind the glass of the police and the bank is an office
    vec2 block_ = floor(vNcPos.xz * 0.02);
    float number = mod(shop * 3.0 + block_.x * 5.0 + block_.y * 2.0 + (sideways ? 1.0 : 0.0) + 800.0, 8.0);
    if (${OFFICES.map(([x, z]) => `distance(vNcPos.xz, vec2(${x.toFixed(1)}, ${z.toFixed(1)})) < 9.0`).join(' || ')}) number = 7.0;
    vec2 cell = vec2(mod(number, 2.0), 3.0 - floor(number * 0.5));
    vec2 grain = vec2(fwidth(along) / 5.6, fwidth(vNcPos.y) / 3.6) * vec2(0.5, 0.25);
    vec3 inside = textureGrad(ncShops, (cell + clamp(at, 0.012, 0.988)) * vec2(0.5, 0.25), vec2(grain.x, 0.0), vec2(0.0, grain.y)).rgb;
    inside *= inside * exp(-dot(over, vec2(2.0, 3.0))) * smoothstep(5.0, 3.4, vNcPos.y);
    float bars = smoothstep(0.02, 0.05, abs(fract(along / 1.4) - 0.5));
    float open_ = step(0.12, fract(id * 57.31));                     // some have closed for the night
    totalEmissiveRadiance += inside * wallward * bars * mix(0.12, 1.0, open_) * (0.42 + 0.55 * ncWeather.w);
    vec3 bounce = reflect(ray, ncN);
    float fresnel = 0.06 + 0.94 * pow(1.0 - abs(dot(ray, ncN)), 4.0);
    vec2 q = vNcPos.xz + normalize(bounce.xz + 1e-4) * 9.0;
    totalEmissiveRadiance += ncPool(texture2D(ncLights, ncMapUv(q))) * fresnel * ncAir.w * 0.55 * wallward;
  }
`,
  window: /* glsl */`
  {
    vec3 room = floor(vNcPos / vec3(2.05, 3.1, 2.05) + 0.013);
    float id = fract(sin(dot(room, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
    float id2 = fract(id * 57.31);
    float up = fract(vNcPos.y / 3.1);
    float level = id < 0.22 ? 0.10 : 0.35 + 0.85 * id2;
    // blinds in some rooms, a ceiling light in the others, and something standing on the sill
    float blinds = id2 > 0.62 ? 0.62 + 0.38 * step(0.45, fract(vNcPos.y * 7.0)) : 0.62 + 0.5 * up;
    float inside = texture2D(ncNoise, vec2(vNcPos.x + vNcPos.z, vNcPos.y) * 0.19 + id).g;
    totalEmissiveRadiance *= level * blinds * mix(0.55, 1.15, smoothstep(0.35, 0.6, inside));
    totalEmissiveRadiance *= mix(vec3(1.0, 0.78, 0.55), vec3(1.0), id2);
  }
`,
};
// Everything standing in the street picks up the colour of the nearest signs.
const POOL_ON_SOLID = /* glsl */`
  {
    vec3 ncN = inverseTransformDirection(normal, viewMatrix);
    vec4 t = texture2D(ncLights, ncMapUv(vNcPos.xz + ncN.xz * 2.6));
    float drop = (vNcPos.y - t.a * 24.0) * 0.17;
    float facing = 0.75 + 0.25 * ncN.y;
    totalEmissiveRadiance += (diffuseColor.rgb + 0.03) * ncPool(t) * ncAir.w * exp(-drop * drop) * facing * NC_POOL_GAIN;
    totalEmissiveRadiance += diffuseColor.rgb * NC_FILL;
  }
`;
const HAZE = /* glsl */`
#include <opaque_fragment>
  {
    vec3 ray = vNcPos - cameraPosition;
    float dist = length(ray);
    vec3 haze = ncHaze(ray / dist);
    // neon tints the mist that hangs around it
    haze += ncPool(texture2D(ncLights, ncMapUv(vNcPos.xz))) * ncAir.w * 0.08 * exp(-max(vNcPos.y, 0.0) * 0.10);
    gl_FragColor.rgb = mix(gl_FragColor.rgb, haze, ncAirAmount(ray, dist) * ncAir.z);
  }
`;

const replace = (source, include, text, keep = true) => source.replace(`#include <${include}>`, (keep ? `#include <${include}>` : '') + text);

// The water of the park is the water of the quay under other lamps, and its ground needs no more light.
NORMAL.parkwater = NORMAL.water;
EMISSIVE.parkwater = EMISSIVE.water.replace(`i < ${QUAY_LAMPS.length}`, `i < ${PARK_LAMPS.length}`);
EMISSIVE.park = '';

/** Pure: the spliced shaders for a surface kind. Exported for the tests. */
export function spliceShader(shader, kind, { lit = true, poolGain = 1, fill = 0 } = {}) {
  let { vertexShader, fragmentShader } = shader;
  vertexShader = replace(vertexShader, 'common', '\n' + VERTEX_HEAD);
  vertexShader = replace(vertexShader, 'project_vertex', VERTEX_BODY);
  fragmentShader = replace(fragmentShader, 'common', '\n' + HEAD + (LAMPS[kind] ?? ''));
  if (lit) {
    if (COLOR[kind]) fragmentShader = replace(fragmentShader, 'color_fragment', COLOR[kind]);
    if (ROUGHNESS[kind]) fragmentShader = replace(fragmentShader, 'roughnessmap_fragment', ROUGHNESS[kind]);
    if (NORMAL[kind]) fragmentShader = replace(fragmentShader, 'normal_fragment_maps', NORMAL[kind]);
    fragmentShader = replace(fragmentShader, 'emissivemap_fragment',
      (EMISSIVE[kind] ?? POOL_ON_SOLID).replaceAll('NC_POOL_GAIN', poolGain.toFixed(2)).replaceAll('NC_FILL', fill.toFixed(3)));
  }
  if (kind === 'sign') fragmentShader = fragmentShader.replace('#include <opaque_fragment>', NEAR.replace('LIGHT', 'outgoingLight') + '#include <opaque_fragment>');
  // past its edge the light map only repeats its last row
  const haze = kind in LAMPS ? HAZE.replace(/ {2}haze \+= .*\n/, '\n') : HAZE;
  fragmentShader = fragmentShader.replace('#include <opaque_fragment>', haze).replace('#include <fog_fragment>', '');
  return { vertexShader, fragmentShader };
}

/**
 * Attach the splice to a material once. `look` is shared by all of them:
 * { tier: 0 | 1 | 2, uniforms }. After look.tier changes, set material.needsUpdate.
 */
export function patchMaterial(material, kind, look, { poolGain = 1, fill = 0 } = {}) {
  const lit = Boolean(material.isMeshStandardMaterial);
  material.onBeforeCompile = shader => {
    material.userData.ncExtend?.(shader);          // a model's own lines (street-trees.js), on every tier
    if (!look.tier) return;
    Object.assign(shader.uniforms, look.uniforms);
    Object.assign(shader, spliceShader(shader, kind, { lit, poolGain, fill }));
    // Where the screen-space mirror runs (High) the map only fills in what the screen cannot show.
    shader.fragmentShader = shader.fragmentShader.replaceAll('NC_WET_GAIN', look.mirror ? '0.60' : '1.30');
  };
  material.customProgramCacheKey = () => (material.userData.ncExtendKey ?? '')
    + (look.tier ? `nc-${kind}-${lit}-${poolGain}-${fill}-${look.mirror ? 1 : 0}` : 'nc-off');
}
