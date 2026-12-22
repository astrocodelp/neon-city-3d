// Native-resolution HTML/HUD; bounded WebGL GPU fill-rate.
export function pixelRatioForWidth(width, devicePixelRatio = 1) {
  return Math.min(devicePixelRatio || 1, width < 600 ? 1.25 : 1.5);
}

// The same, but High is really as sharp as the screen (up to 2) where there is room for it.
export function baseRatio(width, devicePixelRatio, presetId) {
  const sharp = (presetId === 'high' || presetId === 'ultra') && width >= 600;
  return sharp ? Math.min(devicePixelRatio || 1, 2) : pixelRatioForWidth(width, devicePixelRatio);
}

// GLTFLoader can reuse materials, textures and geometries across tiles. Every
// in-flight request and every visible tile has its own ownership record. Keying
// requests by world tile keys also lets cancellation include a late callback.
export function createWorldRegistry() {
  const registry = { pending: new Map(), references: new Map() };
  // Loaded owners are kept separately from in-flight requests so a key can be
  // cancelled both before and after its model arrives.
  Object.defineProperty(registry, 'entries', { value: new Map(), enumerable: false });
  return registry;
}

function resourcesOf(root) {
  const materials = new Set(), textures = new Set(), resources = new Set();
  root.traverse(object => {
    if (!object.isMesh) return;
    if (object.geometry) resources.add(object.geometry);
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      if (!material || materials.has(material)) continue;
      materials.add(material);
      resources.add(material);
      for (const value of Object.values(material)) if (value?.isTexture) textures.add(value);
    }
  });
  for (const texture of textures) resources.add(texture);
  return resources;
}

function retain(registry, resources) {
  for (const resource of resources) registry.references.set(resource, (registry.references.get(resource) || 0) + 1);
}

function release(registry, resources) {
  for (const resource of resources) {
    const count = registry.references.get(resource);
    if (count == null) continue; // Traversal may fail for an invalid resource tree.
    if (count > 1) registry.references.set(resource, count - 1);
    else {
      registry.references.delete(resource);
      if (typeof resource.dispose === 'function') resource.dispose();
    }
  }
}

function beginEntry(registry, key) {
  const entry = {
    key,
    resources: null,
    visible: false,
    cancelled: false,
    disposed: false,
    done: false,
    loadRetained: false,
    visibleRetained: false,
  };
  registry.pending.set(key, entry);
  return entry;
}

function locateEntry(registry, key) {
  return registry.pending.get(key) || registry.entries.get(key) || null;
}

function forgetEntry(registry, entry) {
  if (registry.pending.get(entry.key) === entry) registry.pending.delete(entry.key);
  if (registry.entries.get(entry.key) === entry) registry.entries.delete(entry.key);
}

function releaseEntry(registry, entry) {
  if (!entry || entry.disposed) return;
  if (entry.resources) {
    // A visible tile holds a load reference and a visibility reference.
    if (entry.loadRetained) release(registry, entry.resources);
    if (entry.visibleRetained) release(registry, entry.resources);
  }
  entry.loadRetained = false;
  entry.visibleRetained = false;
  entry.visible = false;
  entry.disposed = true;
  forgetEntry(registry, entry);
}

// Begin/end-pending world request APIs. Cancel marks the request but leaves a
// late-callback token until it delivers or fails, preventing dangling ownership.
export function beginWorldRequest(registry, key) {
  const previous = locateEntry(registry, key);
  if (previous && !previous.disposed) releaseEntry(registry, previous);
  return beginEntry(registry, key);
}
export const beginWorldTile = beginWorldRequest;

export function cancelWorldRequest(registry, key) {
  const entry = locateEntry(registry, key);
  if (!entry) return false;
  if (entry.disposed) return true;
  entry.cancelled = true;
  if (entry.done) {
    releaseEntry(registry, entry);
  } else if (!entry.resources) {
    // Keep the in-flight token: registerWorldTile() will recognise the late
    // callback as cancelled and release exactly what it receives.
    registry.pending.set(key, entry);
  } else {
    releaseEntry(registry, entry);
  }
  return true;
}
export const cancelWorldTile = cancelWorldRequest;
export const releasePendingWorldTile = cancelWorldRequest;

// No allocation happens for a failed download. For an already loaded tile,
// release its visible reference too; the pending entry is still removed.
export function releaseWorldTile(registry, owner) {
  if (!owner) return false;
  if (typeof owner.release === 'function') {
    owner.release();
    return true;
  }
  const entry = owner.entry || owner;
  if (!entry || entry.disposed) return false;
  releaseEntry(registry, entry);
  return true;
}

// When finish() is called after cancellation, resources are still retained and
// immediately released exactly once. An in-place unknown-key cancellation is
// detected only by a unique token and never by another tile's ownership.
export function registerWorldTile(registry, key, root) {
  // Reuse an in-flight token; a key that already has a loaded tile starts a
  // fresh generation and releases the previous generation first.
  let entry = registry.pending.get(key);
  if (!entry) {
    const previous = registry.entries.get(key);
    if (previous && !previous.disposed) releaseEntry(registry, previous);
    entry = beginEntry(registry, key);
  }
  const resources = resourcesOf(root);
  entry.resources = resources;
  entry.done = true;

  retain(registry, resources);
  entry.loadRetained = true;

  if (entry.cancelled || entry.disposed) {
    // The request was cancelled while its model was in flight. Own the delivered
    // resources just long enough to dispose them once, then consume the token.
    entry.cancelled = true;
    releaseEntry(registry, entry);
  } else {
    retain(registry, resources); // Pending plus visible tile ownership.
    entry.visibleRetained = true;
    entry.visible = true;
    registry.pending.delete(key);
    registry.entries.set(key, entry);
  }

  const owner = {
    entry,
    // Release only the callback/load reference while the tile stays visible.
    releaseOwned() {
      if (!entry.loadRetained) return;
      entry.loadRetained = false;
      release(registry, resources);
    },
    release() {
      if (entry.disposed) return;
      releaseEntry(registry, entry);
    },
    cancel() {
      entry.cancelled = true;
      if (entry.done) releaseEntry(registry, entry);
      else if (registry.pending.get(key) === entry) registry.pending.set(key, entry);
    },
    isCancelled() { return entry.cancelled || entry.disposed; },
  };
  entry.owner = owner;
  return owner;
}

export function disposeWorldTile(registry, owner) {
  releaseWorldTile(registry, owner);
}

// Signal lamps only need a Three.js state change when phase actually changes.
export function updateSignalLamps(lamps, lights, time) {
  for (const lamp of lamps) {
    const state = lights.state(lamp.n, lamp.d, time);
    if (state === lamp.lit) continue;
    lamp.setState(state);
    lamp.lit = state;
  }
}
