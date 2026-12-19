// Cross-platform Steam depot build. Local AI is deliberately excluded here: node-llama-cpp
// downloads native binaries for the build machine only, so AI-enabled packages must be built
// separately on each target OS (see docs/STEAM_LOCAL_AI.md).
import { spawnSync } from 'node:child_process';

if (process.env.STEAM_DEPOT_MODEL) {
  console.log('note: cross-platform build skips the AI model depot; stage it with npm run steam:prepare and STEAM_DEPOT_MODEL after per-OS builds.');
}
const env = {
  ...process.env,
  NEON_STEAM_CROSS_BUILD: '1',
  NEON_BUNDLE_LOCAL_AI: '0',
  STEAM_DEPOT_MODEL: '',
  STEAM_DLC_APP_ID: '',
};
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const run = args => {
  const result = spawnSync(npm, args, { stdio: 'inherit', env, shell: process.platform === 'win32' });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
};

for (const target of [['--mac', '--arm64'], ['--win', '--x64'], ['--linux', '--x64']]) {
  run(['--prefix', 'desktop', 'run', 'dist', '--', '--dir', ...target]);
}
run(['run', 'steam:prepare']);