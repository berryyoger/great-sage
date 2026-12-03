import { connectVoice, renderRoom, renderCueChime, createMixLimiter, ROOM_TAIL } from './sound-design.js';
import { shapePhraseEnding } from './phrase-ending.js';
import { analyseSpeechPlan } from './speech-dynamics.js';
import { openingMarker } from './speech-markers.js';

const CAPTION_HOLD = 0.50;
const LOCAL_AUDIO_TIMEOUT = 8000;
const SPEECH_AUDIO_TIMEOUT = 15000;
const STOP_FADE = 0.008;
// Older one-file masters contain an unpitched opening.
const RECORDED_MARKER_RATE = 2 ** (2 / 12);

function nextOnset(marker, voicedDuration) {
  // The reference interval begins on the marker's first sound. A longer
  // rendition still gets to finish its final consonant before the reply.
  if (!marker) return voicedDuration + 0.145;
  return marker.interval == null ? voicedDuration + 0.20 : Math.max(marker.interval, voicedDuration + 0.04);
}

function mutedTiming(cues, timings, duration) {
  let next = 0.065;
  const starts = cues.map((cue, i) => {
    const start = timings?.[i] ?? next;
    const letters = [...(cue.ja || cue.ko)].filter(char => /[\p{L}\p{N}]/u.test(char)).length;
    const marker = i === 0 ? openingMarker(cue.ja) : null;
    const estimate = marker ? 0.28 : Math.max(0.7, letters / 7.15);
    const speech = cue.speechDuration ?? (Number.isFinite(marker?.end) ? marker.end - marker.start : estimate);
    next = start + (i + 1 < cues.length ? nextOnset(marker, speech) : speech + CAPTION_HOLD);
    return start;
  });
  return { starts, duration: Number.isFinite(duration) && duration > starts.at(-1) ? duration : next };
}

// Split the recorded master inside its quiet gap. Moving the body as a unit
// preserves its internal edit and its subtitle clock without a second MP3 encode.
function recordedPlan(starts, duration, markerEnd, marker, buffer = null) {
  if (!(markerEnd > starts[0] && markerEnd < starts[1])) {
    return { starts, duration, clips: buffer ? [{ buffer, time: 0, offset: 0, length: duration }] : [] };
  }
  const markerLength = (markerEnd - starts[0]) / RECORDED_MARKER_RATE;
  const interval = nextOnset(marker, markerLength);
  const shift = starts[0] + interval - starts[1];
  // Keep the original room in the gap, trimming its quietest middle if it
  // is longer than the new gap. Neither half can start before time zero.
  const keep = Math.min((starts[1] - markerEnd) / 2, (interval - markerLength) / (1 + 1 / RECORDED_MARKER_RATE));
  const bodyOffset = starts[1] - keep;
  const lead = starts[0] * (1 - 1 / RECORDED_MARKER_RATE);
  return {
    starts: starts.map((time, index) => index === 0 ? time : time + shift),
    markerEnd: starts[0] + markerLength,
    duration: duration + shift,
    clips: buffer ? [
      { buffer, time: lead, offset: 0, length: markerEnd + keep, rate: RECORDED_MARKER_RATE },
      { buffer, time: bodyOffset + shift, offset: bodyOffset, length: duration - bodyOffset },
    ] : [],
  };
}

// Measure direct speech before the room. One gain per line preserves its accent
// and release while bringing independently synthesized clauses to preset level.
function measureSpeech(buffer) {
  const left = buffer.getChannelData(0);
  const right = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : left;
  const width = Math.max(1, Math.round(buffer.sampleRate * 0.008));
  const powers = [];
  let peak = 0, loudest = 0;
  let first = -1;
  let last = 0;
  for (let i = 0; i < left.length; i += width) {
    let energy = 0;
    const end = Math.min(i + width, left.length);
    for (let k = i; k < end; k++) {
      const sample = (left[k] + right[k]) / 2;
      energy += sample * sample;
      peak = Math.max(peak, Math.abs(sample));
    }
    const power = energy / (end - i);
    if (power < 0.0018 ** 2) continue;
    powers.push(power);
    loudest = Math.max(loudest, power);
    if (first < 0) first = i;
    last = end;
  }
  if (first < 0) throw new Error('음성에서 발화 구간을 찾을 수 없습니다.');
  const active = powers.filter(power => power >= loudest * 10 ** (-24 / 10));
  const rms = Math.sqrt(active.reduce((sum, power) => sum + power, 0) / active.length);
  const gain = Math.min(10 ** (9 / 20), 10 ** (-15 / 20) / rms, 0.86 / peak);
  return { span: { start: first / buffer.sampleRate, end: last / buffer.sampleRate }, gain };
}

