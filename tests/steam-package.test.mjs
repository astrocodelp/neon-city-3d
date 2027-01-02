import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { copyFile, cp, mkdtemp, mkdir, readFile, readlink, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const run = promisify(execFile);
const root = fileURLToPath(new URL('..', import.meta.url));
const DEEPSEEK_FILE = 'DeepSeek-R1-Distill-Qwen-7B-Q4_K_M.gguf';
const GEMMA_FILE = 'gemma-4-E2B_q4_0-it.gguf';

const RESOURCES = [['win-unpacked', 'resources'], ['mac-arm64', 'Neon City.app', 'Contents', 'Resources'],
  ['linux-unpacked', 'resources']];

async function fakeRelease(base, appId = '123456') {
  const release = path.join(base, 'release');
  await mkdir(path.join(release, 'win-unpacked'), { recursive: true });
  await mkdir(path.join(release, 'mac-arm64', 'Neon City.app', 'Contents', 'MacOS'), { recursive: true });
  await mkdir(path.join(release, 'linux-unpacked'), { recursive: true });
  await writeFile(path.join(release, 'win-unpacked', 'Neon City.exe'), 'windows');
  await writeFile(path.join(release, 'mac-arm64', 'Neon City.app', 'Contents', 'MacOS', 'Neon City'), 'macos');
  await writeFile(path.join(release, 'linux-unpacked', 'neon-city-desktop'), 'linux');
  for (const parts of RESOURCES) {
    await mkdir(path.join(release, ...parts), { recursive: true });
    await writeFile(path.join(release, ...parts, 'build-appid.txt'), appId + '\n');
  }
  return release;
}

async function fakeModels(base, files = [DEEPSEEK_FILE, GEMMA_FILE]) {
  const dir = path.join(base, 'models');
  await mkdir(dir, { recursive: true });
  for (const file of files) await writeFile(path.join(dir, file), file === DEEPSEEK_FILE ? 'deepseek' : 'gemma');
  return dir;
}

const modelEnv = (overrides = {}) => ({
  ...process.env,
  STEAM_DEPOT_MODEL: '',
  STEAM_DEPOT_MODEL_DEEPSEEK: '',
  STEAM_DEPOT_MODEL_GEMMA: '',
  STEAM_DLC_APP_ID_DEEPSEEK: '',
  STEAM_DLC_APP_ID_GEMMA: '',
  STEAM_DEPOT_KERATSINI: '',
  STEAM_DLC_APP_ID_KERATSINI: '',
  ...overrides,
});

test('steam packaging stages all three depots and renders VDFs without placeholders', async t => {
  const base = await mkdtemp(path.join(tmpdir(), 'neon-steam-'));
  t.after(() => rm(base, { recursive: true, force: true }));
  const release = await fakeRelease(base);
  const content = path.join(base, 'content');
  const generated = path.join(base, 'generated');
  const { stdout } = await run(process.execPath, ['steam/prepare.mjs'], {
    cwd: root,
    env: modelEnv({
      STEAM_RELEASE_DIR: release,
      STEAM_CONTENT_DIR: content,
      STEAM_GENERATED_DIR: generated,
      STEAM_APP_ID: '123456',
      STEAM_DEPOT_WINDOWS: '111',
      STEAM_DEPOT_MACOS: '222',
      STEAM_DEPOT_LINUX: '333',
    }),
  });
  assert.match(stdout, /AppID 123456/);
  assert.equal(await readFile(path.join(content, 'windows', 'Neon City.exe'), 'utf8'), 'windows');
  assert.equal(await readFile(path.join(content, 'macos', 'Neon City.app', 'Contents', 'MacOS', 'Neon City'), 'utf8'), 'macos');
  assert.equal(await readFile(path.join(content, 'linux', 'neon-city-desktop'), 'utf8'), 'linux');

  const app = await readFile(path.join(generated, 'app_build.vdf'), 'utf8');
  assert.match(app, /^"AppBuild"/m);
  assert.match(app, /"appid" "123456"/);
  assert.match(app, /"111"\s+"depot_windows.vdf"/);
  assert.match(app, /"222"\s+"depot_macos.vdf"/);
  assert.match(app, /"333"\s+"depot_linux.vdf"/);
  assert.doesNotMatch(app, /OPTIONAL_MODEL_DEPOT|depot_model/);
  for (const platform of ['windows', 'macos', 'linux']) {
    const vdf = await readFile(path.join(generated, `depot_${platform}.vdf`), 'utf8');
    assert.match(vdf, /^"DepotBuild"/m);
    assert.doesNotMatch(vdf, /DepotBuildConfig|YOUR_|\/absolute\/path/);
    assert.ok(vdf.includes(`"DepotID" "${{ windows: '111', macos: '222', linux: '333' }[platform]}"`));
    assert.ok(vdf.includes(content.replaceAll('\\', '/') + '/' + platform));
  }
});

test('steam packaging stages the DeepSeek model as its own free DLC depot', async t => {
  const base = await mkdtemp(path.join(tmpdir(), 'neon-steam-deepseek-'));
  t.after(() => rm(base, { recursive: true, force: true }));
  const release = await fakeRelease(base);
  const modelDir = await fakeModels(base, [DEEPSEEK_FILE]);
  const content = path.join(base, 'content');
  const generated = path.join(base, 'generated');
  const { stdout } = await run(process.execPath, ['steam/prepare.mjs'], {
    cwd: root,
    env: modelEnv({
      STEAM_RELEASE_DIR: release,
      STEAM_CONTENT_DIR: content,
      STEAM_GENERATED_DIR: generated,
      STEAM_APP_ID: '123456',
      STEAM_DEPOT_WINDOWS: '111',
      STEAM_DEPOT_MACOS: '222',
      STEAM_DEPOT_LINUX: '333',
      STEAM_DEPOT_MODEL_DEEPSEEK: '444',
      STEAM_MODEL_DIR: modelDir,
    }),
  });
  assert.match(stdout, /\+ model:deepseek/);
  assert.equal(await readFile(path.join(content, 'model-deepseek', 'models', DEEPSEEK_FILE), 'utf8'), 'deepseek');
  assert.match(await readFile(path.join(content, 'model-deepseek', 'models', 'LICENSE.deepseek.txt'), 'utf8'), /MIT License/);
  assert.match(await readFile(path.join(content, 'model-deepseek', 'models', 'LICENSE.qwen.txt'), 'utf8'), /Apache License/);
  assert.match(await readFile(path.join(content, 'model-deepseek', 'models', 'NOTICE.deepseek.txt'), 'utf8'), /DeepSeek-R1-Distill-Qwen-7B/);
  await assert.rejects(readFile(path.join(content, 'windows', 'models', DEEPSEEK_FILE)), /ENOENT/);
  await assert.rejects(readFile(path.join(generated, 'depot_model_gemma.vdf')), /ENOENT/);

  const app = await readFile(path.join(generated, 'app_build.vdf'), 'utf8');
  assert.match(app, /"444"\s+"depot_model_deepseek.vdf"/);
  assert.doesNotMatch(app, /OPTIONAL_MODEL_DEPOT/);
  const vdf = await readFile(path.join(generated, 'depot_model_deepseek.vdf'), 'utf8');
  assert.match(vdf, /^"DepotBuild"/m);
  assert.doesNotMatch(vdf, /YOUR_|\/absolute\/path/);
  assert.ok(vdf.includes('"DepotID" "444"'));
  assert.ok(vdf.includes(content.replaceAll('\\', '/') + '/model-deepseek'));
});

test('steam packaging stages both model depots when both DLC IDs are set', async t => {
  const base = await mkdtemp(path.join(tmpdir(), 'neon-steam-models-'));
  t.after(() => rm(base, { recursive: true, force: true }));
  const release = await fakeRelease(base);
  const modelDir = await fakeModels(base);
  const content = path.join(base, 'content');
  const generated = path.join(base, 'generated');
  const { stdout } = await run(process.execPath, ['steam/prepare.mjs'], {
    cwd: root,
    env: modelEnv({
      STEAM_RELEASE_DIR: release,
      STEAM_CONTENT_DIR: content,
      STEAM_GENERATED_DIR: generated,
      STEAM_APP_ID: '123456',
      STEAM_DEPOT_WINDOWS: '111',
      STEAM_DEPOT_MACOS: '222',
      STEAM_DEPOT_LINUX: '333',
      STEAM_DEPOT_MODEL_DEEPSEEK: '444',
      STEAM_DEPOT_MODEL_GEMMA: '555',
      STEAM_MODEL_DIR: modelDir,
    }),
  });
  assert.match(stdout, /\+ model:deepseek,gemma/);
  assert.equal(await readFile(path.join(content, 'model-deepseek', 'models', DEEPSEEK_FILE), 'utf8'), 'deepseek');
  assert.equal(await readFile(path.join(content, 'model-gemma', 'models', GEMMA_FILE), 'utf8'), 'gemma');
  assert.match(await readFile(path.join(content, 'model-gemma', 'models', 'LICENSE.gemma.txt'), 'utf8'), /Apache License/);
  assert.match(await readFile(path.join(content, 'model-gemma', 'models', 'NOTICE.gemma.txt'), 'utf8'), /Gemma 4 E2B/);

  const app = await readFile(path.join(generated, 'app_build.vdf'), 'utf8');
  assert.match(app, /"444"\s+"depot_model_deepseek.vdf"/);
  assert.match(app, /"555"\s+"depot_model_gemma.vdf"/);
  assert.doesNotMatch(app, /OPTIONAL_MODEL_DEPOT/);
  const deepseekVdf = await readFile(path.join(generated, 'depot_model_deepseek.vdf'), 'utf8');
  const gemmaVdf = await readFile(path.join(generated, 'depot_model_gemma.vdf'), 'utf8');
  assert.ok(deepseekVdf.includes('"DepotID" "444"'));
  assert.ok(gemmaVdf.includes('"DepotID" "555"'));
  assert.ok(deepseekVdf.includes(content.replaceAll('\\', '/') + '/model-deepseek'));
  assert.ok(gemmaVdf.includes(content.replaceAll('\\', '/') + '/model-gemma'));
});

test('steam packaging fails clearly when a model depot has no model file', async t => {
  const base = await mkdtemp(path.join(tmpdir(), 'neon-steam-model-missing-'));
  t.after(() => rm(base, { recursive: true, force: true }));
  const release = await fakeRelease(base, '480');
  await assert.rejects(
    run(process.execPath, ['steam/prepare.mjs'], {
      cwd: root,
      env: modelEnv({
        STEAM_RELEASE_DIR: release,
        STEAM_CONTENT_DIR: path.join(base, 'content'),
        STEAM_GENERATED_DIR: path.join(base, 'generated'),
        STEAM_DEPOT_MODEL_DEEPSEEK: '444',
        STEAM_MODEL_DIR: path.join(base, 'empty-models'),
      }),
    }),
    /deepseek model depot requested.*DeepSeek-R1-Distill-Qwen-7B-Q4_K_M\.gguf/,
  );
  await assert.rejects(
    run(process.execPath, ['steam/prepare.mjs'], {
      cwd: root,
      env: modelEnv({
        STEAM_RELEASE_DIR: release,
        STEAM_CONTENT_DIR: path.join(base, 'content'),
        STEAM_GENERATED_DIR: path.join(base, 'generated'),
        STEAM_DEPOT_MODEL_GEMMA: '555',
        STEAM_MODEL_DIR: path.join(base, 'empty-models'),
      }),
    }),
    /gemma model depot requested.*gemma-4-E2B_q4_0-it\.gguf/,
  );
});

test('steam packaging fails clearly when a platform build is missing', async t => {
  const base = await mkdtemp(path.join(tmpdir(), 'neon-steam-missing-'));
  t.after(() => rm(base, { recursive: true, force: true }));
  await mkdir(path.join(base, 'release'), { recursive: true });
  await assert.rejects(
    run(process.execPath, ['steam/prepare.mjs'], {
      cwd: root,
      env: modelEnv({ STEAM_RELEASE_DIR: path.join(base, 'release'), STEAM_CONTENT_DIR: path.join(base, 'content'), STEAM_GENERATED_DIR: path.join(base, 'generated') }),
    }),
    /expected Neon City\.exe/,
  );
});

const stageEnv = base => modelEnv({
  STEAM_RELEASE_DIR: path.join(base, 'release'),
  STEAM_CONTENT_DIR: path.join(base, 'content'),
  STEAM_GENERATED_DIR: path.join(base, 'generated'),
  STEAM_APP_ID: '123456',
});

test('steam packaging keeps the relative links inside the macOS app', { skip: process.platform === 'win32' }, async t => {
  const base = await mkdtemp(path.join(tmpdir(), 'neon-steam-links-'));
  t.after(() => rm(base, { recursive: true, force: true }));
  const release = await fakeRelease(base);
  const framework = ['mac-arm64', 'Neon City.app', 'Contents', 'Frameworks', 'F.framework'];
  await mkdir(path.join(release, ...framework, 'Versions', 'A'), { recursive: true });
  await writeFile(path.join(release, ...framework, 'Versions', 'A', 'F'), 'binary');
  await symlink('A', path.join(release, ...framework, 'Versions', 'Current'));
  await symlink('Versions/Current/F', path.join(release, ...framework, 'F'));
  await run(process.execPath, ['steam/prepare.mjs'], { cwd: root, env: stageEnv(base) });
  const staged = path.join(base, 'content', 'macos', ...framework.slice(1));
  assert.equal(await readlink(path.join(staged, 'Versions', 'Current')), 'A');
  assert.equal(await readlink(path.join(staged, 'F')), 'Versions/Current/F');
});

test('steam packaging refuses a package built for another AppID', async t => {
  const base = await mkdtemp(path.join(tmpdir(), 'neon-steam-appid-'));
  t.after(() => rm(base, { recursive: true, force: true }));
  const release = await fakeRelease(base);
  const file = path.join(release, 'linux-unpacked', 'resources', 'build-appid.txt');
  const stage = () => run(process.execPath, ['steam/prepare.mjs'], { cwd: root, env: stageEnv(base) });
  await writeFile(file, '480\n');
  await assert.rejects(stage(), /linux: .*was built for AppID 480, not 123456/);
  await rm(file);
  await assert.rejects(stage(), /linux: .*has no build-appid\.txt/);
  await assert.rejects(readFile(path.join(base, 'content', 'windows', 'Neon City.exe')), /ENOENT/, 'nothing is staged');
});

test('steam packaging takes the AppID from steam_appid.txt when STEAM_APP_ID is unset', async t => {
  const base = await mkdtemp(path.join(tmpdir(), 'neon-steam-idfile-'));
  t.after(() => rm(base, { recursive: true, force: true }));
  // A small copy of the repo, so the AppID file can differ from the checked-in one.
  const repo = path.join(base, 'repo');
  await cp(path.join(root, 'steam'), path.join(repo, 'steam'), {
    recursive: true, filter: source => !/[\\/](content|generated|output)$/.test(source),
  });
  await mkdir(path.join(repo, 'desktop'), { recursive: true });
  await copyFile(path.join(root, 'desktop', 'model-catalog.cjs'), path.join(repo, 'desktop', 'model-catalog.cjs'));
  await writeFile(path.join(repo, 'steam_appid.txt'), '123456\n');
  const release = await fakeRelease(base);
  const env = stageEnv(base);
  delete env.STEAM_APP_ID;
  const stage = () => run(process.execPath, [path.join(repo, 'steam', 'prepare.mjs')], { cwd: repo, env });

  const { stdout } = await stage();
  assert.match(stdout, /for AppID 123456/);

  await writeFile(path.join(release, 'linux-unpacked', 'resources', 'build-appid.txt'), '999\n');
  await assert.rejects(stage(), error => {
    assert.match(error.stderr, /linux: .*was built for AppID 999, not 123456 \(from steam_appid\.txt\)/);
    assert.doesNotMatch(error.stderr, /480/);
    return true;
  });
});

test('the Keratsini DLC is staged as its own depot under dlc/keratsini', async t => {
  const base = await mkdtemp(path.join(tmpdir(), 'neon-steam-dlc-'));
  t.after(() => rm(base, { recursive: true, force: true }));
  const release = await fakeRelease(base), source = path.join(base, 'keratsini');
  for (const dir of ['css', 'js', 'utils', 'assets', 'icons', 'vendor', 'tests']) { await mkdir(path.join(source, dir), { recursive: true }); await writeFile(path.join(source, dir, 'a.txt'), dir); }
  for (const file of ['index.html', 'LICENSE', 'CREDITS.md', 'THIRD_PARTY.md']) await writeFile(path.join(source, file), file);
  const env = modelEnv({ STEAM_RELEASE_DIR: release, STEAM_CONTENT_DIR: path.join(base, 'content'), STEAM_GENERATED_DIR: path.join(base, 'generated'), STEAM_APP_ID: '123456', STEAM_DLC_APP_ID_KERATSINI: '777', STEAM_KERATSINI_DIR: source });
  await run(process.execPath, ['steam/prepare.mjs'], { cwd: root, env });
  const staged = path.join(base, 'content', 'dlc-keratsini', 'dlc', 'keratsini');
  assert.equal(await readFile(path.join(staged, 'index.html'), 'utf8'), 'index.html');
  await assert.rejects(readFile(path.join(staged, 'tests', 'a.txt')), 'development files stay out');
  assert.match(await readFile(path.join(base, 'generated', 'app_build.vdf'), 'utf8'), /"777"\s+"depot_keratsini.vdf"/);
  const depot = await readFile(path.join(base, 'generated', 'depot_keratsini.vdf'), 'utf8');
  assert.match(depot, /"DepotID" "777"/);
  assert.ok(depot.includes(path.join(base, 'content', 'dlc-keratsini')) && !depot.includes('/absolute/path'));
  await assert.rejects(run(process.execPath, ['steam/prepare.mjs'], { cwd: root, env: { ...env, STEAM_KERATSINI_DIR: path.join(base, 'nowhere') } }), /index.html is missing/);
});
