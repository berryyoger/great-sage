const assert = require('node:assert/strict');

// Use the same known utterance for the envelope and browser paging checks.
// Its interior pause is deliberately earlier than the halfway point.
const rate = 24000;
const duration = 2.5;
const pcm = Float32Array.from({ length: duration * rate }, (_, i) => {
  const t = i / rate;
  return t >= .83 && t < 1.18 ? 0 : .24 * Math.sin(2 * Math.PI * 220 * t);
});

function wavFixture() {
  const out = Buffer.alloc(44 + pcm.length * 2);
  out.write('RIFF'); out.writeUInt32LE(out.length - 8, 4); out.write('WAVEfmt ', 8);
  out.writeUInt32LE(16,16); out.writeUInt16LE(1,20); out.writeUInt16LE(1,22);
  out.writeUInt32LE(rate,24); out.writeUInt32LE(rate*2,28);
  out.writeUInt16LE(2,32); out.writeUInt16LE(16,34);
  out.write('data',36); out.writeUInt32LE(pcm.length*2,40);
  pcm.forEach((value,i) => out.writeInt16LE(Math.round(value*32767),44+i*2));
  return out;
}

async function checkSpeechEnvelope() {
  const { analyseSpeechPlan, captionPageBreaks } = await import('../../speech-dynamics.js');
  const buffer = { duration, length:pcm.length, sampleRate:rate, numberOfChannels:1, getChannelData:() => pcm };
  const data = analyseSpeechPlan({ starts:[0], duration:3, speechEnd:duration,
    clips:[{buffer, time:0, offset:0, length:duration}] });
  assert.ok(data.levelAt(.45) > .5 && data.levelAt(1) < .02 && data.levelAt(2.1) > .5);
  assert.ok(data.levelAt(2.75) < .02, 'Caption hold contributed voice amplitude');
  const { pauses } = data.cues[0];
  assert.equal(pauses.length,1,'Only the interior pause may turn a subtitle page');
  assert.ok(Math.abs(pauses[0] * 3 - 1) < .08, 'Incorrect pause midpoint in cue time');
  assert.deepEqual(captionPageBreaks(3,[.03,.31,.68,.95]),[.31,.68]);
  assert.deepEqual(captionPageBreaks(2,[],[.45]),[.45]);
}

async function checkAnswerMarkers() {
  const {handleApi} = await import('../../api.js');
  const {mock} = require('node:test');
  const yes = {ja:'はい、水は凍ります。',ko:'네, 물은 얼어요.'};
  const no = {ja:'いいえ、水は凍りません。',ko:'아니요, 물은 얼지 않아요.'};
  for (const [question,first,kind,expected] of [
    ['물이 영하에서 얼 수 있나요?',yes,'answer','是。'], ['물이 상온에서도 어나요?',no,'answer','否。'],
    ['물이 얼면 어떻게 돼?',yes,'answer','解。'], ['물에 대해 설명해 줄 수 있나요?',yes,'answer','解。'],
    ['그것은 뭐야?',{ja:'何のことでしょうか。',ko:'무엇을 가리키시나요?'},'clarify','問。'],
  ]) {
    const raw = {kind,headline:'물',details:[],cues:[first],scene:{ type:'focus',labels:['물'] }};
    const upstream = mock.method(globalThis,'fetch',async () => Response.json({
      choices:[{finish_reason:'stop',message:{content:JSON.stringify(raw)}}],
    }));
    try {
      const request = new Request('http://localhost/api/ask',{method:'POST',body:JSON.stringify({question}),
        headers:{'Content-Type':'application/json'}});
      const response = await handleApi(request,{OPENAI_API_KEY:'qa-fixture'});
      assert.equal(response.status,200);
      const answer = await response.json();
      assert.equal(answer.cues[0].ja,expected,question);
      assert.equal(answer.cues.length,2);
      if (expected==='是。' || expected==='否。') {
        assert.ok(!/^(?:はい|いいえ)/u.test(answer.cues[1].ja) && !/^(?:네|아니요)/u.test(answer.cues[1].ko),
          'Duplicated marker in the body');
      } else assert.deepEqual(answer.cues[1],first,'An ordinary answer was stripped of its opening words');
    } finally {upstream.mock.restore();}
  }
}

