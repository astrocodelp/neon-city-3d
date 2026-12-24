// The car radio's dial: four stations, one of them audible. Each keeps its own programme (js/radio.js),
// so a station you come back to is where it would have been. The choice is remembered on this device,
// not in the save. The tuner in the phone (js/secrets-phone.js) is something else.
import { STATION, RADIO } from './ai-content.js';
import { createRadio, createRadioSchedule } from './radio.js';

// Generated songs; prompts and ids in assets/radio/provenance.json. The manifest in assets/ai stays as its tool wrote it.
export const LOCAL_TRACKS = Object.freeze({
  'music.drift-1': { type: 'music', file: 'assets/radio/drift-1.mp3', title: 'Slow Exit', dur: 80 },
  'music.drift-2': { type: 'music', file: 'assets/radio/drift-2.mp3', title: 'Rain on Platform Nine', dur: 80 },
  'music.apex-1': { type: 'music', file: 'assets/radio/apex-1.mp3', title: 'Redline Hour', dur: 80 },
  'music.apex-2': { type: 'music', file: 'assets/radio/apex-2.mp3', title: 'Overpass', dur: 80 },
});
export const DIAL_KEY = 'neon-city-radio-v1';

const browserStorage = () => { try { return globalThis.localStorage ?? null; } catch { return null; } };

/**
 * Null when nothing generated can play (no assets/ai): then there is no radio, as before.
 * onTune({ station, on }) after every change by the player, onNowPlaying(title, station),
 * onSubtitle(segment | null, station), onFailure(station) when a station gives up.
 */
export function createRadioDial({ audio, storage = browserStorage(), onTune = () => {}, onNowPlaying = () => {}, onSubtitle = () => {}, onFailure = () => {} }) {
  const own = Object.keys(audio.manifest?.assets || {}).filter(id => id.startsWith('music.radio-') && audio.has(id));
  const segments = RADIO.map(r => ({ ...r, id: 'radio.' + r.id })).filter(s => audio.has(s.id));
  if (!own.length && !segments.length) return null;
  const stations = [
    { id: 'neon', name: STATION.name, genre: 'Synthwave', tracks: own, segments },
    { id: 'drift', name: 'DRIFT 93.3', genre: 'Slow beats', tracks: ['music.drift-1', 'music.drift-2'].filter(audio.has), segments: [] },
    { id: 'apex', name: 'APEX 101.5', genre: 'Electro', tracks: ['music.apex-1', 'music.apex-2'].filter(audio.has), segments: [] },
    // Talk only: the news of the city, without the DJ of the other station.
    { id: 'wire', name: 'WIRE 106.1', genre: 'News', tracks: [], segments: segments.filter(s => s.kind !== 'dj'), rotation: ['news', 'traffic', 'ad', 'traffic'] },
  ].filter(s => s.tracks.length || s.segments.some(x => !x.after));
  let saved = null;
  try { saved = JSON.parse(storage?.getItem(DIAL_KEY) || 'null'); } catch { /* blocked or broken: start on the first */ }
  let station = stations.find(s => s.id === saved?.id) || stations[0];
  let powered = saved?.off !== true;
  const players = new Map(stations.map(s => [s, createRadio({
    audio,
    schedule: createRadioSchedule({ tracks: s.tracks, segments: s.segments, rotation: s.rotation }),
    now: () => audio.context?.currentTime ?? performance.now() / 1000, // stands still while the page is hidden, like the music
    onNowPlaying: title => onNowPlaying(title, s),
    onSubtitle: segment => onSubtitle(segment, s),
    onFailure: () => onFailure(s),
  })]));
  const player = () => players.get(station);
  function remember() {
    try { storage?.setItem(DIAL_KEY, JSON.stringify({ id: station.id, off: !powered })); } catch { /* this visit only */ }
  }
  function set(next, on) {
    player().stop();
    station = next; powered = on;
    remember();
    onTune({ station, on });
    if (on) player().start();
    return on;
  }
  return {
    get on() { return player().on; },
    get powered() { return powered; },
    get station() { return station; },
    get stations() { return stations.map(({ id, name, genre }) => ({ id, name, genre })); },
    /** Into the car: plays only if the player left it switched on. */
    start() { if (powered) player().start(); },
    /** Out of the car. */
    stop() { player().stop(); },
    toggle() { return set(station, !player().on); },
    /** The next (or previous) station; switches the radio on. */
    tune(step = 1) {
      const n = stations.length;
      return set(stations[(stations.indexOf(station) + (step < 0 ? -1 : 1) + n) % n], true);
    },
    /** One button for everything (touch): on, through the stations, and off after the last. */
    cycle() {
      if (!player().on) return set(station, true);
      const next = stations[stations.indexOf(station) + 1];
      return set(next || stations[0], !!next);
    },
    notify(tag) {
      let known = false;
      for (const p of players.values()) known = p.notify(tag) || known;
      return known;
    },
  };
}
