import { connectVoice, renderRoom, createMixLimiter, ROOM_TAIL } from './sound-design.js';
import { shapePhraseEnding } from './phrase-ending.js';

const CAPTION_HOLD = 0.50;
const LOCAL_AUDIO_TIMEOUT = 8000;
const SPEECH_AUDIO_TIMEOUT = 15000;
const MARKER_PAUSE = 0.70;
const STOP_FADE = 0.008;
// Older one-file masters contain an unpitched opening.
const RECORDED_MARKER_RATE = 2 ** (2 / 12);
const openings = {
  '解。': { url: '/assets/kai.wav', start: 0.065, end: 0.3172 },
  '問。': { url: '/assets/mon.wav', start: 0.065, end: 0.3551 },
};

function pauseAfter(cue, index) {
  return index === 0 && /^\s*(解|答|かい)[。．.！!?？\s]*$/u.test(cue.ja) ? MARKER_PAUSE : 0.20;
}

function mutedTiming(cues, timings, duration) {
  let next = 0.065;
  const starts = cues.map((cue, i) => {
    const start = timings?.[i] ?? next;
    const letters = [...(cue.ja || cue.ko)].filter(char => /[\p{L}\p{N}]/u.test(char)).length;
    const short = i === 0 && pauseAfter(cue, i) === MARKER_PAUSE;
    const opening = i === 0 && Object.hasOwn(openings, cue.ja) && openings[cue.ja];
    const estimate = short ? 0.28 : Math.max(0.7, letters / 6.4);
    const speech = cue.speechDuration ?? (opening ? opening.end - opening.start : estimate);
    next = start + speech + (i + 1 < cues.length ? pauseAfter(cue, i) : CAPTION_HOLD);
    return start;
  });
  return { starts, duration: Number.isFinite(duration) && duration > starts.at(-1) ? duration : next };
}

