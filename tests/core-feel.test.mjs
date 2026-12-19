// core-feel lane: P0-4 stability fixes (non-lethal fixers, news/memory/choice/label/brief wiring)
// and removal of the free 1-4 money/heal actions.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createCombatSystem, HOSTILE_SECONDS } from '../js/combat-system.js';
import { moveActor } from '../js/street-life.js';
import { StoryDirector, heistBriefText } from '../js/director.js';
import { createStory, sourceLabel } from '../js/story.js';
import { shortcut } from '../js/input.js';
import { HEISTS } from '../js/heists.js';

const read = path => readFile(new URL(path, import.meta.url), 'utf8');

test('story fixers survive any number of hits, flee, then turn hostile for three minutes', () => {
  const crimes = [], defeated = [];
  const c = createCombatSystem({ onCrime: x => crimes.push(x), onDefeated: x => defeated.push(x) });
  const mara = { id: 'story-Mara Chen', x: 0, z: -5, health: 100, nonLethal: true };
  c.register(mara.id, mara); c.equip(true);
  for (let i = 0; i < 6; i++) { const r = c.damage(mara.id, 34); assert.equal(r.ok, true); assert.ok(!r.incapacitated); assert.equal(r.nonLethal, true); }
  assert.equal(mara.health, 1, 'health floors at 1 instead of 0');
  assert.ok(!mara.incapacitated && !mara.dead);
  assert.deepEqual(defeated, [], 'no death callback');
  assert.equal(crimes.length, 3, 'only the hits that wounded it count; once at 1 HP and hostile, more hits add no crime');
  assert.ok(crimes.every(x => x.type === 'assault'), 'a hit is an assault crime, not a kill');
  assert.equal(mara.intent, 'run', 'flees first');
  assert.equal(mara.hostile, HOSTILE_SECONDS);
  assert.equal(HOSTILE_SECONDS, 180);
  c.tick(60); assert.equal(mara.hostile, 120);
  c.tick(200); assert.equal(mara.hostile, 0);
  // an ordinary pedestrian still dies as before
  const ped = { id: 'ped-1', x: 0, z: -5, health: 30 };
  c.register(ped.id, ped);
  assert.equal(c.damage(ped.id, 34).incapacitated, true);
  assert.equal(defeated.length, 1);
});

test('a hostile fixer chases the player after fleeing and gives up when hostility ends', () => {
  const actor = { x: 0, obj: { position: { x: 10, y: 0, z: 10 }, rotation: { y: 0 } }, hostile: 100, intent: 'run', remaining: 3 };
  const home = { x: 10, z: 10 };
  const collide = (x, z) => [x, z];
  const player = { x: 30, z: 10 };
  moveActor(actor, home, player, 0, 1, collide);
  assert.equal(actor.intent, 'run', 'still fleeing during the first seconds');
  for (let i = 0; i < 5; i++) moveActor(actor, home, player, 0, 1, collide);
  assert.equal(actor.intent, 'fight', 'fleeing ends and the fixer comes for the player');
  assert.ok(actor.obj.position.x > 10, 'moves toward the player');
  actor.hostile = 0; actor.intent = 'return'; actor.remaining = 0;
  moveActor(actor, home, player, 0, 1, collide);
  assert.notEqual(actor.intent, 'fight');
});

test('game.js marks every story contact non-lethal', async () => {
  const source = await read('../js/game.js');
  assert.match(source, /n\.nonLethal = true/);
});

test('director no longer writes a memory entry for every ambient news item', async () => {
  const nano = { generateJSON: async (_prompt, fallback) => ({ ...fallback, source: 'scripted' }) };
  const d = new StoryDirector({ nano, getState: () => ({ day: 1, minutes: 0, money: 0, health: 100, rep: {} }), getHeists: () => null });
  for (let i = 0; i < 20; i++) await d.news('ambient city update', { force: true });
  assert.equal(d.memory.length, 0, 'news must not evict real memories');
  d.remember('heist', 'Completed Harbor Ghost.');
  await d.news('ambient city update', { force: true });
  assert.equal(d.memory.length, 1);
  assert.equal(d.memory[0].type, 'heist');
});

test('the generated heist brief is used, with the scripted brief as fallback', async () => {
  const h = HEISTS[0];
  const generated = { generateJSON: async () => ({ headline: 'H', body: 'Bring me the ledger by dawn.', line: 'x', tag: 't', source: 'nano' }) };
  const d = new StoryDirector({ nano: generated, getState: () => ({ day: 1, minutes: 0, money: 0, health: 100, rep: {} }), getHeists: () => null });
  const result = await d.heistHook(h);
  assert.equal(result.body, 'Bring me the ledger by dawn.');
  assert.equal(heistBriefText(h, result), h.fixer + ': Bring me the ledger by dawn.');
  assert.equal(heistBriefText(h, null), h.fixer + ': ' + h.brief);
  const scripted = new StoryDirector({ nano: { generateJSON: async (_p, fallback) => ({ ...fallback, source: 'scripted' }) }, getState: () => ({ day: 1, minutes: 0, money: 0, health: 100, rep: {} }), getHeists: () => null });
  assert.equal(heistBriefText(h, await scripted.heistHook(h)), h.fixer + ': ' + h.brief);
});

