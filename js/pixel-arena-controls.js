import { createPixelArena } from './pixel-arena.js';

const INPUT = {KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', Space: 'fire'};

// Write only on change: an unchanged write still restyles the page, 60 times a second.
function setHidden(element, value) { if (element.hidden !== value) element.hidden = value; }

export function pixelArenaControls({target, focusTv, restoreView, saveBest, startingShields = () => 3}) {
  const root = document.querySelector('#pixel-arena');
  const play = root.querySelector('#pixel-play');
  const stopButton = root.querySelector('#pixel-stop');
  const bestOutput = root.querySelector('#pixel-best');
  const help = root.querySelector('#pixel-help');
  const pad = root.querySelector('#pixel-pad');
  const buttons = [...pad.querySelectorAll('[data-pixel]')];
  const keys = new Set(), pointers = new Map();
  const coarse = globalThis.matchMedia?.('(pointer: coarse)');
  let game = null, tvId = null, file = null, best = 0, paused = false, finished = false;

  function releaseInputs() {
    keys.clear();
    pointers.clear();
    for (const button of buttons) button.removeAttribute('data-held');
  }

  function record() {
    if (game && game.run.score > best) {
      best = game.run.score;
      saveBest();
    }
  }

  function stop() {
    if (!game) return false;
    record();
    game = null;
    tvId = file = null;
    releaseInputs();
    restoreView();
    return true;
  }

  function start() {
    const tv = target();
    if (!tv) return false;
    record();
    game = createPixelArena(Math.random, startingShields());
    tvId = tv.id;
    file = tv.file;
    finished = false;
    paused = false;
    releaseInputs();
    focusTv(tv.id);
    return true;
  }

  function update(dt, isPaused) {
    const tv = target();
    if (game && (!tv || tv.id !== tvId || tv.file !== file)) stop();
    paused = isPaused;
    if (game && isPaused) releaseInputs();
    if (game && !isPaused && game.run.shields) {
      const held = [...keys, ...pointers.values()];
      game.tick(dt, {
        left: held.some(value => value === 'left' || INPUT[value] === 'left'),
        right: held.some(value => value === 'right' || INPUT[value] === 'right'),
        fire: held.some(value => value === 'fire' || INPUT[value] === 'fire'),
      });
    }
    if (game && !game.run.shields && !finished) {
      finished = true;
      releaseInputs();
      record();
    }
    const active = Boolean(game?.run.shields);
    document.body.classList.toggle('pixel-playing', Boolean(game));
    setHidden(root, !tv);
    setHidden(play, active);
    setHidden(stopButton, !game);
    setHidden(pad, !active);
    setHidden(help, !active);
    const key = coarse?.matches || document.body.classList.contains('pad') ? '' : 'G · ';
    const text = key + (game ? 'Retry' : 'Play Pixel Arena');
    if (play.textContent !== text) play.textContent = text;
    const score = 'Best ' + Math.max(best, game?.run.score ?? 0);
    if (bestOutput.textContent !== score) bestOutput.textContent = score;
  }

  play.onclick = start;
  stopButton.onclick = stop;
  for (const button of buttons) {
    button.onpointerdown = event => {
      if (!game?.run.shields || paused || event.button !== 0) return;
      event.preventDefault();
      button.setPointerCapture(event.pointerId);
      pointers.set(event.pointerId, button.dataset.pixel);
      button.setAttribute('data-held', '');
    };
    const release = event => {
      pointers.delete(event.pointerId);
      if (![...pointers.values()].includes(button.dataset.pixel)) button.removeAttribute('data-held');
    };
    button.onpointerup = button.onpointercancel = button.onlostpointercapture = release;
    // A keyboard-activated button should also be usable via standard button controls.
    button.onkeydown = event => {
      if (event.code === 'Enter' && game?.run.shields) pointers.set(button, button.dataset.pixel);
    };
    button.onkeyup = button.onblur = () => pointers.delete(button);
  }

  return {
    get best() { return best; },
    get tvId() { return tvId; },
    get view() { return game ? {run: game.run, best, paused} : null; },
    restore(value) { best = Number.isSafeInteger(value) && value > 0 ? value : 0; },
    update,
    key(code, down, repeat = false) {
      if (!down) { keys.delete(code); return false; }
      if (code === 'KeyG' && (game || target())) {
        if (!repeat) {
          if (game?.run.shields) stop();
          else start();
        }
        return true;
      }
      if (code === 'Escape') return !repeat && stop();
      if (!game || !Object.hasOwn(INPUT, code)) return false;
      if (game.run.shields) keys.add(code);
      return true;
    },
  };
}
