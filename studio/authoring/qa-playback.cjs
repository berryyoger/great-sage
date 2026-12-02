const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const address = process.argv[2] || 'http://127.0.0.1:3000/';
const captions = ['해.', '달이 태양과 지구 사이에 들어와', '햇빛을 가리기 때문입니다.'];

async function checkViewport(browser, width, height) {
  const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'no-preference' });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await page.addInitScript(() => {
      const peaks = {};
      const cueTimes = {};
      const sample = AnalyserNode.prototype.getFloatTimeDomainData;
      AnalyserNode.prototype.getFloatTimeDomainData = function (output) {
        sample.call(this, output);
        const caption = document.getElementById('subtitle')?.textContent;
        if (!caption) return;
        if (cueTimes[caption] === undefined) cueTimes[caption] = this.context.currentTime;
        let power = 0;
        for (const value of output) power += value * value;
        peaks[caption] = Math.max(peaks[caption] || 0, Math.sqrt(power / output.length));
      };
      window.playbackQA = { peaks, cueTimes, sceneChanges: 0 };
    });

    await page.goto(address);
    await page.waitForFunction(() => {
      const art = document.getElementById('orb');
      return art instanceof HTMLImageElement ? art.complete && art.naturalWidth > 0 : art?.firstElementChild;
    });
    assert.equal(await page.locator('#form').isVisible(), false, 'Input should start closed');
    await page.evaluate(() => {
      const stage = document.getElementById('stage');
      new MutationObserver(() => {
        if (document.body.dataset.view === 'answer' && stage.getClientRects().length) {
          window.playbackQA.sceneChanges++;
        }
      }).observe(stage, { attributes: true, childList: true, subtree: true });
    });
    await page.keyboard.press('/');
    await page.getByRole('textbox', { name: '대현자에게 질문하기' }).fill('일식은 왜 일어나?');
    await page.keyboard.press('Enter');

    const cues = [];
    for (const caption of captions) {
      const element = page.locator('#subtitle').filter({ hasText: caption });
      await element.waitFor({ timeout: 16000 });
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
        return { text: el.textContent, fits, bottomMargin: Math.round(innerHeight-boundary.bottom) };
      });
      assert.ok(cue.fits, 'Clipped caption: ' + caption);
      assert.equal(cue.text, caption);
      if (caption === captions[0]) {
        const placement = await page.evaluate(() => {
          const mark = document.getElementById('orb');
          const rect = mark.getBoundingClientRect();
          const stage = document.getElementById('stage');
          return {
            x: (rect.left + rect.width / 2) / innerWidth,
            y: (rect.top + rect.height / 2) / innerHeight,
            width: rect.width / innerWidth,
            markerVisible: mark.checkVisibility({ visibilityProperty: true, opacityProperty: true }),
            sceneVisible: !!stage.firstElementChild && stage.getClientRects().length > 0 &&
              getComputedStyle(stage).visibility === 'visible',
          };
        });
        assert.ok(placement.sceneVisible, 'Opening marker obscured the eclipse illustration');
        assert.ok(placement.markerVisible && Math.abs(placement.x - .124) < .035 &&
          Math.abs(placement.y - .208) < .045 && placement.width > .12 && placement.width < .21,
          'Opening marker changed position, visibility or scale');
        cue.marker = placement;
      }
      cues.push(cue);
    }
    await page.waitForFunction(() => document.body.dataset.view === 'idle' &&
      !document.getElementById('subtitle').textContent, undefined, { timeout: 15000 });
    const { peaks, cueTimes, sceneChanges } = await page.evaluate(() => window.playbackQA);
    for (const caption of captions) assert.ok(peaks[caption] > 0.004, 'No speech output for ' + caption);
    const markerToBody = cueTimes[captions[1]] - cueTimes[captions[0]];
    assert.ok(markerToBody > .80 && markerToBody < 1.18, 'Unexpected time from opening cue to body: ' + markerToBody);
    assert.ok(sceneChanges > 2, 'No changing eclipse illustration');
    assert.deepEqual(errors, [], 'Browser errors');
    return { viewport: width + '×' + height, cues, peakRms: peaks, markerToBody, sceneChanges, returnedToIdle: true };
  } finally {
    await page.close();
  }
}

(async () => {
  const launch = process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : { channel: 'chrome' };
  const browser = await chromium.launch({ ...launch, headless: true, args: ['--mute-audio'] });
  try {
    for (const [width, height] of [[1440,900],[390,844]]) {
      console.log(JSON.stringify(await checkViewport(browser, width, height)));
    }
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