test('director rejects meta narration from small local models and falls back to script', async () => {
  const state = { day: 1, minutes: 0, money: 500, health: 100, rep: {} };
  const meta = { generateJSON: async () => ({ headline: 'Money $500; health 100', body: 'The player starts in an open-world game.', line: 'The player starts.', tag: 'Neon City', source: 'nano' }) };
  const d = new StoryDirector({ nano: meta, getState: () => state, getHeists: () => null });
  const result = await d.generate('news');
  assert.equal(result.source, 'scripted');
  assert.doesNotMatch(result.body, /player|open-world/i);
  assert.ok(result.headline.length <= 70);
  const good = new StoryDirector({ nano: { generateJSON: async () => ({ headline: 'Harbor manifest missing', body: 'A clerk found two versions of the same manifest, both stamped by the same office.', line: 'A clerk found two manifests.', tag: 'Harbor', source: 'nano' }) }, getState: () => state, getHeists: () => null });
  assert.equal((await good.generate('news')).source, 'nano');
});

test('dialogue source label follows nano.status().mode', () => {
  assert.match(sourceLabel({ mode: 'ready', ready: true }), /may embellish/);
  assert.match(sourceLabel({ mode: 'downloading' }), /downloading/);
  assert.match(sourceLabel({ mode: 'downloadable' }), /can be enabled/);
  assert.match(sourceLabel({ mode: 'unavailable' }), /unavailable/);
  assert.match(sourceLabel({ mode: 'checking' }), /starting/);
  assert.equal(sourceLabel({ status: 'ready' }), 'Scripted dialogue', 'the old, wrong field is not read');
  assert.equal(sourceLabel(undefined), 'Scripted dialogue');
});

function fakeDom() {
  const nodes = new Map();
  const make = () => {
    const children = [];
    const node = {
      hidden: false, textContent: '', dataset: {}, style: {}, children,
      classList: { add() {}, remove() {}, toggle() {} },
      setAttribute() {}, addEventListener() {}, focus() {},
      replaceChildren(...items) { children.length = 0; children.push(...items); },
      appendChild(child) { children.push(child); return child; },
      get firstChild() { return children[0]; },
      querySelector: () => make(),
    };
    return node;
  };
  globalThis.document = { createElement: () => make() };
  const $ = id => { if (!nodes.has(id)) nodes.set(id, make()); return nodes.get(id); };
  // story.choose() finds the rendered choice button inside #dialogue and clicks it.
  $('dialogue').querySelector = selector => {
    const m = /data-choice-index="(\d+)"/.exec(selector);
    const b = m && $('dialogue-choices').children.find(c => c.dataset.choiceIndex === m[1]);
    return m ? (b ? { click: () => b.onclick() } : null) : make();
  };
  return $;
}

test('story wires onChoice with the NPC name and the chosen line, and routes narrative through toasts', () => {
  const $ = fakeDom();
  const chosen = [], pushed = [];
  const story = createStory({
    $, clamp: (v, a, b) => Math.max(a, Math.min(b, v)), state: { rep: { trust: 0, prestige: 0, notoriety: 0, influence: 0, community: 0 } },
    sfx: { click() {} }, setDialogueOpen() {}, isDialogueOpen: () => true, updateHUD() {},
    onChoice: (npc, text) => chosen.push([npc, text]),
    toasts: { push: (kind, text) => pushed.push([kind, text]) },
  });
  story.openDialogue({ def: { name: 'Mara Chen' } });
  const firstText = $('dialogue-choices').children[0].textContent;
  assert.ok(firstText.length > 0);
  assert.equal(story.choose(0), true);
  assert.deepEqual(chosen, [['Mara Chen', firstText]], 'onChoice receives the NPC and the line the player picked');
  assert.equal(story.choose(99), false, 'a missing option does not report a choice');
  assert.equal(chosen.length, 1);
  story.showNarrative('Contract accepted', 'objective');
  story.showNarrative('plain');
  assert.deepEqual(pushed, [['objective', 'Contract accepted'], ['dialogue', 'plain']]);
});

test('without a toast queue showNarrative keeps its legacy behaviour', () => {
  const $ = fakeDom();
  const story = createStory({ $, clamp: (v) => v, state: { rep: {} }, sfx: {}, setDialogueOpen() {}, isDialogueOpen: () => false, updateHUD() {} });
  story.showNarrative('hello');
  assert.equal($('narrative').textContent, 'hello');
  assert.equal($('narrative').hidden, false);
  clearTimeout(story.showNarrative.t);
});

test('1-4 are no longer gameplay actions: no key handler, no buttons, no help text', async () => {
  for (const code of ['Digit1', 'Digit4', 'Numpad2']) {
    assert.equal(shortcut({ code, key: code.slice(-1), target: {} }, { started: true }), null, code + ' outside a panel does nothing');
    assert.equal(shortcut({ code, key: code.slice(-1), target: {} }, { started: true, panel: 'dialogue' }), 'choice:' + (Number(code.slice(-1)) - 1), code + ' still picks an option in a panel');
  }
  assert.equal(shortcut({ code: 'Digit9', key: '9', target: {} }, { started: true, panel: 'heists' }), 'choice:8');
  const [session, html, game, readme] = await Promise.all(['../js/game-session.js', '../index.html', '../js/game.js', '../README.md'].map(read));
  assert.doesNotMatch(session, /data-act|work.*hustle/);
  assert.doesNotMatch(html, /data-act|Hustle|Scavenge/);
  assert.doesNotMatch(game, /data-act|doAction|ACTIONS\b/);
  assert.doesNotMatch(readme, /Hustle|Scavenge/);
  assert.match(session, /Digit\|Numpad\)\(\[1-9\]\)/, 'panels keep 1-9 for choosing options');
});

test.after(() => { delete globalThis.document; });
