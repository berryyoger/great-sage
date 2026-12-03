const assert = require('node:assert/strict');
const { join } = require('node:path');
const { apple } = require('./qa-illustrations.cjs');

const bodies = apple.cues.slice(0, 2).map(([ja, ko]) => ({ ja, ko }));
const report = {
  kind: 'answer', headline: '도마 위의 사과', spoken: bodies.map(cue => cue.ko).join(' '), details: [],
  cues: [{ ja: '解。', ko: '해.' }, ...bodies],
  scene: { ...apple.scene, cueCount: bodies.length, shots: apple.scene.shots.slice(0, bodies.length) },
};

async function ask(page, question) {
  await page.keyboard.press('/');
  await page.locator('#input').fill(question);
  await page.locator('#input').press('Enter');
}

async function checkCameraCuts(page, reduced) {
  const result = await page.evaluate(async scene => {
    const { mountStage, narrationCut } = await import('/stage.js');
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    document.body.append(svg);
    const stage = mountStage(svg);
    try {
      const plate = { width: 1000, height: 700, url: '/assets/moon.png', title: '구도 검사' };
      const cut = narrationCut({}, { duration: 5, voicedEnd: 4.7, pauses: [.42] });
      function view(at) {
        stage.show(scene, at, at / scene.shots.length, 0, plate, cut);
        return svg.querySelector('[data-illustration]').viewBox.baseVal;
      }
      const wide = view(.1).width;
      const before = view(.419).width;
      const box = view(.43);
      const after = [box.x, box.y, box.width, box.height];
      const detail = { action: 'detail', subject: 0, other: 0 };
      const repeated = { ...scene, cueCount: 3, shots: [scene.shots[0], detail, detail] };
      const sizes = [1, 2].map(cue => {
        stage.show(repeated, .5, (cue + .1) / 3, cue, plate);
        return svg.querySelector('[data-illustration]').viewBox.baseVal.width;
      });
      return { cut, wide, before, after, sizes,
        shortCut: narrationCut({}, { duration: 2, voicedEnd: 1.7, pauses: [.5] }) };
    } finally { stage.destroy(); svg.remove(); }
  }, report.scene);
  assert.equal(result.cut, .42);
  assert.equal(result.shortCut, null);
  assert.equal(result.wide, 1000);
  assert.equal(result.before, 1000);
  assert.ok(result.sizes[0] < result.wide && result.sizes[1] === result.wide,
    'The following same-subject clause must re-establish the larger scene');
  const [left, top, width, height] = result.after;
  if (reduced) assert.deepEqual(result.after, [0, 0, 1000, 700]);
  else {
    assert.ok(width >= 500 && width <= 800, 'The pause should cut to a materially different detail');
    const { x, y } = report.scene.subjects[0];
    assert.ok(left <= x * 10 && left + width >= x * 10 && top <= y * 7 && top + height >= y * 7);
    assert.ok(left >= 0 && top >= 0 && left + width <= 1000 && top + height <= 700);
  }
}

