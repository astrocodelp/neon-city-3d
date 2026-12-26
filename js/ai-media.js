// Browser glue for the pre-generated AI media in assets/ai (see docs/AI_PIPELINE.md):
// ElevenLabs voices, police dispatch, the car radio, sound effects and music, and fal.ai
// key art and cinematics. game.js calls attachAiMedia() once and emits a few events
// (js/game-events.js). Everything else is observed: the dialogue and narrative text the game
// already renders, and a 4 Hz poll of getState(). If assets/ai is missing, every feature
// silently falls back to the game as it was.
//
// Keys: N toggles the car radio, [ and ] change its station, X skips a voicemail briefing.
// Audio starts on the first user gesture (autoplay policy). prefers-reduced-motion swaps every
// video for its still poster.
import { createAudio, assetEntry } from './audio.js';
import { createRadioDial, LOCAL_TRACKS } from './radio-dial.js';
import { createVoiceIndex, heatBand } from './voice-lines.js';
import { STATION } from './ai-content.js';
import { createVehicleSound, crashRate } from './vehicle-sound.js';
import { isWantedReset } from './wanted-system.js';
import { whoosh } from './whoosh.js';

// Dialogue, leads and stage calls already show their text on screen; these kinds get subtitles.
const SUBTITLE_KINDS = new Set(['voicemail', 'brief', 'dispatch', 'bark', 'radio', 'intro', 'news']);
const ROOT = 'assets/ai/';

