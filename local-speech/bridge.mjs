import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const file = relative => fileURLToPath(new URL(relative, import.meta.url));
const python = file(process.platform === 'win32' ? '../.local-tts/venv/Scripts/python.exe' : '../.local-tts/venv/bin/python');
const ready = file('../.local-tts/ready');
const script = file('synthesize.py');
const cache = new Map();
const cacheLimit = 16 * 1024 * 1024;
let cacheBytes = 0;
const queue = [];
let running = false, engine, idleTimer;

function cached(key) {
  const bytes = cache.get(key);
  if (!bytes) return;
  cache.delete(key);
  cache.set(key, bytes);
  return { bytes };
}

function remember(key, bytes) {
  if (bytes.length > cacheLimit) return;
  while (cacheBytes + bytes.length > cacheLimit) {
    const oldest = cache.keys().next().value;
    cacheBytes -= cache.get(oldest).length;
    cache.delete(oldest);
  }
  cache.set(key, bytes);
  cacheBytes += bytes.length;
}

function startEngine() {
  const child = spawn(python, ['-I', script, '--stream'], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
  const lines = createInterface({ input: child.stdout, crlfDelay: Infinity });
  const current = { child, replies: lines[Symbol.asyncIterator]() };
  child.on('error', () => lines.close());
  child.stdin.on('error', () => lines.close());
  child.once('close', () => { if (engine === current) engine = undefined; });
  return current;
}

function stopEngine(force = false) {
  if (!engine) return;
  const { child } = engine;
  engine = undefined;
  child.stdin.end();
  if (force) child.kill('SIGKILL');
}

async function render(job) {
  const { key, signal } = job;
  signal.throwIfAborted();
  const hit = cached(key);
  if (hit) return hit;
  const current = engine ||= startEngine();
  const stop = () => stopEngine(true);
  signal.addEventListener('abort', stop, { once: true });
  try {
    current.child.stdin.write(key + '\n');
    const { value } = await current.replies.next();
    signal.throwIfAborted();
    const bytes = Buffer.from(value || '', 'base64');
    if (bytes.length < 44 || bytes.toString('ascii', 0, 4) !== 'RIFF' || bytes.toString('ascii', 8, 12) !== 'WAVE') {
      stopEngine(true);
      return { status: 503, error: '로컬 일본어 음성을 합성하지 못했습니다.' };
    }
    remember(key, bytes);
    return { bytes };
  } finally {
    signal.removeEventListener('abort', stop);
  }
}

async function drain() {
  if (running) return;
  running = true;
  clearTimeout(idleTimer);
  try {
    while (queue.length) {
      const job = queue.shift();
      job.signal.removeEventListener('abort', job.cancelQueued);
      try { job.resolve(await render(job)); }
      catch (error) { job.reject(error); }
    }
  } finally {
    running = false;
    // Keep the dictionary and ONNX sessions for a burst of clauses, then
    // release native CPU threads and model memory between conversations.
    idleTimer = setTimeout(stopEngine, 2000).unref();
  }
}

async function synthesize(spoken, callerSignal, marker = false) {
  callerSignal.throwIfAborted();
  const key = JSON.stringify({ spoken, marker });
  const hit = cached(key);
  if (hit) return hit;
  if (queue.length >= 12) return { status: 429, error: '음성 합성 중입니다. 잠시 뒤 다시 시도해 주세요.' };
  const deadline = AbortSignal.timeout(180_000);
  const signal = AbortSignal.any([callerSignal, deadline]);
  try {
    return await new Promise((resolve, reject) => {
      const job = { key, signal, resolve, reject, cancelQueued() {
        const index = queue.indexOf(job);
        if (index !== -1) queue.splice(index, 1);
        reject(signal.reason);
      } };
      queue.push(job);
      signal.addEventListener('abort', job.cancelQueued, { once: true });
      void drain();
    });
  } catch (error) {
    if (!callerSignal.aborted && deadline.aborted) return { status: 504, error: '로컬 일본어 음성 준비 시간이 초과되었습니다.' };
    throw error;
  }
}

export function localJapaneseSpeech() {
  return existsSync(ready) && existsSync(python) ? synthesize : undefined;
}
