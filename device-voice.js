import { openingMarker } from './speech-markers.js';

const VOICE_DISCOVERY_MS = 800;
const START_TIMEOUT_MS = 2000;
const PROGRESS_INTERVAL_MS = 80;

// Short native utterances bound the wait if the platform swallows an end event.
// A long caption still advances as one cue across all of its utterances.
function speechParts(text) {
  const parts = [];
  let part = '';
  for (const character of text) {
    part += character;
    if (part.length >= 90 || (part.length >= 32 && /[。！？、，,.!?]/u.test(character))) {
      parts.push(part);
      part = '';
    }
  }
  if (part) parts.push(part);
  return parts;
}

function japaneseVoice(synth) {
  const local = synth.getVoices().filter(voice =>
    voice.localService === true && /^ja(?:[-_]|$)/iu.test(voice.lang));
  return local.find(voice => voice.default) || local[0];
}

// play() starts synchronously where possible. onEnd() and onError(message)
// settle the entire turn. stop() and AbortSignal cancel silently.
// onCue(index, overallProgress, withinCue) follows native start/end events.
// Intermediate motion is an estimate, anchored by native boundary events.
export function createDeviceVoice({ onCue, onMarker, onEnd, onError }) {
  let active;

  function release(turn, cancelSpeech) {
    active = null;
    clearTimeout(turn.timer);
    clearInterval(turn.ticker);
    if (turn.abort) turn.signal?.removeEventListener('abort', turn.abort);
    if (turn.discover) turn.synth.removeEventListener?.('voiceschanged', turn.discover);
    const utterance = turn.utterance;
    if (utterance) {
      utterance.onstart = utterance.onend = utterance.onerror = utterance.onboundary = null;
      if (cancelSpeech) {
        try { turn.synth.cancel(); } catch { /* A disconnected engine may already be silent. */ }
      }
    }
  }

  function stop() {
    if (active) release(active, true);
  }

  function fail(turn, message) {
    if (active !== turn) return;
    release(turn, true);
    onError(message);
  }

  function speak(turn, index, partIndex, offset) {
    if (active !== turn) return;
    const cue = turn.cues[index];
    const text = cue.parts[partIndex];
    let utterance;
    try {
      utterance = new globalThis.SpeechSynthesisUtterance(text);
      utterance.voice = turn.voice;
      utterance.lang = turn.voice.lang;
      utterance.pitch = 1;
      utterance.rate = cue.marker ? 1.02 : 1.13;
      turn.utterance = utterance;
      const isCurrent = () => active === turn && turn.utterance === utterance;
      let started = false;
      let startedAt;
      let anchorTime;
      let anchorFraction = 0;
      let fraction = 0;
      const estimatedMs = Math.max(280, 153 * text.length / utterance.rate);
      const emit = progress => {
        const done = offset + text.length * progress;
        onCue(index, (cue.before + done) / turn.length, done / cue.length);
      };
      function tick() {
        if (!isCurrent() || !started) return;
        const elapsed = (performance.now() - anchorTime) / estimatedMs;
        fraction = Math.max(fraction, Math.min(.96, anchorFraction + elapsed));
        emit(fraction);
      }
      function timeout(ms, message) {
        clearTimeout(turn.timer);
        turn.timer = setTimeout(() => { if (isCurrent()) fail(turn, message); }, ms);
      }

      utterance.onstart = () => {
        if (!isCurrent() || started) return;
        started = true;
        startedAt = anchorTime = performance.now();
        if (cue.marker && partIndex === 0) onMarker?.(turn.signal);
        timeout(Math.max(4200, estimatedMs * 3 + 1500), '기기 음성이 도중에 응답을 멈췄습니다.');
        turn.ticker = setInterval(tick, PROGRESS_INTERVAL_MS);
        emit(0);
      };
      utterance.onboundary = event => {
        if (!isCurrent() || !started || !Number.isFinite(event.charIndex)) return;
        anchorTime = performance.now();
        anchorFraction = Math.min(.96, Math.max(0, event.charIndex / text.length));
        tick();
      };
      utterance.onerror = () => {
        if (isCurrent()) fail(turn, '기기의 일본어 음성을 재생할 수 없습니다.');
      };
      utterance.onend = () => {
        if (!isCurrent()) return;
        if (!started) {
          fail(turn, '기기에서 일본어 음성 재생을 시작하지 못했습니다.');
          return;
        }
        clearTimeout(turn.timer);
        clearInterval(turn.ticker);
        turn.utterance = null;
        emit(1);
        if (active !== turn) return;
        if (partIndex + 1 < cue.parts.length) {
          turn.timer = setTimeout(() => speak(turn, index, partIndex + 1, offset + text.length), 0);
        } else if (index + 1 < turn.cues.length) {
          let gap = cue.marker ? 200 : 145;
          if (cue.marker?.interval) gap = Math.max(40, startedAt + cue.marker.interval * 1000 - performance.now());
          turn.timer = setTimeout(() => speak(turn, index + 1, 0, 0), gap);
        } else {
          release(turn, false);
          onEnd();
        }
      };
      timeout(START_TIMEOUT_MS, '기기에서 일본어 음성 재생을 시작하지 못했습니다.');
      turn.synth.speak(utterance);
    } catch {
      fail(turn, '기기의 일본어 음성을 재생할 수 없습니다.');
    }
  }

  function play({ cues, signal }) {
    stop();
    if (signal?.aborted) return;
    const turn = { cues: [], length: 0, signal };
    active = turn;
    if (!Array.isArray(cues) || !cues.length) {
      fail(turn, '재생할 일본어 대사가 없습니다.');
      return;
    }
    for (const [index, cue] of cues.entries()) {
      if (typeof cue?.ja !== 'string' || !cue.ja.trim()) {
        fail(turn, '재생할 일본어 대사가 없습니다.');
        return;
      }
      const value = cue.ja.trim();
      const marker = index === 0 && openingMarker(value);
      const spoken = marker ? marker.reading : value;
      turn.cues.push({ before: turn.length, length: spoken.length, parts: speechParts(spoken), marker });
      turn.length += spoken.length;
    }
    turn.abort = () => { if (active === turn) stop(); };
    signal?.addEventListener('abort', turn.abort, { once: true });
    try {
      turn.synth = globalThis.speechSynthesis;
      if (!turn.synth || typeof globalThis.SpeechSynthesisUtterance !== 'function') {
        fail(turn, '이 브라우저는 기기 음성 재생을 지원하지 않습니다.');
        return;
      }
      turn.discover = () => {
        if (active !== turn || turn.voice) return;
        try {
          turn.voice = japaneseVoice(turn.synth);
          if (!turn.voice) return;
          clearTimeout(turn.timer);
          turn.synth.removeEventListener?.('voiceschanged', turn.discover);
          speak(turn, 0, 0, 0);
        } catch {
          fail(turn, '기기의 일본어 음성을 확인할 수 없습니다.');
        }
      };
      turn.synth.addEventListener?.('voiceschanged', turn.discover);
      turn.timer = setTimeout(() => {
        if (active !== turn) return;
        turn.discover();
        if (active === turn && !turn.voice) fail(turn, '기기에 설치된 일본어 음성이 없습니다.');
      }, VOICE_DISCOVERY_MS);
      turn.discover();
    } catch {
      fail(turn, '기기의 일본어 음성을 확인할 수 없습니다.');
    }
  }

  return { play, stop };
}
