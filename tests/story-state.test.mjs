import test from 'node:test';
import assert from 'node:assert/strict';
import { createStoryState } from '../js/story-state.js';
import { CASE, CHOICES, NEWS, PLANS, planScene } from '../js/story-content.js';
import { HEISTS, createHeistSystem } from '../js/heists.js';
import { createConversationSystem } from '../js/conversation-system.js';
import { buildVoiceScript } from '../js/voice-script.js';

const IDS = HEISTS.map(h => h.id);
// A heist system reduced to what the story reads.
function fake(done = new Set(), patch = {}) {
  return { get: id => (patch[id] ?? { status: done.has(id) ? 'complete' : 'available', stage: 0, checkpoint: 0 }) };
}
const orders = list => (list.length < 2 ? [list] : list.flatMap((x, i) => orders([...list.slice(0, i), ...list.slice(i + 1)]).map(rest => [x, ...rest])));
const result = (id, over = {}) => ({ heist: HEISTS.find(h => h.id === id), rating: 'ghost', elapsed: 100, ...over });

test('every contract has its words, and every answer a fixer remembers has its consequence', () => {
  const scripts = createConversationSystem().scripts;
  for (const h of HEISTS) {
    assert.ok(CASE[h.id].stake && CASE[h.id].question && CASE[h.id].answer, h.id);
    assert.equal(NEWS[h.id].length, 2);
    assert.ok(PLANS[h.id].who.startsWith(h.fixer), 'the plan talk says who is asking');
    const memories = Object.values(scripts[h.fixer].nodes).flatMap(n => n.choices.map(c => c.memory)).filter(Boolean);
    assert.deepEqual(Object.keys(CHOICES[h.id]).sort(), [...new Set(memories)].sort(), h.id);
  }
});

test('the plan talk can always be left, and reaches both why and how', () => {
  for (const id of IDS) {
    const scene = planScene(id);
    for (const node of Object.values(scene.nodes)) {
      assert.ok(node.choices.some(c => c.next === null), 'a way out on every node');
      for (const c of node.choices) if (c.next) assert.ok(scene.nodes[c.next]);
    }
    assert.deepEqual(scene.nodes.who.choices.map(c => c.next), ['why', 'how', null]);
  }
  assert.equal(planScene('nothing'), null);
});

test('no story line reuses the id or wording of a recorded one', () => {
  const voiced = new Set(buildVoiceScript().map(l => l.text));
  const fresh = [...Object.values(CASE).flatMap(c => Object.values(c)), ...Object.values(PLANS).flatMap(p => Object.values(p)), ...Object.values(NEWS).flat()];
  for (const text of fresh) assert.ok(!voiced.has(text), text);
});

test('the goal line is right after every step of all 120 contract orders', () => {
  const all = orders(IDS);
  assert.equal(all.length, 120);
  for (const order of all) {
    const done = new Set();
    let money = { left: 25000, cleared: false };
    const story = createStoryState({ heists: fake(done), debt: () => money });
    for (let step = 0; step <= order.length; step++) {
      const ledger = done.has('after-hours-ledger'), ransom = done.has('heights-ransom');
      const expected = done.size === 5 ? 'Your name is clear. $25,000 still to pay.'
        : ransom ? 'Debt $25,000 · owned by Quarto Holdings, and they made you sign. Follow the money.'
          : ledger ? 'Debt $25,000 · owned by three buyers. Find their names.'
            : done.size ? 'Debt $25,000 · owner unknown. Follow the next lead.'
              : 'Debt $25,000 · owner unknown. Find out who bought it.';
      assert.equal(story.goal().long, expected, order.join(' ') + ' @' + step);
      assert.equal(expected.startsWith(story.goal().short), true);
      if (!ransom) assert.doesNotMatch(story.goal().long, /Quarto/);
      money = { left: 0, cleared: true };
      assert.equal(story.goal().long, done.size === 5 ? 'Free. The city is yours.'
        : ransom ? 'Debt paid. Quarto sold you. Prove it.' : 'Debt paid. You still do not know who sold you.');
      money = { left: 25000, cleared: false };
      if (step < order.length) done.add(order[step]);
    }
  }
});

test('the latest answer counts until the first task, not after', () => {
  const heists = createHeistSystem();
  const story = createStoryState({ heists, debt: () => ({ left: 25000 }) });
  const id = 'after-hours-ledger';
  assert.ok(story.choose(id, 'clean-job'));
  assert.ok(story.choose(id, 'payout-first'));
  assert.equal(story.data.choices[id], 'payout-first');
  heists.accept(id);
  const s = heists.stage();
  heists.begin(s.x, s.z); // the plan: stage 1 is now the first task
  assert.ok(story.choose(id, 'clean-job'), 'still open before the task is done');
  const later = fake(new Set(), { [id]: { status: 'active', stage: 2, checkpoint: 0 } });
  assert.equal(createStoryState({ heists: later }).choose(id, 'clean-job'), false);
  assert.equal(story.choose(id, 'nonsense'), false);
  assert.equal(story.choose('harbor-ghost', 'clean-job'), false);
});