// Split the recorded master inside its quiet gap. Moving the body as a unit
// preserves its internal edit and its subtitle clock without a second MP3 encode.
function recordedPlan(starts, duration, markerEnd, buffer = null) {
  if (!(markerEnd > starts[0] && markerEnd < starts[1])) {
    return { starts, duration, clips: buffer ? [{ buffer, time: 0, offset: 0, length: duration }] : [] };
  }
  const markerLength = (markerEnd - starts[0]) / RECORDED_MARKER_RATE;
  const shift = starts[0] + markerLength + MARKER_PAUSE - starts[1];
  const split = (markerEnd + starts[1]) / 2;
  const lead = starts[0] * (1 - 1 / RECORDED_MARKER_RATE);
  return {
    starts: starts.map((time, index) => index === 0 ? time : time + shift),
    duration: duration + shift,
    clips: buffer ? [
      { buffer, time: lead, offset: 0, length: split, rate: RECORDED_MARKER_RATE },
      { buffer, time: split + shift, offset: split, length: duration - split },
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
  let active;
  const openingClips = new Map();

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
    onCue(last, 1, 1, turn.plan.captions?.[last]);
    if (active !== turn) return;
    stop(false);
    onEnd();
  }

  function sampleOutput(turn) {
    if (!onLevel) return;
    if (!turn.meter || turn.outputMuted || turn.cue < 0) {
      onLevel(0);
      return;
    }
    // Measure the final audible mix, including room reflections. One short
    // waveform window follows syllables without a separate animation clock.
    const samples = turn.waveform;
    turn.meter.getFloatTimeDomainData(samples);
    let power = 0;
    for (let i = 0; i < samples.length; i++) power += samples[i] * samples[i];
    const floorDb = -52;
    const rmsDb = 10 * Math.log10(power / samples.length);
    onLevel(Math.max(0, Math.min(1, (rmsDb - floorDb) / (-12 - floorDb))));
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
    onCue(turn.cue, Math.max(0, Math.min(1, elapsed / duration)), withinCue, turn.plan.captions?.[turn.cue]);
    if (active === turn) sampleOutput(turn);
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
      const opening = index === 0 && Object.hasOwn(openings, cue.ja) && openings[cue.ja];
      if (opening) {
        if (openingClips.has(cue.ja)) return openingClips.get(cue.ja);
        try {
          const buffer = await readAudio(ctx, opening.url, { signal });
          if (signal.aborted) throw signal.reason;
          if (buffer.duration < opening.end) throw new Error('불완전한 시작 음성');
          const segment = { buffer, span: opening };
          openingClips.set(cue.ja, segment);
          return segment;
        } catch (error) {
          if (signal.aborted || bundled) throw error;
          // General answers can synthesize a missing marker and retry its asset next turn.
        }
      }
      const buffer = bundled ? await readAudio(ctx, cue.clip, { signal }) : await readAudio(ctx, '/api/speak', {
        method: 'POST', signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ spoken: cue.ja, language: 'ja' }),
      });
      if (signal.aborted) throw signal.reason;
      const { span, gain } = measureSpeech(buffer);
      if (opening || /[、,，]$/u.test(cue.ja)) return { buffer, span, gain };
      const question = /(?:[?？]|(?:です|ます|でした|ました|ません|しょう)か[。．.]?)[」』）]*$/u.test(cue.ja);
      if (!question && index !== cues.length - 1) return { buffer, span, gain };
      return { buffer: shapePhraseEnding(ctx, buffer, span, question ? 'question' : 'statement'), span, gain };
    }));
    if (signal.aborted) throw signal.reason;
    const starts = [];
    let onset = 0.065;
    const clips = segments.map(({ buffer, span, gain }, i) => {
      const offset = Math.max(0, span.start - 0.022);
      const end = Math.min(buffer.duration, span.end + 0.035);
      starts.push(onset);
      const time = onset - (span.start - offset);
      onset += span.end - span.start;
      if (i + 1 < segments.length) onset += pauseAfter(cues[i], i);
      return { buffer, time, offset, length: end - offset, gain };
    });
    return { starts, speechEnd: onset, duration: onset + CAPTION_HOLD, clips };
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
    const plan = recordedPlan(starts, buffer.duration, markerEnd, buffer);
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
      const lead = Math.max(0.025, (turn.notBefore - performance.now()) / 1000);
      turn.startTime = context.currentTime + lead;
      turn.effects.push(...connectVoice(context, input, limiter, impulse, turn.startTime, turn.plan, turn.opening));
      limiter.connect(output);
      if (onLevel) {
        const meter = context.createAnalyser();
        meter.fftSize = 512;
        turn.meter = meter;
        turn.waveform = new Float32Array(meter.fftSize);
        turn.effects.push(meter);
        output.connect(meter).connect(context.destination);
      } else output.connect(context.destination);
      for (const clip of turn.plan.clips) {
        const source = context.createBufferSource();
        turn.sources.push(source);
        source.buffer = clip.buffer;
        source.playbackRate.value = clip.rate ?? 1;
        if (clip.gain === undefined) source.connect(input);
        else {
          const level = context.createGain();
          level.gain.value = clip.gain;
          source.connect(level).connect(input);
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

  async function play({ cues, audioUrl, timings, duration, markerEnd, localJapaneseSpeech = false, muted = false, signal, notBefore = 0 }) {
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
      turn.opening = cues[0].ja;
      if (timings != null && (!Array.isArray(timings) || timings.length !== cues.length || timings.some((t, i) =>
        !Number.isFinite(t) || t < 0 || (i > 0 && t < timings[i - 1])))) {
        if (!muted) throw new Error('예시 응답의 자막 시간을 읽지 못했습니다.');
        // A damaged audio timeline must not prevent the caption-only fallback.
        timings = undefined;
        duration = undefined;
      }
      if (muted) {
        const timedClips = audioUrl && cues.length > 1 && cues.slice(1).every(cue => Number.isFinite(cue.speechDuration));
        const timing = timedClips ? mutedTiming(cues) : mutedTiming(cues, timings, duration);
        turn.plan = recordedPlan(timing.starts, timing.duration, audioUrl && !timedClips ? markerEnd : null);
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
      const plan = await waitForPlan(loadPlan(ctx, audioSignal, cues, audioUrl, timings, markerEnd), audioSignal,
        audioUrl ? LOCAL_AUDIO_TIMEOUT : speechTimeout);
      if (active !== turn) return;
      turn.plan = plan;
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

  return { play, resume, unlock, stop, setMuted };
}
