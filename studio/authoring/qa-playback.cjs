const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { checkSpeechEnvelope, checkAnswerMarkers, checkPagedCaption } = require('./qa-speech-dynamics.cjs');

const address = process.argv[2] || 'http://127.0.0.1:3000/';
const captions = ['', '달이 태양과 지구 사이에 들어와', '태양의 일부나 전부가 가려지기 때문입니다.'];

// Meter the real destination independently of the signal used for the emblem.
// Otherwise the chime itself could make a silent marker look like speech.
function observePlayback() {
  const qa = window.playbackQA = { peaks: {}, gapFrames: [], openingSamples: [], voicePeak: 0, sources: [], sceneChanges: 0, eclipseShots: [] };
  const connect = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (target) {
    if (target === this.context.destination && this instanceof GainNode) {
      const meter = this.context.createAnalyser();
      meter.fftSize = 512;
      connect.call(this, meter);
      const wave = new Float32Array(meter.fftSize);
      const sample = () => {
        const caption = document.getElementById('subtitle')?.textContent;
        const playingKai = document.body.dataset.cue === 'kai' && document.body.dataset.state === 'speaking';
        if (caption || playingKai) {
          const cue = playingKai ? '「解」' : caption;
          meter.getFloatTimeDomainData(wave);
          const rms = Math.sqrt(wave.reduce((sum, v) => sum + v * v, 0) / wave.length);
          qa.peaks[cue] = Math.max(qa.peaks[cue] || 0, rms);
          const marker = qa.sources.find(source => source.trimmed);
          const host = document.getElementById('orb')?.parentElement;
          if (marker && host && document.body.dataset.view === 'answer') {
            const elapsed = this.context.currentTime - marker.when - .022;
            const level = Number(host.style.getPropertyValue('--voice-level')) || 0;
            qa.voicePeak = Math.max(qa.voicePeak, level);
            if (qa.openingSamples.length < 12) qa.openingSamples.push([elapsed,caption,level]);
            if (elapsed > .44 && elapsed < .68) qa.gapFrames.push({ level, rms });
          }
        }
        requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
    }
    return connect.apply(this, arguments);
  };
  const start = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (when, offset = 0, duration) {
    const buffer = this.buffer;
    if (buffer?.length > 1) {
      const pcm = buffer.getChannelData(0);
      const energy = (seconds, count) => {
        const first = Math.floor(seconds * buffer.sampleRate);
        let sum = 0;
        for (let i = first; i < Math.min(first + count, pcm.length); i++) sum += pcm[i] * pcm[i];
        return Math.sqrt(sum / count);
      };
      const length = duration ?? buffer.duration;
      const window = Math.round(buffer.sampleRate * .01);
      let peak = 0;
      for (let t = offset; t < offset + length; t += .01) peak = Math.max(peak, energy(t, window));
      qa.sources.push({ when, offset, length, rate:this.playbackRate.value, trimmed: Number.isFinite(duration), peak,
        bodyTail: energy(.74, window) });
    }
    return start.apply(this, arguments);
  };
}

function readKaiDisc(glyph) {
  const disc = glyph.parentElement;
  const discRect = disc.getBoundingClientRect();
  const glyphRect = glyph.getBoundingClientRect();
  const plate = getComputedStyle(disc, '::before');
  const radius = discRect.width / 2;
  const x = discRect.left + radius, y = discRect.top + discRect.height / 2;
  return {
    x, y, diameter: discRect.width,
    centered: Math.abs(x - glyphRect.left - glyphRect.width / 2) < 1 &&
      Math.abs(y - glyphRect.top - glyphRect.height / 2) < 1,
    inside: [glyphRect.left, glyphRect.right].every(edge =>
      [glyphRect.top, glyphRect.bottom].every(side => Math.hypot(x - edge, y - side) < radius)),
    visible: disc.matches('.presence') && glyph.checkVisibility({ visibilityProperty: true }) &&
      plate.display !== 'none' && plate.borderRadius === '50%' && Math.abs(discRect.width - discRect.height) < 1,
  };
}

async function checkViewport(browser, width, height) {
  const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'no-preference' });
  const errors = [];
  const audioFiles = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', response => {
    const path = new URL(response.url()).pathname;
    if (path === '/api/speak' || /^\/assets\/.*\.(mp3|wav)$/u.test(path)) audioFiles.push([path, response.status()]);
  });
  try {
    await page.addInitScript(observePlayback);

    await page.goto(address);
    await page.waitForFunction(() => {
      const art = document.getElementById('orb');
      return art instanceof HTMLImageElement ? art.complete && art.naturalWidth > 0 : art?.firstElementChild;
    });
    assert.equal(await page.locator('#form').isVisible(), false, 'Input should start closed');
    const answerGlyph = page.locator('#answer-glyph');
    assert.equal(await answerGlyph.textContent(), '「解」');
    const idleDisc = await answerGlyph.evaluate(readKaiDisc);
    assert.ok(idleDisc.visible && idleDisc.centered && idleDisc.inside, 'The standby disc must enclose 「解」');
    assert.ok(Math.abs(idleDisc.x - width / 2) < 1 && Math.abs(idleDisc.y - height / 2) < 1);
    assert.equal(await answerGlyph.evaluate(el => el.getAnimations({ subtree: true }).length), 0);
    await page.evaluate(() => {
      const stage = document.getElementById('stage');
      new MutationObserver(() => {
        if (document.body.dataset.view === 'answer' && stage.getClientRects().length) {
          window.playbackQA.sceneChanges++;
          const shot = stage.querySelector('[data-eclipse-shot]')?.dataset.eclipseShot;
          if (shot && window.playbackQA.eclipseShots.at(-1)?.shot !== shot) {
            window.playbackQA.eclipseShots.push({ shot, caption: document.getElementById('subtitle').textContent });
          }
        }
      }).observe(stage, { attributes: true, childList: true, subtree: true });
    });
    await page.keyboard.press('/');
    await page.getByRole('textbox', { name: '대현자에게 질문하기' }).fill('일식은 왜 일어나?');
    await page.keyboard.press('Enter');

    const cues = [];
    for (const caption of captions) {
      const element = page.locator('#subtitle');
      const shown = caption ? element.getByText(caption, { exact: true }) :
        page.locator('body[data-state=speaking][data-cue=kai] #answer-glyph');
      await shown.waitFor({ timeout: 16000 });
      const cue = await element.evaluate(el => {
        const boundary = el.getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(el);
        const lines = Array.from(range.getClientRects());
        const fits = lines.length > 0 && lines.every(r =>
          r.left >= Math.max(0, boundary.left) - 1 &&
          r.right <= Math.min(innerWidth, boundary.right) + 1 &&
          r.top >= Math.max(0, boundary.top) - 1 &&
          r.bottom <= Math.min(innerHeight, boundary.bottom) + 1
        );
        const glyph = document.getElementById('answer-glyph');
        const glyphBox = glyph.getBoundingClientRect();
        const glyphVisible = glyphBox.width > 0 && glyphBox.height > 0 &&
          glyph.checkVisibility({ visibilityProperty: true });
        const glyphFits = glyphBox.left >= 0 && glyphBox.top >= 0 &&
          glyphBox.right <= innerWidth && glyphBox.bottom <= innerHeight &&
          lines.every(r => glyphBox.bottom <= r.top || glyphBox.top >= r.bottom ||
            glyphBox.right <= r.left || glyphBox.left >= r.right);
        const glyphCenterOffset = glyphVisible ? {
          x: glyphBox.left + glyphBox.width / 2 - innerWidth / 2,
          y: glyphBox.top + glyphBox.height / 2 - innerHeight / 2,
        } : null;
        const mark = document.getElementById('orb');
        const rect = mark.getBoundingClientRect();
        const stage = document.getElementById('stage');
        const visibility = { visibilityProperty: true, opacityProperty: true };
        const marker = {
          x: (rect.left + rect.width / 2) / innerWidth,
          y: (rect.top + rect.height / 2) / innerHeight,
          width: rect.width / innerWidth,
          visible: mark.checkVisibility(visibility),
        };
        return { text: el.textContent, fits, bottomMargin: Math.round(innerHeight-boundary.bottom),
          glyph: glyphVisible ? glyph.textContent.trim() : null, glyphFits, glyphCenterOffset, marker,
          sceneVisible: !!stage.firstElementChild && stage.checkVisibility(visibility) };
      });
      if (caption) assert.ok(cue.fits, 'Clipped caption: ' + caption);
      assert.equal(cue.text, caption);
      assert.equal(cue.glyph, caption === captions[0] ? '「解」' : null, 'Unexpected glyph during ' + caption);
      if (caption === captions[0]) {
        assert.ok(cue.glyphFits, '解 should fit in the viewport without covering the caption');
        assert.ok(Math.abs(cue.glyphCenterOffset.x) <= 2 && Math.abs(cue.glyphCenterOffset.y) <= 2,
          '解 should be centered in the viewport: ' + JSON.stringify(cue.glyphCenterOffset));
        assert.deepEqual(await answerGlyph.evaluate(readKaiDisc), idleDisc, 'The opener must use the same disc as standby');
        assert.ok(!cue.marker.visible && !cue.sceneVisible, 'The explanation emblem and visuals must wait for the narration');
        const quotes = await answerGlyph.locator('.kai-quote').evaluateAll(nodes => nodes.map(node => {
          const effect = node.getAnimations()[0]?.effect;
          const frames = effect?.getKeyframes();
          return frames?.length >= 2 && frames[0].clipPath !== frames.at(-1).clipPath &&
            frames[0].translate !== frames.at(-1).translate;
        }));
        assert.deepEqual(quotes, [true, true], 'Both Japanese corner brackets should animate into place');
      } else {
        assert.ok(cue.sceneVisible, 'The eclipse illustration should return for the explanation');
        const mark = cue.marker;
        assert.ok(mark.visible && Math.abs(mark.x - .124) < .035 && Math.abs(mark.y - .208) < .045 &&
          mark.width > .12 && mark.width < .21, 'Unexpected emblem position, visibility or scale during the explanation');
      }
      cues.push(cue);
    }
    await page.waitForFunction(() => document.body.dataset.view === 'idle' &&
      !document.getElementById('subtitle').textContent, undefined, { timeout: 15000 });
    assert.deepEqual(await answerGlyph.evaluate(readKaiDisc), idleDisc, 'The standby disc should return after playback');
    const { peaks, sources, sceneChanges, gapFrames, voicePeak, openingSamples, eclipseShots } = await page.evaluate(() => window.playbackQA);
    assert.deepEqual(eclipseShots, [{ shot: 'alignment', caption: captions[1] }, { shot: 'shadow', caption: captions[1] },
      { shot: 'observation', caption: captions[2] }], 'Eclipse views should follow the narrated change of perspective');
    for (const cue of ['「解」', ...captions.slice(1)]) assert.ok(peaks[cue] > 0.004, 'No speech output for ' + cue);
    assert.deepEqual(audioFiles.sort(), [
      ['/assets/eclipse-condition.mp3', 200], ['/assets/eclipse-result.mp3', 200], ['/assets/kai.wav', 200],
    ], 'The offline example must play its three local clips');
    const spoken = sources.filter(s => s.trimmed);
    const chimes = sources.filter(s => !s.trimmed);
    assert.equal(spoken.length, 3);
    assert.ok(spoken.every(s => s.peak > .01), 'A scheduled voice clip contained no speech signal');
    assert.equal(chimes.length, 1, 'Expected one opening chime');
    const [chime] = chimes;
    const markerToBody = spoken[1].when - spoken[0].when;
    // The source includes the original 22 ms speech pre-roll. The chime
    // starts with the marker onset and its own envelope crosses into the body.
    assert.ok(Math.abs(markerToBody - .740) < .01, 'Unexpected marker-to-body time: ' + markerToBody);
    assert.ok(Math.abs(chime.when - spoken[0].when - .022) < .008, 'Chime does not open with the marker');
    assert.ok(Math.abs(chime.length - 1.15) < .01 && chime.bodyTail > .00001 &&
      chime.bodyTail < chime.peak * .3, 'Missing or overbearing chime tail during the explanation');
    assert.ok(voicePeak > .25 && gapFrames.some(frame => frame.level < .04 && frame.rms > .0002),
      'Expected the emblem to rest during the chime tail: ' + JSON.stringify({voicePeak,gapFrames,openingSamples}));
    assert.ok(sceneChanges > 2, 'No changing eclipse illustration');
    assert.deepEqual(errors, [], 'Browser errors');
    return { viewport: width + '×' + height, cues, peakRms: peaks, markerToBody,
      chimeSeconds: chime.length, sceneChanges, returnedToIdle: true };
  } finally {
    await page.close();
  }
}

