// `npm run test:e2e [-- harness ...]`: serve the repo with the vercel.json headers on a
// free port, then run Playwright browser harnesses against it with BASE_URL set.
// With no arguments only the boot smoke test runs (software WebGL is slow). Examples:
//   npm run test:e2e
//   npm run test:e2e -- all
//   npm run test:e2e -- browser-keyboard-check world-loop
// Needs Playwright with a Chromium build (`npm i --no-save playwright && npx playwright install chromium`).
// Set CHROME_PATH to use a specific Chromium binary.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { startServer } from './serve.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const ALL = [
  'e2e-smoke', 'pwa-browser', 'easter-eggs-browser', 'browser-keyboard-check', 'browser-session', 'gamepad-browser', 'world-loop', 'interiors-browser', 'casino-browser', 'apartments-browser', 'phone-browser', 'furniture-browser', 'room-preview-browser', 'furniture-use-browser', 'pixel-arena-browser', 'progression-browser', 'photo-browser', 'commerce-browser',
  'draw-calls', 'city-look-browser', 'sidewalk-browser', 'browser-contracts', 'browser-story', 'browser-vehicles', 'motorcycle-browser', 'radio-browser', 'carry-browser', 'vitals-browser', 'touch-menu-browser', 'browser-mobile', 'main-verify', 'ai-media-browser', 'browser-wanted', 'browser-cheats', 'browser-police-pressure', 'crew-browser', 'jobs-browser', 'npc-talk-browser', 'pause-browser',
  'saves-browser', 'graphics-budget-browser', 'phone-shell-browser', 'touch-layout-browser', 'touch-play-browser', 'browser-police',
  'graphics-browser', 'big-map-browser', 'story-case-browser', 'city-map-browser', 'phone-social-browser', 'heist-actions-browser', 'street-browser', 'secrets-browser', 'story-intro-browser', 'police-tactics-browser', 'feel-browser', 'park-browser', 'vehicle-sound-browser', 'fronts-browser', 'browser-fleet', 'browser-pedestrian-impact', 'gear-browser', 'rooms-browser', 'places-tour-browser', 'drive-every-street-browser',
];
const args = process.argv.slice(2);
const names = args.length === 0 ? ['e2e-smoke'] : args.includes('all') ? ALL : args;

const { url, close } = await startServer({ port: 0, crew: true });
console.log(`serving ${root} at ${url}`);
const env = { ...process.env, BASE_URL: url, CHROME_BIN: process.env.CHROME_BIN || process.env.CHROME_PATH || '' };
if (!env.CHROME_BIN) delete env.CHROME_BIN;
const results = [];
for (const name of names) {
  const file = `tests/${name.replace(/\.cjs$/, '')}.cjs`;
  if (!existsSync(new URL('../' + file, import.meta.url))) { results.push([name, 'missing']); continue; }
  const started = Date.now();
  const code = await new Promise(resolve => {
    const child = spawn(process.execPath, [file], { cwd: root, env, stdio: 'inherit' });
    child.on('exit', c => resolve(c ?? 1));
  });
  results.push([name, code === 0 ? 'pass' : `fail (${code})`, ((Date.now() - started) / 1000).toFixed(1) + 's']);
}
await close();
console.log('\n' + results.map(r => r.join('  ')).join('\n'));
process.exit(results.every(r => r[1] === 'pass') ? 0 : 1);
