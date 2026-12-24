// Versioned asset URLs break stale browser/CDN caches after a deployment changes files.
// Bump this when model or other immutable asset files are replaced, and bump CACHE_VERSION in sw.js
// too: the service worker never refetches a cached binary asset.
export const ASSET_VERSION = '10';

export function versioned(url) {
  if (!url) return url;
  return url + (url.includes('?') ? '&' : '?') + 'v=' + ASSET_VERSION;
}
