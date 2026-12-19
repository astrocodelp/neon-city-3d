// Build a standalone desktop package with the optional AI model bundled.
// Steam releases should use the separate model depot instead; this is for local testing.
import { spawnSync } from 'node:child_process';

const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const result = spawnSync(npm, ['--prefix', 'desktop', 'run', 'dist', '--', '--dir', ...process.argv.slice(2)], {
  stdio: 'inherit',
  env: { ...process.env, NEON_BUNDLE_LOCAL_AI: '1' },
  shell: process.platform === 'win32',
});
if (result.error) throw result.error;
process.exit(result.status ?? 1);