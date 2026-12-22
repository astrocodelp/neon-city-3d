// PWA service worker registration. Skipped in Electron (file://) and in the Capacitor Android
// shell, where the app is already installed and assets are served locally by the native WebView.
export function isNativeShell(root = globalThis) {
  const cap = root?.Capacitor;
  if (!cap) return false;
  try {
    if (typeof cap.isNativePlatform === 'function' && cap.isNativePlatform()) return true;
  } catch { /* ignore bridge errors */ }
  try {
    const platform = typeof cap.getPlatform === 'function' ? cap.getPlatform() : '';
    if (platform && platform !== 'web') return true;
  } catch { /* ignore bridge errors */ }
  return false;
}

export function canRegisterServiceWorker({
  location = globalThis.location,
  navigator = globalThis.navigator,
  root = globalThis,
} = {}) {
  if (!navigator || !('serviceWorker' in navigator)) return false;
  if (!location || !/^https?:$/.test(location.protocol)) return false;
  if (isNativeShell(root)) return false;
  return true;
}

// The files this page already fetched. A first visit loads them before the worker controls the
// page, so without being told it would not have them for an offline visit.
function cacheWarmer(root) {
  const sent = new Set();
  let registration = null, watching = false;
  const post = entries => {
    const urls = entries.map(entry => entry.name)
      .filter(name => name.startsWith(`${root.location.origin}/`) && !sent.has(name));
    urls.forEach(name => sent.add(name));
    if (urls.length) registration.active?.postMessage({ type: 'cache', urls });
  };
  return ready => {
    registration = ready;
    sent.clear(); // a new worker brings a new, empty cache
    try {
      post(root.performance.getEntriesByType('resource'));
      if (watching) return;
      watching = true;
      new root.PerformanceObserver(list => post(list.getEntries())).observe({ type: 'resource' });
    } catch { /* the next visit caches what this one missed */ }
  };
}

export function registerPWA({ root = globalThis, canReload = () => true } = {}) {
  if (!canRegisterServiceWorker({ location: root.location, navigator: root.navigator, root })) {
    return Promise.resolve(null);
  }
  const sw = root.navigator.serviceWorker;
  const hadController = Boolean(sw.controller);
  let reloaded = false;
  const warmer = cacheWarmer(root);
  const warm = () => sw.ready?.then(warmer).catch(() => {});
  sw.addEventListener?.('controllerchange', () => {
    // An update must never reload a city someone is playing; the new files wait for the next launch.
    if (hadController && !reloaded && canReload()) {
      reloaded = true;
      root.location?.reload?.();
    } else warm(); // a new cache starts empty
  });
  warm();
  const start = () => sw
    .register('./sw.js', { scope: './' })
    .then(registration => {
      registration.update?.().catch(() => {});
      return registration;
    })
    .catch(error => {
      console.warn('PWA service worker registration failed', error);
      return null;
    });
  if (root.document?.readyState === 'complete') return start();
  return new Promise(resolve => {
    root.addEventListener?.('load', () => { start().then(resolve); }, { once: true });
  });
}
