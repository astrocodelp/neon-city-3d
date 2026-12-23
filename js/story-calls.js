// Short phone calls that keep the story moving while you are in the city. nextCall() picks one
// from plain facts; the card shows it, reads it where there is a recording, and never pauses.
import { CALLS } from './story-content.js';

export const CALL_GAP = 45; // seconds between two calls
const AFTER_RESULTS = 10;   // the results screen gets to be read first

// facts: { called, blocked, sinceLast, driveLesson, escaped, resultsFor (seconds, or null),
//          contract (one is running), next (index of the next contract, -1 when all are done) }
export function nextCall(f) {
  if (f.blocked || f.sinceLast < CALL_GAP) return null;
  const due = id => !f.called.includes(id);
  if (f.driveLesson && due('rook-car')) return 'rook-car';
  if (f.escaped && due('dex-first-star')) return 'dex-first-star';
  if (f.resultsFor === null || f.resultsFor < AFTER_RESULTS || f.contract) return null;
  if (f.next === -1) return due('luna-final') ? 'luna-final' : null;
  const lead = 'lead-' + f.next;
  return CALLS[lead] && due(lead) ? lead : null;
}

const RING_MS = 1200, MIN_MS = 4000, PER_LETTER_MS = 65;

export function createCallCard({ doc, audio, onEnd = () => {} }) {
  const card = doc.getElementById('story-call');
  const [who, line, button] = ['story-call-name', 'story-call-text', 'story-call-end'].map(id => doc.getElementById(id));
  let id = null, timers = [];
  const later = (fn, ms) => timers.push(setTimeout(fn, ms));

  function hangUp() {
    if (!id) return false;
    const done = id;
    id = null;
    timers.forEach(clearTimeout);
    timers = [];
    card.hidden = true;
    audio()?.stopVoice('narrative');
    onEnd(done);
    return true;
  }
  function ring(callId) {
    const call = CALLS[callId];
    if (!call || id) return false;
    id = callId;
    const voice = audio();
    voice?.play('sfx.phone', { gain: 0.5 });
    later(() => {
      who.textContent = call.from;
      line.textContent = call.text;
      card.querySelector('.story-call-badge').hidden = !call.clip; // only where somebody is heard
      card.hidden = false;
      if (call.clip && voice?.unlocked) voice.say([call.clip], { priority: 'narrative' });
      later(hangUp, Math.max(MIN_MS, call.text.length * PER_LETTER_MS));
    }, RING_MS);
    return true;
  }
  button.onclick = hangUp;
  // X hangs up, unless a briefing is open: then X is its skip (js/ai-media.js).
  doc.defaultView?.addEventListener('keydown', e => {
    if (e.code === 'KeyX' && doc.getElementById('skip-voicemail')?.hidden !== false) hangUp();
  });

  return { ring, hangUp, get active() { return id !== null; } };
}
