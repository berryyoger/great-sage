import { createServer } from 'node:http';
import { Readable } from 'node:stream';
import './build.mjs';
const { default: worker } = await import('./dist/server/index.js');
const portOption = process.argv.findIndex(arg => arg === '--port');
const port = Number(process.env.PORT || (portOption >= 0 ? process.argv[portOption + 1] : 3000));
createServer(async (incoming, outgoing) => {
  try {
    const args = { method: incoming.method, headers: incoming.headers };
    if (!['HEAD','GET'].includes(incoming.method)) Object.assign(args, { body: Readable.toWeb(incoming), duplex: 'half' });
    const origin = incoming.headers.origin || 'http://' + (incoming.headers.host || 'localhost');
    const result = await worker.fetch(new Request(new URL(incoming.url, origin), args), process.env);
    outgoing.writeHead(result.status, Object.fromEntries(result.headers));
    if (result.body) Readable.fromWeb(result.body).pipe(outgoing); else outgoing.end();
  } catch { outgoing.writeHead(500).end(); }
}).listen(port, '0.0.0.0');
