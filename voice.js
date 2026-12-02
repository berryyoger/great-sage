// Keep ambient speech out of the UI until a recognition result starts with the wake word.
const wakeWord = /^[\s\p{P}]*(?:저기[\s\p{P}]+)?대\s*[현연]\s*자(?!(?:님)?(?:에게|라고|라는|처럼|가|를|의|는)(?=$|[\s\p{P}]))(?:\s*(?:님|야|여)(?=$|[\s\p{P}]))?(?:[\s,，。?!？！:：~…“”‘’「」·]|\.(?!\d))*/u;
const wakeFragment = /^[\s\p{P}]*대(?:\s*[현연])?$/u;

function bestText(result) {
  return result?.[0]?.transcript?.normalize('NFKC').trim() || '';
}

function findWake(results, start) {
  for (let i = Math.max(0, start); i < results.length; i++) {
    const item = results[i];
    const count = Math.min(3, item?.length ?? (item?.[0] ? 1 : 0));
    for (let alt = 0; alt < count; alt++) {
      let text = item[alt]?.transcript?.normalize('NFKC').trim() || '';
      for (let j = i; j < results.length && j <= i + 2; j++) {
        if (j > i) text += ' ' + bestText(results[j]);
        const hit = text.match(wakeWord);
        if (hit) return { first: i, last: j, text: text.slice(hit[0].length).trim(), final: results[j].isFinal };
        if (!wakeFragment.test(text)) break;
      }
    }
  }
  return null;
}

// Some implementations repeat a complete clause at a new result index,
// while others return only the newly spoken continuation.
function joinSpeech(left, right) {
  if (!left || !right) return left || right;
  const prefix = left.replace(/[.!?。？！]+$/u, '');
  const known = prefix.replace(/\s/gu, '');
  const next = right.replace(/[.!?。？！]+$/u, '').replace(/\s/gu, '');
  if (known.length >= 2 && (known === next || right.startsWith(prefix + ' '))) return right;
  if (next.length >= 2 && left.endsWith(' ' + right)) return left;
  return left + ' ' + right;
}
const errors = {
  'not-allowed': '마이크 사용 권한이 필요합니다. 브라우저의 사이트 설정에서 마이크를 허용한 뒤 다시 켜 주세요.',
  'service-not-allowed': '이 브라우저에서 음성 인식 서비스가 차단되었습니다. 텍스트로 질문할 수 있습니다.',
  'audio-capture': '마이크에 연결할 수 없습니다. 입력 장치를 확인한 뒤 다시 켜 주세요.',
  network: '음성 인식 서비스에 연결할 수 없습니다. 네트워크를 확인한 뒤 다시 켜 주세요.',
  'language-not-supported': '이 브라우저의 음성 인식 서비스는 한국어를 지원하지 않습니다. 텍스트로 질문할 수 있습니다.',
};

