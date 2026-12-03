const assert = require('node:assert/strict');
const outline = 'M 50 26 C 25 9 9 31 18 64 Q 29 94 49 82 Q 73 96 84 57 C 96 28 73 11 50 26 Z';
const shot = (action, subject, other = subject) => ({ action, subject, other });

const apple = {
  question: '사과를 도마에 올려 잘랐을 때 단면은 어떻게 보여?',
  cues: [['赤いりんごです。', '빨간 사과입니다.'], ['まな板に載せます。', '도마에 사과를 올립니다.'],
    ['切ると中に種が見えます。', '자르면 속에 씨가 보입니다.']],
  scene: { type: 'illustration', subjects: [
    { name: '사과', pictograph: '🍎', x: 20, y: 38, size: 46, shapes: [{ path: outline, fill: '#ce4237' }] },
    { name: '도마', pictograph: '', x: 73, y: 66, size: 52, shapes: [{ path: 'M 3 45 L 80 31 L 98 57 L 18 73 Z', fill: '#c28a51' }] },
    { name: '사과 단면', pictograph: '', x: 20, y: 38, size: 46, shapes: [{ path: outline, fill: '#efdb97' },
      { path: 'M 49 58 Q 46 38 55 40 Q 65 53 49 58 Z', fill: '#794635' }] },
  ], shots: [shot('reveal', 0), shot('move', 0, 1), shot('cutaway', 0, 2)] },
};
const pastry = {
  question: '붕어빵을 반으로 자르면 단면이 어때?',
  cues: [['魚の形です。', '겉면에는 비늘무늬가 있습니다.'], ['半分に切ります。', '반으로 자릅니다.'],
    ['中にあんこが見えます。', '안쪽에 팥소가 보입니다.']],
  scene: { type: 'pastry-cutaway', shots: ['exterior', 'cut', 'inside'] },
};
const sound = {
  question: '소리는 공기 속에서 어떻게 전달돼?',
  cues: [['振動板が動きます。', '스피커의 진동판이 움직입니다.'], ['空気の圧力が変わります。', '공기 압력이 변합니다.'],
    ['鼓膜が振動します。', '고막이 진동합니다.']],
  scene: { type: 'sound-cutaway', shots: ['source', 'medium', 'ear'] },
};
const falling = {
  question: '잎에 맺힌 물방울은 왜 아래로 떨어져?',
  cues: [['水滴が落ちます。', '잎에서 떨어진 물방울은 아래로 내려갑니다.']],
  scene: { type: 'illustration', subjects: [
    { name: '물방울', pictograph: '💧', x: 57, y: 33, size: 22, shapes: [
      { path: 'M 50 8 C 45 29 19 49 23 65 C 23 90 74 96 79 65 C 82 46 59 23 50 8 Z', fill: '#8ccbdc' }] },
    { name: '잎', pictograph: '', x: 37, y: 30, size: 35, shapes: [
      { path: 'M 8 19 Q 71 9 91 64 C 63 78 24 79 8 19 Z', fill: '#62894d' }] },
  ], shots: [shot('fall', 0)] },
};

// Check the schema sent to the model, and the geometry and indices accepted
// back through the public API. Only the upstream model request is stubbed.
async function checkIllustrationPlans() {
  const { mock } = require('node:test');
  const { handleApi } = await import('../../api.js');
  async function ask(example, scene) {
    const model = { headline: example.cues[0][1], kind: 'answer', details: [], scene,
      cues: example.cues.map(([ja, ko]) => ({ ja, ko })) };
    const upstream = mock.method(globalThis, 'fetch', async (_url, options) => {
      const { json_schema: schema } = JSON.parse(options.body).response_format;
      const plan = schema.schema.properties.scene;
      assert.equal(schema.strict, true);
      assert.deepEqual(plan.properties.type.enum, [example.scene.type]);
      assert.equal(plan.additionalProperties, false);
      return Response.json({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(model) } }] });
    });
    try {
      const request = new Request('http://localhost/api/ask', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: example.question }) });
      const response = await handleApi(request, { OPENAI_API_KEY: 'test-fixture' });
      assert.equal(response.status, 200);
      return (await response.json()).scene;
    } finally { upstream.mock.restore(); }
  }
  for (const example of [apple, sound, pastry, falling]) {
    const result = await ask(example, example.scene);
    assert.deepEqual(result, { ...example.scene, cueCount: example.cues.length });
  }
  const malformed = structuredClone(apple.scene);
  malformed.subjects.unshift({ ...malformed.subjects[0], pictograph: '🍎🍎', shapes: [{ path: 'not geometry', fill: '#112233' }] });
  malformed.subjects[1].shapes.push({ path: outline, fill: 'url(other)' }, { path: 'M 0 0 L 300 50', fill: '#112233' });
  malformed.shots = [shot('reveal', 1), shot('move', 1, 2), shot('cutaway', 1, 3)];
  const repaired = await ask(apple, malformed);
  assert.deepEqual(repaired.subjects, apple.scene.subjects);
  assert.deepEqual(repaired.shots, apple.scene.shots);
  const blank = await ask(apple, { ...malformed, subjects: malformed.subjects.slice(0, 1) });
  assert.equal(blank.type, 'focus');
  const glyph = await ask(apple, { ...apple.scene, subjects: [{ ...apple.scene.subjects[0], name: '고슴도치', pictograph: '🦔', shapes: [] }] });
  assert.equal(glyph.type, 'illustration');
  assert.deepEqual(glyph.subjects[0].shapes, []);
  assert.equal(glyph.subjects[0].pictograph, '🦔');
}

