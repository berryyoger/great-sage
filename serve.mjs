import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { parseArgs, parseEnv } from 'node:util';
import { localTranscriber } from './local-transcription/bridge.mjs';
import { localJapaneseSpeech } from './local-speech/bridge.mjs';

function runtimeConfig() {
  try {
    return { ...parseEnv(readFileSync(new URL('.env.local', import.meta.url), 'utf8')), ...process.env };
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return { ...process.env };
  }
}

const { values } = parseArgs({ options: { host: { type: 'string' }, port: { type: 'string' } } });
const startup = runtimeConfig();
const host = (values.host || startup.HOST || '127.0.0.1').replace(/^\[(.*)\]$/, '$1');
const port = Number(values.port ?? startup.PORT ?? 3000);
if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('포트는 0~65535 범위의 정수여야 합니다.');

await import('./build.mjs');
const { default: worker } = await import('./dist/server/index.js');

function hostLabel(name) {
  return name.includes(':') ? '[' + name.toLowerCase() + ']' : name.toLowerCase();
}

function localOrigin(request) {
  // Validate Host against the listener. A browser can reach loopback through
  // a DNS alias; only the local or explicitly configured site can use this API.
  const authority = request.headers.host?.toLowerCase();
  const localPort = request.socket.localPort;
  const names = ['localhost', '127.0.0.1', '::1', host, request.socket.localAddress];
  for (const name of names) {
    if (!name || name === '0.0.0.0' || name === '::') continue;
    const label = hostLabel(name.replace(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i, '$1'));
    if (authority === label + ':' + localPort || (localPort === 80 && authority === label)) {
      return 'http://' + authority;
    }
  }
  return null;
}

const server = createServer(async (incoming, outgoing) => {
  const origin = localOrigin(incoming);
  if (!origin) { outgoing.writeHead(403).end(); return; }
  if (!incoming.url?.startsWith('/') || incoming.url.startsWith('//') || incoming.url.includes('\\')) {
    outgoing.writeHead(400).end();
    return;
  }

  const controller = new AbortController();
  outgoing.once('close', () => { if (!outgoing.writableFinished) controller.abort(); });
  try {
    const options = { method: incoming.method, headers: incoming.headers, signal: controller.signal };
    if (!['GET', 'HEAD'].includes(incoming.method)) {
      Object.assign(options, { body: Readable.toWeb(incoming), duplex: 'half' });
    }
    const request = new Request(origin + incoming.url, options);
    const env = {};
    if (new URL(request.url).pathname.startsWith('/api/')) {
      Object.assign(env, runtimeConfig());
      env.localJapaneseSpeech = localJapaneseSpeech();
      const peer = incoming.socket.remoteAddress?.replace(/^::ffff:/i, '') || '';
      if (peer === '::1' || peer.startsWith('127.')) env.localTranscribe = localTranscriber();
    }
    const result = await worker.fetch(request, env);
    if (outgoing.destroyed) return;
    outgoing.writeHead(result.status, Object.fromEntries(result.headers));
    if (result.body) await pipeline(Readable.fromWeb(result.body), outgoing);
    else outgoing.end();
  } catch {
    if (!outgoing.headersSent && !outgoing.destroyed) outgoing.writeHead(500).end();
    else if (!outgoing.destroyed) outgoing.destroy();
  }
});

server.on('error', error => {
  console.error(error.code === 'EADDRINUSE' ? '이 포트를 이미 사용 중입니다. --port로 다른 포트를 지정해 주세요.' : error.message);
  process.exitCode = 1;
});
server.listen(port, host, () => {
  const browserHost = host === '0.0.0.0' ? '127.0.0.1' : host === '::' ? '::1' : host;
  console.log('대현자 실행 주소 http://' + hostLabel(browserHost) + ':' + server.address().port);
});
