const assert = require('node:assert/strict');

const shot = (action, subject = 0, other = subject, axis = 'y', view = 'threeQuarter') =>
  ({ action, subject, other, axis, view });
const part = (shape, color, at, size, rotate = [0, 0, 0]) => ({ shape, color, at, size, rotate });
const saturn = {
  type:'model3d', objects:[
    { name:'토성', parts:[part('ellipsoid', '#c96245', [0,0,0], [1.5,1.4,1.5])] },
    { name:'고리', parts:[part('torus', '#246cea', [0,0,0], [3.9,.09,3.9])] },
  ], shots:[shot('show',1,1,'y','top'),shot('show',1,1,'y','side')], cueCount:2,
};
const fan = {
  question: '탁상 선풍기의 날개와 받침대를 3D로 돌려서 보여줘.',
  cues: [
    ['台座にモーターが載っています。', '받침대 위에 모터가 있습니다.'],
    ['横から軸と羽根が見えます。', '옆에서 축과 날개가 보입니다.'],
    ['羽根が回ります。', '모터가 날개를 회전시킵니다.'],
  ],
  scene: { type: 'model3d', objects: [
    { name: '받침대와 모터', parts: [
      part('box', '#bb7148', [0, -1, 0], [2, .27, 1.5]),
      part('cylinder', '#ab806c', [0, -.32, -.25], [.34, 1.3, .34]),
      part('ellipsoid', '#c77b52', [0, .45, -.32], [.75, .76, 1]),
    ] },
    { name: '회전 날개', parts: [
      part('torus', '#6ce0e0', [0, .45, .4], [.55, .15, .55], [90, 0, 0]),
      part('wedge', '#4eafe0', [.48, .64, .4], [.94, .42, .25]),
      part('cone', '#72bfeb', [-.48, .26, .42], [.4, .94, .26], [0, 0, 110]),
      { ...part('lathe', '#e6b952', [0, .45, .56], [.28,.22,.28], [90,0,0]),
        profile: [[0,-1],[.85,-.7],[1,.1],[.6,.8],[0,1]] },
    ] },
  ], shots: [shot('show'), shot('orbit', 1, 1, 'y', 'side'), shot('spin', 1, 1, 'z')] },
};

