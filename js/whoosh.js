// The sound of something swung through the air: filtered noise, no file. It runs on the sfx bus of
// js/audio.js, so volume, mute and a hidden page work by themselves.
let noise = null;

/** weight: seconds between two swings. Heavy things are slower and lower. */
export function whoosh(audio, weight = .7) {
  const out = audio.output?.('sfx');
  if (!out) return false;
  const { context: ctx, destination } = out, t = ctx.currentTime, length = .12 + .16 * weight, high = 1500 - 800 * weight;
  if (noise?.sampleRate !== ctx.sampleRate) {
    noise = ctx.createBuffer(1, Math.round(ctx.sampleRate * .4), ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  const source = ctx.createBufferSource(), band = ctx.createBiquadFilter(), gain = ctx.createGain();
  source.buffer = noise;
  band.type = 'bandpass'; band.Q.value = 1.4;
  band.frequency.setValueAtTime(high * .45, t);
  band.frequency.exponentialRampToValueAtTime(high, t + length * .45);
  band.frequency.exponentialRampToValueAtTime(high * .35, t + length);
  gain.gain.setValueAtTime(.0001, t);
  gain.gain.exponentialRampToValueAtTime(.5, t + length * .45);
  gain.gain.exponentialRampToValueAtTime(.0001, t + length);
  source.connect(band).connect(gain).connect(destination);
  source.onended = () => gain.disconnect();
  source.start(t); source.stop(t + length + .02);
  return true;
}
