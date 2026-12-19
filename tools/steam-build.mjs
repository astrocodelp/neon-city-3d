// Cross-platform Steam depot build. Local AI is deliberately excluded here: node-llama-cpp
// downloads native binaries for the build machine only, so AI-enabled packages must be built
// separately on each target OS (see docs/STEAM_LOCAL_AI.md).
import { spawnSync } from 'node:child_process';

const env = { ...process.env, NEON_STEAM_CROSS_BUILD: '1' };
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