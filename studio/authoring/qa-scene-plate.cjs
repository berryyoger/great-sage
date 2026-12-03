const assert = require('node:assert/strict');
const { join } = require('node:path');
const { apple } = require('./qa-illustrations.cjs');

function answer(cues, shots) {
  const bodies = cues.map(([ja, ko]) => ({ ja, ko }));
  return { kind: 'answer', headline: bodies[0].ko, spoken: bodies.map(cue => cue.ko).join(' '), details: [],
    cues: [{ ja: '解。', ko: '해.' }, ...bodies], scene: { ...apple.scene, cueCount: bodies.length, shots } };
}

async function ask(page, question) {
  await page.keyboard.press('/');
  await page.locator('#input').fill(question);
  await page.locator('#input').press('Enter');
}

function observeMaterials() {
  window.materialSamples = [];
  const stage = document.querySelector('#stage');
  const samples = window.materialSamples;
  function sample() {
    if (document.body.dataset.state === 'speaking' && document.body.dataset.cue === 'body') {
      const active = stage.querySelector('[data-material-index]');
      if (active) {
        const image = [...stage.querySelectorAll('image[data-scene-image]')]
          .find(el => el.checkVisibility({ visibilityProperty:true, opacityProperty:true }));
        const motion = stage.querySelector('[data-material-motion]');
        const subtitle = document.querySelector('#subtitle');
        const box = image?.getBoundingClientRect();
        samples.push({ index: Number(active.dataset.materialIndex), image: image?.getAttribute('href'),
          caption: subtitle.textContent, role: image?.dataset.imageRole,
          position: image && [image.getAttribute('x'), image.getAttribute('y'), image.getAttribute('transform'), image.parentNode.getAttribute('viewBox')].join('/'),
          motion: motion?.outerHTML,
          captionClear: !box || box.bottom <= subtitle.getBoundingClientRect().top + 2 });
      }
    }
    requestAnimationFrame(sample);
  }
  requestAnimationFrame(sample);
}

