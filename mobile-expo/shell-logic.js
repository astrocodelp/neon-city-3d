// Pure shell rules, kept free of React Native so `node --test` can load them.
// CommonJS: Metro and Node both read it without a build step.

const CRASH_WINDOW_MS = 60000;
const CRASH_LIMIT = 3; // the third web process death inside the window stops the remount loop
const MAX_PHOTO_CHARS = 24 * 1024 * 1024; // base64; far above a 4K PNG of the city
const MESSAGES = {
  load: 'Neon City could not load. Check your connection.',
  memory: 'Neon City ran out of memory. Close other apps and try again.',
};

const originOf = url => (/^https?:\/\/[^/?#]+/i.exec(String(url)) || [''])[0];

// The privacy policy shares the game's origin but must not replace the game.
function isGameUrl(url, gameUrl) {
  const origin = originOf(gameUrl);
  if (!origin || typeof url !== 'string') return false;
  if (url === origin) return true;
  return url.startsWith(origin + '/') && !/^\/privacy/.test(url.slice(origin.length));
}

// 'allow' loads in the WebView, 'external' goes to the system browser, 'block' goes nowhere.
function navigationVerdict({ url, isTopFrame }, gameUrl) {
  if (isTopFrame === false || url === 'about:blank' || isGameUrl(url, gameUrl)) return 'allow';
  return /^https:\/\//i.test(url) ? 'external' : 'block';
}

function noteCrash(times, now) {
  const recent = [...times.filter(t => now - t < CRASH_WINDOW_MS), now];
  return { times: recent, giveUp: recent.length >= CRASH_LIMIT };
}

// iOS reports 'inactive' too; an unknown state counts as visible so recovery is never stranded.
const isHidden = state => state === 'background' || state === 'inactive';

// Only 'exit' and photos are accepted; anything else is ignored.
function parseShellMessage(raw) {
  if (raw === 'exit') return { type: 'exit' };
  if (typeof raw !== 'string' || raw[0] !== '{') return null;
  // An oversized or cut off photo still gets a reply, so the page is not left waiting.
  const broken = () => /"type"\s*:\s*"photo"/.test(raw.slice(0, 256))
    ? { type: 'photo', name: photoName(), data: null } : null;
  if (raw.length > MAX_PHOTO_CHARS + 1024) return broken();
  let message;
  try { message = JSON.parse(raw); } catch { return broken(); }
  if (message?.type !== 'photo') return null;
  const { data } = message;
  const valid = typeof data === 'string' && data.length > 0 && data.length <= MAX_PHOTO_CHARS
    && data.length % 4 === 0 && /^[A-Za-z0-9+/]+={0,2}$/.test(data);
  // A bad photo still gets a reply, so the page is not left waiting.
  return { type: 'photo', name: photoName(message.name), data: valid ? data : null };
}

// A plain file name inside the cache folder, whatever the page sent.
function photoName(name) {
  const base = String(name ?? '').replace(/\.png$/i, '').replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 64);
  return `${base || 'neon-city'}.png`;
}

const photoReplyScript = ok =>
  `window.dispatchEvent(new CustomEvent('neon-shell-photo', { detail: { ok: ${ok === true} } })); true;`;

const SHELL_SCRIPT = 'window.NEON_SHELL = { version: 1, photo: true }; true;';

// Panels that Back closes before it may leave the app. Help can sit on top of the title screen.
const PANEL_IDS = ['saves', 'keyboard-help', 'heist-journal', 'casino', 'shop', 'phone', 'photo', 'dialogue', 'galaxy-ending'];

// The voiced intro in js/ai-media.js is a full screen dialog with a class and no id.
const PANEL_SELECTORS = [...PANEL_IDS.map(id => `#${id}:not([hidden])`), '.ai-cine-full'];

// Escape closes a panel or pauses; from the title, pause or loading screen Back leaves the app.
const BACK_SCRIPT = `(() => {
  const open = document.querySelector('${PANEL_SELECTORS.join(', ')}');
  const start = document.querySelector('#start'), loading = document.querySelector('#loading');
  if (!open && (!start || !start.hidden || (loading && !loading.hidden))) return window.ReactNativeWebView.postMessage('exit');
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }));
})(); true;`;

module.exports = {
  CRASH_WINDOW_MS, CRASH_LIMIT, MAX_PHOTO_CHARS, MESSAGES, PANEL_IDS, PANEL_SELECTORS, SHELL_SCRIPT, BACK_SCRIPT,
  originOf, isGameUrl, isHidden, navigationVerdict, noteCrash, parseShellMessage, photoName, photoReplyScript,
};
