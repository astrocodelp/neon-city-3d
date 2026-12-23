import test from 'node:test';
import assert from 'node:assert/strict';
import { createLessons } from '../js/lessons.js';
import { createStoryState } from '../js/story-state.js';

const state = () => createStoryState({ heists: { get: () => ({ status: 'available', stage: 0 }) }, debt: () => ({ left: 25000 }) });
const at = (over = {}) => ({ enabled: true, inRange: false, answered: false, driving: false, speed: 0, stars: 0,
  targetDistance: 10, metDistance: 12, ...over });

test('walk, talk, drive, hide: one line at a time, each learned once', () => {
  const story = state(), lessons = createLessons({ state: story });
  assert.equal(lessons.update(at()), 'walk');
  assert.equal(lessons.update(at({ inRange: true, metDistance: 3 })), 'talk');
  assert.equal(lessons.update(at({ answered: true, targetDistance: 90 })), 'drive');
  assert.equal(lessons.update(at({ answered: true, driving: true, speed: 8, targetDistance: 90 })), null);
  assert.equal(lessons.update(at({ answered: true, stars: 1 })), 'hide');
  assert.match(lessons.text({ searching: false }), /turn corners/);
  assert.equal(lessons.update(at({ answered: true })), null);
  assert.deepEqual(story.data.lessons, ['walk', 'talk', 'drive', 'hide']);
});

test('an arrest is not an escape, and nothing shows without the prologue', () => {
  const lessons = createLessons({ state: state() });
  lessons.update(at({ answered: true, stars: 2 }));
  lessons.caught();
  lessons.update(at({ answered: true }));
  assert.equal(lessons.update(at({ answered: true, stars: 1 })), 'hide');
  assert.equal(lessons.update(at({ enabled: false })), null);
});

test('each way of playing gets its own words, and a panel or a room silences them', () => {
  const lessons = createLessons({ state: state() });
  lessons.update(at());
  assert.match(lessons.text({}), /\[W\]/);
  assert.match(lessons.text({ touch: true }), /stick/);
  assert.match(lessons.text({ pad: true }), /stick walks/);
  assert.equal(lessons.text({ panelOpen: true }), null);
  assert.equal(lessons.text({ indoor: true }), null);
});
