// Contract copy that depends on the moment: prompts and toasts. Pure (no DOM, no three.js).
// Stage data carries no key names; the right control words are added here.

export const lowerFirst = s => (s ? s[0].toLowerCase() + s.slice(1) : '');
// `touch` is true for touch controls, 'pad' for a controller, false for a keyboard.
export const useLabel = touch => (touch === 'pad' ? 'Press A' : touch ? 'Tap Use / Car' : 'Press E');

// The prompt for a player inside the objective ring. `block` comes from heists.block().
export function objectivePrompt({ stage, block = null, touch = false, driving = false, wantedState, clearIn, fixer } = {}) {
  if (!stage) return null;
  if (!block) return `${useLabel(touch)} to ${stage.prompt}`;
  if (block === 'need-car') return 'You need a car for the getaway';
  if (block === 'on-foot') return `Park and get out to ${stage.prompt}`;
  if (block === 'moving') return 'Brake to a stop in the gold ring';
  if (block !== 'wanted') return null;
  const text = wantedState === 'search'
    ? `Stay hidden · stars clear in ${Math.max(1, Math.ceil(clearIn || 0))}s`
    : `Break line of sight. ${fixer || 'The safe route'} will not deal with police on you`;
  return driving && stage.kind === 'handover' ? `${text} · ${touch === 'pad' ? 'A' : touch ? 'Use' : 'E'} exits` : text;
}

function nextHelp(next, touch) {
  if (next.kind === 'getaway' || next.kind === 'handover') return next.text;
  if (next.room) return touch === 'pad' ? 'Go inside and press A at the task.' : touch ? 'Go inside and tap Task.' : 'Go inside and press R at the task.';
  return next.play ? `${useLabel(touch)} in the ring to start.` : `${useLabel(touch)} in the ring and hold your ground.`;
}
export const stageToast = ({ stage, next }, touch = false) => `${stage.done} Next: ${next.title}. ${nextHelp(next, touch)}`;

export const interruptedText = (touch = false) =>
  `You left the ring. Go back and ${lowerFirst(useLabel(touch))} to start this step again.`;

export function failText({ heist, reason, checkpoint } = {}) {
  const why = String(reason || 'Contract interrupted').replace(/[.\s]+$/, '');
  const after = checkpoint ? 'Resume at the getaway from Heists.' : 'The contract restarts from the first step.';
  return `Heist failed: ${heist?.title ? heist.title + '. ' : ''}${why}. ${after}`;
}

export const alarmText = stars =>
  `Alarm tripped · ${stars} ${stars === 1 ? 'star' : 'stars'}. Get to a car and lose ${stars === 1 ? 'it' : 'them'}.`;

export const ratingLabel = rating => ({ ghost: 'Ghost', clean: 'Clean' })[rating] || 'Loud';

export function formatTime(seconds) {
  const s = Math.max(0, Math.floor(Number(seconds) || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
