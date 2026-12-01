import { readFile, mkdir, writeFile, copyFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
process.chdir(fileURLToPath(new URL('.', import.meta.url)));
const entries = [
  ['/', 'index.html', 'text/html; charset=utf-8'],
  ['/style.css', 'style.css', 'text/css; charset=utf-8'],
  ...['app', 'orb', 'voice'].map(name => ['/' + name + '.js', name + '.js', 'text/javascript; charset=utf-8']),
];
const assets = {};
for (const [route, file, mediaType] of entries) assets[route] = [mediaType, await readFile(file, 'utf8')];
const api = await readFile('api.js', 'utf8');
const router = `
export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (path.startsWith('/api/')) return handleApi(request, env);
    const resource = Object.hasOwn(assets, path) && assets[path];
    if (!resource) return new Response('Not found', { status: 404 });
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response(null, { status: 405, headers: {Allow:'GET, HEAD'} });
    return new Response(request.method === 'HEAD' ? null : resource[1], { headers: {
      'Content-Type': resource[0], 'Cache-Control': 'no-cache', 'X-Content-Type-Options':'nosniff',
      'Referrer-Policy':'same-origin'
    }});
  }
};
`;
await mkdir('dist/server', { recursive: true });
await mkdir('dist/.openai', { recursive: true });
await writeFile('dist/server/index.js', api + '\nconst assets = ' + JSON.stringify(assets) + ';\n' + router);
await copyFile('.openai/hosting.json','dist/.openai/hosting.json');
