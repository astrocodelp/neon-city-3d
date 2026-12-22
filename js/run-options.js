// What the address asks of this run, read once, and the random streams behind ?seed=.
import { rng } from './traffic-sim.js';

export function parseRunOptions(search = '') {
  const q = new URLSearchParams(search);
  const number = key => (q.get(key) && Number.isFinite(Number(q.get(key))) ? Number(q.get(key)) : null);
  const debug = q.has('debug');
  return {
    seed: number('seed'),
    city: q.get('city') || null,
    phase: debug ? number('phase') : null, // a test switch only
    debug, nogl: q.has('nogl'), bench: q.has('bench'),
    quality: q.get('quality') || null,
  };
}

export const runOptions = parseRunOptions(globalThis.location?.search);

// Each system asks once with its own name, so one system's draws never shift another's.
export function randomFor(name, seed = runOptions.seed) {
  if (seed === null) return () => Math.random(); // looked up per call: tests replace Math.random
  let h = 2166136261;
  for (const c of seed + ':' + name) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return rng(h);
}
