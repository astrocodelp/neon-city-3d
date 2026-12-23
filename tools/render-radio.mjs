// Original instrumentals for the DRIFT and APEX stations (js/radio-dial.js), computed from the note
// lists below: `node tools/render-radio.mjs [song id ...]`. Needs ffmpeg for loudness and MP3 only.
// No samples, no recordings, no network, no service. The same input always gives the same music.
import { mkdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const out = fileURLToPath(new URL('../assets/radio/', import.meta.url));

const hz = 32000, tau = 2 * Math.PI;
const { sin, exp, min, max, round } = Math;
const songs = [
  // Bass note, chord voicing and hook pitches in MIDI. Each progression runs eight bars.
  { id: 'drift-1', bpm: 84, chords: [
    [38, 53, 57, 60, 64], [36, 52, 55, 59, 62], [34, 50, 53, 57, 60], [33, 48, 52, 55, 59],
    [38, 53, 57, 60, 64], [41, 52, 57, 60, 67], [34, 50, 53, 57, 60], [33, 49, 52, 55, 58],
  ], hook: [76, 74, 72, 69, 67, 72, 71, 67, 65, 69, 72, 74, 76, 72, 69, 67] },
  { id: 'drift-2', bpm: 92, chords: [
    [32, 51, 55, 58, 60], [39, 50, 55, 58, 65], [36, 51, 55, 58, 62], [34, 53, 56, 60, 62],
    [29, 48, 51, 55, 56], [31, 50, 53, 58, 62], [32, 51, 55, 58, 60], [34, 50, 53, 56, 60],
  ], hook: [67, 70, 72, 75, 74, 70, 67, 65, 63, 67, 70, 74, 72, 70, 68, 65] },
  { id: 'apex-1', bpm: 126, chords: [
    [33, 52, 57, 60, 64], [33, 52, 57, 60, 67], [29, 53, 57, 60, 65], [31, 50, 55, 59, 62],
    [33, 52, 57, 60, 64], [36, 55, 60, 64, 67], [29, 53, 57, 60, 65], [40, 52, 56, 59, 64],
  ], hook: [81, 76, 72, 76, 79, 76, 72, 71, 69, 72, 77, 81, 79, 74, 71, 67] },
  { id: 'apex-2', bpm: 136, chords: [
    [30, 49, 54, 57, 61], [33, 52, 57, 61, 64], [38, 54, 57, 62, 66], [40, 52, 56, 59, 64],
    [30, 49, 54, 57, 61], [28, 52, 56, 59, 64], [26, 50, 54, 57, 61], [25, 49, 53, 56, 61],
  ], hook: [73, 69, 66, 73, 76, 73, 69, 64, 66, 69, 74, 78, 76, 71, 68, 64] },
];

function render({ id, bpm, chords, hook }) {
  const club = id.startsWith('apex'), alt = id.endsWith('2');
  const beat = 60 / bpm, bars = club ? 40 : 28, length = round(beat * bars * 4 * hz);
  const left = new Float32Array(length), right = new Float32Array(length);
  let seed = bpm;
  const noise = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2147483648) - 1;
  function sound(start, seconds, level, pan, waveform) {
    const begin = round(start * beat * hz), count = min(length - begin, round(seconds * hz));
    const l = level * Math.sqrt(1 - pan), r = level * Math.sqrt(1 + pan);
    for (let i = 0; i < count; i++) {
      const s = waveform(i / hz) * min(1, i / 45, (count - i) / 400);
      left[begin + i] += s * l;
      right[begin + i] += s * r;
    }
  }
  function note(at, midi, beats, level, pan, timbre) {
    const w = tau * 440 * 2 ** ((midi - 69) / 12), dur = beat * beats;
    const voices = {
      bass: t => Math.tanh(1.4 * sin(w * t) + 0.4 * sin(2 * w * t)) * exp(-1.3 * t / dur),
      keys: t => sin(w * t + 0.75 * sin(2.01 * w * t) * exp(-9 * t)) * exp(-3.5 * t / dur),
      pad: t => (sin(w * t) + sin(w * t * 1.004)) * min(1, t * 4, (dur - t) * 3) * 0.5,
      pluck: t => sin(w * t + 1.65 * sin(w * t) * exp(-14 * t)) * exp(-5 * t / dur),
      lead: t => (sin(w * t + sin(31 * t) * 0.13) + 0.4 * sin(w * 1.003 * t) + 0.22 * sin(w * 2 * t)) * min(1, 45 * t) * exp(-2.4 * t / dur),
    };
    sound(at, dur, level, pan, voices[timbre]);
  }
  function kick(at, gain) {
    sound(at, 0.45, gain, 0, t => sin(tau * (51 * t + 3.4 * (1 - exp(-42 * t)))) * exp(-10 * t) + noise() * 0.2 * exp(-380 * t));
  }
  function snare(at, gain) {
    let low = 0;
    sound(at, 0.3, gain, 0, t => {
      low += 0.6 * (noise() - low);
      return low * exp(-16 * t) + sin(1170 * t) * 0.58 * exp(-27 * t);
    });
  }
  function hat(at, gain, open) {
    let prev = 0;
    sound(at, open ? 0.26 : 0.09, gain, noise() * 0.45, t => {
      const n = noise(), hi = n - prev; prev = n;
      return hi * exp(-(open ? 23 : 73) * t);
    });
  }
  for (let bar = 0; bar < bars; bar++) {
    const at = bar * 4, [root, ...chord] = chords[bar % 8];
    const bridge = bar >= 16 && bar < 20, last = bar >= bars - 2;
    const full = bar >= 4 && !bridge && !last;
    const swing = club ? 0 : 0.055;
    chord.forEach((pitch, i) => {
      const pan = i * 0.34 - 0.5;
      note(at, pitch, 4.25, club ? 0.036 : 0.05, pan, 'pad');
      if (!club) {
        note(at + i * 0.013, pitch, 3.3, 0.077, -pan, 'keys');
        note(at + (bar % 2 ? 2.75 : 2.5) + swing + i * 0.01, pitch, 1.5, 0.048, pan, 'keys');
      }
    });
    if (!bridge && !last) {
      const hits = club ? [0, 1, 2, 3] : (bar % 2 ? [0, 0.75, 2.5] : [0, 1.75, 2]);
      for (const hit of hits) kick(at + hit, 0.54);
      for (const hit of [1, 3]) snare(at + hit + swing * 0.28, 0.35);
      for (let i = 0; i < 8; i++) hat(at + i / 2 + (i % 2 ? swing : 0), i % 2 ? 0.083 : 0.035, club && i % 2);
      if (bar % 4 === 3) for (const hit of [3.5, 3.75]) snare(at + hit, 0.21);
    }
    if (club) {
      for (let i = 0; i < 4; i++) {
        note(at + i + 0.45, root, 0.53, 0.27, 0, 'bass');
        if (full && alt) note(at + i + 0.2, root + 12, 0.21, 0.15, 0, 'bass');
      }
      const arp = alt ? [0, 3, 1, 2, 3, 0, 2, 1] : [0, 1, 3, 2, 0, 1, 2, 1];
      for (let i = 0; i < 16; i += full ? 1 : 2) {
        note(at + i / 4, chord[arp[i % 8]] + 12, 0.85, i % 2 ? 0.09 : 0.14, i % 2 ? 0.44 : -0.44, 'pluck');
      }
    } else {
      note(at, root, 1.68, 0.26, 0, 'bass');
      note(at + 1.75, root + 12, 0.48, 0.15, 0, 'bass');
      note(at + 2.5 + swing, root + (bar % 2 ? 7 : 0), 1.4, 0.23, 0, 'bass');
    }
    if (full && (bar % 8 >= 4 || bar >= 20) || bridge) {
      const phrasing = alt ? [0, 0.75, 1.5, 3] : [0.5, 1.5, 2, 2.75];
      phrasing.forEach((hit, i) => {
        if ((bar % 4 === 3 || bridge) && i === 3) return;
        const pitch = bar % 8 < 4 ? hook[(bar % 4) * 4 + i] : chord[(i + bar) % 4] + 12;
        note(at + hit + swing, pitch, i === 3 ? 1.6 : 1.1, 0.115, 0.1, club ? 'lead' : 'keys');
        note(at + hit + swing + 0.75, pitch, 0.95, 0.04, -0.58, 'keys');
      });
    }
  }
  // Cross-channel echoes and gentle saturation, then a clean fade to the next broadcast.
  const samples = new Float32Array(length * 2), delay = round(hz * beat * 0.75);
  for (let i = 0; i < length; i++) {
    const fade = min(1, i / 2000, max(0, (length - i) / (hz * beat * 4)));
    if (i >= delay) { left[i] += 0.115 * right[i - delay]; right[i] += 0.115 * left[i - delay]; }
    samples[i * 2] = Math.tanh(left[i] * 1.7) * fade;
    samples[i * 2 + 1] = Math.tanh(right[i] * 1.7) * fade;
  }
  const result = spawnSync('ffmpeg', ['-loglevel', 'error', '-f', 'f32le', '-ar', String(hz), '-ac', '2', '-i', '-',
    '-af', 'loudnorm=I=-15:TP=-1.5:LRA=10', '-ar', String(hz), '-map_metadata', '-1', '-fflags', '+bitexact', '-c:a', 'libmp3lame', '-b:a', '112k', '-y', out + id + '.mp3'],
  { input: Buffer.from(samples.buffer) });
  if (result.status !== 0) throw result.error || new Error(result.stderr.toString());
  console.log(id, length / hz);
}

mkdirSync(out, { recursive: true });
const only = process.argv.slice(2);
songs.filter(song => !only.length || only.includes(song.id)).forEach(render);