// Seek through the same stage the player uses. Equal positions on opposite
// sides of a speech pause must still display the actual spoken cue.
async function checkIllustrationFrames(page, reduced) {
  const examples = [apple, pastry, sound, falling].map(({ scene, cues }) => ({ ...scene, cueCount: cues.length }));
  await page.evaluate(async ({ examples, reduced }) => {
    const { mountStage } = await import('/stage.js');
    const host = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    host.style.cssText = 'position:fixed;left:0;top:0;width:100vw;height:80vh;visibility:hidden';
    document.body.append(host);
    const stage = mountStage(host);
    const check = (condition, why) => { if (!condition) throw new Error(why); };
    const attr = (selector, name) => host.querySelector(selector).getAttribute(name);
    function sample(scene, cue, t) {
      const p = (cue + t) / scene.cueCount;
      stage.show(scene, p, p, cue);
      const expected = scene.shots[cue];
      check(attr('[data-scene]', 'data-action') === (expected.action || expected), 'Shot skipped its speech boundary');
      check(host.viewBox.baseVal.width === (innerWidth < 520 ? 400 : 720), 'Wrong responsive viewport');
    }
    try {
      const [apple, pastry, sound, falling] = examples;
      sample(apple, 0, 1);
      const outer = '[data-prop="0"]';
      check(!host.querySelector('text, [data-node], [data-edge]'), 'A diagram was drawn over the artwork');
      sample(apple, 1, 0);
      const start = attr(outer, 'transform');
      sample(apple, 1, .8);
      check((start !== attr(outer, 'transform')) === !reduced, 'Unexpected movement of the apple');
      sample(apple, 2, .5);
      const windowWidth = Number(attr('clipPath rect', 'width'));
      check(reduced ? windowWidth === 0 : windowWidth > 0 && windowWidth < 116, 'The outer skin did not open');
      sample(apple, 2, 1);
      check(attr(outer, 'opacity') === '0' && attr('[data-prop="2"]', 'opacity') === '1', 'The seed was not exposed');
      const bounds = host.querySelector('[data-prop="2"] path').getBoundingClientRect();
      const frame = host.getBoundingClientRect();
      check(bounds.width > frame.width * .15 && bounds.left >= frame.left && bounds.right <= frame.right &&
        bounds.top >= frame.top && bounds.bottom <= frame.bottom, 'Apple cross-section was too small or clipped');

      // Real model failure: rectangles for the apple and its flesh. Preserve the
      // rectangular chopping board while supplying the peel, flesh and two pips.
      const boxy = structuredClone(apple);
      const box = 'M 10 10 H 90 V 90 H 10 Z';
      for (const subject of boxy.subjects) subject.shapes = [{ path: box, fill: subject.shapes[0].fill }];
      sample(boxy, 2, 1);
      check(attr(outer, 'data-artwork') === 'pome-exterior' && attr('[data-prop="2"]', 'data-artwork') === 'pome-section',
        'Boxy apple did not become an exterior and cross-section');
      check(attr('[data-prop="1"] path', 'd') === box, 'A rectangular chopping board should retain its silhouette');
      const section = host.querySelector('[data-prop="2"]');
      const pips = [...section.querySelectorAll('path[transform*="rotate"]')];
      check(section.querySelectorAll('path').length >= 6 && pips.length >= 2 &&
        pips[0].getAttribute('transform') !== pips[1].getAttribute('transform'), 'Separate flesh and seeds were not rendered');

      // One sentence may supply a shell and flesh, or just the fruit section.
      // Both need to establish the whole fruit before cutting on animated playback.
      const inside = boxy.subjects[2];
      for (const single of [
        { ...boxy, cueCount: 1, shots: [{ action:'cutaway', subject:0, other:2 }] },
        { ...boxy, cueCount: 1, subjects: [inside], shots: [{ action:'detail', subject:0, other:0 }] },
      ]) {
        const opacity = type => Number(attr('[data-artwork="pome-' + type + '"]', 'opacity'));
        sample(single, 0, .06);
        check(opacity('exterior') === (reduced ? 0 : 1) && opacity('section') === (reduced ? 1 : 0),
          'Single-clause cut did not establish its shell');
        sample(single, 0, .59);
        if (!reduced) check(opacity('exterior') > 0 && opacity('section') > 0, 'Single-clause cut skipped the opening');
        sample(single, 0, 1);
        check(opacity('section') === 1 && opacity('exterior') === 0, 'Single-clause cut did not finish on its interior');
      }
      for (const direction of ['fall', 'rise']) {
        const vertical = structuredClone(falling);
        vertical.shots[0].action = direction;
        if (direction === 'rise') vertical.subjects[0].y = 72;
        const pos = index => {
          const b = host.querySelector('[data-prop="' + index + '"] path').getBoundingClientRect();
          return { x: b.left + b.width/2, y: b.top + b.height/2 };
        };
        sample(vertical, 0, 0);
        check(attr(outer + ' path', 'd') === falling.subjects[0].shapes[0].path, 'Freeform droplet silhouette lost');
        const from = pos(0), leaf = pos(1);
        sample(vertical, 0, 1);
        const to = pos(0), background = pos(1);
        check(Math.hypot(leaf.x-background.x,leaf.y-background.y) < .2, 'Stationary leaf followed the moving subject');
        const travel = (to.y-from.y) * (direction === 'fall' ? 1 : -1);
        check(Math.abs(from.x-to.x) < 1 && (reduced ? Math.abs(travel) < .2 : travel > 20),
          'Unexpected vertical motion for ' + direction);
      }
      const simpleGlyph = { type:'illustration', cueCount:1, shots:[{ action:'reveal', subject:0, other:0 }],
        subjects:[{ name:'고슴도치', pictograph:'🦔', x:50, y:50, size:50, shapes:[] }] };
      sample(simpleGlyph, 0, 1);
      check(attr('[data-prop]', 'data-artwork') === 'pictograph' &&
        Boolean(host.querySelector('[data-prop] image, [data-prop] text')), 'A supported pictograph with no paths was lost');

      sample(pastry, 0, 1);
      check(attr('[data-section]', 'opacity') === '0', 'The pastry exposed filling before the cut');
      sample(pastry, 1, 0);
      const cutStart = attr('[data-section]', 'transform');
      sample(pastry, 1, .6);
      check((cutStart !== attr('[data-section]', 'transform')) === !reduced, 'Unexpected pastry cutting motion');
      sample(pastry, 2, 1);
      check(attr('[data-section]', 'opacity') === '1' && attr('[data-scene]', 'data-pastry-shot') === 'inside', 'Filling missing');

      sample(sound, 0, 1);
      sample(sound, 1, 0);
      const field = '[data-sound-view="medium"]';
      const probe = t => {
        sample(sound, 1, t);
        return [...host.querySelectorAll(field+' [data-air-column]')].map(col=>col.transform.baseVal.getItem(0).matrix.e);
      };
      // One period of the membrane is 1/1.75 cue. During a quarter period
      // a crest travels two columns; the same air column returns after a period.
      const a = probe(.2), quarter = probe(.2 + .25 / 1.75), period = probe(.2 + 1 / 1.75);
      check(a.length > 8 && a.every((x, i) => Math.abs(x-period[i]) < .03), 'Air did not return to local positions');
      check(a.slice(0,-2).every((x,i)=>Math.abs(x-quarter[reduced?i:i+2])<.03), 'Air compression travelled in the wrong direction');
      check(a.some((x,i)=>Math.abs(x-quarter[i]) > 1) === !reduced, 'Unexpected pressure-wave motion');
      sample(sound, 2, .8);
      check(attr('[data-sound-view="ear"]', 'visibility') === 'visible' && host.querySelector('[data-diaphragm="ear"]'), 'Eardrum missing');
      for (const [type, shot, attribute, count] of [
        ['pastry-cutaway', 'exterior', 'data-pastry-material', 1],
        ['pastry-cutaway', 'inside', 'data-pastry-material', 1],
        ['pastry-cutaway', 'cut', 'data-pastry-material', 1],
        ['sound-cutaway', 'medium', 'data-sound-material', 1],
        ['sound-cutaway', 'source', 'data-sound-material', 2],
      ]) {
        const scene = { type, cueCount:count, shots:Array(count).fill(shot) };
        const views = new Set();
        for (const p of [.12,.53,.88]) {
          stage.show(scene,p,p,Math.floor(p*count));
          views.add(attr('[data-scene]', attribute));
        }
        check(views.size === 3, type+' repeated a material in a short '+shot+' explanation');
      }
      for (const [type, attribute, expected] of [
        ['eclipse','data-eclipse-shot',['alignment','shadow','observation']],
        ['balance','data-balance-shot',['scale','grams','kilogram']],
      ]) {
        const scene={type}, visible=[];
        for (const p of (type==='eclipse'?[.09,.40,.78]:[.22,.61,.9])) {
          stage.show(scene,p,p,Math.floor(p*2));
          const layer=host.querySelector('[data-scene]');
          const plates=[...layer.querySelectorAll(':scope > [data-plate]')].filter(el=>el.getAttribute('display')!=='none');
          check(plates.length===1, type+' must cut between independent, full-stage materials');
          visible.push(plates[0].dataset.plate);
          check(layer.getAttribute(attribute)===expected[visible.length-1], 'Unexpected '+type+' material');
        }
        check(new Set(visible).size===3,type+' shifted a single view instead of presenting new evidence');
      }
    } finally { stage.destroy(); host.remove(); }
  }, { examples, reduced });
}

module.exports = { apple, pastry, sound, checkIllustrationPlans, checkIllustrationFrames };
