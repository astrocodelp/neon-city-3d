import test from 'node:test';
import assert from 'node:assert/strict';
import { lowerFirst, useLabel, objectivePrompt, stageToast, interruptedText, failText, alarmText, ratingLabel, formatTime } from '../js/heist-prompts.js';
import { HEISTS } from '../js/heists.js';
import { createConversationSystem, HANDOVER_NOTES } from '../js/conversation-system.js';

const KEYBOARD = /\bPress\b|\bE\b|\bR\b|\[|WASD|\bEsc\b|\bSpace\b/;
const [prepare, photo, loop, , getaway, handover] = HEISTS[0].stages;

test('small helpers', () => {
  assert.equal(lowerFirst('Return to Mara Chen'), 'return to Mara Chen');
  assert.equal(lowerFirst(''), '');
  assert.equal(useLabel(false), 'Press E');
  assert.equal(useLabel(true), 'Tap Use / Car');
  assert.deepEqual(['ghost', 'clean', 'loud'].map(ratingLabel), ['Ghost', 'Clean', 'Loud']);
  assert.equal(formatTime(0), '0:00');
  assert.equal(formatTime(312.9), '5:12');
  assert.equal(formatTime(NaN), '0:00');
});

test('objective prompts keep names and explain each block', () => {
  assert.equal(objectivePrompt({ stage: prepare }), 'Press E to go over the plan with Mara Chen');
  assert.equal(objectivePrompt({ stage: handover, touch: true }), 'Tap Use / Car to hand the ledger to Mara Chen');
  assert.equal(objectivePrompt({ stage: getaway, block: 'need-car' }), 'You need a car for the getaway');
  assert.equal(objectivePrompt({ stage: getaway, block: 'moving' }), 'Brake to a stop in the gold ring');
  assert.equal(objectivePrompt({ stage: getaway, block: 'wanted', wantedState: 'pursuit', driving: true }),
    'Break line of sight. The safe route will not deal with police on you');
  assert.equal(objectivePrompt({ stage: handover, block: 'wanted', wantedState: 'pursuit', fixer: 'Patch', driving: true }),
    'Break line of sight. Patch will not deal with police on you · E exits');
  assert.equal(objectivePrompt({ stage: handover, block: 'wanted', wantedState: 'search', clearIn: 4.2 }), 'Stay hidden · stars clear in 5s');
  assert.match(objectivePrompt({ stage: handover, block: 'wanted', wantedState: 'search', clearIn: 4, driving: true, touch: true }), /Use exits$/);
  assert.equal(objectivePrompt({}), null);
});

test('stage toasts say what happened, what is next and how, per device', () => {
  const toast = (stage, next, touch) => stageToast({ stage, next }, touch);
  assert.equal(toast(prepare, photo, false), 'You know the plan. Next: Photograph the guest list. Go inside and press R at the task.');
  assert.match(toast(prepare, photo, true), /Go inside and tap Task\.$/);
  // The loop step is played by hand now, so it is started, not sat out; timed steps are unchanged.
  assert.match(toast(photo, loop, false), /Press E in the ring to start\.$/);
  assert.match(toast(photo, loop, true), /Tap Use \/ Car in the ring to start\.$/);
  const timed = HEISTS[1].stages[1];
  assert.match(toast(prepare, timed, false), /Press E in the ring and hold your ground\.$/);
  assert.ok(toast(loop, getaway, false).endsWith(getaway.text));
});

test('interrupt, failure and alarm copy', () => {
  assert.equal(interruptedText(false), 'You left the ring. Go back and press E to start this step again.');
  assert.match(failText({ heist: HEISTS[0], reason: 'Detained by police', checkpoint: 4 }), /Detained by police\. Resume at the getaway from Heists\.$/);
  assert.match(failText({ heist: HEISTS[0], reason: 'You were incapacitated.', checkpoint: 0 }), /incapacitated\. The contract restarts from the first step\.$/);
  assert.equal(alarmText(2), 'Alarm tripped · 2 stars. Get to a car and lose them.');
  assert.match(alarmText(1), /1 star\b/);
});

test('touch wording never names a keyboard control', () => {
  const lines = [interruptedText(true)];
  for (const h of HEISTS) {
    h.stages.forEach((stage, i) => {
      for (const block of [null, 'need-car', 'moving', 'wanted']) lines.push(objectivePrompt({ stage, block, touch: true, driving: true }));
      if (h.stages[i + 1]) lines.push(stageToast({ stage, next: h.stages[i + 1] }, true).replace(h.stages[i + 1].kind === 'prepare' ? h.brief : '', ''));
    });
  }
  for (const line of lines) assert.doesNotMatch(line, KEYBOARD, line);
});

test('a finished fixer never re-offers the contract, on any visit', () => {
  const conversation = createConversationSystem();
  for (const name of ['Mara Chen', 'Patch', 'Dex Holloway', 'Victor Sato', 'Luna Reyes']) {
    for (const status of ['complete', 'complete', null]) {
      const turn = conversation.open(name, status);
      assert.ok(turn.text.startsWith('You finished the contract.'), name);
      const walk = (id, seen = new Set()) => {
        if (seen.has(id) || id === 'close') return;
        seen.add(id);
        const node = conversation.current.script.nodes[id];
        assert.ok(node.choices.length, `${name} ${id} can be left`);
        for (const c of node.choices) { assert.ok(!c.heist, `${name} ${id} offers ${c.heist}`); walk(c.next, seen); }
      };
      walk(conversation.current.node);
    }
    assert.ok(conversation.scripts[name].nodes.trust.choices.length > 1, 'the recorded script is untouched');
  }
});

test('the handover note covers exactly the lines that say below 45', () => {
  const { scripts } = createConversationSystem();
  let noted = 0;
  for (const [name, script] of Object.entries(scripts)) {
    for (const [id, node] of Object.entries(script.nodes)) {
      const note = HANDOVER_NOTES(name, id);
      assert.equal(Boolean(note), /below 45/.test(node.text), `${name} ${id}`);
      if (note) { noted++; assert.match(note, /0 stars/); }
    }
  }
  assert.equal(noted, 5);
});
