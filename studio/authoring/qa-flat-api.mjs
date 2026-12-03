import assert from 'node:assert/strict';
import test from 'node:test';
import { handleApi } from '../../api.js';
import { planMaterials } from '../../storyboard.js';

const blade = { name: '선풍기 날개', x: 50, y: 50, size: 62, pictograph: '',
  shapes: [{ path: 'M50 50 Q40 10 78 8 Q95 27 50 50 Z', fill: '#CDD8DE' }] };
const fanLines = [
  ['モーターが羽根を回します。', '탁상 선풍기는 모터로 날개를 돌립니다.'],
  ['軸は羽根の中心につながっています。', '모터 축이 날개 중심에 결합되어 있습니다.'],
  ['羽根が空気を前に送ります。', '기울어진 날개가 공기를 앞으로 보냅니다.'],
];
const fanArt = [
  '탁상 선풍기의 전체 프레임 안에 모터와 날개가 놓인 모습의 정면 사진',
  '탁상 선풍기 날개 중심과 모터 축의 결합부를 옆에서 본 단면도',
  '탁상 선풍기 출구 앞에 놓인 가벼운 리본이 바람에 앞으로 휘어진 현장 사진',
];
const fanScene = { type: 'illustration', subjects: [blade], shots: fanArt.map((visual, index) => ({
  action: index ? 'detail' : 'reveal', subject: 0, other: 0, visual,
})) };

async function ask(t, question, lines, scene, history = []) {
  const cues = lines.map(([ja, ko]) => ({ ja, ko }));
  const report = { kind: 'answer', headline: cues[0].ko, details: [], cues, scene };
  let payload;
  const upstream = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, 'https://api.openai.com/v1/chat/completions');
    payload = JSON.parse(options.body);
    return Response.json({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(report) } }] });
  });
  try {
    const input = new Request('http://localhost/api/ask', { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ question, history }) });
    const response = await handleApi(input, { OPENAI_API_KEY: 'test-fixture' });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.doesNotMatch(JSON.stringify(payload.response_format), /model3d|worldSpine|threeQuarter/);
    assert.equal(payload.messages.at(-1).content, question);
    return { result, payload, schema: payload.response_format.json_schema.schema.properties.scene };
  } finally { upstream.mock.restore(); }
}

test('a physical mechanism and an explicit model request both plan cue-specific 2D evidence', async t => {
  for (const question of ['탁상 선풍기 날개는 어떻게 회전해?', '탁상 선풍기를 3D로 돌려서 보여줘.']) {
    const { result, schema } = await ask(t, question, fanLines, fanScene);
    assert.deepEqual(schema.properties.type.enum, ['illustration']);
    assert.ok(schema.properties.shots.items.required.includes('visual'));
    const shots = planMaterials(result.scene, result.cues.slice(1));
    assert.equal(shots.length, 3);
    assert.deepEqual(shots.map(shot => shot.visual), fanArt);
    assert.deepEqual(shots.map(shot => shot.title), fanLines.map(([, ko]) => ko));
  }
});

test('a satellite viewpoint follow-up carries its history and preserves the requested face in archived plans', async t => {
  const history = [{ question: '인공위성의 태양 전지판은 어디에 붙어 있어?', answer: '인공위성 본체에 붙은 경첩으로 연결돼요.' }];
  const old = { type: 'model3d', objects: [{ name: '인공위성 태양 전지판', parts: [{ shape: 'box' }] }],
    shots: [{ action: 'orbit', view: 'front', subject: 0, other: 0 }] };
  const { result, payload, schema } = await ask(t, '그러면 그걸 뒤에서 보여줘.', [
    ['裏面の支持枠が見えます。', '태양 전지판 뒤를 지탱하는 틀이 보입니다.'],
  ], old, history);
  assert.deepEqual(schema.properties.type.enum, ['illustration']);
  assert.deepEqual(payload.messages.slice(-3, -1), [
    { role: 'user', content: history[0].question }, { role: 'assistant', content: history[0].answer },
  ]);
  assert.equal(result.scene.type, 'illustration');
  assert.deepEqual(result.scene.subjects.map(subject => subject.name), ['인공위성 태양 전지판']);
  const shots = planMaterials(result.scene, result.cues.slice(1));
  assert.equal(shots.length, 3);
  assert.ok(shots.every(shot => /후면에서 관찰한 인공위성 태양 전지판/u.test(shot.visual)));
  assert.doesNotMatch(JSON.stringify(result.scene), /model3d|orbit|parts/);
});

