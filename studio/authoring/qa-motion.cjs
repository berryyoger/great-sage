const assert = require('node:assert/strict');
const { join } = require('node:path');
const { chromium } = require('playwright');
const { apple, pastry, sound, checkIllustrationPlans, checkIllustrationFrames } = require('./qa-illustrations.cjs');
const { fan, checkModelPlans, checkModelFrames, checkViewFollowup } = require('./qa-3d.cjs');
const { checkComparisonFrames } = require('./qa-comparisons.cjs');
const { checkScenePlate } = require('./qa-scene-plate.cjs');

const address = process.argv[2] || 'http://127.0.0.1:3000/';
const speechFixture = join(__dirname, '../../assets/eclipse-condition.mp3');
const focus = index => ({ action: 'focus', from: index, to: index });
const trace = (from, to) => ({ action: 'trace', from, to });
const compare = (from, to) => ({ action: 'compare', from, to });

const river = {
  question: '빗물과 눈이 녹은 물은 어디로 가?',
  cues: [
    ['雨水も雪解け水も流れます。', '빗물과 눈 녹은 물은 모두 흐릅니다.'],
    ['雨水の一部は川に入ります。', '빗물 일부는 강으로 흘러갑니다.'],
    ['川には水が集まります。', '강에는 여러 곳에서 물이 모입니다.'],
  ],
  scene: {
    type: 'diagram',
    nodes: [
      { label: '빗물', shape: 'circle', symbol: 'droplet', cue: 0 },
      { label: '눈 녹은 물', shape: 'circle', symbol: 'droplet', cue: 0 },
      { label: '강', shape: 'rect', cue: 1 },
    ],
    edges: [
      { from: 0, to: 1, directed: false, label: '물' },
      { from: 0, to: 2, directed: true, label: '흐름' },
    ],
    beats: [compare(0, 1), trace(0, 2), focus(2)],
  },
};
const folding = {
  question: '종이접기는 어떻게 시작해?',
  cues: [['正方形を用意します。', '정사각형 종이를 고릅니다.'], ['半分に折ります。', '종이를 반으로 접습니다.']],
  scene: { type: 'sequence', labels: ['종이 고르기', '반으로 접기'], beats: [focus(0), trace(0, 1)] },
};
const fabrics = {
  question: '면과 모직은 각각 어디서 와?',
  cues: [['綿は植物、ウールは羊の毛です。', '면은 목화에서, 양모는 양의 털에서 얻습니다.']],
  scene: { type: 'compare', labels: ['면', '양모'], beats: [compare(0, 1)] },
};
const thanks = {
  question: '도와줘서 고마워.',
  cues: [['どういたしまして。', '천만에요.']],
  scene: { type: 'focus', labels: ['천만에요'], beats: [focus(0)] },
};

function report(example) {
  const cues = example.cues.map(([ja, ko]) => ({ ja, ko }));
  const headline = cues[0].ko;
  return { kind: 'answer', headline, details: [], spoken: cues.map(cue => cue.ko).join(' '),
    cues: [{ ja: '解。', ko: '해.' }, ...cues], scene: { ...example.scene, cueCount: cues.length } };
}

// Sample the actual player clock against the rendered subtitle, SVG paint and
// tracer position. Only the two external services are replaced with fixtures.
function observeFrames() {
  window.motionFrames = [];
  function sample() {
    const stage = document.getElementById('stage');
    const scene = stage?.querySelector('[data-scene][data-action]');
    if (scene && document.body.dataset.cue === 'body' && stage.getClientRects().length) {
      const { cue, action, from, to } = scene.dataset;
      const tracer = scene.querySelector('[data-edge="' + from + '-' + to + '"] [data-tracer]');
      const symbolDetail = scene.querySelector('[data-node="' + from + '"] [data-symbol] path:last-of-type');
      const emphasis = index => Number(scene.querySelector('[data-node="' + index + '"] [data-emphasis]')?.getAttribute('opacity'));
      const subtitle = document.getElementById('subtitle');
      const text = document.createRange();
      text.selectNodeContents(subtitle);
      const captionLines = Array.from(text.getClientRects());
      const stageBox = stage.getBoundingClientRect();
      const inside = (r, box) => r.left >= box.left - 1 && r.right <= box.right + 1 &&
        r.top >= box.top - 1 && r.bottom <= box.bottom + 1;
      const viewport = { left: 0, right: innerWidth, top: 0, bottom: innerHeight };
      const labelBoxes = [...scene.querySelectorAll('text')]
        .filter(el => el.checkVisibility({ visibilityProperty: true, opacityProperty: true }))
        .map(el => el.getBoundingClientRect()).filter(r => r.width > 0);
      const artwork = scene.querySelector('[data-illustration], [data-model3d]')?.dataset.action || scene.dataset.soundShot || scene.dataset.pastryShot;
      window.motionFrames.push({
        caption: subtitle.textContent, cue: Number(cue), action, from: Number(from), to: Number(to),
        nativeMaterial: scene.dataset.nativeMaterial,
        evidence: [...scene.querySelectorAll('[data-evidence-index]')].map(el => Number(el.dataset.evidenceIndex)),
        firstEmphasis: emphasis(from), secondEmphasis: emphasis(to),
        hasTracer: Boolean(tracer), tracer: tracer?.getAttribute('transform'), opacity: Number(tracer?.getAttribute('opacity')),
        symbols: [...scene.querySelectorAll('[data-symbol]')].map(el => el.getAttribute('data-symbol')),
        symbolPaint: symbolDetail?.getAttribute('stroke-dashoffset') ?? symbolDetail?.getAttribute('transform'),
        fits: captionLines.length > 0 && (Boolean(artwork) || labelBoxes.length > 0) &&
          captionLines.every(r => inside(r, viewport)) && labelBoxes.every(r => inside(r, stageBox) && inside(r, viewport)) &&
          labelBoxes.every(label => captionLines.every(line => label.bottom <= line.top + 1)),
        artwork,
      });
    }
    requestAnimationFrame(sample);
  }
  requestAnimationFrame(sample);
}

