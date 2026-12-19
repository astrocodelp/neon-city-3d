// Sync the static game into the Capacitor Android project and build it with the Gradle wrapper.
// Default: debug APK. Pass --release to build a release AAB (signing is configured in Android/Gradle).
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const isWin = process.platform === 'win32';

function run(command, args, { cwd = root, env = process.env } = {}) {
  const result = spawnSync(command, args, {
    cwd,
    env,
    stdio: 'inherit',
    shell: isWin && /\.(?:cmd|bat)$/i.test(command),
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}

run(process.execPath, [path.join(root, 'tools', 'build-mobile.mjs')]);
const cap = path.join(root, 'node_modules', '.bin', isWin ? 'cap.cmd' : 'cap');
if (!existsSync(cap)) {
  console.error('Capacitor CLI is missing. Run npm install first.');
  process.exit(1);
}
run(cap, ['sync', 'android']);

const sdkCandidates = [
  process.env.ANDROID_HOME,
  process.env.ANDROID_SDK_ROOT,
  process.platform === 'darwin' ? path.join(process.env.HOME || '', 'Library', 'Android', 'sdk') : '',
  process.platform === 'linux' ? path.join(process.env.HOME || '', 'Android', 'Sdk') : '',
  isWin ? path.join(process.env.LOCALAPPDATA || '', 'Android', 'Sdk') : '',
].filter(Boolean);
const sdk = sdkCandidates.find(dir => existsSync(dir));
const env = { ...process.env };
if (sdk) {
  env.ANDROID_HOME = env.ANDROID_HOME || sdk;
  env.ANDROID_SDK_ROOT = env.ANDROID_SDK_ROOT || sdk;
}
// Capacitor 9 / AGP 9 needs Java 21. Prefer an explicit JAVA_HOME, then Android Studio's JBR,
// then the system JDK 21 if one is registered.
function javaMajor(home) {
  try {
    const release = readFileSync(path.join(home, 'release'), 'utf8');
    const match = release.match(/JAVA_VERSION="(\d+)/);
    return match ? Number(match[1]) : 0;
  } catch { return 0; }
}
const macJdk21 = process.platform === 'darwin'
  ? (spawnSync('/usr/libexec/java_home', ['-v', '21'], { encoding: 'utf8' }).stdout || '').trim()
  : '';
const javaCandidates = [
  process.env.JAVA_HOME,
  macJdk21,
  process.platform === 'darwin' ? '/Applications/Android Studio.app/Contents/jbr/Contents/Home' : '',
  process.platform === 'linux' ? '/opt/android-studio/jbr' : '',
  isWin ? path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Android Studio', 'jbr') : '',
].filter(Boolean);
const javaHome = javaCandidates.find(home => javaMajor(home) >= 21);
if (javaHome) {
  env.JAVA_HOME = javaHome;
  env.PATH = path.join(javaHome, 'bin') + path.delimiter + (env.PATH || '');
} else {
  console.warn('android: Java 21 was not found; set JAVA_HOME to a JDK 21 if Gradle fails.');
}
const gradlew = path.join(root, 'android', isWin ? 'gradlew.bat' : 'gradlew');
if (!existsSync(gradlew)) {
  console.error('Android project is missing. Run: npx cap add android');
  process.exit(1);
}
const task = process.argv.includes('--release') ? 'bundleRelease' : 'assembleDebug';
run(gradlew, [task], { cwd: path.join(root, 'android'), env });
console.log(`android: built ${task}`);
