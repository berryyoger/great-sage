import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const file = relative => fileURLToPath(new URL(relative, import.meta.url));
const python = file(process.platform === 'win32' ? '../.local-tts/venv/Scripts/python.exe' : '../.local-tts/venv/bin/python');
const ready = file('../.local-tts/ready');
const worker = file('synthesize.py');
// A report requests its clauses together. Bound the number of simultaneous
// CPU engines, including when several browser tabs ask a question.
const lanes = Array.from({ length: 2 }, () => ({ count: 0, tail: Promise.resolve() }));

function render(spoken, signal, marker) {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const child = execFile(python, ['-I', worker], {
      encoding: 'buffer', windowsHide: true, signal, timeout: 30_000, killSignal: 'SIGKILL', maxBuffer: 32 * 1024 * 1024,
    }, (error, bytes) => {
      if (signal.aborted) return reject(signal.reason);
      if (error || bytes.length < 44 || bytes.toString('ascii', 0, 4) !== 'RIFF' || bytes.toString('ascii', 8, 12) !== 'WAVE') {
        resolve({ status: error?.killed ? 504 : 503, error: '로컬 일본어 목소리를 준비하지 못했습니다. 잠시 뒤 다시 시도해 주세요.' });
        return;
      }
      resolve({ bytes });
    });
    child.stdin.on('error', () => { /* execFile reports early exit. */ });
    child.stdin.end(JSON.stringify({ spoken, marker }), 'utf8');
  });
}

function synthesize(spoken, signal, marker = false) {
  const lane = lanes.reduce((a, b) => a.count <= b.count ? a : b);
  if (lane.count >= 6) return { status: 429, error: '음성 합성 중입니다. 잠시 뒤 다시 시도해 주세요.' };
  lane.count++;
  const result = lane.tail.then(() => render(spoken, signal, marker));
  lane.tail = result.then(() => {}, () => {}).finally(() => { lane.count--; });
  return result;
}

export function localJapaneseSpeech() {
  return existsSync(ready) && existsSync(python) ? synthesize : undefined;
}
