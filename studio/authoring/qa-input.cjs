const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const url = process.argv[2] || 'http://127.0.0.1:3000/';
const question = '일식은 왜 일어나?';

// Only the browser's recognition results are supplied by the test. The app
// still handles the gesture, transcript, endpoint, question, and playback.
function installRecognition(supported) {
  window.testRecognitionStarts = 0;
  class Recognition {
    start() {
      window.testRecognitionStarts++;
      window.testRecognition = this;
    }
    abort() {
      if (window.testRecognition === this) window.testRecognition = null;
    }
    result(transcript, isFinal) {
      const result = [{ transcript, confidence: 0.96 }];
      result.isFinal = isFinal;
      this.onresult?.({ resultIndex: 0, results: [result] });
    }
  }
  window.SpeechRecognition = supported ? Recognition : undefined;
  window.webkitSpeechRecognition = undefined;
}

function hideAndReturnToTab() {
  Object.defineProperty(document, 'hidden', { configurable: true, value: true });
  document.dispatchEvent(new Event('visibilitychange'));
  delete document.hidden;
  document.dispatchEvent(new Event('visibilitychange'));
}

async function exercise(browser, width, height) {
  const mobile = width < 500;
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: mobile, isMobile: mobile });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  try {
    // Keep tests deterministic on machines with either speech backend installed.
    await context.route('**/api/status', route => route.fulfill({ json: { configured: false } }));
    await page.addInitScript(installRecognition, true);
    await page.goto(url);
    const keyboard = page.locator('#text-toggle');
    const mic = page.locator('#mic-toggle');
    const input = page.locator('#input');
    const send = page.locator('#form button[type=submit]');
    const activate = locator => mobile ? locator.tap() : locator.click();

    async function verifyAnswer(count) {
      await page.locator('body[data-state=speaking][data-cue=kai] #answer-glyph').waitFor();
      const turns = await page.evaluate(() => JSON.parse(sessionStorage.getItem('sage:turns:1') || '[]'));
      assert.equal(turns.length, count, 'Each submission must add exactly one answer');
      assert.equal(turns.at(-1).question, question);
      await page.locator('#sage').click(); // Stop and return to idle for the next input.
      await keyboard.waitFor();
    }
    async function verifyInput() {
      await input.waitFor();
      assert.equal(await input.isEditable(), true);
    }

    await activate(keyboard);
    await verifyInput();
    assert.ok(await input.evaluate(el => document.activeElement === el));
    await input.fill(question);
    await activate(send);
    await verifyAnswer(1);

    // Drive Chromium's actual composition lifecycle, including an Enter while
    // the last Korean syllable is still being composed. It must not submit.
    await page.keyboard.press('/');
    await verifyInput();
    await input.fill('일식은 왜 일어');
    const cdp = await context.newCDPSession(page);
    await cdp.send('Input.imeSetComposition', { text: '나', selectionStart: 1, selectionEnd: 1 });
    await input.press('Enter');
    await verifyInput();
    assert.equal(await input.inputValue(), '일식은 왜 일어나');
    await cdp.send('Input.insertText', { text: '나' });
    await cdp.detach();
    await page.keyboard.insertText('?');
    assert.equal(await input.inputValue(), question);
    await input.press('Enter');
    await verifyAnswer(2);

    await activate(mic);
    await page.waitForFunction(() => window.testRecognition?.lang === 'ko-KR');
    await page.evaluate(() => window.testRecognition.result('일식은 왜', false));
    await page.locator('#heard').getByText('일식은 왜', { exact: true }).waitFor();
    await page.evaluate(value => window.testRecognition.result(value, true), question);
    await verifyAnswer(3);

    await activate(mic);
    await page.waitForFunction(() => !!window.testRecognition);
    const beforeHiding = await page.evaluate(() => window.testRecognitionStarts);
    await page.evaluate(hideAndReturnToTab);
    assert.deepEqual(await page.evaluate(() => [window.testRecognition, window.testRecognitionStarts]),
      [null, beforeHiding], 'Returning to the tab must not restart a one-shot microphone');
    assert.equal(await mic.getAttribute('aria-pressed'), 'false');

    await activate(mic);
    await page.waitForFunction(() => !!window.testRecognition);
    await activate(keyboard);
    await verifyInput();
    assert.equal(await page.evaluate(() => window.testRecognition), null);
    await input.fill('입력 전환');
    await page.keyboard.press('Escape');
    await input.waitFor({ state: 'hidden' });

    await activate(keyboard);
    await input.fill(question);
    await activate(mic);
    await page.waitForFunction(() => !!window.testRecognition);
    await page.evaluate(() => window.testRecognition.onerror({ error: 'not-allowed' }));
    await verifyInput();
    assert.equal(await input.inputValue(), question, 'A rejected microphone must preserve the text draft');
    await activate(send);
    await verifyAnswer(4);

    // A browser with no speech recognizer and no transcription service must
    // still return to an editable text field and accept the question.
    await context.addInitScript(installRecognition, false);
    const unsupported = await context.newPage();
    await unsupported.goto(url);
    await activate(unsupported.locator('#mic-toggle'));
    const fallback = unsupported.locator('#input');
    await fallback.waitFor({ timeout: 8000 });
    await fallback.fill(question);
    await activate(unsupported.locator('#form button[type=submit]'));
    await unsupported.locator('body[data-state=speaking][data-cue=kai] #answer-glyph').waitFor();

    console.log(`${width}×${height} passed: text button, Korean IME/Enter, direct speech, switch/cancel, denied and unsupported microphone`);
  } finally { await context.close(); }
}

