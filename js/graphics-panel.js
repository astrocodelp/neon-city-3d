// The Graphics box on the start and pause screen. It shows what `gfx` (js/graphics.js) reports and
// hands the player's choices back. Tested in tests/graphics-panel.test.mjs.
import { PRESETS, PRESET_ORDER, isLowEnd } from './settings.js';

// Every row starts with Auto, which means what the chosen quality says.
export const ADVANCED = [
  ['scale', 'Resolution', { 50: '50%', 75: '75%', 100: '100%' }],
  ['view', 'View distance', { near: 'Near', normal: 'Normal' }],
  ['shadow', 'Shadows', { off: 'Off', on: 'On' }],
  ['glow', 'Glow and reflections', { off: 'Off', on: 'On' }],
  ['crowd', 'Traffic and people', { few: 'Few', normal: 'Normal', many: 'Many' }],
];

/** The line under the settings, from gfx.status. */
export function describe(status) {
  const { preset, name, fps } = status;
  if (status.software) return 'No graphics chip found, so the game runs on the processor. Turn on hardware acceleration in your browser settings for a smoother city.';
  const more = [];
  let text;
  if (status.choice !== 'auto') text = `${preset.label}: ${preset.peds} people, ${preset.cars} cars, ${preset.far} m view.`;
  else if (status.probing) return 'Testing your device. You can play now.';
  else if (status.waiting === 'outside') return 'Auto will test your device the next time you pause outdoors.';
  else if (status.waiting) return 'Auto will test your device while this menu is open.';
  else text = `Detected: ${name}. Picked ${preset.label}${status.measured ? `, ${fps} fps` : ''}.`;
  if (status.choice === 'auto' && status.lighter) more.push('Running a little lighter to stay smooth.');
  if (status.capped) more.push('Your device limits the screen to 30 fps, maybe to save power.');
  if (status.wrongGpu && (status.lighter || isLowEnd(preset.id))) more.push('If this PC has a second, faster graphics card, choose High performance for this app in Windows Settings, System, Display, Graphics, and start it again.');
  if (status.needsReload) more.push('Traffic and people change after a reload.');
  return [text, ...more].join(' ');
}

export function createGraphicsPanel({ root, gfx, reload = () => location.reload(), doc = document }) {
  const $ = id => root.querySelector('#gfx-' + id);
  const quality = $('quality'), fps = $('fps'), dynamic = $('dynres'), note = $('note'), again = $('test'), reset = $('reset'), go = $('reload');
  const option = (select, value, label) => {
    const o = doc.createElement('option');
    o.value = value; o.textContent = label;
    select.append(o);
  };
  if (!quality.options.length) {
    option(quality, 'auto', 'Auto (recommended)');
    for (const id of PRESET_ORDER) option(quality, id, PRESETS[id].label);
  }
  const rows = ADVANCED.map(([key, label, values]) => {
    const line = doc.createElement('label'), select = doc.createElement('select');
    line.append(label, select);
    select.id = 'gfx-' + key;
    option(select, 'auto', 'Auto');
    for (const [value, text] of Object.entries(values)) option(select, value, text);
    select.addEventListener('change', () => gfx.setOverride(key, select.value));
    $('grid').append(line);
    return [key, select];
  });
  quality.addEventListener('change', () => gfx.setChoice(quality.value));
  fps.addEventListener('change', () => gfx.setOverride('fps', fps.value));
  dynamic.addEventListener('change', () => gfx.setDynamic(dynamic.checked));
  again.addEventListener('click', () => gfx.retest());
  reset.addEventListener('click', () => gfx.resetOverrides());
  go.addEventListener('click', () => reload());

  function update() {
    const status = gfx.status, own = status.overrides, text = describe(status);
    if (quality.value !== status.choice) quality.value = status.choice;
    fps.value = own.fps ?? 'auto';
    for (const [key, select] of rows) select.value = own[key] ?? 'auto';
    dynamic.checked = status.dynamic;
    dynamic.disabled = Boolean(own.scale);                 // a fixed resolution does not move
    if (note.textContent !== text) note.textContent = text;   // a live region: say it once
    again.hidden = status.software;
    go.hidden = !status.needsReload;
    go.textContent = status.started ? 'Save and reload' : 'Reload to apply';
  }
  update();
  return { update };
}