async function checkScenePlate(browser, address) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const requests = [];
  let answer = report;
  let speechRequests = 0;
  let holdImage;
  try {
    const png = await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = 64;
      canvas.height = 96;
      const ctx = canvas.getContext('2d');
      return ['#ab3b20', '#276d83'].map(color => {
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, 64, 96);
        return canvas.toDataURL('image/png').split(',')[1];
      });
    });
    await page.route('**/api/status', route => route.fulfill({ json: { configured: true } }));
    await page.route('**/api/ask', route => route.fulfill({ json: answer }));
    await page.route('**/api/speak', route => {
      speechRequests++;
      return route.fulfill({ path: join(__dirname, '../../assets/eclipse-condition.mp3'), contentType: 'audio/mpeg' });
    });
    await page.route('**/api/scene-image', async route => {
      const body = route.request().postDataJSON();
      requests.push(body);
      if (holdImage) await holdImage.promise;
      await route.fulfill({ contentType: 'image/png', body: Buffer.from(png[body.insert ? 1 : 0], 'base64') });
    });
    await page.goto(address);
    await checkCameraCuts(page, false);
    const plate = page.locator('#stage [data-scene-image]');
    const replay = page.locator('#replay-scene');
    const caption = text => page.locator('#subtitle').getByText(text, { exact: true });
    await ask(page, apple.question);
    await page.locator('#answer-glyph').waitFor();
    assert.ok(!await plate.isVisible(), 'Opening 解 must precede the illustration');
    await caption(bodies[0].ko).waitFor();
    await plate.waitFor();
    assert.equal(requests[0].orientation, 'portrait');
    assert.deepEqual(requests[0].subjects, apple.scene.subjects.map(subject => subject.name));
    assert.deepEqual(requests[0].cues, bodies.map(cue => cue.ko));
    const size = await plate.evaluate(image => {
      const box = image.getBoundingClientRect();
      return { w: box.width, h: box.height, bottom: box.bottom,
        captionTop: document.getElementById('subtitle').getBoundingClientRect().top };
    });
    assert.ok(size.w > 300 && size.h > size.w * 1.4 && size.bottom <= size.captionTop,
      'Portrait art must use the stage and leave room for the Korean caption');

    await caption(bodies[1].ko).waitFor();
    const appleProp = page.locator('#stage [data-illustration][data-action="move"] [data-prop="0"]');
    await appleProp.waitFor();
    assert.ok(!await plate.isVisible(), 'The still must give way to the narrated movement');
    const firstPose = await appleProp.getAttribute('transform');
    await page.waitForFunction(pose => {
      const prop = document.querySelector('#stage [data-illustration][data-action="move"] [data-prop="0"]');
      return prop && prop.getAttribute('transform') !== pose;
    }, firstPose);
    await replay.waitFor();
    assert.ok(await replay.isEnabled());
    const firstSpeechRequests = speechRequests;
    assert.ok(firstSpeechRequests > 0);
    await replay.click();
    await page.locator('#answer-glyph').waitFor();
    await caption(bodies[0].ko).waitFor();
    assert.ok(await plate.isVisible());
    assert.equal(requests.length, 1, 'Replay should reuse the same image');
    assert.equal(speechRequests, firstSpeechRequests, 'Replay should use the prepared sound');

    holdImage = Promise.withResolvers();
    await ask(page, apple.question);
    await replay.waitFor();
    assert.ok(!await replay.isEnabled(), 'Completed narration can wait for its late image');
    assert.ok(!await plate.isVisible());
    holdImage.resolve();
    await plate.waitFor();
    assert.ok(await replay.isEnabled());
    await replay.click();
    await caption(bodies[0].ko).waitFor();
    assert.ok(await plate.isVisible(), 'Late art should be present on narrated replay');
    assert.equal(requests.length, 2);

    holdImage = Promise.withResolvers();
    const pending = page.waitForRequest(request => new URL(request.url()).pathname === '/api/scene-image');
    await ask(page, apple.question);
    await pending;
    await ask(page, '일식은 왜 일어나?');
    holdImage.resolve();
    await caption('달이 태양과 지구 사이에 들어와').waitFor();
    assert.ok(await page.locator('#stage [data-scene="eclipse"]').isVisible());
    assert.ok(!await plate.isVisible(), 'A cancelled image must not replace the new scene');
    assert.equal(requests.length, 3, 'The authored eclipse should use its original artwork');

    const [ja, ko] = apple.cues[2];
    answer = { ...report, spoken: ko, cues: [report.cues[0], { ja, ko }],
      scene: { ...apple.scene, cueCount: 1, shots: [apple.scene.shots[2]] } };
    holdImage = undefined;
    await ask(page, apple.question);
    const sectionSelector = 'body[data-state="speaking"] #stage [data-action="cutaway"] image[data-scene-image]';
    const section = page.locator(sectionSelector);
    await page.locator(sectionSelector + '[mask]').waitFor();
    assert.deepEqual(requests.at(-1).section, { shell: '사과', interior: '사과 단면' });
    const edgeSelector = '#stage linearGradient[id^="section-wipe-"]';
    const edge = await page.locator(edgeSelector).getAttribute('y1');
    await page.waitForFunction(({ selector, edge }) => document.querySelector(selector)?.getAttribute('y1') !== edge,
      { selector: edgeSelector, edge });
    await page.locator(sectionSelector + ':not([mask])').waitFor();

    await page.emulateMedia({ reducedMotion: 'reduce' });
    await checkCameraCuts(page, true);
    await ask(page, apple.question);
    await caption(ko).waitFor();
    assert.ok(await section.isVisible() && !await section.getAttribute('mask'),
      'Reduced motion should show the full requested section at the start of its cue');

    answer = { ...report, scene: { ...report.scene, shots: [report.scene.shots[0],
      { action: 'detail', subject: 1, other: 1 }] } };
    await ask(page, '도마 위의 사과와 도마의 표면을 보여줘');
    const master = page.locator('image[data-image-role="overview"]');
    const insert = page.locator('image[data-image-role="insert"]');
    await caption(bodies[0].ko).waitFor();
    await master.waitFor();
    const masterSource = await master.getAttribute('href');
    await caption(bodies[1].ko).waitFor();
    await insert.waitFor();
    assert.notEqual(await insert.getAttribute('href'), masterSource, 'The second clause needs its own material');
    assert.equal(await insert.evaluate(el => el.parentElement.getAttribute('viewBox')), '0 0 64 96',
      'The independently framed insert must not be cropped again');
    assert.ok(!await master.isVisible(), 'Only the current reference should remain on screen');
  } finally {
    holdImage?.resolve();
    await page.close();
  }
}

module.exports = { checkScenePlate };
