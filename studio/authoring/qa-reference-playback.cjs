const assert = require('node:assert/strict');
const { join } = require('node:path');

async function checkReferencePlayback(browser, address) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const question = '화산에서 마그마가 올라와 화산재 기둥이 생기는 과정을 설명해 줘.';
  const lines = [
    ['マグマは地下にあります。', '지하 마그마 방에 마그마가 모입니다.', '마그마 방의 지하 단면도'],
    ['マグマが火道を上ります。', '마그마가 화산관의 안쪽을 따라 오릅니다.', '지층 단면에서 본 화산관 내부'],
    ['噴煙が空へ上ります。', '분화구에서 거대한 화산재 기둥이 하늘로 솟아오릅니다.', '화산 위로 솟아오르는 화산재 분연주 사진'],
  ];
  const cues = lines.map(([ja, ko]) => ({ ja, ko }));
  const legacy = { type: 'model3d', objects: ['마그마 방', '화산관', '화산재 기둥'].map(name => ({ name })),
    shots: lines.map((_, i) => ({ action: 'show', subject: i, other: i })) };
  const saved = { kind: 'answer', headline: cues[0].ko, spoken: cues.map(c => c.ko).join(' '), details: [],
    cues: [{ ja: '解。', ko: '해.' }, ...cues], scene: legacy };
  const asks = [], generated = [], browserErrors = [];
  const fixture = join(__dirname, '../../studio/authoring/film/assets/earth.png');
  const audio = join(__dirname, '../../assets/eclipse-condition.mp3');
  try {
    page.on('pageerror', e => browserErrors.push(e.message));
    await page.route('**/api/ask', route => {
      asks.push(route.request().postDataJSON());
      return route.fulfill({ json: saved });
    });
    await page.route('**/api/speak', route => route.fulfill({ path: audio, contentType: 'audio/mpeg' }));
    await page.route('**/api/scene-image', route => {
      generated.push(route.request().postDataJSON().shot.index);
      return route.fulfill({ path: fixture, contentType: 'image/png' });
    });
    await page.goto(address);
    async function ask(text) {
      await page.locator('#text-toggle').click();
      await page.locator('#input').fill(text);
      await page.locator('#input').press('Enter');
    }
    async function readShots() {
      const shots = [];
      for (let i = 0; i < cues.length; i++) {
        const plate = page.locator('#stage [data-scene="illustration"][data-material-index="' + i + '"] image[data-scene-image]');
        await plate.waitFor({ state: 'visible' });
        const url = await plate.getAttribute('href');
        const credit = page.locator('#material-credit');
        assert.equal(await page.locator('#subtitle').textContent(), cues[i].ko);
        const emblem = await page.locator('.presence').boundingBox(), art = await plate.boundingBox();
        assert.ok(emblem && art && (emblem.y + emblem.height <= art.y + 1 || emblem.x + emblem.width <= art.x + 1),
          'The voice emblem overlaps the educational material');
        if (url.startsWith('/assets/references/')) {
          assert.ok(await credit.isVisible());
          assert.match(await credit.locator('[data-source]').getAttribute('href'), /^https:\/\//);
          assert.ok(await credit.locator('[data-license]').textContent());
          const box = await credit.boundingBox(), caption = await page.locator('#subtitle').boundingBox();
          assert.ok(caption.y + caption.height <= box.y + 1, 'A credit covers its caption');
        } else {
          assert.ok(url.startsWith('blob:'));
          assert.ok(await credit.isHidden());
        }
        shots.push(url);
      }
      assert.equal(new Set(shots).size, 3);
      await page.locator('body[data-state="complete"]').waitFor();
      return shots;
    }
    await ask(question);
    const shots = await readShots();
    const photo = shots.findIndex(url => url.startsWith('/assets/references/'));
    assert.ok(photo >= 0, 'Expected a published volcanic reference in the corresponding cue');
    assert.ok(!generated.includes(photo), 'A local reference incurred a generation request');
    assert.equal(await page.locator('#stage [data-model3d], #stage canvas').count(), 0);
    const count = generated.length;
    await page.locator('#replay-scene').click();
    assert.deepEqual(await readShots(), shots);
    assert.equal(generated.length, count);

    const failedPhotos = [];
    await page.route('**/assets/references/**', route => {
      failedPhotos.push(new URL(route.request().url()).pathname);
      return route.abort();
    });
    await page.reload();
    await ask('그 화산의 화산재 기둥은 어떻게 생겨?');
    const retry = await readShots();
    assert.ok(failedPhotos.includes(shots[photo]), 'Missing-photo test never requested the reference');
    assert.ok(retry.every(url => url.startsWith('blob:')), 'Broken photos did not fall back to independent plates');
    assert.equal(asks.at(-1).history.at(-1).question, question);
    assert.deepEqual(browserErrors, []);
    console.log('Source credit, legacy 2D playback, replay, follow-up history and missing-photo fallback passed');
  } finally { await page.close(); }
}

module.exports = { checkReferencePlayback };
