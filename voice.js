// Keep ambient speech out of the UI until a recognition result starts with the wake word.
const wakeWord = /^[\s.,!?“”‘’「」]*대\s*현\s*자(?:\s*(?:님|야|여)(?=$|[\s.,!?，。！？:：~…–—-]))?[\s.,!?，。！？:：~…–—-]*/u;
const errors = {
  'not-allowed': '마이크 사용 권한이 필요합니다. 브라우저의 사이트 설정에서 마이크를 허용한 뒤 다시 켜 주세요.',
  'service-not-allowed': '이 브라우저에서 음성 인식 서비스가 차단되었습니다. 텍스트로 질문할 수 있습니다.',
  'audio-capture': '마이크에 연결할 수 없습니다. 입력 장치를 확인한 뒤 다시 켜 주세요.',
  network: '음성 인식 서비스에 연결할 수 없습니다. 네트워크를 확인한 뒤 다시 켜 주세요.',
  'language-not-supported': '이 브라우저의 음성 인식 서비스는 한국어를 지원하지 않습니다. 텍스트로 질문할 수 있습니다.',
};

export function createWakeListener({ onState, onTranscript, onQuestion, onError }) {
  const Recognition = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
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
    if (!recognition) return;
    const old = recognition;
    recognition = null;
    old.onend = old.onresult = old.onerror = null;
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
      session.onresult = event => {
        if (recognition !== session || !canListen()) return;
        hadResults = true;
        quickEndings = 0;
        consume(event);
      };
      session.onerror = event => {
        if (recognition !== session || event.error === 'no-speech' || event.error === 'aborted') return;
        fail(errors[event.error] || '음성 인식이 중단되었습니다. 마이크를 다시 켜거나 텍스트로 질문해 주세요.');
      };
      session.onend = () => {
        if (recognition !== session) return;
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
