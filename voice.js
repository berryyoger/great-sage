// Keep ambient speech out of the UI until a recognition result starts with the wake word.
const wakeWord = /^[\s.,!?“”‘’「」]*대\s*현\s*자(?:\s*(?:님|야|여)(?=$|[\s.,!?，。！？:：~…–—-]))?[\s.,!?，。！？:：~…–—-]*/u;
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

export function createWakeListener({ onState, onTranscript, onQuestion, onError, onLevel }) {
  const Recognition = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
  const meter = createInputMeter(onLevel);
  let recognition = null;
  let enabled = false;
  let paused = false;
  let state = 'off';
  let collecting = false;
  let confirmed = '';
  let pending = '';
  let silenceTimer;
  let restartTimer;
  let quickEndings = 0;

  function setState(next) {
    if (state === next) return;
    state = next;
    onState(next);
  }

  function canListen() {
    return enabled && !paused && !document.hidden;
  }

  function resetQuestion() {
    clearTimeout(silenceTimer);
    collecting = false;
    confirmed = '';
    pending = '';
  }

  function release() {
    clearTimeout(restartTimer);
    meter.stop();
    if (!recognition) return;
    const old = recognition;
    recognition = null;
    old.onaudiostart = old.onaudioend = old.onend = old.onresult = old.onerror = null;
    try { old.abort(); } catch { /* The browser may already have ended the session. */ }
  }

  function suspend() {
    release();
    resetQuestion();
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

  function fail(message) {
    stop();
    onError(message);
  }

  function questionText() {
    return [confirmed, pending].filter(Boolean).join(' ').trim();
  }

  function finishQuestion() {
    if (!canListen() || !collecting) return;
    const question = questionText();
    // A late final result from the old session must not open another turn.
    release();
    resetQuestion();
    setState('waiting');
    if (question) onQuestion(question);
    else onTranscript('');
    if (canListen()) restartTimer = setTimeout(begin, 250);
  }

  function consume(event) {
    const partials = [];
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const result = event.results[i];
      let text = result[0]?.transcript.trim() || '';
      if (!collecting) {
        if (!wakeWord.test(text)) continue;
        collecting = true;
        setState('listening');
      }
      text = text.replace(wakeWord, '').trim();
      if (result.isFinal) confirmed = [confirmed, text].filter(Boolean).join(' ');
      else if (text) partials.push(text);
    }
    if (!collecting) return;
    pending = partials.join(' ');
    const text = questionText();
    onTranscript(text);
    clearTimeout(silenceTimer);
    // Leave time for a separate question after the wake word. Interim text gets
    // a longer pause so momentary hesitation does not cut a sentence short.
    silenceTimer = setTimeout(finishQuestion, text ? (pending ? 1700 : 950) : 11000);
  }

  function begin() {
    if (!canListen() || recognition) return;
    clearTimeout(restartTimer);
    let session;
    try {
      session = new Recognition();
      recognition = session;
      session.lang = 'ko-KR';
      session.continuous = true;
      session.interimResults = true;
      const startedAt = Date.now();
      let hadResults = false;
      let audioEnded = false;
      session.onaudiostart = () => {
        audioEnded = false;
        if (recognition === session && canListen()) meter.start();
      };
      session.onaudioend = () => {
        audioEnded = true;
        if (recognition === session) meter.stop();
      };
      session.onresult = event => {
        if (recognition !== session || !canListen()) return;
        if (!audioEnded) meter.start();
        hadResults = true;
        quickEndings = 0;
        consume(event);
      };
      session.onerror = event => {
        if (recognition !== session) return;
        if (event.error === 'no-speech' || event.error === 'aborted') { meter.stop(); return; }
        // A few devices give exclusive access to a single microphone stream.
        // Retry recognition by itself once if both captures were in use.
        if (event.error === 'audio-capture' && meter.yieldToRecognition()) {
          release();
          restartTimer = setTimeout(begin, 280);
          return;
        }
        fail(errors[event.error] || '음성 인식이 중단되었습니다. 마이크를 다시 켜거나 텍스트로 질문해 주세요.');
      };
      session.onend = () => {
        if (recognition !== session) return;
        meter.stop();
        recognition = null;
        if (!canListen()) return;
        quickEndings = !hadResults && Date.now() - startedAt < 1500 ? quickEndings + 1 : 0;
        if (quickEndings >= 4) {
          fail('음성 인식을 시작할 수 없습니다. 마이크와 브라우저 설정을 확인한 뒤 다시 켜 주세요.');
          return;
        }
        // A browser may end the session after an interim result. Preserve that
        // phrase if the rest of the question arrives in the next session.
        if (pending) {
          confirmed = questionText();
          pending = '';
        }
        restartTimer = setTimeout(begin, 250 * Math.max(1, quickEndings));
      };
      session.start();
      if (recognition === session) setState(collecting ? 'listening' : 'waiting');
    } catch (error) {
      fail(error.name === 'NotAllowedError' ? errors['not-allowed'] : '마이크를 시작할 수 없습니다. 브라우저 설정을 확인해 주세요.');
    }
  }

  return {
    supported: Boolean(Recognition),
    start() {
      if (!Recognition) {
        onError('이 브라우저에서는 음성 호출을 지원하지 않습니다. 텍스트로 질문할 수 있습니다.');
        return;
      }
      if (enabled) return;
      enabled = true;
      meter.resetPermissionAttempt();
      quickEndings = 0;
      document.addEventListener('visibilitychange', visibilityChanged);
      begin();
    },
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