// Exercise the public endpoint without billing or a dependency on model wording.
// The mock observes the actual schema and history sent to the upstream model.
async function checkModelPlans() {
  const { mock } = require('node:test');
  const { handleApi } = await import('../../api.js');
  const fact = { type: 'focus', labels: ['서울'] };
  const headline = '질문에 대한 핵심 답';
  async function ask(question, scene, history = [], cues = fan.cues) {
    let types;
    const model = { kind: 'answer', headline, details: [], scene,
      cues: cues.map(([ja, ko]) => ({ ja, ko })) };
    const upstream = mock.method(globalThis, 'fetch', async (_url, options) => {
      const { messages, response_format } = JSON.parse(options.body);
      const schema = response_format.json_schema.schema.properties.scene;
      types = (schema.anyOf || [schema]).flatMap(s => s.properties.type.enum);
      assert.equal(messages.at(-1).content, question);
      if (history.length) assert.ok(messages.some(m => m.role === 'assistant' && m.content === history.at(-1).answer));
      return Response.json({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(model) } }] });
    });
    try {
      const input = new Request('http://localhost/api/ask', { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ question, history }) });
      const response = await handleApi(input, { OPENAI_API_KEY: 'test-fixture' });
      assert.equal(response.status, 200);
      return { scene: (await response.json()).scene, types };
    } finally { upstream.mock.restore(); }
  }
  const explicit = await ask(fan.question, fan.scene);
  assert.deepEqual(explicit.types, ['model3d']);
  assert.deepEqual(explicit.scene, { ...fan.scene, cueCount: fan.cues.length,
    shots:[shot('show'),shot('highlight',1,1,'y','side'),shot('spin',1,1,'z')] });
  const formed = structuredClone(fan.scene);
  formed.objects[1].parts = [
    { ...part('sweep', '#ed8651', [0,0,0],[2,2,2]), spine:[[0,0,-.85,.45],[0,0,.85,.45]], hollow:true },
    { ...part('radial', '#69b6b2', [0,.5,0],[2.8,.45,2.8]), blades:5 },
  ];
  assert.deepEqual((await ask(fan.question, formed)).scene.objects[1].parts, formed.objects[1].parts);
  const history = [{ question: '탁상 선풍기는 무엇으로 이루어져?', answer: '모터와 날개, 받침대가 있습니다.' }];
  const again = await ask('그걸 3D로 보여줘.', fan.scene, history);
  assert.deepEqual(again.types, ['model3d']);
  const back = await ask('선풍기의 뒷면을 3D로 보여줘.', fan.scene);
  assert.ok(back.scene.shots.every(s => s.view === 'back'), 'Explicit camera direction was lost');
  const wrongCamera = structuredClone(saturn);
  wrongCamera.shots.forEach(s=>{s.view='side';});
  wrongCamera.objects[1].parts = [{ shape:'torus', color:'#246cea', at:[0,0,0],
    diameters:[3.9,3.9], thickness:.09, orientation:{plane:'front'} }];
  const angles = await ask('토성 고리를 위와 옆에서 보면 어떻게 다른지 3D로 보여줘.', wrongCamera, [], [
    ['上から見ると赤道面にある環は丸く見えます。','위에서 보면 적도면에 놓인 고리는 둥글게 보입니다.'],
    ['横から見ると細い線に見えます。','옆에서 보면 고리는 가느다란 선처럼 보입니다.'],
  ]);
  assert.deepEqual(angles.scene, saturn, 'A multi-angle request should follow the camera named by each line');

  const rings = [[.65,-.6],[1.15,-.25],[.94,.38],[.69,.8]];
  const worldSpine = [[.99,.38,0,.105],[1.5,.69,.06,.12],[1.8,.34,.14,.155],
    [1.85,-.12,.13,.14],[1.56,-.47,.06,.13],[1.19,-.25,0,.1]];
  const vessel = { type:'model3d', objects:[{name:'몸체와 손잡이', parts:[
    { shape:'lathe', color:'#906b48', at:[0,0,0], rotate:[0,0,0], rings },
    { shape:'sweep', color:'#a77050', worldSpine, hollow:false, course:'grip' },
  ]}], shots:[shot('show')] };
  const {scene: normalized} = await ask('주전자의 굽은 손잡이를 3D로 보여줘.', vessel, [],
    [['曲がった取っ手が胴体につきます。','굽은 손잡이가 몸체에 붙어 있습니다.']]);
  const [body,handle] = normalized.objects[0].parts;
  assert.equal(body.shape,'lathe');
  assert.equal(handle.shape,'sweep');
  const close = (a,b) => assert.ok(Math.abs(a-b)<1e-7, `Expected ${b}, got ${a}`);
  const thin = { shape:'sweep', color:'#c5bd95', worldSpine:[[-2,0,0,.025],[2,0,0,.035]], hollow:true, course:'path' };
  const tubing = { ...vessel, objects:[{name:'긴 관',parts:[thin]}] };
  const tube = (await ask('긴 관을 3D로 보여줘.', tubing)).scene.objects[0].parts[0];
  close(tube.spine[0][3]*tube.size[0]/2, .025);
  assert.equal(body.profile.length,rings.length);
  body.profile.forEach(([r,y],i)=>{
    close(r*body.size[0]/2,rings[i][0]);
    close(body.at[1]+y*body.size[1]/2,rings[i][1]);
  });
  assert.equal(handle.hollow,false);
  assert.equal(handle.worldScale,true);
  // Low tessellation emits each supplied centre without smoothing. Recover
  // radius and centre from the actual circular mesh, in assembly coordinates.
  const {buildSweep} = await import('../../model3d-shapes.js');
  const vertices = [];
  buildSweep(handle,8,position => vertices.push(position.map((v,k)=>handle.at[k]+v*handle.size[k]))-1,()=>{});
  worldSpine.forEach(([x,y,z,r],i)=>{
    const ring = vertices.slice(i*8,i*8+8);
    const center = [0,1,2].map(k=>ring.reduce((sum,p)=>sum+p[k],0)/ring.length);
    // The two joints enter the wall at the ring with the same elevation.
    // Interior control points keep the authored curve in world coordinates.
    const wall = rings.find(pair=>pair[1]===y)?.[0];
    if (i===0 || i===worldSpine.length-1) assert.ok(center[0]<=wall && center[0]>=wall-r);
    else close(center[0],x);
    close(center[1],y);
    close(center[2],z);
    ring.forEach(p=>close(Math.hypot(...p.map((v,k)=>v-center[k])),r));
  });
  const spatial = await ask('정육면체를 돌려서 반대쪽 면을 보여줘.', fan.scene);
  assert.ok(spatial.types.includes('model3d'));
  const flat = await ask('3D 말고 평면 그림으로 보여줘.', fact, history);
  assert.ok(!flat.types.includes('model3d') && flat.types.includes('illustration'));
  const short = await ask('대한민국의 수도는 어디야?', fact);
  assert.ok(short.types.includes('focus') && short.scene.type === 'focus');
  const abstract = await ask('기회비용은 무슨 뜻이야?', fact);
  assert.notDeepEqual(abstract.types, ['model3d']);
  const words = await ask('3D가 무슨 뜻인지 글로만 알려줘.', fact);
  assert.deepEqual(words.types, ['focus']);

  const comparison = '빨강 120g과 파랑 80g의 무게를 비교해줘.';
  const weights = { type:'quantity', unit:'g', entries:[{label:'빨강', value:120}, {label:'파랑', value:80}],
    shots:[{index:0}, {index:1}] };
  const weightCues = [['赤は120グラムです。','빨강은 120g입니다.'], ['青は80グラムです。','파랑은 80g입니다.']];
  const bars = await ask(comparison, weights, [], weightCues);
  assert.ok(bars.types.includes('quantity') && !bars.types.includes('model3d'), 'Inappropriate model for a numeric comparison');
  assert.deepEqual(bars.scene, { ...weights, cueCount:2 });
  const ungrounded = structuredClone(weights);
  ungrounded.entries[1].value = 250;
  assert.equal((await ask(comparison, ungrounded, [], weightCues)).scene.type, 'focus', 'Accepted an invented number');
  const swapped = { ...weights, entries:[{label:'빨강',value:80},{label:'파랑',value:120}] };
  assert.equal((await ask(comparison, swapped, [], weightCues)).scene.type, 'focus', 'Displayed measurements on the wrong subjects');
  const wrongUnit = { ...weights, unit:'kg' };
  assert.equal((await ask(comparison, wrongUnit, [], weightCues)).scene.type, 'focus', 'Accepted a different unit');

  const broken = structuredClone(fan.scene);
  broken.objects.unshift({ name: '누락된 부품', parts: [] });
  broken.objects[1].parts.push(part('unknown', '#000000', [0,0,0], [1,1,1]));
  broken.objects[1].parts.push({ ...part('lathe', '#00ff00', [0,0,0],[1,1,1]), profile:[[1,1],[.7,-1]] });
  broken.shots = [shot('show', 1), shot('separate', 2, 1), shot('not-an-action', 50)];
  const repaired = (await ask(fan.question, broken)).scene;
  assert.deepEqual(repaired.objects, fan.scene.objects);
  const { action, subject, other } = repaired.shots[1];
  assert.deepEqual([action, subject, other], ['separate', 1, 0]);
  assert.ok(repaired.shots.every(s => ['show','orbit','rotate','separate','approach','spin','highlight','section'].includes(s.action) &&
    repaired.objects[s.subject] && repaired.objects[s.other]));
  const unusable = await ask(fan.question, { ...broken, objects: [] });
  assert.equal(unusable.scene.type, 'focus');
  assert.ok(unusable.scene.labels.includes(headline), 'Missing answer when the model geometry is unusable');
}

