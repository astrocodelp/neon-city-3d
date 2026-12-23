import test from 'node:test';
import assert from 'node:assert/strict';
import { createMessages } from '../js/phone/messages.js';
import { ANSWERS, GENERIC, TEXTS, WHO, THREATS, QUICK } from '../js/phone/lines.js';
import { PEOPLE } from '../js/phone/people.js';

const FACTS = {
  day: 3, minutes: 600, district: 'Harbor', place: 'Neon Strip', debt: 12345, stars: 0, done: ['harbor-ghost'],
  active: null, next: { id: 'after-hours-ledger', title: 'The After-Hours Ledger', fixer: 'Mara Chen' },
};
const all = value => (typeof value === 'string' ? [value] : Object.values(value).flatMap(all));
const TALKERS = PEOPLE.filter(p => !p.auto).map(p => p.id);
const ASKS = {
  where: 'where are you', who: 'who is Patch', debt: 'what do I owe', happened: 'how did the job go', next: 'any work?',
  pay: 'how much is it', police: 'cops are after me', meet: 'can we meet', car: 'need a car', sorry: 'sorry', thanks: 'thanks',
  how: 'how are you', bye: 'bye', hello: 'hi', yes: 'yes', no: 'nope', other: 'purple elephants everywhere',
};

// One question, answered at once by the fake clock.
function ask(to, text, facts = FACTS, random = () => 0) {
  const messages = createMessages({ random, facts: () => facts });
  messages.tick(0);
  messages.send(to, text);
  messages.tick(5);
  return messages.thread(to).at(-1);
}

test('every person answers every topic with a line that uses the facts', () => {
  for (const id of TALKERS) {
    for (const [topic, text] of Object.entries(ASKS)) {
      for (const random of [() => 0, () => 0.99]) {
        const reply = ask(id, text, FACTS, random);
        assert.equal(reply.m, 0, `${id} ${topic}`);
        assert.ok(reply.x.length > 1 && reply.x.length <= 140, `${id} ${topic}: ${reply.x}`);
        assert.equal(/[{}]/.test(reply.x), false, `${id} ${topic}: ${reply.x}`);
        if (topic === 'debt') assert.match(reply.x, /\$12,345/);
        else assert.equal(reply.x.includes('$'), false, `${id} ${topic}: ${reply.x}`);
        if (topic === 'where' && id !== 'rook') assert.match(reply.x, /Neon Strip/i);
        if (topic === 'happened') assert.match(reply.x, /Harbor Ghost/i);
        if (topic === 'next') assert.match(reply.x, /After-Hours Ledger/);
      }
    }
  }
});

test('an empty fact never leaves a hole', () => {
  const nothing = { day: 1, minutes: 0, place: '', debt: 0, done: [], next: null, active: null };
  for (const id of TALKERS) {
    for (const text of Object.values(ASKS)) {
      const reply = ask(id, text, nothing);
      assert.equal(/[{}]|^\s|\s\s|^[.,]/.test(reply.x), false, `${id}: ${reply.x}`);
    }
  }
});

test('lines stay in the city: short, no game talk, no promise, no name too early', () => {
  const lines = all([ANSWERS, GENERIC, WHO, THREATS, TEXTS]);
  for (const line of lines) {
    assert.ok(line.length <= 140, line);
    assert.equal(/\bgame\b|\bQuarto\b|\$\d|I will (give|send|pay) you/i.test(line), false, line);
  }
  for (const label of Object.values(QUICK)) assert.ok(label.length <= 14, label);
});

test('the same line is never sent twice in a row', () => {
  const messages = createMessages({ random: () => 0, facts: () => FACTS });
  let t = 0;
  messages.tick(t);
  const said = [];
  for (let i = 0; i < 6; i++) {
    messages.send('mara', 'purple elephants everywhere');
    messages.tick(t += 5);
    said.push(messages.thread('mara').at(-1).x);
  }
  for (let i = 1; i < said.length; i++) assert.notEqual(said[i], said[i - 1]);
});

test('an automated sender cannot be written to', async () => {
  const messages = createMessages();
  for (const id of ['precinct', 'credit', 'unknown']) {
    assert.equal(await messages.send(id, 'hello'), null);
    assert.equal(messages.canReply(id), false);
    assert.deepEqual(messages.quick(id), []);
  }
});