test('an internal cutaway stays with its caption when the planner lists the shots out of order', async t => {
  const shots = fanScene.shots.map((shot, i) => ({ ...shot, caption: fanLines[i][1] }));
  const shuffled = { ...fanScene, shots: [shots[0], shots[2], shots[1]] };
  const { result, schema } = await ask(t, '탁상 선풍기 날개의 작동 원리는?', fanLines, shuffled);
  assert.ok(schema.properties.shots.items.required.includes('caption'));
  assert.deepEqual(result.scene.shots.map(shot => shot.visual), fanArt);
  const missing = { ...fanScene, shots: [shots[0], shots[1], shots[1]] };
  const recovered = await ask(t, '탁상 선풍기의 작동 구조는?', fanLines, missing);
  assert.equal(recovered.result.scene.shots[2].visual, undefined);
});

test('a multi-view legacy report keeps the view spoken in each clause', async t => {
  const old = { type: 'model3d', objects: [{ name: '원기둥', parts: [] }],
    shots: Array(2).fill({ action: 'orbit', view: 'front', subject: 0 }) };
  const { result, schema } = await ask(t, '원기둥을 위와 옆에서 보면 어떻게 달라?', [
    ['真上から見ると円です。', '위에서 보면 둥근 원입니다.'],
    ['横から見ると長方形です。', '옆에서 보면 직사각형입니다.'],
  ], old);
  assert.deepEqual(schema.properties.type.enum, ['illustration']);
  assert.match(result.scene.shots[0].visual, /바로 위에서/u);
  assert.match(result.scene.shots[1].visual, /측면에서/u);
});

test('the requested viewing direction reaches the 2D image even if the shot description omits it', async t => {
  let imagePrompt;
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    imagePrompt = JSON.parse(options.body).prompt;
    return Response.json({ data: [{ b64_json: 'UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEALmk0mk0iIiIiIgBoSygABc6zbAAA' }] });
  });
  const body = { question: '그 인공위성을 뒤에서 보여줘.', headline: '인공위성 지지 구조',
    cues: ['전지판을 받치는 틀이 보입니다.'], subjects: ['인공위성 전지판'],
    shot: { cue: 0, subject: 0, role: 'evidence', visual: '전지판의 지지 프레임 접사' } };
  const request = new Request('http://localhost/api/scene-image', { method: 'POST',
    headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const response = await handleApi(request, { OPENAI_API_KEY: 'test-fixture' });
  assert.equal(response.status, 200);
  assert.equal(JSON.parse(imagePrompt.split('\n').at(-1)).view, 'back');
});

test('a stale motor cutaway cannot become the source for the next sentence about airflow', async t => {
  let brief;
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    brief = JSON.parse(JSON.parse(options.body).prompt.split('\n').at(-1));
    return Response.json({ data: [{ b64_json: 'UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEALmk0mk0iIiIiIgBoSygABc6zbAAA' }] });
  });
  const body = { question: '탁상 선풍기는 어떻게 작동해?', headline: '선풍기가 만드는 바람',
    cues: ['모터의 고정자와 회전자는 자기장으로 날개를 돌립니다.', '날개가 공기를 밀어 바람이 나옵니다.'],
    subjects: ['탁상 선풍기', '모터 내부 단면'],
    shot: { cue: 1, subject: 1, role: 'result', action: 'detail', visual: '모터의 고정자와 회전자 자기장 형성, 날개와 회전자의 관계 설명.' } };
  const request = new Request('http://localhost/api/scene-image', { method: 'POST',
    headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const response = await handleApi(request, { OPENAI_API_KEY: 'test-fixture' });
  assert.equal(response.status, 200);
  assert.deepEqual(brief, { role: 'result', caption: body.cues[1], subject: '탁상 선풍기' });
});

test('a text-only follow-up and open-ended questions have appropriate schemas', async t => {
  const fact = { type: 'focus', labels: ['인공위성'] };
  const lines = [['人工衛星です。', '인공위성입니다.']];
  const text = await ask(t, '인공위성을 일본어로 뭐라고 해? 글로만 알려줘.', lines, fact);
  assert.deepEqual(text.schema.properties.type.enum, ['focus']);
  assert.equal(text.result.scene.type, 'focus');
  const general = await ask(t, '방금 말한 단어가 무슨 뜻이야?', lines, fact);
  assert.ok(general.schema.anyOf.some(format => format.properties.type.enum.includes('illustration')));
  assert.equal(general.result.scene.type, 'focus');
});