async function checkPagedCaption(browser, address, width, height) {
  const mobile = width < 520;
  const page = await browser.newPage({viewport:{width,height},reducedMotion:mobile ? 'reduce' : 'no-preference'});
  let caption = '해가 떠오르면 들판의 공기가 따뜻해집니다. 이때에 데워진 공기는 위로 올라가고, 주변의 시원한 공기가 그 자리로 흘러와 우리가 느끼는 바람이 됩니다.';
  if (!mobile) caption += ' 같은 시간에도 햇빛을 받는 땅과 그늘진 땅의 온도는 다를 수 있습니다. 이런 온도 차이가 여러 곳에서 생기면 공기가 흐르는 방향도 달라집니다.';
  const body = wavFixture();
  try {
    await page.route('**/api/status', r => r.fulfill({json:{configured:true}}));
    await page.route('**/api/speak', r => r.fulfill({contentType:'audio/wav',body}));
    await page.route('**/api/ask', r => r.fulfill({json:{
      kind:'answer', headline:'공기의 흐름', spoken:caption, details:[],
      cues:[{ja:'解。',ko:'해.'},{ja:'空気が流れ、',ko:caption},{ja:'風です。',ko:'바람입니다.'}],
      scene:{type:'focus', labels:['바람']},
    }}));
    await page.goto(address);
    await page.evaluate(text => {
      const subtitle = document.getElementById('subtitle');
      const visible = new Set();
      const turns = [];
      let previous = -1, startTime;
      window.pagedCaptionQA = { turns, visible:() => visible.size, animated:false };
      function sample(now) {
        if (subtitle.textContent === text && document.body.dataset.view === 'answer') {
          startTime ??= now;
          if (subtitle.scrollTop !== previous) {
            const mark=document.getElementById('orb');
            if (mark.getAnimations({subtree:true}).length ||
              parseFloat(mark.parentElement.style.getPropertyValue('--orbit-angle'))) window.pagedCaptionQA.animated=true;
            previous = subtitle.scrollTop;
            turns.push({seconds:(now-startTime)/1000, scroll:previous});
            const boundary = subtitle.getBoundingClientRect();
            const walker = document.createTreeWalker(subtitle,NodeFilter.SHOW_TEXT);
            let start = 0, node;
            while ((node = walker.nextNode())) {
              const range = document.createRange();
              for (let i=0; i<node.length; i++) {
                if (!node.data[i].trim()) continue;
                range.setStart(node,i);range.setEnd(node,i+1);
                const r=range.getBoundingClientRect();
                if (r.width && r.height && r.top >= boundary.top-1 && r.bottom <= boundary.bottom+1 &&
                  r.left >= boundary.left-1 && r.right <= boundary.right+1) visible.add(start+i);
              }
              start += node.length;
            }
          }
        }
        requestAnimationFrame(sample);
      }
      requestAnimationFrame(sample);
    },caption);
    await page.locator('#text-toggle').click();
    await page.locator('#input').fill('바람이 생기는 과정을 들려줘.');
    await page.locator('#input').press('Enter');
    await page.locator('#subtitle').getByText('바람입니다.',{exact:true}).waitFor();
    const {turns,visible,animated} = await page.evaluate(() => ({
      turns:window.pagedCaptionQA.turns, visible:window.pagedCaptionQA.visible(), animated:window.pagedCaptionQA.animated,
    }));
    assert.equal(turns.length,2,'The test caption must fill two pages');
    assert.ok(turns[1].seconds >= .82 && turns[1].seconds < 1.2,
      'Page did not turn within the measured pause: ' + turns[1].seconds);
    assert.equal(visible, caption.replace(/\s/gu,'').length, 'A subtitle character was clipped on every page');
    if (mobile) assert.equal(animated,false,'Reduced-motion emblem was animated');
    return {viewport:width+'×'+height,pages:turns.length, pageTurnSeconds:turns[1].seconds, visibleCharacters:visible};
  } finally {await page.close();}
}

module.exports = {checkSpeechEnvelope,checkAnswerMarkers,checkPagedCaption};
