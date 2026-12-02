import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const pathFromHere = path => fileURLToPath(new URL(path, import.meta.url));
const python = pathFromHere(process.platform === 'win32' ? '../.local-stt/venv/Scripts/python.exe' : '../.local-stt/venv/bin/python');
const worker = pathFromHere('recognize.py');
const installed = pathFromHere('../.local-stt/ready');
const weights = pathFromHere('../.local-stt/model/model.bin');
let busy = false;

// Audio travels directly from the request to the decoder through stdin.
async function transcribe(file, extension, signal) {
  if (busy) return { status: 429, error: '다른 질문을 받아쓰는 중입니다. 잠시 뒤 다시 시도해 주세요.' };
  busy = true;
  let child;
  try {
    const bytes = Buffer.from(await file.arrayBuffer());
    signal.throwIfAborted();
    return await new Promise((resolve, reject) => {
      child = execFile(python, ['-I', worker, extension], {
        windowsHide: true, signal, timeout: 27_000, killSignal: 'SIGKILL', maxBuffer: 8192,
      }, (error, output) => {
        if (signal.aborted) { reject(signal.reason); return; }
        if (error) {
          const timeout = error.killed;
          resolve({ status: timeout ? 504 : 503, error: timeout ? '로컬 받아쓰기 시간이 초과됐습니다.' : '로컬 음성 인식기를 시작하지 못했습니다. 설치 상태를 확인해 주세요.' });
          return;
        }
        try { resolve(JSON.parse(output)); }
        catch { resolve({ status: 503, error: '로컬 음성 인식기의 응답을 읽지 못했습니다.' }); }
      });
      // An aborted execFile can invoke its callback before the child exits.
      child.once('close', () => { busy = false; });
      child.stdin.on('error', () => { /* execFile reports process failure. */ });
      child.stdin.end(bytes);
    });
  } finally { if (!child) busy = false; }
}

export function localTranscriber() {
  return existsSync(installed) && existsSync(python) && existsSync(weights) ? transcribe : undefined;
}
