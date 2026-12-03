import assert from 'node:assert/strict';
import { test } from 'node:test';
import { handleApi } from '../../api.js';

const brief = {
  question: '물이 어는 동안 부피가 왜 늘어나?',
  headline: '얼음의 격자',
  cues: ['물 분자 사이에 빈 공간이 생깁니다.'],
  subjects: ['물 분자', '얼음 격자'],
  layout: [{ x: 28, y: 50 }, { x: 72, y: 52 }],
};
const env = { OPENAI_API_KEY: 'test-token' };
// A one-pixel WebP, so the contract test can compare the actual binary body.
const pixel = 'UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEALmk0mk0iIiIiIgBoSygABc6zbAAA';
const imageResponse = () => Response.json({ data: [{ b64_json: pixel }] });
function request(body, config = env, signal) {
  const req = new Request('http://localhost/api/scene-image', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal,
  });
  return handleApi(req, config);
}

test('identical viewers receive one WebP, and orientation and project keys stay distinct', async t => {
  const rendered = [];
  const upstream = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, 'https://api.openai.com/v1/images/generations');
    rendered.push(JSON.parse(options.body));
    return imageResponse();
  });
  const [one, two] = await Promise.all([request(brief), request(brief)]);
  for (const result of [one, two, await request(brief)]) {
    assert.equal(result.status, 200);
    assert.equal(result.headers.get('Content-Type'), 'image/webp');
    assert.deepEqual(Buffer.from(await result.arrayBuffer()), Buffer.from(pixel, 'base64'));
  }
  assert.equal(upstream.mock.callCount(), 1);
  assert.equal(rendered[0].size, '1536x1024');
  const portrait = await request({ ...brief, orientation: 'portrait' });
  assert.equal(portrait.status, 200);
  assert.equal(rendered[1].size, '1024x1536');
  assert.deepEqual(JSON.parse(rendered[1].prompt.split('\n').at(-1)).subjects, [
    { name: '물 분자', x: 28, y: 50 }, { name: '얼음 격자', x: 72, y: 52 },
  ]);
  assert.equal((await request(brief, { OPENAI_API_KEY: 'second-test-token' })).status, 200);
  assert.equal(upstream.mock.callCount(), 3);
});

test('a section plate identifies the exterior and interior from the named subjects', async t => {
  const section = { shell: '화산 외관', interior: '화산 내부' };
  const input = { ...brief, question: '화산 내부를 단면으로 보여줘', subjects: Object.values(section), section };
  t.mock.method(globalThis, 'fetch', async (_, options) => {
    const prompt = JSON.parse(options.body).prompt;
    assert.deepEqual(JSON.parse(prompt.split('\n').at(-1)).section, section);
    return imageResponse();
  });
  assert.equal((await request(input)).status, 200);
});

test('a second shot is composed for its clause and cached separately from the overview', async t => {
  const input = { ...brief, cues: ['찬 표면에 물방울이 맺힙니다.', '작은 물방울끼리 합쳐집니다.'],
    subjects: ['유리잔', '물방울'] };
  const insert = { cue: 1, subject: 1 };
  const prompts = [];
  t.mock.method(globalThis, 'fetch', async (_, options) => {
    prompts.push(JSON.parse(options.body).prompt);
    return imageResponse();
  });
  assert.equal((await request(input)).status, 200);
  assert.equal((await request({ ...input, insert })).status, 200);
  assert.equal((await request({ ...input, insert })).status, 200);
  assert.equal(prompts.length, 2);
  const overview = JSON.parse(prompts[0].split('\n').at(-1));
  assert.deepEqual(overview.narration, input.cues);
  assert.equal(overview.subjects[0].x, input.layout[0].x);
  const detail = JSON.parse(prompts[1].split('\n').at(-1));
  assert.deepEqual(detail, { subject: '물방울', caption: input.cues[1] });
  for (const omitted of [input.question, input.headline, input.cues[0], input.subjects[0], 'breathing room', 'whole narration']) {
    assert.ok(!prompts[1].includes(omitted), 'Detail prompt should omit overview context: ' + omitted);
  }
  assert.match(prompts[1], /extreme close-up/i);
});

test('invalid inputs and absent configuration are handled before generation', async t => {
  const upstream = t.mock.method(globalThis, 'fetch', async () => assert.fail('Unexpected upstream call'));
  for (const invalid of [{ question: 'x'.repeat(2001) }, { cues: [] }, { cues: ['x'.repeat(1801)] },
    { cues: ['x'.repeat(900), 'y'.repeat(900)] }, { subjects: [{}] },
    { insert: { cue: 12, subject: 0 } }, { cues: ['a', 'b'], insert: { cue: 1, subject: -1 } }]) {
    assert.equal((await request({ ...brief, ...invalid })).status, 400);
  }
  assert.equal((await request(brief, {})).status, 503);
  assert.equal(upstream.mock.callCount(), 0);
});

test('unreadable or oversized output is not cached and bad layout adds no anchors', async t => {
  const input = { ...brief, headline: '재시도', layout: [{ x: 3, y: 5 }] };
  let attempt = 0;
  t.mock.method(globalThis, 'fetch', async (_, options) => {
    assert.deepEqual(JSON.parse(JSON.parse(options.body).prompt.split('\n').at(-1)).subjects,
      [{ name: '물 분자' }, { name: '얼음 격자' }]);
    attempt++;
    if (attempt === 1) return Response.json({ data: [{ b64_json: 'bXl0ZXh0' }] });
    if (attempt === 2) return new Response('large', { headers: { 'Content-Length': 10000000 } });
    return imageResponse();
  });
  assert.equal((await request(input)).status, 502);
  assert.equal((await request(input)).status, 502);
  assert.equal((await request(input)).status, 200);
  assert.equal(attempt, 3);
});

test('cancelling the last viewer stops upstream and permits retry', async t => {
  const input = { ...brief, headline: '취소' };
  const started = Promise.withResolvers();
  let attempt = 0;
  t.mock.method(globalThis, 'fetch', async (_, options) => {
    attempt++;
    if (attempt > 1) return imageResponse();
    started.resolve(options.signal);
    return new Promise((_, reject) => options.signal.addEventListener('abort',
      () => reject(options.signal.reason), { once: true }));
  });
  const controller = new AbortController();
  const pending = request(input, env, controller.signal);
  const upstreamSignal = await started.promise;
  controller.abort();
  await pending;
  assert.ok(upstreamSignal.aborted);
  assert.equal((await request(input)).status, 200);
});
