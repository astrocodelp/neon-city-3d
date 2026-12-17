import { readTvChannel, readTvVolume } from './tv-channels.js';

const RATE = 22050;
const TAU = Math.PI * 2;
const PATTERNS = [
  {step: .24, notes: [72, null, 76, 79, null, null, 67, null, 72, null, null, null, 64, null, 67, null], bass: [48, 45, 43, 45]},
  {step: .28, notes: [60, 67, 72, 67, 57, 64, 69, 64, 53, 60, 65, 60, 55, 62, 67, 62], bass: [36, 33, 41, 43]},
  {step: .135, notes: [76, 79, 83, 79, 76, null, 71, 74, 72, 76, 81, 84, 81, 76, 74, 71], bass: [48, 47, 45, 43]},
];

const hz = note => 440 * 2 ** ((note - 69) / 12);

export function createTvLoop(context, channel) {
  const pattern = PATTERNS[channel];
  const step = pattern ? Math.round(pattern.step * RATE) : 0;
  const length = pattern ? pattern.notes.length * step : 7 * RATE;
  const buffer = context.createBuffer(1, length, RATE);
  const samples = buffer.getChannelData(0);
  const melody = pattern?.notes.map(note => note === null ? 0 : hz(note));
  const bass = pattern?.bass.map(hz);
  let seed = 81328, smooth = 0;

  for (let i = 0; i < length; i++) {
    const t = i / RATE;
    let sample;
    if (pattern) {
      const index = Math.floor(i / step);
      const age = (i % step) / RATE;
      const env = Math.min(1, age * 100) * Math.exp(-age * (channel === 2 ? 9 : 5));
      const lead = melody[index];
      const oscillator = Math.sin(TAU * lead * age);
      const top = channel === 2 ? Math.sign(oscillator) * .20
        : oscillator * .20 + .06 * Math.sin(TAU * lead * 2 * age);
      const low = Math.sin(TAU * bass[Math.floor(index / 4)] * t) * .12;
      const kick = channel === 1 && index % 2 === 0
        ? Math.sin(TAU * (45 * age + 7 * (1 - Math.exp(-age * 23)))) * Math.exp(-age * 26) * .23 : 0;
      sample = (lead ? top * env : 0) + low * (.53 + .18 * Math.cos(TAU * age / pattern.step)) + kick;
    } else {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      smooth = smooth * .965 + (seed / 2147483648 - 1) * .035;
      const pass = .24 + .70 * Math.sin(Math.PI * t / 7) ** 4;
      const motor = Math.sin(TAU * (50 * t + 10 * Math.sin(t / 1.6))) * .07;
      sample = (smooth * .64 + motor) * pass;
    }
    const edge = Math.min(1, i / (RATE * .013), (length - 1 - i) / (RATE * .013));
    samples[i] = edge * sample;
  }
  return buffer;
}

export function createTvAudio(output) {
  let context;
  const buffers = new Map();
  const voices = new Map();

  function stop(id, voice) {
    voices.delete(id);
    const now = context.currentTime;
    voice.gain.gain.setTargetAtTime(0, now, .017);
    voice.source.stop(now + .085);
  }

  function update(sets, listener) {
    if (!sets.length || !listener) {
      for (const [id, voice] of voices) stop(id, voice);
      return;
    }
    const graph = output();
    if (!graph || graph.context.state !== 'running') {
      for (const [id, voice] of voices) stop(id, voice);
      return;
    }
    if (context !== graph.context) {
      for (const [id, voice] of voices) stop(id, voice);
      context = graph.context;
      buffers.clear();
    }
    const audible = [];
    for (const tv of sets) {
      if (!tv.powered || tv.muted) continue;
      const volume = readTvVolume(tv.volume) / 100;
      if (!volume) continue;
      const distance = Math.hypot(tv.pose.x - listener.x, tv.pose.z - listener.z);
      audible.push({id: tv.id, channel: readTvChannel(tv.channel), level: volume * .64 / (1 + distance * .21)});
    }
    audible.sort((a, b) => b.level - a.level);
    const selected = audible.slice(0, 3);
    for (const [id, voice] of voices) {
      if (!selected.some(tv => tv.id === id && tv.channel === voice.channel)) stop(id, voice);
    }
    for (const tv of selected) {
      let voice = voices.get(tv.id);
      if (!voice) {
        if (!buffers.has(tv.channel)) buffers.set(tv.channel, createTvLoop(context, tv.channel));
        const source = context.createBufferSource();
        const gain = context.createGain();
        source.buffer = buffers.get(tv.channel);
        source.loop = true;
        gain.gain.value = 0;
        source.connect(gain).connect(graph.destination);
        source.onended = () => { source.disconnect(); gain.disconnect(); };
        source.start();
        voice = {source, gain, channel: tv.channel, level: 0};
        voices.set(tv.id, voice);
      }
      if (Math.abs(voice.level - tv.level) > .004) {
        voice.level = tv.level;
        voice.gain.gain.setTargetAtTime(tv.level, context.currentTime, .045);
      }
    }
  }

  return {update};
}