async function readAudio(context, url, options) {
  const response = await fetch(url, options);
  if (!response.ok) {
    const problem = await response.json().catch(() => null);
    throw new Error(problem?.error || '응답 음성을 불러오지 못했습니다.');
  }
  const bytes = await response.arrayBuffer();
  if (options.signal.aborted) throw options.signal.reason;
  return context.decodeAudioData(bytes);
}

// Decoders need not support AbortSignal. Settle the caller even if decoding
// never returns, and let the owning turn cancel any requests still in flight.
async function waitForPlan(plan, signal, timeoutMs) {
  let cancel;
  let timer;
  const interrupted = new Promise((_, reject) => {
    cancel = () => reject(signal.reason);
    signal.addEventListener('abort', cancel, { once: true });
    timer = setTimeout(() => reject(new Error('응답 음성을 준비하는 시간이 초과되었습니다.')), timeoutMs);
  });
  try {
    return await Promise.race([plan, interrupted]);
  } finally {
    signal.removeEventListener('abort', cancel);
    clearTimeout(timer);
  }
}

export function createPlayer({ onCue, onEnd, onBlocked, onError, onLevel }) {
  let context;
  let impulse;
  let chimeBuffer;
  let stopFallbackChime;
  let active;
  const openingClips = new Map();
  const replayPlans = new WeakMap();

  function createChime(ctx, destination) {
    chimeBuffer ??= renderCueChime(ctx);
    const source = ctx.createBufferSource();
    source.buffer = chimeBuffer;
    const gain = ctx.createGain();
    gain.gain.value = 0.35;
    source.connect(gain).connect(destination);
    return { source, gain };
  }

  // Native speech owns its audio clock. Ring only when its first utterance
  // actually starts and this page already has an unlocked audio context.
  function playFallbackChime(signal) {
    if (context?.state !== 'running' || signal?.aborted || active || stopFallbackChime) return;
    let sound;
    function cleanup() {
      signal?.removeEventListener('abort', cancel);
      if (sound) {
        sound.source.onended = null;
        sound.source.disconnect();
        sound.gain.disconnect();
      }
      stopFallbackChime = null;
    }
    function cancel() {
      sound.source.stop();
      cleanup();
    }
    try {
      sound = createChime(context, context.destination);
      stopFallbackChime = cancel;
      sound.source.onended = cleanup;
      signal?.addEventListener('abort', cancel, { once: true });
      sound.source.start();
    } catch { cleanup(); }
  }

  function release(turn, fade) {
    turn.controller.abort();
    turn.signal?.removeEventListener('abort', turn.cancel);
    clearTimeout(turn.endTimer);
    cancelAnimationFrame(turn.frame);
    const ctx = turn.context;
    const now = ctx?.currentTime ?? 0;
    const fading = fade && turn.output && !turn.outputMuted &&
      ctx.state === 'running' && now > turn.startTime;
    const end = fading ? now + STOP_FADE : 0;
    const clock = turn.sources.at(-1);
    let watchdog;
    function disconnect() {
      clearTimeout(watchdog);
      ctx?.removeEventListener('statechange', deviceChanged);
      if (clock) clock.onended = null;
      for (const source of turn.sources) source.disconnect();
      for (const node of turn.effects) node.disconnect();
    }
    function deviceChanged() {
      if (ctx.state !== 'running') disconnect();
    }
    if (fading) {
      const gain = turn.output.gain;
      const level = gain.value;
      gain.cancelScheduledValues(now);
      gain.setValueAtTime(level, now);
      gain.linearRampToValueAtTime(0, end);
      ctx.addEventListener('statechange', deviceChanged);
      // A device that suspends or loses its end event must release the old graph.
      watchdog = setTimeout(disconnect, 100);
    }
    for (const source of turn.sources) {
      source.onended = fading && source === clock ? disconnect : null;
      try { source.stop(end); } catch { /* It may already have finished. */ }
    }
    if (!fading) disconnect();
  }

  function stop(fade = true) {
    stopFallbackChime?.();
    if (!active) return;
    const turn = active;
    active = null;
    release(turn, fade);
    onLevel?.(0);
  }

  function fail(turn, error) {
    if (active !== turn) return;
    stop(false);
    onError(error?.message || '응답 음성을 재생하지 못했습니다.');
  }

  function finish(turn) {
    if (active !== turn) return;
    const last = turn.plan.starts.length - 1;
    onCue(last, 1, 1, turn.plan.captions?.[last], turn.dynamics?.cues[last]);
    if (active !== turn) return;
    stop(false);
    onEnd();
  }

  function tick(turn) {
    if (active !== turn || turn.blocked) return;
    const clock = turn.muted ? performance.now() / 1000 : context.currentTime;
    const elapsed = clock - turn.startTime;
    const { starts, duration } = turn.plan;
    while (turn.cue + 1 < starts.length && starts[turn.cue + 1] <= elapsed) turn.cue++;
    const start = starts[turn.cue] ?? 0;
    const end = starts[turn.cue + 1] ?? duration;
    const withinCue = turn.cue < 0 ? 0 : Math.min(1, (elapsed - start) / Math.max(0.001, end - start));
    onCue(turn.cue, Math.max(0, Math.min(1, elapsed / duration)), withinCue, turn.plan.captions?.[turn.cue], turn.dynamics?.cues[turn.cue]);
    if (active === turn) onLevel?.(!turn.outputMuted && turn.cue >= 0 ? turn.dynamics?.levelAt(elapsed) ?? 0 : 0);
    if (active === turn) turn.frame = requestAnimationFrame(() => tick(turn));
  }

  function markBlocked(turn, retry = false) {
    if (active !== turn || (turn.blocked && !retry)) return;
    turn.blocked = true;
    cancelAnimationFrame(turn.frame);
    onLevel?.(0);
    onBlocked();
  }

  function audioContext() {
    if (context && context.state !== 'closed') return context;
    const Constructor = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!Constructor) throw new Error('이 브라우저는 응답 음성 재생을 지원하지 않습니다. 무음으로 이용할 수 있습니다.');
    const ctx = new Constructor();
    context = ctx;
    impulse = null;
    chimeBuffer = null;
    ctx.addEventListener('statechange', () => {
      const turn = active;
      if (turn?.context !== ctx) return;
      if (ctx.state === 'closed') {
        fail(turn, new Error('응답 음성 재생이 중단되었습니다.'));
        return;
      }
      if (!turn.plan) return;
      if (ctx.state === 'running') startSound(turn);
      else if (turn.started) markBlocked(turn);
    });
    return ctx;
  }

  // Invoke synchronously from a click or submit. A blocked resume() can stay
  // pending indefinitely, so callers receive a bounded result and can retry.
  async function unlock() {
    let timer;
    try {
      const ctx = audioContext();
      if (ctx.state === 'running') return true;
      await Promise.race([
        ctx.resume(),
        new Promise(resolve => { timer = setTimeout(resolve, 200); }),
      ]);
      return ctx.state === 'running';
    } catch {
      return false;
    } finally {
      clearTimeout(timer);
    }
  }

  async function loadSegments(ctx, signal, cues, bundled) {
    const segments = await Promise.all(cues.map(async (cue, index) => {
      const opening = index === 0 ? openingMarker(cue.ja) : null;
      if (opening) {
        if (openingClips.has(opening.url)) return openingClips.get(opening.url);
        try {
          const buffer = await readAudio(ctx, opening.url, { signal });
          if (signal.aborted) throw signal.reason;
          if (buffer.duration < (opening.end ?? 0)) throw new Error('불완전한 시작 음성');
          const segment = { buffer, ...(Number.isFinite(opening.end) ? { span: opening } : measureSpeech(buffer)) };
          openingClips.set(opening.url, segment);
          return segment;
        } catch (error) {
          if (signal.aborted || bundled) throw error;
          // General answers can synthesize a missing marker and retry its asset next turn.
        }
      }
      const buffer = bundled ? await readAudio(ctx, cue.clip, { signal }) : await readAudio(ctx, '/api/speak', {
        method: 'POST', signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ spoken: opening?.reading || cue.ja, language: 'ja' }),
      });
      if (signal.aborted) throw signal.reason;
      const { span, gain } = measureSpeech(buffer);
      if (opening || /[、,，]$/u.test(cue.ja)) return { buffer, span, gain };
      const question = /(?:[?？]|(?:です|ます|でした|ました|ません|しょう)か[。．.]?)[」』）]*$/u.test(cue.ja);
      if (!question && index !== cues.length - 1 && !/[。．.!！][」』）]*$/u.test(cue.ja)) return { buffer, span, gain };
      return { buffer: shapePhraseEnding(ctx, buffer, span, question ? 'question' : 'statement'), span, gain };
    }));
    if (signal.aborted) throw signal.reason;
    const starts = [];
    const marker = openingMarker(cues[0].ja);
    let onset = 0.065;
    const clips = segments.map(({ buffer, span, gain }, i) => {
      const offset = Math.max(0, span.start - 0.022);
      const end = Math.min(buffer.duration, span.end + 0.035);
      starts.push(onset);
      const time = onset - (span.start - offset);
      const spoken = span.end - span.start;
      onset += i + 1 < segments.length ? nextOnset(i === 0 ? marker : null, spoken) : spoken;
      return { buffer, time, offset, length: end - offset, gain };
    });
    const first = segments[0].span;
    return { starts, markerEnd: marker ? starts[0] + first.end - first.start : undefined,
      speechEnd: onset, duration: onset + CAPTION_HOLD, clips };
  }

  async function loadPlan(ctx, signal, cues, audioUrl, timings, markerEnd) {
    if (!audioUrl) return loadSegments(ctx, signal, cues, false);
    if (cues.length > 1 && cues.slice(1).every(cue => cue.clip)) {
      try {
        return await loadSegments(ctx, signal, cues, true);
      } catch (error) {
        if (signal.aborted) throw error;
        // The complete studio master also plays offline if a clip is missing.
      }
    }
    const buffer = await readAudio(ctx, audioUrl, { signal });
    const starts = timings || mutedTiming(cues).starts;
    if (starts.at(-1) >= buffer.duration) throw new Error('예시 음성과 자막 길이가 맞지 않습니다.');
    const plan = recordedPlan(starts, buffer.duration, markerEnd, openingMarker(cues[0].ja), buffer);
    plan.speechEnd = Math.max(plan.starts.at(-1), plan.duration - CAPTION_HOLD);
    plan.captions = cues.map(cue => cue.masterCaption ?? cue.ko);
    return plan;
  }

  function startSound(turn) {
    if (active !== turn || !turn.plan || context.state !== 'running') return;
    if (turn.started) {
      if (turn.blocked) {
        turn.blocked = false;
        tick(turn);
      }
      return;
    }
    turn.started = true;
    turn.blocked = false;
    try {
      const input = context.createGain();
      const limiter = createMixLimiter(context);
      const output = context.createGain();
      turn.effects.push(input, limiter, output);
      turn.output = output;
      impulse ??= renderRoom(context);
      if (turn.marker) chimeBuffer ??= renderCueChime(context);
      const lead = Math.max(0.025, (turn.notBefore - performance.now()) / 1000);
      turn.startTime = context.currentTime + lead;
      const markerInput = turn.marker && Number.isFinite(turn.plan.markerEnd) ? context.createGain() : null;
      if (markerInput) turn.effects.push(markerInput);
      turn.effects.push(...connectVoice(context, input, limiter, impulse, turn.startTime, turn.plan, turn.marker, markerInput));
      limiter.connect(output).connect(context.destination);
      if (turn.marker) {
        const chime = createChime(context, limiter);
        turn.effects.push(chime.gain);
        turn.sources.push(chime.source);
        chime.source.start(turn.startTime + turn.plan.starts[0]);
      }
      for (const [index, clip] of turn.plan.clips.entries()) {
        const source = context.createBufferSource();
        turn.sources.push(source);
        source.buffer = clip.buffer;
        source.playbackRate.value = clip.rate ?? 1;
        const bus = index === 0 && markerInput ? markerInput : input;
        if (clip.gain === undefined) source.connect(bus);
        else {
          const level = context.createGain();
          level.gain.value = clip.gain;
          source.connect(level).connect(bus);
          turn.effects.push(level);
        }
        source.start(turn.startTime + clip.time, clip.offset, clip.length);
      }
      // Audio time also advances in a background tab, where animation frames stop.
      const end = context.createBufferSource();
      turn.sources.push(end);
      end.buffer = context.createBuffer(1, 1, context.sampleRate);
      end.connect(context.destination);
      end.onended = () => finish(turn);
      const last = turn.plan.clips.at(-1);
      const release = Math.max(turn.plan.duration, last.time + last.length / (last.rate ?? 1) + ROOM_TAIL);
      end.start(turn.startTime + release);
      tick(turn);
    } catch (error) {
      fail(turn, error);
    }
  }

  async function resume() {
    const turn = active;
    if (!turn || turn.muted) return false;
    if (turn.context?.state === 'closed') {
      fail(turn, new Error('응답 음성 재생이 중단되었습니다.'));
      return false;
    }
    const allowed = await unlock();
    if (active !== turn) return false;
    if (allowed) startSound(turn);
    else if (turn.plan) markBlocked(turn, true);
    return allowed;
  }

  async function play({ cues, audioUrl, timings, duration, markerEnd, localJapaneseSpeech = false, cacheForReplay = false, visualsReady, muted = false, signal, notBefore = 0 }) {
    stop();
    if (signal?.aborted) return;
    const turn = {
      controller: new AbortController(), signal, muted, sources: [], effects: [], cue: -1,
      notBefore: Number.isFinite(notBefore) ? notBefore : 0,
      cancel: () => { if (active === turn) stop(); },
    };
    active = turn;
    onLevel?.(0);
    signal?.addEventListener('abort', turn.cancel, { once: true });
    try {
      if (!Array.isArray(cues) || !cues.length) throw new Error('표시할 응답이 없습니다.');
      turn.marker = openingMarker(cues[0].ja);
      if (timings != null && (!Array.isArray(timings) || timings.length !== cues.length || timings.some((t, i) =>
        !Number.isFinite(t) || t < 0 || (i > 0 && t < timings[i - 1])))) {
        if (!muted) throw new Error('예시 응답의 자막 시간을 읽지 못했습니다.');
        // A damaged audio timeline must not prevent the caption-only fallback.
        timings = undefined;
        duration = undefined;
      }
      if (muted) {
        await visualsReady;
        if (active !== turn) return;
        const timedClips = audioUrl && cues.length > 1 && cues.slice(1).every(cue => Number.isFinite(cue.speechDuration));
        const timing = timedClips ? mutedTiming(cues) : mutedTiming(cues, timings, duration);
        turn.plan = recordedPlan(timing.starts, timing.duration, audioUrl && !timedClips ? markerEnd : null, turn.marker);
        const now = performance.now();
        const startMs = Math.max(now, turn.notBefore);
        turn.startTime = startMs / 1000;
        turn.endTimer = setTimeout(() => finish(turn), startMs - now + turn.plan.duration * 1000);
        tick(turn);
        return;
      }
      const ctx = audioContext();
      turn.context = ctx;
      const ready = unlock();
      const audioSignal = turn.controller.signal;
      // The local CPU renders two clauses at a time, each with a 30-second
      // deadline. Later clauses may still be queued when the first pair finish.
      const batches = Math.max(1, Math.ceil((cues.length - 1) / 2));
      const speechTimeout = localJapaneseSpeech ? 30000 * batches + 2000 : SPEECH_AUDIO_TIMEOUT;
      let prepared = cacheForReplay && signal && replayPlans.get(signal);
      if (!prepared || prepared.context !== ctx || prepared.cues !== cues) {
        const plan = await waitForPlan(loadPlan(ctx, audioSignal, cues, audioUrl, timings, markerEnd), audioSignal,
          audioUrl ? LOCAL_AUDIO_TIMEOUT : speechTimeout);
        if (active !== turn) return;
        prepared = { context: ctx, cues, plan, dynamics: analyseSpeechPlan(plan) };
        if (cacheForReplay && signal) replayPlans.set(signal, prepared);
      }
      await visualsReady;
      if (active !== turn) return;
      turn.dynamics = prepared.dynamics;
      turn.plan = prepared.plan;
      await ready;
      if (active !== turn) return;
      if (ctx.state === 'running') startSound(turn);
      else markBlocked(turn);
    } catch (error) {
      fail(turn, error);
    }
  }

  function setMuted(muted) {
    const turn = active;
    if (!turn) return false;
    if (turn.muted) return Boolean(muted);
    if (!turn.output || turn.blocked) return false;
    const gain = turn.output.gain;
    gain.setTargetAtTime(muted ? 0 : 1, context.currentTime, 0.008);
    turn.outputMuted = Boolean(muted);
    if (muted) onLevel?.(0);
    return true;
  }

  return { play, resume, unlock, stop, setMuted, playFallbackChime };
}
