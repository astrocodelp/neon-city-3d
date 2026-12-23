import test from 'node:test';
import assert from 'node:assert/strict';
import { nextCall, CALL_GAP } from '../js/story-calls.js';
import { CALLS } from '../js/story-content.js';
import { buildVoiceScript } from '../js/voice-script.js';

const facts = (over = {}) => ({ called: [], blocked: false, sinceLast: Infinity, driveLesson: false, escaped: false,
  resultsFor: null, contract: false, next: 0, ...over });

test('a call with a recording says exactly what was recorded', () => {
  const voice = new Map(buildVoiceScript().map(l => [l.id, l.text]));
  for (const [id, call] of Object.entries(CALLS)) {
    assert.ok(call.from && call.text, id);
    if (call.clip) assert.ok(voice.get(call.clip) && call.text.startsWith(voice.get(call.clip).replace(/^[^“]*“|”$/g, '')), id);
  }
});

test('one call each, never early, never over anything', () => {
  assert.equal(nextCall(facts({ driveLesson: true })), 'rook-car');
  assert.equal(nextCall(facts({ driveLesson: true, blocked: true })), null);
  assert.equal(nextCall(facts({ driveLesson: true, sinceLast: CALL_GAP - 1 })), null);
  assert.equal(nextCall(facts({ driveLesson: true, called: ['rook-car'] })), null);
  assert.equal(nextCall(facts({ escaped: true })), 'dex-first-star');
  assert.equal(nextCall(facts({ resultsFor: 3, next: 1 })), null);
  assert.equal(nextCall(facts({ resultsFor: 12, next: 1 })), 'lead-1');
  assert.equal(nextCall(facts({ resultsFor: 12, next: 1, contract: true })), null);
  assert.equal(nextCall(facts({ resultsFor: 12, next: 0 })), null, 'the prologue already gave the first lead');
  assert.equal(nextCall(facts({ resultsFor: 12, next: -1 })), 'luna-final');
});
