// Contact sheet of the vehicle bodies: every model from four sides, by day and by night, as PNG files.
// CHROME_PATH=/usr/bin/google-chrome node tools/vehicle-sheet.mjs <folder> [Model,Model] [day|night|far]
import { createServer } from 'node:http';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const [folder = path.join(root, 'screenshots'), only = '', mode = ''] = process.argv.slice(2);

function page() {
  /* global window, document */
  window.start = async () => {
    const THREE = await import('/js/three.module.js'), kit = await import('/js/vehicle-kit.js');
    const { specOf } = await import('/js/vehicle-classes.js');
    const COLS = 4, w = 480, h = 320;
    const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    document.body.append(renderer.domElement);
    const sky = night => {
      const s = new THREE.Scene();
      s.add(new THREE.Mesh(new THREE.SphereGeometry(60, 24, 16), new THREE.ShaderMaterial({ side: 1, uniforms: { night: { value: night ? 1 : 0 } },
        vertexShader: 'varying vec3 d; void main() { d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
        fragmentShader: `varying vec3 d; uniform float night;
          void main() {
            float a = atan(d.z, d.x) * 6., tower = step(d.y, .12 + .22 * fract(sin(floor(a * 2.) * 12.9) * 43758.));
            vec3 day = mix(vec3(1., .92, .82), vec3(.28, .48, .9), clamp(d.y * 1.6, 0., 1.));
            day = mix(day, vec3(.2, .22, .26), tower * .85);
            float lit = step(.55, fract(sin(floor(a * 9.) * 7.1 + floor(d.y * 60.) * 3.7) * 9758.));
            vec3 dark = mix(vec3(.03, .03, .07), mix(vec3(.02), mix(vec3(1.4, .2, .9), vec3(.1, 1., 1.3), step(.5, fract(a * .37))), lit * .5), tower);
            vec3 c = mix(day, dark, night); if (d.y < 0.) c = mix(vec3(.16, .16, .17), vec3(.02, .02, .03), night);
            gl_FragColor = vec4(c, 1.);
          }` })));
      return new THREE.PMREMGenerator(renderer).fromScene(s, .01).texture;
    };
    const lamps = { on: { value: 0 } };
    const material = paint => {
      const m = new THREE.MeshStandardMaterial({ color: paint, vertexColors: true });
      m.onBeforeCompile = s => {
        s.uniforms.lampsOn = lamps.on;
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 carSurface, carPart; varying vec4 vS, vP;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvS = carSurface; vP = carPart;');
        s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vS, vP; uniform float lampsOn;')
          .replace('#include <color_fragment>', 'diffuseColor.rgb = vColor * mix(vec3(1.), diffuseColor.rgb, vS.w);')
          .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vS.x;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vS.y;')
          .replace('#include <emissivemap_fragment>', `int id = int(vP.x * 255. + .5);
            float power = id == 1 ? mix(.25, 5., lampsOn) : id == 2 ? (vP.w > .25 ? 0. : 2.2 * lampsOn) : id == 6 || id == 7 ? 2.5 * lampsOn : id == 8 ? mix(.3, 1.6, lampsOn) : 0.;
            totalEmissiveRadiance += vColor * power;`);
      };
      return m;
    };
    const wheels = Object.fromEntries(['car', 'heavy', 'bike'].map(k => [k, kit.buildWheel(k)]));
    const vehicle = (model, i, far) => {
      const group = new THREE.Group(), shape = kit.shapeOf(model), paint = material(shape.paint ?? kit.PAINTS[[3, 11, 1, 8, 12, 6, 5][i % 7]]);
      group.add(new THREE.Mesh(kit.buildBody(model, far ? 1 : 0), paint));
      if (!far) for (const at of kit.wheelsOf(model)) {
        const mesh = new THREE.Mesh(wheels[shape.wheel], paint);
        mesh.position.set(at.x, at.y, at.z); mesh.scale.set(at.R, at.R, at.width); mesh.rotation.y = at.side < 0 ? Math.PI : 0; if (at.front) mesh.rotation.y += .0;
        group.add(mesh);
      }
      group.traverse(o => { o.castShadow = o.receiveShadow = true; });
      return group;
    };
    window.sheet = (models, night, far) => {
      const width = far ? w / 4 : w, height = far ? h / 4 : h;
      renderer.setSize(w * COLS, h * models.length); renderer.setScissorTest(true); renderer.autoClear = true;
      lamps.on.value = night ? 1 : 0;
      const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(24, w / h, .1, 300);
      scene.background = new THREE.Color(night ? 0x0a0b14 : 0x9fb0c4); scene.environment = sky(night);
      const sun = new THREE.DirectionalLight(night ? 0x9db4ff : 0xfff0dc, night ? .5 : 3); sun.position.set(5, 11, 7); sun.castShadow = true;
      sun.shadow.mapSize.set(1024, 1024); Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7 }); sun.shadow.bias = -.0006; sun.shadow.normalBias = .02;
      const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshStandardMaterial({ color: night ? 0x14151c : 0x5a5e66, roughness: night ? .45 : .9 }));
      ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(sun, ground);
      models.forEach((model, r) => {
        const car = vehicle(model, r, far), { L, H } = specOf({ model }); scene.add(car);
        const reach = Math.max(L, 3) * (far ? 8 : 1.65);
        [[.72, .3, -.62], [0, .12, 1], [-.72, .34, .62], [.98, .16, .1]].forEach((from, c) => {
          const v = new THREE.Vector3(...from).normalize().multiplyScalar(c === 3 ? reach * .8 : reach);
          camera.position.set(v.x, v.y + H * .45, v.z); camera.lookAt(0, H * .47, 0);
          const x = c * w, y = (models.length - 1 - r) * h;
          renderer.setViewport(x, y, width, height); renderer.setScissor(x, y, width, height);
          renderer.render(scene, camera);
        });
        scene.remove(car);
      });
    };
    window.ready = Object.keys(kit.SHAPES);
  };
  window.start().catch(error => { window.failed = String(error.stack); });
}