async function checkScenePlate(browser, address) {
  const page = await browser.newPage({ viewport: { width:390, height:844 } });
  const requests = [], errors = [];
  const audio = join(__dirname, '../../assets/eclipse-condition.mp3');
  let configured = answer(apple.cues, apple.scene.shots), speechRequests = 0;
  let held, fail = new Set();
  try {
    const png = await page.evaluate(() => ['#ab3b20', '#276d83', '#3a8e42', '#664aa8', '#dcad51'].map((color, i) => {
      const canvas = document.createElement('canvas');
      canvas.width = 64; canvas.height = 96;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = color; ctx.fillRect(0, 0, 64, 96);
      ctx.fillStyle = 'white'; ctx.fillRect(3 + i * 7, 3, 12, 12);
      return canvas.toDataURL('image/png').split(',')[1];
    }));
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/api/status', route => route.fulfill({ json: { configured: true } }));
    await page.route('**/api/ask', route => route.fulfill({ json: configured }));
    await page.route('**/api/speak', route => {
      speechRequests++;
      return route.fulfill({ path: audio, contentType: 'audio/mpeg' });
    });
    await page.route('**/api/scene-image', async route => {
      const body = route.request().postDataJSON(), index = body.shot.index;
      requests.push(body);
      if (held) await held.promise;
      if (fail.has(index)) return route.fulfill({ status: 503 });
      return route.fulfill({ contentType: 'image/png', body: Buffer.from(png[index], 'base64') });
    });
    await page.addInitScript(() => {
      const nativeTimeout = window.setTimeout;
      window.setTimeout = function (fn, delay, ...args) {
        return nativeTimeout.call(window, fn, window.qaLateImages && delay === 35000 ? 180 : delay, ...args);
      };
    });
    await page.goto(address);
    await page.evaluate(observeMaterials);
    const replay = page.locator('#replay-scene');
    const glyph = page.locator('body[data-state=speaking][data-cue=kai] #answer-glyph');
    const image = page.locator('#stage image[data-scene-image]');
    async function clear() { await page.evaluate(() => { window.materialSamples.length = 0; }); }
    async function collect() {
      await page.waitForFunction(() => document.body.dataset.state === 'complete');
      return page.evaluate(() => window.materialSamples);
    }
    function verify(samples, batch) {
      const ordered = batch.slice().sort((a, b) => a.shot.index - b.shot.index);
      assert.equal(ordered.length, Math.max(3, configured.cues.length - 1));
      assert.deepEqual([...new Set(samples.map(s => s.index))], ordered.map(b => b.shot.index));
      const sources = new Set();
      for (const [i, body] of ordered.entries()) {
        assert.deepEqual(body.cues, configured.cues.slice(1).map(c => c.ko));
        assert.equal(body.orientation, 'portrait');
        const frames = samples.filter(s => s.index === i);
        assert.ok(frames.every(s => s.caption === body.cues[body.shot.cue]), 'A shot appeared under an unrelated subtitle');
        assert.ok(frames.every(s => s.captionClear), 'The art overlaps its subtitle');
        if (fail.has(i)) {
          assert.ok(frames.every(s => !s.image), 'A failed shot reused another photograph');
        } else {
          const photos = frames.filter(s => s.image);
          const source = photos[0]?.image;
          assert.ok(source?.startsWith('blob:') && !sources.has(source), 'Each shot needs a different decoded image');
          sources.add(source);
          assert.equal(new Set(photos.map(s => s.position)).size, 1, 'A photograph drifted under the narration');
        }
      }
      assert.equal(sources.size, ordered.length - fail.size);
    }

    await ask(page, apple.question);
    await glyph.waitFor();
    assert.equal(await page.locator('#subtitle').innerText(), '');
    assert.ok(!await image.isVisible());
    const first = await collect();
    verify(first, requests);
    assert.ok(new Set(first.filter(s => s.index === 0).map(s => s.motion)).size > 2,
      'The first source should include animation synchronized to its sentence');
    const initialSources = first.filter(f => f.image).map(f => f.image);
    const firstAudio = speechRequests;
    await clear();
    await replay.click();
    await glyph.waitFor();
    const repeated = await collect();
    assert.equal(requests.length, 3, 'Replay regenerated illustrations');
    assert.equal(speechRequests, firstAudio, 'Replay synthesized the same speech twice');
    assert.deepEqual([...new Set(repeated.filter(s => s.image).map(s => s.image))], [...new Set(initialSources)]);

    await page.emulateMedia({ reducedMotion: 'reduce' });
    configured = answer([apple.cues[2]], [apple.scene.shots[2]]);
    await clear();
    let start = requests.length;
    await ask(page, apple.question);
    await glyph.waitFor();
    const single = await collect();
    verify(single, requests.slice(start));
    assert.deepEqual(requests.slice(start).map(r => r.shot.role).sort(), ['context', 'mechanism', 'result']);
    for (const index of [0,1,2]) {
      assert.equal(new Set(single.filter(frame => frame.index === index).map(frame => frame.motion)).size, 1,
        'Reduced motion must hold the selected material still');
    }

    await page.emulateMedia({ reducedMotion: 'no-preference' });
    configured = answer(apple.cues.slice(0, 2), apple.scene.shots.slice(0, 2));
    fail = new Set([1]);
    await clear();
    start = requests.length;
    await ask(page, apple.question);
    await glyph.waitFor();
    verify(await collect(), requests.slice(start));

    fail = new Set([0,1,2]);
    await clear();
    start = requests.length;
    await ask(page, apple.question);
    await glyph.waitFor();
    verify(await collect(), requests.slice(start));

    fail.clear();
    await page.evaluate(() => { window.qaLateImages = true; });
    held = Promise.withResolvers();
    await clear();
    start = requests.length;
    await ask(page, apple.question);
    await glyph.waitFor();
    const late = await collect();
    assert.ok(late.every(s => !s.image), 'Narration should survive a slow image provider');
    assert.deepEqual([...new Set(late.map(s => s.index))], [0,1,2]);
    held.resolve();
    await image.waitFor();
    await clear();
    await replay.click();
    await glyph.waitFor();
    verify(await collect(), requests.slice(start));
    assert.equal(requests.length-start, 3, 'Late photographs must be reused on replay');

    held = Promise.withResolvers();
    const pending = page.waitForRequest(req => new URL(req.url()).pathname === '/api/scene-image');
    await ask(page, apple.question);
    await pending;
    await ask(page, '일식은 왜 일어나?');
    held.resolve();
    await page.locator('#subtitle').getByText('달이 태양과 지구 사이에 들어와', {exact:true}).waitFor();
    assert.ok(await page.locator('#stage [data-scene="eclipse"]').isVisible());
    assert.ok(!await image.isVisible(), 'A late cancelled image replaced the next answer');
    assert.deepEqual(errors, []);
  } finally {
    held?.resolve();
    await page.close();
  }
}

module.exports = { checkScenePlate };
