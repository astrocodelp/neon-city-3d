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

export function registerPWA({ root = globalThis } = {}) {
  if (!canRegisterServiceWorker({ location: root.location, navigator: root.navigator, root })) {
    return Promise.resolve(null);
  }
  const sw = root.navigator.serviceWorker;
  const hadController = Boolean(sw.controller);
  let reloaded = false;
  if (hadController) {
    sw.addEventListener?.('controllerchange', () => {
      if (reloaded) return;
      reloaded = true;
      root.location?.reload?.();
    });
  }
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