// SpeechRecognition does not expose its audio track. Meter a separate local
// stream only while recognition is capturing. The analyser has no output.
function createInputMeter(onLevel) {
  let capture = null;
  let pending = false;
  let wanted = false;
  let generation = 0;
  let attemptedVersion = -1;
  let blocked = false;
  let triedWithoutGrant = false;
  let lastLevel = 0;

  function emit(value) {
    if (value === lastLevel) return;
    lastLevel = value;
    onLevel(value);
  }

  function release(input) {
    if (!input) return;
    cancelAnimationFrame(input.frame);
    for (const track of input.stream.getTracks()) {
      track.removeEventListener('ended', input.onEnded);
      track.stop();
    }
    input.source?.disconnect();
    input.analyser?.disconnect();
    if (input.context && input.context.state !== 'closed') void input.context.close().catch(() => {});
  }

  function stop() {
    wanted = false;
    generation++;
    const input = capture;
    capture = null;
    release(input);
    emit(0);
  }

  function measure(input) {
    const samples = new Uint8Array(input.analyser.fftSize);
    let lastTime = 0;
    let smoothed = 0;
    function frame(now) {
      if (capture !== input) return;
      const elapsed = now - lastTime;
      if (elapsed >= 32) {
        lastTime = now;
        input.analyser.getByteTimeDomainData(samples);
        let sum = 0, squares = 0;
        for (const sample of samples) {
          const amplitude = (sample - 128) / 128;
          sum += amplitude;
          squares += amplitude * amplitude;
        }
        const mean = sum / samples.length;
        const rms = Math.sqrt(Math.max(0, squares / samples.length - mean * mean));
        const target = Math.min(1, Math.sqrt(Math.max(0, rms - 0.009) / 0.16));
        const speed = target > smoothed ? 55 : 160;
        smoothed += (target - smoothed) * (1 - Math.exp(-elapsed / speed));
        emit(Math.round(smoothed * 100) / 100);
      }
      if (capture === input) input.frame = requestAnimationFrame(frame);
    }
    input.frame = requestAnimationFrame(frame);
  }

  async function acquire(version, media, Context) {
    const current = () => generation === version && wanted;
    let permission;
    try { permission = await navigator.permissions?.query({ name: 'microphone' }); }
    catch { /* Some browsers cannot query microphone permission. */ }
    if (!current()) return;
    if (permission?.state === 'denied') { blocked = true; return; }
    if (permission?.state !== 'granted') {
      // Some browsers authorize recognition and raw capture separately. At
      // most one unverified request may prompt per deliberate mic activation.
      if (triedWithoutGrant) return;
      triedWithoutGrant = true;
    }
    let stream;
    try {
      stream = await media.getUserMedia({ audio: true, video: false });
      if (!current()) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      const input = { stream, frame: 0 };
      capture = input;
      input.onEnded = () => {
        if (capture === input) stop();
      };
      const tracks = stream.getAudioTracks();
      if (!tracks.some(track => track.readyState === 'live')) { stop(); return; }
      for (const track of tracks) track.addEventListener('ended', input.onEnded);
      input.context = new Context();
      input.analyser = input.context.createAnalyser();
      input.analyser.fftSize = 1024;
      input.source = input.context.createMediaStreamSource(stream);
      input.source.connect(input.analyser);
      if (input.context.state === 'suspended') {
        // A resume may await a new user gesture. stop() can still dispose of
        // this context and its tracks while that promise is outstanding.
        void input.context.resume().catch(() => { if (capture === input) stop(); });
      }
      measure(input);
    } catch {
      // Failure to sample must never cancel the speech recognizer.
      if (current()) { blocked = true; stop(); }
    }
  }

  function start() {
    if (typeof onLevel !== 'function' || blocked) return;
    const media = globalThis.navigator?.mediaDevices;
    const Context = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!Context || !media?.getUserMedia) return;
    wanted = true;
    if (capture || pending || attemptedVersion === generation) return;
    pending = true;
    const version = generation;
    attemptedVersion = version;
    void acquire(version, media, Context).finally(() => {
      pending = false;
      // A previous session's late permission result cannot revive its meter.
      if (wanted && generation !== version) start();
    });
  }

  return {
    start, stop,
    resetPermissionAttempt() { blocked = false; triedWithoutGrant = false; },
    yieldToRecognition() {
      if (blocked || (!capture && !pending)) return false;
      blocked = true;
      stop();
      return true;
    },
  };
}

