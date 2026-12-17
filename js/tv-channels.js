export const TV_CHANNELS = ['Neon City Wire', 'Night Drive', 'Pixel Arena', 'Street Traffic'];

export function readTvChannel(value) {
  return Number.isInteger(value) && value >= 0 && value < TV_CHANNELS.length ? value : 0;
}

export const DEFAULT_TV_VOLUME = 50;

export function readTvVolume(value) {
  return Number.isFinite(value) ? Math.max(0, Math.min(100, Math.round(value))) : DEFAULT_TV_VOLUME;
}

export function tvChannelLabel(channel) {
  return 'CH ' + (channel + 1) + ' · ' + TV_CHANNELS[channel];
}
