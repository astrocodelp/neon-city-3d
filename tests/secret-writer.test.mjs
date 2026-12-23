import test from 'node:test';
import assert from 'node:assert/strict';
import { checksFor, readSecret, secretPrompt, createSecretWriter, REASONS, SECRET_SCHEMA } from '../js/ai/secret-writer.js';
import { TEMPLATES, PHRASES } from '../js/secrets-pool.js';
import { createCitySecrets } from '../js/city-secrets.js';

const template = id => TEMPLATES.find(t => t.id === id);
const failed = (t, fields) => checksFor(t, fields).filter(([, ok]) => !ok).map(([name]) => name);
const good = { name: 'Spare Change', clue: 'They say the old vault leaks at night. Hop beside it and see.', line: 'Nobody ever checks the ceiling.' };

test('every scripted clue passes the checks a model answer has to pass', () => {
  for (const t of TEMPLATES) for (const clue of t.clues) assert.deepEqual(failed(t, { name: t.name, clue, line: t.line }), [], `${t.id}: ${clue}`);
});

test('each check catches its own bad reply', () => {
  const t = template('coin-rain'), with_ = change => failed(t, { ...good, ...change });
  assert.deepEqual(with_({}), []);
  assert.ok(with_({ name: 'x' }).includes('length'));
  assert.ok(with_({ clue: 'As an AI language model I say jump by the vault.' }).includes('in-world'));
  for (const rude of ['stupid', 'damn', 'bullshit']) assert.ok(with_({ clue: `Hop by the ${rude} vault and see what falls.` }).includes('polite'));
  assert.ok(with_({ line: 'Kill the lights on your way out.' }).includes('polite'));
  assert.ok(with_({ clue: 'Hop by the vault 3 times and see.' }).includes('no-numbers'));
  assert.ok(with_({ clue: 'Hop by the vault and win a prize.' }).includes('no-reward'));
  assert.ok(with_({ clue: 'Hop by the vault of Meridian Trust tonight.' }).includes('no-names'));
  assert.ok(with_({ line: 'Ask old Harold about that.' }).includes('no-names'));
  assert.ok(with_({ clue: 'Hop around somewhere quiet and see.' }).includes('place'));
  assert.ok(with_({ clue: 'The vault is waiting for you to think.' }).includes('action'));
  assert.ok(with_({ clue: 'Hop by the vault and confetti falls.' }).includes('no-spoiler'));
  assert.ok(failed(template('fireflies'), { name: 'Wet Paint', clue: 'Stand still by the mural and watch.', line: 'Not mine.' }).includes('time'));
  assert.ok(failed(template('old-password'), { name: 'Old Friends', clue: 'Whisper the words to the man you know.', line: template('old-password').line }).includes('person'));
  assert.ok(failed(template('warm-delivery'), { name: 'Hot', clue: 'Hurry from the coffee before it cools.', line: 'Still warm.' }).includes('place-2'));
  for (const t2 of TEMPLATES) for (const [name] of checksFor(t2, good)) assert.ok(REASONS[name], name);
});

test('a reply is read, never repaired, and a person of the story keeps their own line', () => {
  const t = template('coin-rain');
  assert.equal(readSecret(t, JSON.stringify(good)).ok, true);
  assert.deepEqual(readSecret(t, 'no json here').failed, ['json']);
  assert.deepEqual(readSecret(t, JSON.stringify({ ...good, clue: t.clues[0] })).failed, ['copy']);
  const dex = template('old-password');
  const read = readSecret(dex, JSON.stringify({ name: 'Old Friends', clue: 'Dex is waiting to hear the words again.', line: 'I am rich now.' }));
  assert.equal(read.ok, true);
  assert.equal(read.fields.line, dex.line);
});

test('the prompt never holds the frequency, the number, the password or the effect', () => {
  for (const t of TEMPLATES) {
    const prompt = secretPrompt({ ...t, code: t.kind === 'say' ? PHRASES[0] : '101.3' });
    for (const secret of ['101.3', PHRASES[0], '555-01']) assert.ok(!prompt.includes(secret), t.id);
    assert.ok(!prompt.includes(t.line));
    for (const clue of t.clues) assert.ok(!prompt.includes(clue));
  }
});