async function checkModelFrames(page, reduced) {
  await page.evaluate(async ({ scene, saturn, reduced }) => {
    const { mountStage } = await import('/stage.js');
    const host = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    host.style.cssText = 'position:fixed;left:0;top:0;width:min(100vw,760px);height:70vh;visibility:hidden';
    document.body.append(host);
    const stage = mountStage(host);
    const buffer = document.createElement('canvas');
    const ctx = buffer.getContext('2d', { willReadFrequently: true });
    const check = (condition, message) => { if (!condition) throw new Error(message); };
    function frame(plan, index, withinCue) {
      const progress = (index + withinCue) / plan.cueCount;
      stage.show(plan, progress, progress, index);
      const el = host.querySelector('[data-model3d]');
      const canvas = el?.querySelector('canvas');
      check(canvas?.width > 0 && canvas.height > 0, 'Missing rendered 3D surface');
      check(el.dataset.action === plan.shots[index].action && Number(el.dataset.cue) === index, 'Wrong 3D cue at speech boundary');
      buffer.width = 104;
      buffer.height = Math.max(24, Math.round(104 * canvas.height / canvas.width));
      ctx.drawImage(canvas, 0, 0, buffer.width, buffer.height);
      const pixels = ctx.getImageData(0, 0, buffer.width, buffer.height).data;
      let count = 0, red = 0, blue = 0, touches = 0;
      let minX = buffer.width, maxX = 0, minY = buffer.height, maxY = 0;
      const shades = new Set();
      for (let i = 0; i < pixels.length; i += 4) {
        const [r,g,b,a] = pixels.subarray(i, i + 4);
        if (a < 120) continue;
        count++;
        if (r > g * 1.5 && r > b * 1.5) red++;
        if (b > r * 1.4 && b > g * 1.15) blue++;
        const x = i / 4 % buffer.width, y = Math.floor(i / 4 / buffer.width);
        minX = Math.min(minX, x); maxX = Math.max(maxX, x);
        minY = Math.min(minY, y); maxY = Math.max(maxY, y);
        if (x === 0 || y === 0 || x === buffer.width-1 || y === buffer.height-1) touches++;
        shades.add((r >> 3) * 1024 + (g >> 3) * 32 + (b >> 3));
      }
      check(count > 55 && touches === 0,
        `${plan.objects.map(o => o.name).join(' / ')} · ${el.dataset.action} · ${el.dataset.view} · cue ${index} t=${withinCue}: ${count} occupied samples, ${touches} on the viewport edge`);
      const center = 4 * (Math.round((minY + maxY) / 2) * buffer.width + Math.round((minX + maxX) / 2));
      return { pixels, red, blue, centerAlpha: pixels[center + 3], shades: shades.size };
    }
    function different(a, b) {
      let count = 0;
      for (let i = 0; i < a.pixels.length; i += 4) {
        const delta = Math.abs(a.pixels[i] - b.pixels[i]) + Math.abs(a.pixels[i+2] - b.pixels[i+2]) +
          Math.abs(a.pixels[i+3] - b.pixels[i+3]);
        if (delta > 24) count++;
      }
      return count;
    }
    try {
      const start = frame(scene, 1, .12), end = frame(scene, 1, .79);
      check(start.shades > 8, '3D model has no visible material shading');
      check(reduced ? different(start, end) === 0 : different(start, end) > 20, 'Unexpected projected motion on orbit');
      frame(scene, 2, .62);
      check(different(start, frame(scene, 1, .12)) === 0, 'Seeking the same shot should reconstruct exactly the same view');
      frame(scene, 1, 1);
      frame(scene, 2, 0);
      const ringTop = frame(saturn,0,1), ringSide = frame(saturn,1,1);
      check(ringTop.blue > 2*ringSide.blue && ringSide.blue > 5,
        `The ring should change from a disc to an edge in the narrated views: ${ringTop.blue} vs ${ringSide.blue} blue samples`);
      const shell = { name:'파란 외피', parts:[{ shape:'ellipsoid', color:'#266cdf', at:[0,0,0], size:[2.7,2.4,2.5], rotate:[0,0,0] }] };
      const inside = { name:'빨간 내부', parts:[{ shape:'box', color:'#e12d35', at:[0,0,0], size:[.55,.5,.54], rotate:[0,12,0] }] };
      const inspect = objects => frame({ type:'model3d', objects, cueCount:1, shots:[{action:'show',subject:0,other:0}] }, 0, .8);
      const study = { type:'model3d', objects:[shell], cueCount:1,
        shots:[{action:'show', subject:0, other:0, axis:'z', view:'front'}] };
      const samples=[.12,.59,.84].map(t=>{
        const image=frame(study,0,t);
        check(host.querySelector('[data-model3d]').dataset.view==='front', 'The requested 3D view changed');
        return image;
      });
      check(different(samples[0],samples[1])>20 && different(samples[1],samples[2])>20 &&
        different(samples[0],samples[2])>20, 'The same short-answer 3D surface was shown three times');
      check(inspect([inside]).red > 40, 'Missing red control object');
      for (const order of [[inside, shell], [shell, inside]]) {
        const view = inspect(order);
        check(view.blue > 80 && view.red === 0, 'The inner part was visible through its solid outer mesh');
      }
      const section = { type:'model3d', objects:[shell, inside], cueCount:3,
        shots:['show','section','show'].map(action=>({ action, subject:0, other:1, axis:'z', view:'front' })) };
      check(frame(section, 0, 1).red === 0, 'Section open before its cue');
      const exposed = frame(section, 1, 1);
      check(exposed.red > 5 && exposed.blue > 20, '3D section did not expose the internal part');
      check(frame(section, 2, 1).red === 0, 'Section plane leaked into the following shot');
      const pipe = hollow => ({
        type:'model3d', objects:[{name:'관',parts:[{shape:'sweep',at:[0,0,0],size:[2,2,2],rotate:[0,0,0],
          color:'#ed8651',spine:[[0,0,-.85,.45],[0,0,.85,.45]],hollow}]}], cueCount:1,
        shots:[{action:'show',subject:0,other:0,axis:'z',view:'front'}],
      });
      check(frame(pipe(true),0,1).centerAlpha < 10 && frame(pipe(false),0,1).centerAlpha > 240,
        'Looking along the pipe axis should reveal an opening only in the hollow mesh');
      const longTube = pipe(true);
      Object.assign(longTube.objects[0].parts[0], {size:[4,4,4], worldScale:true,
        spine:[[-1,0,0,.0125],[1,0,0,.0175]]});
      stage.show(longTube,.8,.8,0);
      check(Number(host.querySelector('canvas')?.dataset.triangles)>0, 'A long tube lost its small world-space bore');
      const rotor = {type:'model3d', objects:[{name:'날개',parts:[{shape:'radial',at:[0,0,0],size:[2.8,.45,2.8],
        rotate:[0,0,0],color:'#69b6b2',blades:5}]}], cueCount:1,
        shots:[{action:'spin',subject:0,other:0,axis:'y',view:'top'}] };
      const bladeA = frame(rotor,0,.23), bladeB = frame(rotor,0,.35);
      let bladePixels = 0;
      for (let i=3; i<bladeA.pixels.length; i+=4) {
        if ((bladeA.pixels[i]>128) !== (bladeB.pixels[i]>128)) bladePixels++;
      }
      check(reduced ? bladePixels === 0 : bladePixels > 15, 'Spinning blades should move the silhouette and the gaps between them');
      const unavailable = { type:'model3d', objects:[{ name:'선풍기 날개', parts:[] }], cueCount:1,
        shots:[{action:'show', subject:0, other:0, axis:'z', view:'front'}] };
      stage.show(unavailable, .5, .5, 0);
      check(!host.querySelector('canvas') && host.textContent.includes('선풍기 날개'),
        'Missing geometry should retain its actual subject on screen');
    } finally { stage.destroy(); host.remove(); }
  }, { scene: { ...fan.scene, cueCount: fan.cues.length }, saturn, reduced });
}

