import { readFile, readdir, mkdir, writeFile, copyFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
process.chdir(fileURLToPath(new URL('.', import.meta.url)));

const resources = {};
const scripts = ['app', 'orb', 'voice', 'presets', 'stage', 'scenes', 'celestial', 'diagram', 'semantic-symbol',
  'illustration', 'illustration-materials', 'material-scene', 'material-film', 'storyboard', 'pastry-cutaway', 'sound-cutaway', 'flat-scene', 'reference-photos',
  'playback', 'phrase-ending', 'sound-design', 'speech-dynamics', 'speech-markers', 'captions', 'record-question', 'device-voice'];
for (const [file, type] of [
  ['index.html', 'text/html; charset=utf-8'], ['style.css', 'text/css; charset=utf-8'],
  ...scripts.map(name => [name + '.js', 'text/javascript; charset=utf-8']),
]) {
  resources[file === 'index.html' ? '/' : '/' + file] = {type, text:await readFile(file,'utf8')};
}
const media = {mp3:'audio/mpeg', wav:'audio/wav', svg:'image/svg+xml', zip:'application/zip', png:'image/png',
  jpg:'image/jpeg', jpeg:'image/jpeg', webp:'image/webp'};
async function includeAsset(directory, file) {
  const type = media[file.split('.').pop()];
  if (!type) throw new Error('Unsupported asset: ' + file);
  const bytes = await readFile(directory + '/' + file);
  resources['/assets/' + file] = type === 'image/svg+xml'
    ? { type, text:bytes.toString('utf8') }
    : { type, data:bytes.toString('base64'), size:bytes.byteLength };
}
for (const entry of await readdir('assets', { withFileTypes: true })) {
  if (entry.isFile()) await includeAsset('assets', entry.name);
}
for (const file of await readdir('assets/references')) {
  if (/\.(?:webp|jpe?g|png|svg)$/i.test(file)) await includeAsset('assets', 'references/' + file);
}
for (const file of ['sun.png', 'moon.png', 'earth.png']) await includeAsset('studio/authoring/film/assets', file);

function serveResource(request, path) {
  const asset = Object.hasOwn(resources, path) && resources[path];
  if (!asset) return new Response('Not found', {status:404});
  if (request.method !== 'GET' && request.method !== 'HEAD') return new Response(null, {status:405, headers:{Allow:'GET, HEAD'}});
  const headers = new Headers({'Content-Type':asset.type,'Cache-Control':'no-cache','X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin'});
  if (asset.type === 'application/zip') headers.set('Content-Disposition', 'attachment; filename="sage-vector-sources.zip"');
  if (asset.text !== undefined) return new Response(request.method === 'HEAD' ? null : asset.text, {headers});
  const size = asset.size;
  let from = 0, to = size - 1, status = 200;
  const range = request.headers.get('Range');
  headers.set('Accept-Ranges','bytes');
  if (range && request.method === 'GET') {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (match && (match[1] || match[2])) {
      from = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
      to = match[1] && match[2] ? Math.min(to, Number(match[2])) : to;
      if (from > to || from >= size) return new Response(null, {status:416, headers:{'Content-Range':'bytes */' + size}});
      headers.set('Content-Range', 'bytes ' + from + '-' + to + '/' + size);
      status = 206;
    }
  }
  headers.set('Content-Length', String(to - from + 1));
  if (request.method === 'HEAD') return new Response(null, {headers});
  const binary = atob(asset.data);
  const bytes = new Uint8Array(to - from + 1);
  for (let i=0; i<bytes.length; i++) bytes[i] = binary.charCodeAt(i + from);
  return new Response(bytes, {headers,status});
}

const api = await readFile('api.js', 'utf8');
const handler = `export default {fetch(request, env) {
  const path = new URL(request.url).pathname;
  if (path === '/assets/prism.svg') return Response.redirect(new URL('/assets/sage.svg', request.url), 308);
  return path.startsWith('/api/') ? handleApi(request, env) : serveResource(request, path);
}};`;
await mkdir('dist/server', {recursive:true});
await copyFile('speech-markers.js', 'dist/server/speech-markers.js');
await copyFile('flat-scene.js', 'dist/server/flat-scene.js');
await mkdir('dist/.openai', {recursive:true});
await writeFile('dist/server/index.js', [api, 'const resources = ' + JSON.stringify(resources) + ';', serveResource.toString(), handler].join('\n'));
await copyFile('.openai/hosting.json','dist/.openai/hosting.json');
