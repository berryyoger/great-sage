import { strict as assert } from 'node:assert';
import { localJapaneseSpeech } from '../../local-speech/bridge.mjs';

// Integration check for the installed F1 model. All synthesis stays local.
const speak = localJapaneseSpeech();
assert.ok(speak, 'Run local-speech/setup.py before testing the F1 engine');
const interrupted = new AbortController(), queued = new AbortController();
const open = new AbortController().signal;
const interruptedWork = assert.rejects(speak('準備を開始します。', interrupted.signal), { name: 'AbortError' });
const queuedWork = assert.rejects(speak('これは中止します。', queued.signal), { name: 'AbortError' });
const lines = ['羽根が回ります。', '空気が前に押されます。'];
const paragraph = Promise.all(lines.map(text => speak(text, open)));
const duplicate = speak(lines[0], open);
queued.abort();
setTimeout(() => interrupted.abort(), 150);
await Promise.all([interruptedWork, queuedWork]);

const results = await paragraph;
for (const { bytes } of results) {
  assert.ok(bytes?.length > 44 && bytes.toString('ascii', 8, 12) === 'WAVE', 'Expected PCM WAV');
  assert.equal(bytes.readUInt16LE(22), 1);
  assert.equal(bytes.readUInt32LE(24), 44100);
  let peak = 0;
  for (let i = 44; i + 1 < bytes.length; i += 2) peak = Math.max(peak, Math.abs(bytes.readInt16LE(i)));
  assert.ok(peak > 1000, 'Expected audible Japanese speech');
}
assert.strictEqual((await duplicate).bytes, results[0].bytes, 'Concurrent duplicate must reuse the finished WAV');
const replay = await Promise.all(lines.map(text => speak(text, open)));
assert.ok(replay.every(({ bytes }, i) => bytes === results[i].bytes), 'Repeat answers should hit the in-memory cache');
console.log('F1 paragraph, active and queued cancellation, and replay cache passed');