async function checkViewFollowup(page) {
  let generated = 0;
  const count = request => { if (new URL(request.url()).pathname === '/api/ask') generated++; };
  page.on('request', count);
  try {
    await page.locator('#text-toggle').click();
    await page.locator('#input').fill('그 모형을 뒤에서 보여줘.');
    await page.locator('#input').press('Enter');
    await page.locator('#subtitle').getByText('알겠습니다.', {exact:true}).waitFor();
    await page.waitForFunction(() => document.body.dataset.cue === 'body' &&
      document.querySelector('#stage [data-model3d]')?.dataset.view === 'back' &&
      document.querySelector('#subtitle')?.textContent.includes('뒤') &&
      document.querySelector('#subtitle .caption-pending'));
    const fullCaption = await page.locator('#subtitle').textContent();
    await page.waitForFunction(text => document.querySelector('#subtitle')?.textContent === text &&
      !document.querySelector('#subtitle .caption-pending'), fullCaption);
    assert.equal(generated, 0, 'A viewpoint-only follow-up regenerated the model');
    await page.waitForFunction(() => document.body.dataset.view === 'idle' && !document.querySelector('#subtitle').textContent);
  } finally { page.off('request', count); }
}

module.exports = { fan, checkModelPlans, checkModelFrames, checkViewFollowup };