async function exercise(page, example, reduced) {
  await page.evaluate(() => { window.motionFrames.length = 0; });
  await page.locator('#text-toggle').click();
  await page.locator('#input').fill(example.question);
  await page.locator('#input').press('Enter');
  await page.locator('#subtitle').getByText(example.cues[0][1], { exact: true }).waitFor();
  await page.waitForFunction(() => document.body.dataset.view === 'idle' && !document.getElementById('subtitle').textContent);
  const frames = await page.evaluate(() => window.motionFrames);
  assert.equal(await page.locator('#stage > *').count(), 0, 'Scene should be cleared after playback');
  if (example.scene.shots) {
    for (const [i, shot] of example.scene.shots.entries()) {
      const clause = frames.filter(frame => frame.caption === example.cues[i][1]);
      assert.ok(clause.length && clause.every(frame => frame.cue === i && frame.artwork === (shot.action || shot)),
        'Displayed artwork did not match ' + example.cues[i][1]);
      assert.ok(clause.every(frame => frame.fits), 'Clipped visible artwork label or caption during ' + example.cues[i][1]);
    }
    return;
  }
  const native = frames.filter(f => f.nativeMaterial);
  if (native.length) {
    assert.equal(new Set(native.map(f=>f.nativeMaterial)).size,3,'Short answer repeated a visual instead of three native compositions');
    for (const f of native) {
      if (f.nativeMaterial === 'source') assert.deepEqual(f.evidence,[f.from]);
      if (f.nativeMaterial === 'destination') assert.deepEqual(f.evidence,[f.to]);
      if (f.nativeMaterial === 'relationship') assert.deepEqual(f.evidence,[f.from,f.to]);
    }
  }
  for (const [i, { action, from, to }] of example.scene.beats.entries()) {
    const clause = frames.filter(frame => frame.caption === example.cues[i][1]);
    assert.ok(clause.length, 'No rendered frames for ' + example.cues[i][1]);
    assert.ok(clause.every(frame => frame.cue === i && frame.action === action && frame.from === from && frame.to === to),
      'A visual beat did not match its subtitle in ' + example.question);
    assert.ok(clause.every(frame => frame.fits), 'A caption or diagram label was clipped or overlapping in ' + example.question);
    if (example.scene.nodes?.[from]?.symbol) {
      const states = new Set(clause.map(frame => frame.symbolPaint).filter(value => value != null));
      assert.ok(reduced ? states.size === 1 : states.size > 2, 'Unexpected motion on a semantic symbol');
    }
    if (action !== 'trace') {
      assert.ok(clause.some(frame => frame.firstEmphasis > 0 && frame.secondEmphasis > 0), 'Expected highlighted subjects');
    } else if (reduced) {
      const connected = clause.filter(frame => !['source','destination'].includes(frame.nativeMaterial));
      assert.ok(connected.length && connected.every(frame => frame.hasTracer && frame.opacity === 0), 'Moving tracer in reduced-motion playback');
    } else {
      assert.ok(new Set(clause.filter(frame => frame.opacity > 0).map(frame => frame.tracer)).size > 2,
        'No moving tracer on the requested connection');
    }
  }
  const symbols = (example.scene.nodes || []).map(node => node.symbol).filter(Boolean);
  assert.deepEqual(frames.at(-1).symbols, symbols);
}