function fake(reply) {
  const calls = [];
  const nano = {
    pending: 0, label: 'the test model', ready: true,
    status() { return { ready: this.ready }; },
    generateText(prompt, options) { calls.push({ prompt, options }); return Promise.resolve(typeof reply === 'function' ? reply(prompt, options) : reply); },
  };
  return { nano, calls };
}
// A reply that passes for whichever template was asked about.
const answer = prompt => {
  const t = TEMPLATES.find(t => secretPrompt(t) === prompt);
  return { ok: true, text: JSON.stringify({ name: t.name, clue: t.clues[1] + ' So they say.', line: t.line }) };
};
function setup(reply, options = {}) {
  const secrets = createCitySecrets({ random: () => 0.3 });
  secrets.newRun({ code: 'K3F9A' });
  let time = 0;
  const { nano, calls } = fake(reply);
  const writer = createSecretWriter({ getNano: () => nano, secrets, now: () => time, ...options });
  return { secrets, writer, nano, calls, wait: s => { time += s * 1000; } };
}

test('the writer asks in reveal order, at low priority with a schema, and labels what it wrote', async () => {
  const { secrets, writer, calls, wait } = setup(answer);
  assert.equal(writer.status().state, 'waiting');
  for (let i = 0; i < 5; i++) { await writer.tick(); wait(20); }
  assert.equal(calls.length, 5);
  assert.equal(calls[0].options.priority, 1);
  assert.equal(calls[0].options.schema, SECRET_SCHEMA);
  assert.equal(calls[0].options.timeout, 20000);
  assert.ok(secrets.picks.every(p => p.by === 'device' && p.label === 'the test model'));
  assert.deepEqual(writer.status(), { state: 'done', n: 5, total: 5, label: 'the test model', job: null });
  assert.equal(writer.log(secrets.picks[0].id).ok, true);
  assert.equal(writer.tick(), null);
});

test('it waits while anything else wants the model, and between jobs in play', async () => {
  let busy = true;
  const { writer, nano, calls, wait } = setup(answer, { isBusy: () => busy });
  assert.equal(writer.tick(), null);
  busy = false;
  nano.pending = 1;
  assert.equal(writer.tick(), null);
  nano.pending = 0;
  nano.ready = false;
  assert.equal(writer.status().state, 'off');
  assert.equal(writer.tick(), null);
  nano.ready = true;
  await writer.tick();
  assert.equal(writer.tick(), null, 'not straight away');
  wait(16);
  await writer.tick();
  assert.equal(calls.length, 2);
});

test('two bad answers and the clue stays scripted; a stopped job does not count', async () => {
  const bad = setup({ ok: true, text: '{"name":"Jackpot","clue":"Win 500 now","line":"Yes"}' });
  const first = bad.secrets.picks[0].id;
  await bad.writer.tick(); bad.wait(20);
  await bad.writer.tick(); bad.wait(20);
  assert.equal(bad.calls[1].prompt, bad.calls[0].prompt);
  await bad.writer.tick();
  assert.notEqual(bad.calls[2].prompt, bad.calls[0].prompt, 'on to the next one');
  assert.equal(bad.writer.log(first).ok, false);
  assert.equal(bad.secrets.picks[0].by, 'scripted');

  const stop = setup({ ok: false, error: new Error('request dropped') });
  for (let i = 0; i < 4; i++) { await stop.writer.tick(); stop.wait(20); }
  assert.equal(new Set(stop.calls.map(c => c.prompt)).size, 1, 'dropped for a more important job: asked again');
  assert.equal(stop.writer.log(stop.secrets.picks[0].id), null);
});

test('an answer that comes after the clue was read, or after a new game, is not used', async () => {
  let release;
  const { secrets, writer, wait } = setup(prompt => new Promise(done => { release = () => done(answer(prompt)); }));
  const job = writer.tick();
  secrets.nextClue('chalk');
  release();
  assert.equal(await job, 'late');
  assert.equal(secrets.picks[0].by, 'scripted');
  assert.equal(writer.log(secrets.picks[0].id).late, true);
  wait(20);
  const again = writer.tick();
  secrets.newRun({ code: 'AAAAA' });
  writer.status();
  release();
  assert.equal(await again, 'stopped');
  assert.ok(secrets.picks.every(p => p.by === 'scripted'));
});

test('Rewrite may change a clue on show, but not a found one', async () => {
  const { secrets, writer, calls } = setup(answer);
  const pick = secrets.nextClue('text');
  assert.equal(await writer.rewrite(pick.id), 'written');
  assert.equal(pick.by, 'device');
  assert.equal(calls[0].options.timeout, 30000);
  pick.found = true;
  assert.equal(await writer.rewrite(pick.id), 'off');
});