const types = { '.js': 'text/javascript', '.html': 'text/html' };
const server = createServer(async (request, reply) => {
  const url = request.url.split('?')[0];
  if (url === '/') { reply.writeHead(200, { 'content-type': 'text/html' }); reply.end(`<body style="margin:0"><script>(${page})()</script>`); return; }
  try {
    const file = path.join(root, path.normalize(url)), body = await readFile(file);
    reply.writeHead(200, { 'content-type': types[path.extname(file)] ?? 'application/octet-stream' }); reply.end(body);
  } catch { reply.writeHead(404); reply.end(); }
});
await new Promise(done => { server.listen(0, '127.0.0.1', done); });
const require = createRequire(import.meta.url);
let playwright;
try { playwright = require('playwright'); } catch { playwright = require('/opt/node-tools/node_modules/playwright'); }
const browser = await playwright.chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'] });
try {
  const tab = await browser.newPage({ viewport: { width: 1920, height: 1280 } });
  tab.on('pageerror', e => console.log('page error:', e.message)); tab.on('console', m => { if (m.type() === 'error') console.log(m.text()); });
  await tab.goto(`http://127.0.0.1:${server.address().port}/`);
  await tab.waitForFunction(() => window.ready || window.failed, null, { timeout: 60000 });
  const failed = await tab.evaluate(() => window.failed); if (failed) throw Error(failed);
  const models = only ? only.split(',') : await tab.evaluate(() => window.ready);
  await mkdir(folder, { recursive: true });
  for (const light of mode ? [mode] : ['day', 'night', 'far']) {
    const rows = light === 'far' ? models.length : 4;
    for (let i = 0; i < models.length; i += rows) {
      const list = models.slice(i, i + rows);
      const picture = await tab.evaluate(([names, kind]) => { window.sheet(names, kind === 'night', kind === 'far'); return document.querySelector('canvas').toDataURL('image/png'); }, [list, light]);
      const file = path.join(folder, `vehicles-${light}-${i / rows + 1}.png`);
      await writeFile(file, Buffer.from(picture.split(',')[1], 'base64')); console.log(file, list.join(' '));
    }
  }
} finally { await browser.close(); server.close(); }
