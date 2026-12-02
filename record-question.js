const LIMIT = 1024 * 1024;
const MAX_RECORDING_MS = 20_000;
const formats = [
  ['audio/webm;codecs=opus', 'webm'], ['audio/mp4', 'mp4'],
  ['audio/webm', 'webm'], ['audio/ogg;codecs=opus', 'ogg'],
];

function stopTracks(stream) {
  for (const track of stream?.getTracks() || []) track.stop();
}

export function createQuestionRecorder({ onState, onLevel, onTranscript, onError }) {
  const media = globalThis.navigator?.mediaDevices;
  const Recorder = globalThis.MediaRecorder;
  const format = Recorder && formats.find(([mime]) => Recorder.isTypeSupported?.(mime));
  const supported = Boolean(media?.getUserMedia && Recorder && (format || !Recorder.isTypeSupported));
  let active;

  function releaseMic(turn) {
    clearTimeout(turn.limitTimer);
    clearInterval(turn.meterTimer);
    turn.source?.disconnect();
    turn.analyser?.disconnect();
    if (turn.context && turn.context.state !== 'closed') void turn.context.close().catch(() => {});
    turn.source = turn.analyser = turn.context = null;
    stopTracks(turn.stream);
    turn.stream = null;
    if (turn.lastLevel) { turn.lastLevel = 0; onLevel?.(0); }
  }

  function cancel() {
    const turn = active;
    if (!turn) return;
    active = null;
    window.removeEventListener('pagehide', cancel);
    clearTimeout(turn.networkTimer);
    turn.controller.abort();
    if (turn.recorder) {
      turn.recorder.onstop = turn.recorder.ondataavailable = turn.recorder.onerror = null;
      if (turn.recorder.state !== 'inactive') {
        try { turn.recorder.stop(); } catch { /* Already stopped by the browser. */ }
      }
    }
    releaseMic(turn);
    turn.chunks.length = 0;
  }

  function fail(turn, message) {
    if (active !== turn) return;
    cancel();
    onError(message);
  }

  function finish() {
    const turn = active;
    if (!turn || turn.recorder?.state !== 'recording' || turn.stopping) return false;
    turn.stopping = true;
    clearTimeout(turn.limitTimer);
    try {
      // stop() queues the final dataavailable event followed by stop.
      turn.recorder.stop();
      return true;
    } catch {
      fail(turn, '녹음을 마치지 못했습니다. 다시 시도해 주세요.');
      return false;
    }
  }

  function startMeter(turn) {
    const Context = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!Context) return;
    try {
      const ctx = turn.context = new Context();
      const analyser = turn.analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      turn.source = ctx.createMediaStreamSource(turn.stream);
      turn.source.connect(analyser);
      void ctx.resume().catch(() => {});
      const samples = new Uint8Array(analyser.fftSize);
      let voiceFrames = 0, lastVoice = 0;
      turn.meterTimer = setInterval(() => {
        if (active !== turn || turn.stopping || ctx.state !== 'running') return;
        analyser.getByteTimeDomainData(samples);
        let squares = 0;
        for (const v of samples) squares += ((v - 128) / 128) ** 2;
        const rms = Math.sqrt(squares / samples.length);
        turn.meterFrames++;
        turn.peakRms = Math.max(turn.peakRms, rms);
        const level = Math.min(1, Math.sqrt(Math.max(0, rms - 0.006) / 0.16));
        turn.lastLevel = Math.round(level * 100) / 100;
        onLevel?.(turn.lastLevel);
        if (rms > 0.019) {
          voiceFrames++;
          lastVoice = performance.now();
        } else if (voiceFrames >= 4 && performance.now() - lastVoice >= 2600) {
          finish();
        }
      }, 64);
    } catch { /* Recording and the manual finish button work without a meter. */ }
  }

  async function transcribe(turn) {
    if (active !== turn) return;
    releaseMic(turn);
    if (active !== turn) return;
    if (!turn.size || (turn.meterFrames >= 6 && turn.peakRms < .002)) {
      fail(turn, '녹음된 음성이 들리지 않습니다. 마이크를 확인하고 다시 말해 주세요.');
      return;
    }
    const mime = (turn.recorder.mimeType || turn.chunks[0]?.type || '').split(';')[0].toLowerCase();
    const extension = formats.find(([type]) => type.split(';')[0] === mime)?.[1];
    if (!extension) { fail(turn, '이 브라우저의 녹음 형식을 지원하지 않습니다.'); return; }
    const form = new FormData();
    form.set('file', new Blob(turn.chunks, { type: mime }), 'question.' + extension);
    turn.chunks.length = 0;
    onState('transcribing');
    if (active !== turn) return;
    turn.networkTimer = setTimeout(() => fail(turn, '음성 변환 시간이 초과되었습니다. 다시 시도해 주세요.'), 35_000);
    try {
      const response = await fetch('/api/transcribe', {
        method: 'POST', mode: 'same-origin', credentials: 'same-origin', body: form, signal: turn.controller.signal,
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result?.error || '음성을 글로 변환하지 못했습니다.');
      const text = typeof result?.text === 'string' ? result.text.trim() : '';
      if (!text) throw new Error('질문을 알아듣지 못했습니다. 다시 말해 주세요.');
      if (active !== turn) return;
      cancel();
      onTranscript(text);
    } catch (error) {
      fail(turn, error instanceof TypeError || error instanceof SyntaxError ? '음성 변환 서비스에 연결하지 못했습니다.' : error.message);
    }
  }

  async function start() {
    if (active) return false;
    if (!supported) { onError('이 브라우저에서는 질문 녹음을 지원하지 않습니다.'); return false; }
    const turn = { controller: new AbortController(), chunks: [], size: 0, lastLevel: 0, meterFrames: 0, peakRms: 0 };
    active = turn;
    window.addEventListener('pagehide', cancel);
    try {
      turn.networkTimer = setTimeout(() => fail(turn, '음성 변환 서비스의 연결 상태를 확인하지 못했습니다.'), 8000);
      const status = await fetch('/api/status', {
        cache: 'no-store', mode: 'same-origin', credentials: 'same-origin', signal: turn.controller.signal,
      });
      const data = status.ok && await status.json();
      clearTimeout(turn.networkTimer);
      if (active !== turn) return false;
      if (!data || typeof data.configured !== 'boolean') throw new Error('음성 변환 서비스에 연결하지 못했습니다.');
      if (!data.configured && data.transcription !== 'local') {
        throw new Error('이 브라우저에서 사용할 한국어 받아쓰기가 연결되어 있지 않습니다. 아래에 질문을 입력해 주세요.');
      }
      const stream = await media.getUserMedia({ audio: { channelCount: 1, echoCancellation: true }, video: false });
      if (active !== turn) { stopTracks(stream); return false; }
      turn.stream = stream;
      const options = { audioBitsPerSecond: 64_000, ...(format && { mimeType: format[0] }) };
      const recorder = turn.recorder = new Recorder(stream, options);
      recorder.onerror = () => fail(turn, '마이크 녹음이 중단되었습니다. 다시 시도해 주세요.');
      recorder.ondataavailable = event => {
        if (active !== turn || !event.data.size) return;
        turn.size += event.data.size;
        if (turn.size > LIMIT) { fail(turn, '녹음 파일이 너무 큽니다. 질문을 짧게 해 주세요.'); return; }
        turn.chunks.push(event.data);
      };
      recorder.onstop = () => {
        if (turn.stopping) void transcribe(turn);
        else fail(turn, '녹음 도중 마이크 연결이 끊겼습니다. 다시 시도해 주세요.');
      };
      recorder.start(250);
      turn.limitTimer = setTimeout(() => { if (active === turn) finish(); }, MAX_RECORDING_MS);
      startMeter(turn);
      onState('recording');
      return true;
    } catch (error) {
      const messages = {
        NotAllowedError: '질문을 녹음하려면 사이트 설정에서 마이크를 허용해 주세요.',
        NotFoundError: '마이크를 찾지 못했습니다. 입력 장치를 확인해 주세요.',
        NotReadableError: '마이크에 접근하지 못했습니다. 다른 앱에서 사용 중인지 확인해 주세요.',
      };
      fail(turn, messages[error.name] || (error.name === 'Error' ? error.message : '질문 녹음을 시작하지 못했습니다.'));
      return false;
    }
  }

  return { supported, start, finish, cancel };
}