async function checkPendingMicrophone(browser) {
  const page = await browser.newPage();
  page.setDefaultTimeout(8000);
  let release;
  const holdStatus = () => new Promise(resolve => { release = resolve; });
  let gate = holdStatus();
  const statusPattern = '**/api/status';
  try {
    await page.addInitScript(installRecognition, true);
    await page.addInitScript(() => {
      window.testCaptureCount = 0;
      navigator.mediaDevices.getUserMedia = async () => {
        window.testCaptureCount++;
        const audio = new AudioContext();
        const stream = audio.createMediaStreamDestination().stream;
        window.testAudio = audio;
        window.testTrack = stream.getAudioTracks()[0];
        return stream;
      };
    });
    await page.route(statusPattern, async route => {
      await gate;
      await route.fulfill({ json: { configured: false, transcription: 'local' } });
    });
    const startupStatus = page.waitForRequest(statusPattern);
    await page.goto(url);
    await startupStatus;
    const mic = page.locator('#mic-toggle');
    const keyboard = page.locator('#text-toggle');
    const sage = page.locator('#sage');
    await mic.click();
    assert.equal(await mic.getAttribute('aria-pressed'), 'true');
    assert.equal(await page.evaluate(() => window.testRecognitionStarts), 0,
      'Clicking before the local mode is known must not start browser speech');
    await keyboard.click();
    await page.locator('#input').fill('마이크 연결 취소');
    const ready = page.waitForResponse(statusPattern);
    release();
    await ready;
    // Complete the response and queued UI work before checking for a late start.
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.deepEqual(await page.evaluate(() => [window.testCaptureCount, window.testRecognitionStarts]), [0, 0]);
    assert.equal(await mic.getAttribute('aria-pressed'), 'false');
    assert.equal(await page.locator('#input').inputValue(), '마이크 연결 취소');

    // With an existing wake session, pause the recorder's local-service
    // check and cancel from the center before a media stream is requested.
    await keyboard.click();
    await sage.click();
    await page.waitForFunction(() => !!window.testRecognition && document.body.dataset.state === 'waiting');
    assert.ok(await page.locator('.presence #answer-glyph').isVisible(), 'The wake-word standby disc should display 「解」');
    gate = holdStatus();
    const preflight = page.waitForRequest(statusPattern);
    await mic.click();
    const request = await preflight;
    assert.equal(await page.evaluate(() => window.testRecognition), null);
    await sage.click();
    await page.waitForFunction(() => !!window.testRecognition && document.body.dataset.state === 'waiting');
    release();
    await request.response(); // The canceled recorder may have already aborted this request.
    assert.equal(await mic.getAttribute('aria-pressed'), 'false');
    assert.equal(await page.evaluate(() => window.testCaptureCount), 0);
    await mic.click();
    await page.waitForFunction(() => window.testTrack?.readyState === 'live' &&
      document.body.dataset.state === 'listening');
    assert.equal(await page.locator('#answer-glyph').isVisible(), false, 'Recording should show the listening state');
    await page.evaluate(hideAndReturnToTab);
    await page.waitForFunction(() => window.testTrack.readyState === 'ended' &&
      !!window.testRecognition && document.body.dataset.state === 'waiting');
    assert.equal(await mic.getAttribute('aria-pressed'), 'false');
    assert.equal(await page.evaluate(() => window.testCaptureCount), 1);
    await page.evaluate(() => window.testAudio.close());
    console.log('Delayed status, pending cancellation, local track release on tab hide and wake restoration passed');
  } finally {
    release();
    await page.close();
  }
}

(async () => {
  const chrome = process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : { channel: 'chrome' };
  const browser = await chromium.launch({
    ...chrome, headless: true, args: ['--mute-audio', '--use-fake-device-for-media-stream'],
  });
  try {
    await exercise(browser, 1280, 720);
    await exercise(browser, 390, 844);
    await checkPendingMicrophone(browser);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