async function checkMissingConclusion(browser) {
  const page = await browser.newPage({ reducedMotion: 'reduce' });
  try {
    await page.addInitScript(observePlayback);
    await page.route('**/assets/eclipse-result.mp3', route => route.fulfill({ status: 404 }));
    let speechCalls = 0;
    page.on('request', request => { if (new URL(request.url()).pathname === '/api/speak') speechCalls++; });
    await page.goto(address);
    await page.locator('#text-toggle').click();
    await page.locator('#input').fill('일식은 왜 일어나?');
    const backup = page.waitForResponse(response => new URL(response.url()).pathname === '/assets/eclipse.mp3');
    await page.locator('#input').press('Enter');
    assert.equal((await backup).status(), 200);
    const opening = page.locator('body[data-state=speaking][data-cue=kai] #answer-glyph');
    await opening.waitFor();
    assert.equal(await page.locator('#subtitle').textContent(), '');
    assert.equal(await opening.evaluate(el => el.getAnimations({subtree: true}).length), 0);
    // The earlier master says that the sunlight is blocked and has its own subtitle.
    await page.locator('#subtitle').getByText('햇빛을 가리기 때문입니다.', { exact: true }).waitFor();
    await page.waitForFunction(() => document.body.dataset.view === 'idle' && !document.getElementById('subtitle').textContent);
    assert.equal(speechCalls, 0);
    const sources = await page.evaluate(() => window.playbackQA.sources);
    const parts = sources.filter(source => source.trimmed);
    assert.equal(parts.length,2,'The fallback master should keep both original speech regions');
    const [marker,body] = parts;
    const markerOnset = marker.when + (.065 - marker.offset) / marker.rate;
    const bodyOnset = body.when + (.948 - body.offset) / body.rate;
    assert.ok(Math.abs(bodyOnset-markerOnset-.740)<.008, 'Fallback master lost the new opening interval');
    const chimes = sources.filter(source => !source.trimmed);
    assert.equal(chimes.length,1,'A fallback to the recorded master must not double the chime');
    assert.ok(Math.abs(chimes[0].when-markerOnset)<.008);
  } finally { await page.close(); }
}

(async () => {
  await checkSpeechEnvelope();
  await checkAnswerMarkers();
  const launch = process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : { channel: 'chrome' };
  const browser = await chromium.launch({ ...launch, headless: true, args: ['--mute-audio'] });
  try {
    for (const [width, height] of [[1440,900],[390,844]]) {
      console.log(JSON.stringify(await checkViewport(browser, width, height)));
    }
    await checkMissingConclusion(browser);
    console.log('Offline fallback master and its original caption passed');
    for (const [width,height] of [[1440,900],[390,844]]) {
      console.log('Subtitle paging', await checkPagedCaption(browser,address,width,height));
    }
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
