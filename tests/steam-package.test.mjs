import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const run = promisify(execFile);
const root = fileURLToPath(new URL('..', import.meta.url));

async function fakeRelease(base) {
  const release = path.join(base, 'release');
  await mkdir(path.join(release, 'win-unpacked'), { recursive: true });
  await mkdir(path.join(release, 'mac-arm64', 'Neon City.app', 'Contents', 'MacOS'), { recursive: true });
  await mkdir(path.join(release, 'linux-unpacked'), { recursive: true });
  await writeFile(path.join(release, 'win-unpacked', 'Neon City.exe'), 'windows');
  await writeFile(path.join(release, 'mac-arm64', 'Neon City.app', 'Contents', 'MacOS', 'Neon City'), 'macos');
  await writeFile(path.join(release, 'linux-unpacked', 'neon-city-desktop'), 'linux');
  return release;
}

async function fakeModel(base) {
  const dir = path.join(base, 'models');
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, 'gemma-4-E2B_q4_0-it.gguf'), 'model');
  return dir;
}

test('steam packaging stages all three depots and renders VDFs without placeholders', async t => {
  const base = await mkdtemp(path.join(tmpdir(), 'neon-steam-'));
  t.after(() => rm(base, { recursive: true, force: true }));
  const release = await fakeRelease(base);
  const content = path.join(base, 'content');
  const generated = path.join(base, 'generated');
  const { stdout } = await run(process.execPath, ['steam/prepare.mjs'], {
    cwd: root,
    env: {
      ...process.env,
      STEAM_RELEASE_DIR: release,
      STEAM_CONTENT_DIR: content,
      STEAM_GENERATED_DIR: generated,
      STEAM_APP_ID: '123456',
      STEAM_DEPOT_WINDOWS: '111',
      STEAM_DEPOT_MACOS: '222',
      STEAM_DEPOT_LINUX: '333',
      STEAM_DEPOT_MODEL: '',
    },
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

test('steam packaging stages the optional AI model as its own depot', async t => {
  const base = await mkdtemp(path.join(tmpdir(), 'neon-steam-model-'));
  t.after(() => rm(base, { recursive: true, force: true }));
  const release = await fakeRelease(base);
  const modelDir = await fakeModel(base);
  const content = path.join(base, 'content');
  const generated = path.join(base, 'generated');
  const { stdout } = await run(process.execPath, ['steam/prepare.mjs'], {
    cwd: root,
    env: {
      ...process.env,
      STEAM_RELEASE_DIR: release,
      STEAM_CONTENT_DIR: content,
      STEAM_GENERATED_DIR: generated,
      STEAM_APP_ID: '123456',
      STEAM_DEPOT_WINDOWS: '111',
      STEAM_DEPOT_MACOS: '222',
      STEAM_DEPOT_LINUX: '333',
      STEAM_DEPOT_MODEL: '444',
      STEAM_MODEL_DIR: modelDir,
    },
  });
  assert.match(stdout, /\+ model/);
  assert.equal(await readFile(path.join(content, 'model', 'models', 'gemma-4-E2B_q4_0-it.gguf'), 'utf8'), 'model');
  assert.match(await readFile(path.join(content, 'model', 'models', 'LICENSE.gemma.txt'), 'utf8'), /Apache License/);
  assert.match(await readFile(path.join(content, 'model', 'models', 'NOTICE.gemma.txt'), 'utf8'), /gemma-4-E2B-it-qat-q4_0-gguf/);
  await assert.rejects(readFile(path.join(content, 'windows', 'models', 'gemma-4-E2B_q4_0-it.gguf')), /ENOENT/);

  const app = await readFile(path.join(generated, 'app_build.vdf'), 'utf8');
  assert.match(app, /"444"\s+"depot_model.vdf"/);
  assert.doesNotMatch(app, /OPTIONAL_MODEL_DEPOT/);
  const vdf = await readFile(path.join(generated, 'depot_model.vdf'), 'utf8');
  assert.match(vdf, /^"DepotBuild"/m);
  assert.doesNotMatch(vdf, /YOUR_|\/absolute\/path/);
  assert.ok(vdf.includes('"DepotID" "444"'));
  assert.ok(vdf.includes(content.replaceAll('\\', '/') + '/model'));
});

test('steam packaging fails clearly when the model depot has no model file', async t => {
  const base = await mkdtemp(path.join(tmpdir(), 'neon-steam-model-missing-'));
  t.after(() => rm(base, { recursive: true, force: true }));
  const release = await fakeRelease(base);
  await assert.rejects(
    run(process.execPath, ['steam/prepare.mjs'], {
      cwd: root,
      env: {
        ...process.env,
        STEAM_RELEASE_DIR: release,
        STEAM_CONTENT_DIR: path.join(base, 'content'),
        STEAM_GENERATED_DIR: path.join(base, 'generated'),
        STEAM_DEPOT_MODEL: '444',
        STEAM_MODEL_DIR: path.join(base, 'empty-models'),
      },
    }),
    /model depot requested.*gemma-4-E2B_q4_0-it\.gguf/,
  );
});

test('steam packaging fails clearly when a platform build is missing', async t => {
  const base = await mkdtemp(path.join(tmpdir(), 'neon-steam-missing-'));
  t.after(() => rm(base, { recursive: true, force: true }));
  await mkdir(path.join(base, 'release'), { recursive: true });
  await assert.rejects(
    run(process.execPath, ['steam/prepare.mjs'], {
      cwd: root,
      env: { ...process.env, STEAM_RELEASE_DIR: path.join(base, 'release'), STEAM_CONTENT_DIR: path.join(base, 'content'), STEAM_GENERATED_DIR: path.join(base, 'generated') },
    }),
    /expected Neon City\.exe/,
  );
});