export function attachAiMedia({ events, sfx = null, getState = () => ({}), doc = document, win = window } = {}) {
  const $ = id => doc.getElementById(id);
  const reducedMotion = win.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const index = createVoiceIndex();
  let cast = {};
  const subtitle = makeSubtitle();
  const audio = createAudio({
    localAssets: LOCAL_TRACKS,
    onLine: (id, item) => {
      const line = index.get(id);
      if (line?.kind === 'brief' && briefing) subtitle.hide(); // the card beside it shows these very words
      else if (line && SUBTITLE_KINDS.has(line.kind)) subtitle.show(cast[line.speaker]?.name || line.speaker, line.say, item.radio ? 'POLICE RADIO' : 'AI VOICE');
    },
    onIdle: () => subtitle.hide(),
  });
  let manifest = { assets: {} };
  const ready = audio.loadManifest().then(m => { manifest = m; decorate(); return m; });
  fetch(ROOT + 'cast.json').then(r => (r.ok ? r.json() : {})).then(c => { cast = c || {}; }).catch(() => {});
  const has = id => !!assetEntry(manifest, id);
  const file = id => assetEntry(manifest, id)?.file;

  addStylesheet();

  // ---------- first gesture: unlock audio, title music on the start screen ----------
  let titleMusic = null, unlocked = false;
  function unlock() {
    // The first touch after a phone call is the gesture that may wake the sound again.
    if (unlocked) { if (audio.context?.state !== 'running') audio.resume(); return; }
    unlocked = audio.unlock();
    if (!unlocked) return;
    ready.then(() => {
      if (!getState().started && has('music.title') && !titleMusic) titleMusic = audio.loop('music.title', { bus: 'music', fadeIn: 2 });
      audio.preload(['sfx.ui-click', 'sfx.cash', 'sfx.hurt', 'sfx.gun-shot', 'sfx.gun-rifle', 'sfx.gun-boom', 'sfx.bullet-hit', 'sfx.body-hit', 'sfx.gun-reload', 'sfx.impact']);
    });
  }
  for (const type of ['pointerdown', 'keydown', 'touchend']) win.addEventListener(type, unlock, { capture: true, passive: true });

  // A hidden tab or a backgrounded app must be silent.
  doc.addEventListener('visibilitychange', () => {
    if (doc.hidden) audio.suspend();
    else if (unlocked) audio.resume();
  });

  // ---------- key art and the loading-screen cinematic ----------
  function decorate() {
    const loading = $('loading'), start = $('start');
    if (start && has('art.title')) { start.classList.add('ai-art'); start.style.setProperty('--ai-art', `url("${file('art.title')}")`); }
    if (loading && has('video.intro') && !loading.hidden) mountLoadingCinematic(loading);
    if (start && has('video.intro')) { mountIntroButton(start); mountStartLoop(start); }
    if (start) mountMixer(start);
  }
  function videoEl(id, { loop = true } = {}) {
    const entry = assetEntry(manifest, id);
    if (reducedMotion || !entry) {
      const img = doc.createElement('img');
      img.src = entry?.poster || file('art.keyart') || '';
      img.alt = '';
      return img;
    }
    const v = doc.createElement('video');
    Object.assign(v, { muted: true, loop, playsInline: true, autoplay: true, preload: 'auto' });
    v.setAttribute('muted', ''); v.setAttribute('playsinline', '');
    if (entry.poster) v.poster = entry.poster;
    v.src = entry.file;
    v.setAttribute('aria-hidden', 'true');
    v.play?.().catch(() => {});
    return v;
  }
  function mountLoadingCinematic(loading) {
    const layer = doc.createElement('div');
    layer.className = 'ai-cine';
    layer.append(videoEl('video.intro'));
    const caption = doc.createElement('p');
    caption.className = 'ai-cine-caption';
    const lines = ['intro.1', 'intro.2'].map(id => index.get(id)?.say).filter(Boolean);
    let i = 0;
    caption.textContent = lines[0] || '';
    const timer = setInterval(() => { i = (i + 1) % Math.max(1, lines.length); caption.textContent = lines[i] || ''; }, 4500);
    const skip = doc.createElement('button');
    skip.type = 'button'; skip.className = 'ai-skip'; skip.textContent = 'Skip intro';
    const stop = () => { clearInterval(timer); layer.remove(); skip.remove(); };
    skip.onclick = stop;
    loading.prepend(layer); loading.append(caption, skip);
    new MutationObserver(() => { if (loading.hidden) { stop(); caption.remove(); } }).observe(loading, { attributes: true, attributeFilter: ['hidden'] });
  }
  // The start / pause screen keeps the cinematic looping behind its menu; paused while hidden.
  function mountStartLoop(start) {
    const layer = doc.createElement('div');
    layer.className = 'ai-cine ai-cine-start';
    const media = videoEl('video.intro');
    layer.append(media);
    start.prepend(layer);
    const sync = () => { if (media.pause) { if (start.hidden) media.pause(); else media.play?.().catch(() => {}); } };
    new MutationObserver(sync).observe(start, { attributes: true, attributeFilter: ['hidden'] });
    sync();
  }
  // Full-screen voiced intro: fal.ai clip + ElevenLabs narration + title theme.
  function mountIntroButton(start) {
    const watch = $('watch');
    const b = doc.createElement('button');
    b.type = 'button'; b.id = 'ai-intro'; b.textContent = 'Play voiced intro';
    b.onclick = () => playIntro();
    (watch?.parentElement || start).insertBefore(b, watch?.nextSibling || null);
  }
  function playIntro() {
    unlock();
    const overlay = doc.createElement('div');
    overlay.className = 'ai-cine ai-cine-full';
    overlay.setAttribute('role', 'dialog'); overlay.setAttribute('aria-label', 'Intro cinematic');
    overlay.append(videoEl('video.intro', { loop: true }));
    const skip = doc.createElement('button');
    skip.type = 'button'; skip.className = 'ai-skip'; skip.textContent = 'Skip';
    overlay.append(skip);
    doc.body.append(overlay);
    skip.focus();
    const close = () => { overlay.remove(); audio.stopVoice('brief'); win.removeEventListener('keydown', onKey, true); };
    const onKey = e => { if (e.key === 'Escape' || e.key === 'Enter' || e.code === 'KeyX') { e.preventDefault(); e.stopPropagation(); close(); } };
    win.addEventListener('keydown', onKey, true);
    skip.onclick = close;
    audio.say(['intro.1', 'intro.2'], { priority: 'brief', onEnd: () => setTimeout(close, 1200) });
  }

  // ---------- mixer (start / pause screen) ----------
  function mountMixer(start) {
    if ($('ai-mixer')) return;
    const box = doc.createElement('details');
    box.id = 'ai-mixer'; box.className = 'ai-mixer';
    const summary = doc.createElement('summary'); summary.textContent = 'Audio mix';
    box.append(summary);
    const labels = { master: 'Master', music: 'Music', voice: 'Voices', sfx: 'Effects', ambience: 'Ambience', radio: 'Car radio' };
    const vols = audio.volumes();
    for (const [busName, label] of Object.entries(labels)) {
      const row = doc.createElement('label');
      const input = doc.createElement('input');
      Object.assign(input, { type: 'range', min: 0, max: 100, value: Math.round(vols[busName] * 100) });
      input.setAttribute('aria-label', label + ' volume');
      input.oninput = () => audio.setVolume(busName, input.value / 100);
      row.append(doc.createTextNode(label), input);
      box.append(row);
    }
    const credit = doc.createElement('p');
    credit.className = 'ai-credit';
    credit.textContent = `Voices, sound and music generated with ElevenLabs. Key art and cinematics generated with fal.ai. The songs of DRIFT and APEX are computed by this project's own tool. The radio plays while you drive: N switches it on or off, [ and ] change the station.`;
    box.append(credit);
    start.append(box);
  }

  // ---------- dialogue and narrative: voice the line that is on screen ----------
  const dialog = $('dialogue'), dialogText = $('dialogue-text'), speaker = $('dialogue-speaker');
  if (dialog && dialogText) {
    let shown = '';
    new MutationObserver(() => {
      if (dialog.hidden) { if (shown) audio.stopVoice('dialogue'); shown = ''; return; }
      const text = dialogText.textContent;
      if (text === shown) return;
      shown = text;
      const ids = index.matchDialogue(speaker?.textContent, text);
      // An on-device Nano rewrite has no clip: keep the scripted read already playing.
      if (ids.length) audio.say(ids, { priority: 'dialogue' });
    }).observe(dialog, { attributes: true, attributeFilter: ['hidden'], childList: true, subtree: true, characterData: true });
  }
  const narrative = $('narrative');
  if (narrative) {
    let last = '';
    new MutationObserver(() => {
      const text = narrative.hidden ? '' : narrative.textContent;
      if (!text || text === last) { last = text; return; }
      last = text;
      const ids = index.matchNarrative(text);
      if (ids.length) audio.say(ids, { priority: 'narrative' });
    }).observe(narrative, { attributes: true, childList: true, characterData: true, subtree: true });
  }

  // ---------- police dispatch and barks ----------
  const recentDispatch = [], recentBarks = [];
  let lastDispatch = -1e9;
  const nowS = () => performance.now() / 1000;
  function dispatch(crime, { heist = null, force = false } = {}) {
    if (!force && nowS() - lastDispatch < 10) return false;
    const st = getState();
    const id = index.dispatch({ crime, heat: st.heat || 0, district: st.district || null, heist }, recentDispatch);
    if (!id || !has(id)) return false;
    lastDispatch = nowS();
    recentDispatch.push(id); if (recentDispatch.length > 12) recentDispatch.shift();
    // Play the dispatch voice with its radio colour, without a harsh static burst.
    audio.say([id], { priority: 'dispatch', radio: true, gain: 0.9 });
    return true;
  }
  function bark(ctx, delay = 0) {
    const id = index.bark(ctx, recentBarks);
    if (!id || !has(id)) return;
    recentBarks.push(id); if (recentBarks.length > 10) recentBarks.shift();
    setTimeout(() => audio.say([id], { priority: 'bark', gain: 0.85 }), delay);
  }

  // ---------- radio ----------
  let radio = null;
  // Only ids the manifest can actually play reach the schedule; with none (no assets/ai, a bad
  // manifest) there is no station at all rather than one that skips through silence.
  const radioReady = ready.then(() => {
    radio = createRadioDial({
      audio,
      onSubtitle: (seg, on) => (seg ? subtitle.show(cast[seg.speaker]?.name || on.name, seg.text, on.name) : subtitle.hide()),
      onNowPlaying: (title, on) => subtitle.flash(`${on.name} · ${on.id === 'neon' ? STATION.show : on.genre}`, `Now playing: ${title}`),
      onTune: ({ station, on }) => subtitle.flash(on ? `${station.name} · ${station.genre}` : station.name, on ? 'Radio on' : 'Radio off'),
      onFailure: station => subtitle.flash(station.name, 'No signal'),
    });
    return radio;
  });
  const notify = tag => radioReady.then(r => r?.notify(tag));

  // ---------- one-shot sound effects: upgrade the procedural blips when samples exist ----------
  if (sfx) {
    const orig = { ...sfx };
    const sample = (id, fallback, opts) => () => (audio.unlocked && has(id) ? audio.play(id, opts) : fallback?.());
    sfx.click = sample('sfx.ui-click', orig.click, { gain: 0.5 });
    sfx.money = sample('sfx.cash', orig.money, { gain: 0.7 });
    sfx.hurt = sample('sfx.hurt', orig.hurt, { gain: 0.8 });
    sfx.unlock = () => { orig.unlock?.(); unlock(); };
  }

  // ---------- game events ----------
  events?.on('game:start', () => {
    unlock();
    titleMusic?.stop(1.5); titleMusic = null;
    scheduleIdleBark();
  });
  events?.on('heist:accept', h => showBriefing(h));
  // An arrest, death or load wipes the heat: that is not an escape, so no "all clear" dispatch for it.
  events?.on('wanted:change', c => { if (isWantedReset(c?.reason)) peakHeat = 0; });
  events?.on('heist:stage-complete', r => {
    const i = r.heist.stages.indexOf(r.next);
    const id = index.stage(r.heist.id, i);
    if (id && has(id)) audio.say([id], { priority: 'narrative' });
    if (r.stage.kind === 'entry') setTimeout(() => dispatch('heist', { heist: r.heist.id, force: true }), 2500);
  });
  events?.on('heist:heist-complete', r => {
    audio.play('sfx.heist-sting', { gain: 0.9 });
    notify(`heist:${r.heist.id}:complete`);
  });
  events?.on('heist:failed', () => { briefing?.close(); audio.play('sfx.ui-error', { gain: 0.6 }); });
  events?.on('heist:abandon', () => briefing?.close());
  let phoned = null;
  events?.on('police:call', () => { if (phoned) dispatch(phoned, { force: phoned === 'death' }); phoned = null; });
  for (const name of ['police:detained', 'police:flatlined']) events?.on(name, () => { phoned = null; });
  events?.on('crime', crime => {
    const type = crime?.type || 'assault';
    notify('crime:' + type);
    // The radio only speaks once the police know: an officer saw it, or a witness got through.
    if (crime?.witnessed) dispatch(type, { force: type === 'death' });
    else if (crime?.reported) phoned = type;
    bark(type === 'vehicle-theft' ? 'theft' : type === 'ped-hit' ? 'car' : 'flee', 600); // the 'flee' lines speak of a weapon
  });
  events?.on('weapon:fire', res => {
    if (!res?.ok) return;
    audio.play('sfx.gun-' + (res.sound || 'shot'), { gain: 0.75, rate: (res.tone || 1) * (0.95 + Math.random() * 0.1) });
    if (res.hit) setTimeout(() => audio.play('sfx.body-hit', { gain: 0.8 }), 70);
    else {
      if (Math.random() < 0.4) setTimeout(() => audio.play('sfx.bullet-hit', { gain: 0.25, rate: 0.9 + Math.random() * 0.25 }), 60);
      if (Math.random() < 0.15) bark('weapon', 500);
    }
  });
  let volley = 0; // the shots of one burst arrive together and are heard one after the other
  events?.on('police:shot', shot => {
    const now = performance.now(), wait = Math.max(0, volley - now), far = Math.min(1, (shot?.distance ?? 24) / 40);
    volley = now + wait + 110;
    setTimeout(() => {
      audio.play(shot?.source === 'helicopter' ? 'sfx.gun-rifle' : 'sfx.gun-shot', { gain: 0.6 - 0.35 * far, rate: 0.92 + Math.random() * 0.1 });
      if (!shot?.hit) setTimeout(() => audio.play('sfx.bullet-hit', { gain: 0.4, rate: 0.9 + Math.random() * 0.25 }), 50);
    }, wait);
  });
  events?.on('weapon:swing', res => {
    if (!res?.ok) return;
    whoosh(audio, res.weight);
    if (res.hit) setTimeout(() => audio.play('sfx.impact', { gain: 0.6, rate: 1.15 }), 90);
  });
  events?.on('weapon:reload', () => audio.play('sfx.gun-reload', { gain: 0.6 }));
  events?.on('vehicle:person', info => audio.play('sfx.impact', // softer than metal
    { gain: Math.min(.9, .4 + (info?.impact || 0) / 40), rate: .8 }));
  events?.on('vehicle:collision', info => {
    // Sliding along a wall is a scrape, not a crash: quieter, and nobody shouts.
    const rate = info?.vehicle ? crashRate(info.vehicle) : 1;
    if (info?.type === 'vehicle-scrape') return audio.play('sfx.crash', { gain: 0.35, rate });
    audio.play('sfx.crash', { gain: 0.8, rate });
    if (Math.random() < 0.5) bark('car', 400);
  });

  let idleTimer = null;
  function scheduleIdleBark() {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      const st = getState();
      if (st.started && !st.driving && !st.paused && !audio.speaking && Math.random() < 0.45) bark(Math.random() < 0.3 ? 'rain' : 'idle');
      scheduleIdleBark();
    }, 35000 + Math.random() * 40000);
  }

  // ---------- engines and tyres (js/vehicle-sound.js), called by game.js every frame ----------
  let vehicleSound; // undefined until the first gesture unlocks audio, null when this browser cannot
  function vehicles(state) {
    if (!audio.unlocked) return;
    if (vehicleSound === undefined) vehicleSound = createVehicleSound({ audio });
    vehicleSound?.update(state);
  }

  // ---------- 4 Hz state poll: radio, siren, heat-driven dispatch ----------
  let driving = false, engine = null, siren = null, lastHeat = 0, peakHeat = 0, lastHeatNote = -1e9;
  setInterval(() => {
    const st = getState();
    if (!st.started || !audio.unlocked) return;
    if (!!st.driving !== driving) {
      driving = !!st.driving;
      audio.play('sfx.car-door', { gain: 0.6 });
      if (driving) {
        // Two recorded loops stand in where engines cannot be computed.
        if (vehicleSound === null) engine = { idle: audio.loop('sfx.engine-idle', { bus: 'sfx', gain: 0.35, fadeIn: 0.5 }), rev: audio.loop('sfx.engine-rev', { bus: 'sfx', gain: 0, fadeIn: 0 }) };
        radioReady.then(r => { if (r && driving) r.start(); });
      } else {
        engine?.idle.stop(0.3); engine?.rev.stop(0.3); engine = null;
        radio?.stop();
      }
    }
    const paused = !!st.paused;
    audio.setLevel('radio', paused ? 0.3 : 1);
    if (engine && paused) { engine.idle.setGain(0); engine.rev.setGain(0); }
    else if (engine) {
      const s = Math.min(1, Math.abs(st.speed || 0) / 22);
      engine.idle.setGain(0.35 * (1 - s) + 0.05);
      engine.rev.setGain(0.4 * s);
      engine.rev.setRate(0.75 + 0.5 * s);
      engine.idle.setRate(0.9 + 0.3 * s);
    }
    const heat = st.heat || 0;
    const sirenGain = heat >= 40 ? Math.min(0.55, 0.2 + (heat - 40) / 100) : 0;
    if (sirenGain > 0 && !siren && !paused) siren = audio.loop('sfx.siren', { bus: 'ambience', gain: sirenGain, fadeIn: 1.5 });
    else if (siren && sirenGain === 0 && heat < 30) { siren.stop(2); siren = null; }
    else siren?.setGain(paused ? 0 : sirenGain);
    // These lines describe somebody on the move, so they wait for a player who really is.
    if (heatBand(heat) > heatBand(lastHeat) && heat >= 40 && st.driving && Math.abs(st.speed || 0) > 3) dispatch('pursuit');
    if (heat >= 40 && nowS() - lastHeatNote > 90) { lastHeatNote = nowS(); notify('heat'); }
    peakHeat = Math.max(peakHeat, heat);
    if (heat === 0 && lastHeat > 0 && peakHeat >= 20) { dispatch('clear', { force: true }); notify('crime:clear'); peakHeat = 0; }
    lastHeat = heat;
  }, 250);

  win.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName || '')) return;
    if (e.code === 'KeyN') toggleRadio();
    // Indoors these two keys belong to the TV; the radio only answers in a car.
    if (!e.repeat && (e.code === 'BracketRight' || e.code === 'BracketLeft')) tuneRadio(e.code === 'BracketRight' ? 1 : -1);
    if (e.code === 'KeyX' && briefing) briefing.close();
  });
  function toggleRadio() {
    if (driving) radio?.toggle();
  }
  function tuneRadio(step = 1) {
    if (driving && !getState().paused) radio?.tune(step);
  }
  function cycleRadio() {
    if (driving) radio?.cycle();
  }
  // Touch hides the briefing card (its Skip button and the X key), so the contract card gets a chip.
  const chip = $('skip-voicemail');
  if (chip) chip.onclick = () => briefing?.close();

  // ---------- heist briefing card: fal.ai clip + narrated brief + fixer voicemail ----------
  let briefing = null;
  function showBriefing(h) {
    briefing?.close();
    const card = doc.createElement('aside');
    card.className = 'ai-brief';
    card.setAttribute('role', 'status');
    const media = has('video.brief-' + h.id) ? videoEl('video.brief-' + h.id) : (() => {
      const img = doc.createElement('img'); img.src = file('art.card-' + h.id) || ''; img.alt = ''; return img;
    })();
    const body = doc.createElement('div');
    const tag = doc.createElement('p'); tag.className = 'ai-brief-tag'; tag.textContent = 'Incoming voicemail · ' + h.fixer;
    const title = doc.createElement('h3'); title.textContent = h.title;
    const text = doc.createElement('p'); text.textContent = h.brief;
    const skip = doc.createElement('button'); skip.type = 'button'; skip.className = 'ai-skip'; skip.textContent = doc.body.classList?.contains('pad') ? 'Skip · D-pad down' : 'Skip · X';
    body.append(tag, title, text, skip);
    card.append(media, body);
    doc.body.append(card);
    let closed = false;
    const close = () => {
      if (closed) return; closed = true;
      card.classList.add('leaving'); setTimeout(() => card.remove(), 400);
      audio.stopVoice('brief');
      if (briefing !== handle) return;
      briefing = null;
      if (chip) chip.hidden = true;
    };
    const handle = { close };
    briefing = handle;
    if (chip) chip.hidden = false;
    skip.onclick = close;
    audio.play('sfx.phone', { gain: 0.6 });
    const ids = [index.brief(h.id), index.voicemail(h.id)].filter(id => id && has(id));
    // Stay up long enough to read even when audio is muted, locked or missing.
    const opened = Date.now();
    const closeSoon = () => setTimeout(close, Math.max(800, 9000 - (Date.now() - opened)));
    setTimeout(() => {
      if (closed) return;
      if (ids.length && audio.unlocked) audio.say(ids, { priority: 'brief', onEnd: closeSoon });
      else closeSoon();
    }, 1100);
    setTimeout(close, 60000);
  }

  // ---------- subtitles ----------
  function makeSubtitle() {
    const el = doc.createElement('div');
    el.id = 'ai-subtitle'; el.hidden = true;
    el.setAttribute('aria-live', 'polite');
    const who = doc.createElement('b'), line = doc.createElement('span'), badge = doc.createElement('i');
    el.append(badge, who, line);
    doc.body.append(el);
    let t = null;
    const show = (name, text, label = 'AI VOICE') => { clearTimeout(t); badge.textContent = label; who.textContent = name; line.textContent = text; el.hidden = false; };
    return {
      show,
      hide: () => { clearTimeout(t); t = setTimeout(() => { el.hidden = true; }, 600); },
      flash(name, text) { show(name, text, 'RADIO'); t = setTimeout(() => { el.hidden = true; }, 3500); },
    };
  }
  function addStylesheet() {
    if (doc.querySelector('link[data-ai-media]')) return;
    const link = doc.createElement('link');
    link.rel = 'stylesheet'; link.href = 'ai-media.css'; link.dataset.aiMedia = '';
    doc.head.append(link);
  }

  const api = { audio, ready, index, dispatch, bark, playIntro, showBriefing, toggleRadio, tuneRadio, cycleRadio, vehicles, get vehicleSound() { return vehicleSound; }, get radio() { return radio; } };
  if (/[?&]debug\b/.test(win.location?.search || '')) win.__ncAiMedia = api;
  return api;
}