export function createWakeListener({ onState, onTranscript, onQuestion, onError, onEmpty, onLevel }) {
  const Recognition = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
  const meter = createInputMeter(onLevel);
  let recognition = null;
  let enabled = false, paused = false, collecting = false;
  let state = 'off';
  let previousSessions = '', currentPart = '', interim = false;
  let silenceTimer, restartTimer, startupTimer;
  let quickEndings = 0, networkRetries = 0;

  function setState(next) {
    if (state === next) return;
    state = next;
    onState(next);
  }
  function canListen() { return enabled && !paused && !document.hidden; }
  function questionText() { return joinSpeech(previousSessions, currentPart).trim(); }
  function clearQuestion() {
    clearTimeout(silenceTimer);
    silenceTimer = undefined;
    collecting = false;
    previousSessions = currentPart = '';
    interim = false;
  }
  function release() {
    clearTimeout(restartTimer);
    clearTimeout(startupTimer);
    meter.stop();
    const old = recognition;
    recognition = null;
    if (!old) return;
    old.onstart = old.onaudiostart = old.onaudioend = old.onspeechstart = old.onspeechend = null;
    old.onend = old.onresult = old.onerror = null;
    try { old.abort(); } catch { /* The browser may already have ended it. */ }
  }
  function suspend() {
    release();
    clearQuestion();
    setState('off');
  }
  function visibilityChanged() {
    if (document.hidden) suspend();
    else begin();
  }
  function stop() {
    enabled = false;
    paused = false;
    document.removeEventListener('visibilitychange', visibilityChanged);
    suspend();
  }
  function fail(code, message = errors[code] || '음성 인식이 중단되었습니다. 마이크를 다시 켜거나 텍스트로 질문해 주세요.') {
    const draft = collecting ? questionText() : '';
    stop();
    onError(message, code, draft);
  }
  function finishQuestion() {
    if (!canListen() || !collecting) return;
    const question = questionText();
    release();
    clearQuestion();
    setState('waiting');
    if (question) onQuestion(question);
    else { onTranscript(''); onEmpty?.(); }
    if (canListen()) restartTimer = setTimeout(begin, 180);
  }
  function armEndpoint(delay) {
    clearTimeout(silenceTimer);
    silenceTimer = setTimeout(finishQuestion, delay);
  }
  function afterSpeech(hearing) {
    if (!questionText()) return 12000;
    if (interim) return hearing ? 9000 : 4500;
    return hearing ? 2800 : 1250;
  }
  function keepCurrentPart() {
    previousSessions = questionText();
    currentPart = '';
  }
  function begin() {
    if (!canListen() || recognition) return;
    clearTimeout(restartTimer);
    try {
      const session = new Recognition();
      recognition = session;
      session.lang = 'ko-KR';
      session.continuous = true;
      session.interimResults = true;
      session.maxAlternatives = 3;
      const startedAt = Date.now();
      let hadResults = false, hearing = false, audioEnded = false;
      let first = collecting ? 0 : null;
      let wakeLocked = collecting;
      let wakeInSession = false;

      function captureStarted() {
        if (recognition !== session || !canListen()) return;
        clearTimeout(startupTimer);
        if (collecting && silenceTimer === undefined) armEndpoint(questionText() ? 6500 : 12000);
      }

      function consume(event) {
        const { results } = event;
        if (!results) return;
        let hit = null;
        if (!wakeLocked) {
          // Look back far enough for "대" / "현" / "자" split across results.
          hit = findWake(results, first ?? Math.max(0, (event.resultIndex || 0) - 2));
          if (!hit) {
            if (collecting) {
              // The recognizer retracted a provisional wake word.
              clearQuestion();
              first = null;
              onTranscript('');
              setState('waiting');
            }
            return;
          }
          first = hit.first;
          wakeInSession = true;
          wakeLocked = hit.final;
          if (!collecting) { collecting = true; setState('listening'); }
        } else if (wakeInSession) {
          const found = findWake(results, first);
          if (found?.first === first) hit = found;
        }
        // The list is a full snapshot: indices before resultIndex remain
        // present; an interim at the end can be modified or removed.
        let nextPart = hit?.text || '';
        for (let i = hit ? hit.last + 1 : first; i < results.length; i++) {
          nextPart = joinSpeech(nextPart, bestText(results[i]));
        }
        // Direct questions may still start with a wake word spread across results.
        nextPart = nextPart.replace(wakeWord, '').trim();
        const nextInterim = results.length > 0 && !results[results.length - 1].isFinal;
        const changed = currentPart !== nextPart || interim !== nextInterim;
        currentPart = nextPart;
        interim = nextInterim;
        if (changed || silenceTimer === undefined) {
          onTranscript(questionText());
          armEndpoint(afterSpeech(hearing));
        }
      }

      session.onstart = captureStarted;
      session.onaudiostart = () => {
        audioEnded = false;
        if (recognition === session && canListen()) {
          meter.start();
          captureStarted();
        }
      };
      session.onaudioend = () => {
        audioEnded = true;
        if (recognition === session) meter.stop();
      };
      session.onspeechstart = () => {
        if (recognition !== session) return;
        captureStarted();
        hearing = true;
        // Don't submit the previous clause as a new utterance is starting.
        if (collecting) armEndpoint(12000);
      };
      session.onspeechend = () => {
        if (recognition !== session) return;
        hearing = false;
        if (collecting) armEndpoint(afterSpeech(false));
      };
      session.onresult = event => {
        if (recognition !== session || !canListen()) return;
        captureStarted();
        if (!audioEnded) meter.start();
        hadResults = true;
        quickEndings = networkRetries = 0;
        consume(event);
      };
      session.onerror = event => {
        if (recognition !== session) return;
        const code = event.error;
        if (code === 'no-speech' || code === 'aborted') { meter.stop(); return; }
        // Release the competing meter on a device with exclusive capture.
        const exclusive = code === 'audio-capture' && meter.yieldToRecognition();
        if (exclusive || (code === 'network' && networkRetries < 2)) {
          keepCurrentPart();
          clearTimeout(silenceTimer);
          silenceTimer = undefined;
          release();
          if (code === 'network') networkRetries++;
          restartTimer = setTimeout(begin, exclusive ? 280 : 320 * networkRetries);
          return;
        }
        fail(code);
      };
      session.onend = () => {
        if (recognition !== session) return;
        clearTimeout(startupTimer);
        meter.stop();
        recognition = null;
        if (!canListen()) return;
        quickEndings = !hadResults && Date.now() - startedAt < 1500 ? quickEndings + 1 : 0;
        if (quickEndings >= 4) {
          fail('service-unavailable', '음성 인식을 시작할 수 없습니다. 마이크와 브라우저 설정을 확인한 뒤 다시 켜 주세요.');
          return;
        }
        keepCurrentPart();
        // Some mobile browsers end each utterance despite continuous=true.
        // Resume quickly so a separate question can follow the invocation.
        restartTimer = setTimeout(begin, quickEndings ? 200 * quickEndings : 100);
      };
      // A browser can expose SpeechRecognition but never start its service.
      startupTimer = setTimeout(() => {
        if (recognition === session) fail('service-unavailable', '음성 인식 서비스가 응답하지 않습니다. 마이크 권한을 확인하거나 다른 입력 방식을 선택해 주세요.');
      }, 20000);
      session.start();
      if (recognition === session) setState(collecting ? 'listening' : 'waiting');
    } catch (error) {
      if (error.name === 'NotAllowedError') fail('not-allowed');
      else fail('start-failed', '마이크를 시작할 수 없습니다. 브라우저 설정을 확인해 주세요.');
    }
  }

  function start(direct) {
    if (!Recognition) {
      onError('이 브라우저에서는 음성 호출을 지원하지 않습니다. 텍스트로 질문할 수 있습니다.', 'unsupported', '');
      return;
    }
    if (direct) {
      // An existing wake session may contain ambient speech in its result list.
      release();
      clearQuestion();
      collecting = true;
      paused = false;
    } else if (enabled) return;
    if (!enabled) document.addEventListener('visibilitychange', visibilityChanged);
    enabled = true;
    meter.resetPermissionAttempt();
    quickEndings = networkRetries = 0;
    begin();
  }

  return {
    supported: Boolean(Recognition),
    start: () => start(false),
    startQuestion: () => start(true),
    stop,
    pause() {
      paused = true;
      suspend();
    },
    resume() {
      paused = false;
      begin();
    },
  };
}