test('each answer pays or speaks as written, once', () => {
  const par = id => HEISTS.find(h => h.id === id).par;
  const rows = [
    ['after-hours-ledger', 'clean-job', {}, 250, null],
    ['after-hours-ledger', 'clean-job', { rating: 'loud' }, 0, null],
    ['after-hours-ledger', 'payout-first', { elapsed: par('after-hours-ledger') }, 250, null],
    ['after-hours-ledger', 'payout-first', { elapsed: par('after-hours-ledger') + 1 }, 0, null],
    ['harbor-ghost', 'harbor-contract', { rating: 'loud' }, 0, { trust: 1 }],
    ['harbor-ghost', 'driving-advice', {}, 0, { trust: 1 }],
    ['dead-drop-frequency', 'protect-sources', {}, 250, null],
    ['dead-drop-frequency', 'protect-sources', { rating: 'loud' }, 0, null],
    ['heights-ransom', 'asked-about-debt', { rating: 'loud' }, 0, { influence: 1 }],
    ['eastside-dawn', 'fund-for-community', {}, 0, { community: 3 }],
  ];
  for (const [id, memory, over, cash, rep] of rows) {
    const story = createStoryState({ heists: fake() });
    story.choose(id, memory);
    const after = story.settle(result(id, over));
    assert.equal(after.cash, cash, id + ' ' + memory);
    assert.deepEqual(after.rep, rep, id + ' ' + memory);
    assert.ok(after.line && after.answer === CASE[id].answer);
    assert.equal(story.settle(result(id, over)), null);
  }
  const quiet = createStoryState({ heists: fake() });
  const after = quiet.settle(result('dead-drop-frequency'));
  assert.deepEqual([after.cash, after.line, after.rep], [0, null, null]);
  assert.match(after.news.body, /Nobody knows/);
  const kept = createStoryState({ heists: fake() });
  kept.choose('dead-drop-frequency', 'protect-sources');
  assert.match(kept.settle(result('dead-drop-frequency')).news.body, /No names were published/);
});

test('a saved story round-trips, and junk restores to a clean one', () => {
  const story = createStoryState({ heists: fake() });
  story.choose('after-hours-ledger', 'clean-job');
  story.settle(result('after-hours-ledger'));
  const saved = JSON.parse(JSON.stringify(story.serialize()));
  const next = createStoryState({ heists: fake() });
  next.restore(saved);
  assert.deepEqual(next.serialize(), saved);
  assert.equal(next.settle(result('after-hours-ledger')), null, 'a reload cannot pay the bonus again');
  for (const junk of [null, 7, 'x', [], { choices: 'x', results: [1] }, { choices: { 'after-hours-ledger': '__proto__', nope: 'clean-job' }, results: { 'harbor-ghost': { rating: 'best' } } }]) {
    next.restore(junk);
    assert.deepEqual(next.serialize(), { v: 1, choices: {}, results: {}, prologue: null, lessons: [], calls: [], read: 0 });
  }
});

test('a fixer reads their question on the first visit only, and the voiced hello is untouched', () => {
  const talk = createConversationSystem();
  for (const [name, script] of Object.entries(talk.scripts)) {
    const first = talk.open(name);
    assert.equal(first.text, script.opening);
    assert.equal(first.question, script.nodes.trust.text);
    assert.equal(talk.open(name).question, null);
  }
});

test('the recap and the journal say only what has been done', () => {
  const done = new Set();
  const heists = { get: id => ({ status: done.has(id) ? 'complete' : 'available', stage: 0, checkpoint: 0 }) };
  let money = { left: 25000, total: 25000 };
  const story = createStoryState({ heists, debt: () => money, where: () => 'Neon Strip' });
  assert.deepEqual(story.recap(), ['You owe $25,000 to someone who signed your name.', 'You have not finished a contract yet.', 'Next: talk to Mara Chen in Neon Strip.']);
  assert.deepEqual(story.journal().known, []);
  assert.equal(story.unread(), 0);
  story.choose('after-hours-ledger', 'clean-job');
  done.add('after-hours-ledger');
  story.settle(result('after-hours-ledger'));
  money = { left: 21000, total: 25000 };
  const lines = story.recap();
  assert.equal(lines.length, 4);
  assert.match(lines[0], /\$4,000 of \$25,000/);
  assert.equal(lines[1], CASE['after-hours-ledger'].answer);
  assert.equal(lines[2], 'You told Mara nobody gets hurt.');
  assert.doesNotMatch(JSON.stringify(story.journal()), /Quarto/);
  assert.equal(story.unread(), 1);
  story.seen();
  assert.equal(story.unread(), 0);
});

test('lessons, calls and the prologue survive a reload; strange values do not', () => {
  const story = createStoryState({ heists: fake() });
  story.data.prologue = 'played';
  story.learn('walk'); story.learn('walk'); story.learn('fly');
  story.mark('rook-car'); story.mark('__proto__');
  const next = createStoryState({ heists: fake() });
  next.restore(JSON.parse(JSON.stringify(story.serialize())));
  assert.deepEqual([next.data.prologue, next.data.lessons, next.data.calls], ['played', ['walk'], ['rook-car']]);
  next.restore({ prologue: 'yes', lessons: Array(500).fill('walk'), calls: {}, read: -3 });
  assert.deepEqual([next.data.prologue, next.data.lessons, next.data.calls, next.data.read], [null, ['walk'], [], 0]);
});
