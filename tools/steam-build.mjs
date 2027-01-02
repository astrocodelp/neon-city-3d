// Cross-platform Steam depot build. Local AI is deliberately excluded here: node-llama-cpp
// downloads native binaries for the build machine only, so AI-enabled packages must be built
// separately on each target OS (see docs/STEAM_LOCAL_AI.md).
import { spawnSync } from 'node:child_process';

if (process.env.STEAM_DEPOT_MODEL || process.env.STEAM_DEPOT_MODEL_DEEPSEEK || process.env.STEAM_DEPOT_MODEL_GEMMA) {
  console.log('note: cross-platform build skips the AI model depots; stage them with npm run steam:prepare and STEAM_DEPOT_MODEL_DEEPSEEK / STEAM_DEPOT_MODEL_GEMMA after per-OS builds.');
}
console.log('note: a local packaging check. Build release depots on one runner per operating system (docs/STEAM.md).');
const env = {
  ...process.env,
  NEON_STEAM_CROSS_BUILD: '1',
  NEON_BUNDLE_LOCAL_AI: '0',
  STEAM_DEPOT_MODEL: '',
  STEAM_DEPOT_MODEL_DEEPSEEK: '',
  STEAM_DEPOT_MODEL_GEMMA: '',
  STEAM_DLC_APP_ID: '',
  STEAM_DLC_APP_ID_DEEPSEEK: '',
  STEAM_DLC_APP_ID_GEMMA: '',
  // STEAM_DLC_APP_ID_KERATSINI passes through: that DLC is the same on every system.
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