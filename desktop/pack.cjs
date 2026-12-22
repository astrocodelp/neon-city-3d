// Runs electron-builder with the game's version, so the desktop build reports the same number as
// the root package.json. Extra arguments (--dir, --linux, --x64) are passed through.
const { spawnSync } = require('node:child_process');
const { version } = require('../package.json');

const result = spawnSync(process.execPath, [
  require.resolve('electron-builder/cli.js'),
  '--config', 'electron-builder.json',
  `-c.extraMetadata.version=${version}`,
  ...process.argv.slice(2),
], { cwd: __dirname, stdio: 'inherit' });
if (result.error) throw result.error;
process.exit(result.status ?? 1);