async function checkDeviceCueBoundary(page) {
  const result = await page.evaluate(async scene => {
    const { mountStage } = await import('/stage.js');
    const host = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    document.body.appendChild(host);
    const stage = mountStage(host);
    try {
      // Device speech can report 100% just before the pause that separates
      // two utterances. Their normalized positions match across the pause.
      return [0, 1].map(cue => {
        stage.show(scene, .5, .5, cue);
        return Number(host.querySelector('[data-cue]').dataset.cue);
      });
    } finally { stage.destroy(); host.remove(); }
  }, report(folding).scene);
  assert.deepEqual(result, [0, 1], 'Motion advanced before the next spoken cue');
}

async function checkGeneratedPlans() {
  const { mock } = require('node:test');
  const { handleApi } = await import('../../api.js');
  const examples = [
    {
      question: 'HTTP와 HTTPS의 차이는?',
      cues: [['HTTPは通信規約です。', 'HTTP는 통신 규약입니다.'],
        ['HTTPSは通信を暗号化します。', 'HTTPS는 통신을 암호화합니다.'],
        ['HTTPとHTTPSはウェブで使われます。', 'HTTP와 HTTPS는 모두 웹에서 사용합니다.']],
      scene: { type: 'compare', labels: ['HTTPの暗号化なし', 'HTTPSの暗号化あり'], beats: [focus(0), focus(0), focus(0)] },
      expectedLabels: ['HTTP', 'HTTPS'],
      expected: [focus(0), focus(1), compare(0, 1)],
    },
    {
      question: '마이크로 들어간 소리는 어떻게 스피커까지 갈까?',
      cues: [['マイクが音を拾います。', '마이크가 소리를 받습니다.'],
        ['音を電気信号に変えます。', '마이크가 소리를 전기 신호로 변환합니다.'],
        ['スピーカーが信号を音に戻します。', '스피커가 신호를 다시 소리로 바꿉니다.']],
      scene: { type: 'diagram', nodes: ['마이크', '전기 신호', '스피커'].map((label, cue) => ({ label, cue, shape: 'rect' })),
        edges: [{ from: 0, to: 1, directed: true, label: null }, { from: 1, to: 2, directed: true, label: null }],
        beats: [focus(0), focus(1), trace(0, 1)] },
      expected: [focus(0), trace(0, 1), trace(1, 2)],
    },
  ];
  for (const { question, cues, scene, expected, expectedLabels } of examples) {
    const modelAnswer = { kind: 'answer', headline: question, details: [], cues: cues.map(([ja, ko]) => ({ ja, ko })), scene };
    const upstream = mock.method(globalThis, 'fetch', async (url, options) => {
      assert.equal(new URL(url).pathname, '/v1/chat/completions');
      assert.equal(JSON.parse(options.body).messages.at(-1).content, question);
      return Response.json({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(modelAnswer) } }] });
    });
    try {
      const request = new Request('http://localhost/api/ask', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question }) });
      const response = await handleApi(request, { OPENAI_API_KEY: 'test-fixture' });
      assert.equal(response.status, 200);
      assert.equal(upstream.mock.callCount(), 1);
      const plan = (await response.json()).scene;
      assert.deepEqual(plan.beats, expected, question);
      if (expectedLabels) assert.deepEqual(plan.labels, expectedLabels, question);
    } finally { upstream.mock.restore(); }
  }
  console.log('API resolved overlapping comparison names and the next narrated edge');
}

(async () => {
  await checkGeneratedPlans();
  await checkIllustrationPlans();
  await checkModelPlans();
  const launch = process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : { channel: 'chrome' };
  const browser = await chromium.launch({ ...launch, headless: true, args: ['--mute-audio'] });
  try {
    for (const [width, height, reduced, examples] of [[1440, 900, false, [river, thanks, apple, sound, fan]],
      [390, 844, true, [river, folding, fabrics, pastry, fan]]]) {
      const page = await browser.newPage({ viewport: { width, height }, reducedMotion: reduced ? 'reduce' : 'no-preference' });
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      try {
        await page.route('**/api/status', route => route.fulfill({ json: { configured: true } }));
        await page.route('**/api/scene-image', route => route.fulfill({ status: 503 }));
        await page.route('**/api/speak', route => route.fulfill({ path: speechFixture, contentType: 'audio/mpeg' }));
        await page.route('**/api/ask', route => {
          const sample = examples.find(item => item.question === route.request().postDataJSON().question);
          return sample ? route.fulfill({ json: report(sample) }) : route.abort();
        });
        await page.goto(address);
        if (!reduced) await checkDeviceCueBoundary(page);
        await checkIllustrationFrames(page, reduced);
        await checkModelFrames(page, reduced);
        await checkComparisonFrames(page);
        await page.evaluate(observeFrames);
        for (const sample of examples) await exercise(page, sample, reduced);
        if (!reduced) await checkViewFollowup(page);
        assert.deepEqual(errors, []);
        console.log(width + '×' + height + ' ' + examples.map(item => item.scene.type).join(', ') + ' passed');
      } finally { await page.close(); }
    }
    await checkScenePlate(browser, address);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
