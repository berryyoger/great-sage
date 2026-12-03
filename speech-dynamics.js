const WINDOW = .05;

// Measure only the part of each voice clip that actually plays. A legacy
// master can use two regions of the same buffer at different playback rates.
function clipEnvelope({ buffer, time, offset = 0, length, rate = 1 }) {
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i));
  const start = Math.round(offset * buffer.sampleRate);
  const stop = Math.min(buffer.length, start + Math.round(length * buffer.sampleRate));
  const duration = (stop - start) / (buffer.sampleRate * rate);
  const values = new Float32Array(Math.max(0, Math.ceil(duration / WINDOW)));
  const stride = WINDOW * buffer.sampleRate * rate;
  let peak = 0;
  for (let i = 0; i < values.length; i++) {
    const from = start + Math.round(i * stride);
    const to = Math.min(stop, start + Math.round((i + 1) * stride));
    let energy = 0;
    for (const samples of channels) {
      for (let k = from; k < to; k++) energy += samples[k] * samples[k];
    }
    values[i] = Math.sqrt(energy / Math.max(1, (to - from) * channels.length));
    peak = Math.max(peak, values[i]);
  }
  if (peak > .001) {
    for (let i = 0; i < values.length; i++) values[i] /= peak;
  } else values.fill(0);
  return { values, time, end: time + duration };
}

export function analyseSpeechPlan({ starts, duration, clips }) {
  const envelopes = clips.map(clipEnvelope);
  function levelAt(time) {
    let level = 0;
    for (const clip of envelopes) {
      if (time < clip.time || time >= clip.end) continue;
      const p = Math.max(0, (time - clip.time) / WINDOW - .5);
      const i = Math.min(clip.values.length - 1, Math.floor(p));
      const next = clip.values[Math.min(i + 1, clip.values.length - 1)];
      level = Math.max(level, clip.values[i] + (next - clip.values[i]) * (p - i));
    }
    return level;
  }
  const cues = starts.map((start, index) => {
    const span = (starts[index + 1] ?? duration) - start;
    const pauses = [];
    let heard = false, quiet = 0, lastVoice = 0;
    for (let i = 0; (i + .5) * WINDOW < span; i++) {
      if (levelAt(start + (i + .5) * WINDOW) < .12) {
        if (heard) quiet++;
      } else {
        // Only interior pauses separate phrases. The room tail or final
        // caption hold must never trigger a last-second page change.
        if (quiet >= 4) pauses.push((i - quiet / 2) * WINDOW / span);
        quiet = 0;
        heard = true;
        lastVoice = (i + 1) * WINDOW;
      }
    }
    return { pauses, duration: span, voicedEnd: Math.min(lastVoice, span) };
  });
  return { levelAt, cues };
}

// Give each page reading time. Snap to the closest pause around its normal
// boundary, and keep the text-proportional boundary when no pause fits.
export function captionPageBreaks(pageCount, pauses = [], textBreaks = []) {
  if (pageCount <= 1) return [];
  const points = [0];
  for (let i = 1; i < pageCount; i++) {
    const nominal = i / pageCount;
    const raw = textBreaks[i - 1] ?? nominal;
    points.push(Math.max(nominal - .35 / pageCount, Math.min(nominal + .35 / pageCount, raw)));
  }
  points.push(1);
  return points.slice(1, -1).map((target, i) => {
    const lo = (points[i] + target) / 2, hi = (target + points[i + 2]) / 2;
    let closest = target, distance = Infinity;
    for (const pause of pauses) {
      const delta = Math.abs(pause - target);
      if (pause > lo && pause < hi && delta < distance) { closest = pause; distance = delta; }
    }
    return closest;
  });
}
