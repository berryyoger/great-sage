// Time-domain pitch-synchronous overlap-add. Keep each pulse at its original
// width (including its formants) and change the spacing of the output pulses.
// Algorithm reference: https://praat.org/manual/overlap-add.html
const ANALYSIS_RATE = 8000;
const HOP_SECONDS = 0.006;

function estimatePeriod(signal, center, rate, amplitudeFloor) {
  const halfWindow = Math.round(rate * 0.011);
  const minLag = Math.ceil(rate / 460);
  const maxLag = Math.floor(rate / 78);
  const start = center - halfWindow;
  const end = center + halfWindow;
  let energy = 0;
  for (let i = start; i < end; i++) energy += signal[i] ** 2;
  if (energy < (end - start) * amplitudeFloor ** 2) return 0;

  // Center the lagged windows about the frame, so an adjacent vowel cannot
  // turn a fricative into a periodic frame at the release.
  const correlation = new Float64Array(maxLag + 2);
  let best = 0;
  for (let lag = minLag - 1; lag <= maxLag + 1; lag++) {
    let cross = 0, leftEnergy = 0, rightEnergy = 0;
    const offset = lag >> 1;
    for (let i = start; i < end; i++) {
      const left = signal[i - offset];
      const right = signal[i + lag - offset];
      cross += left * right;
      leftEnergy += left * left;
      rightEnergy += right * right;
    }
    correlation[lag] = cross / Math.sqrt(leftEnergy * rightEnergy || 1);
    if (lag >= minLag && lag <= maxLag) best = Math.max(best, correlation[lag]);
  }
  for (let lag = minLag; lag <= maxLag; lag++) {
    const prev = correlation[lag - 1], curr = correlation[lag], next = correlation[lag + 1];
    if (curr < Math.max(0.78, best * 0.92) || curr <= prev || curr <= next) continue;
    return lag + 0.5 * (prev - next) / (prev - 2 * curr + next);
  }
  return 0;
}

function endingFrames(channel, first, end, sampleRate) {
  const step = Math.max(1, Math.round(sampleRate / ANALYSIS_RATE));
  const rate = sampleRate / step;
  const block = Math.ceil(0.008 * sampleRate);
  // Preset cue bounds can include a long silent tail. Skip it before allocating
  // the pitch-analysis window. Leave low-level breath releases in place.
  while (end - first >= block) {
    let sum = 0;
    for (let i = end - block; i < end; i += step) sum += channel[i] ** 2;
    if (sum * step / block > 0.001 ** 2) break;
    end -= block;
  }
  const offset = Math.max(first, end - Math.ceil(0.55 * sampleRate));
  const mono = new Float32Array(Math.floor((end - offset) / step));
  let peak = 0;
  for (let i = 0; i < mono.length; i++) {
    let sum = 0;
    for (let j = 0; j < step; j++) sum += channel[offset + i * step + j];
    mono[i] = sum / step;
    peak = Math.max(peak, Math.abs(mono[i]));
  }
  const hop = Math.round(rate * HOP_SECONDS);
  const margin = Math.ceil(rate * 0.019);
  let run = [];
  // Walk backwards to the latest sustained voiced island. Stop across genuine
  // silence, a consonant, or a pitch-tracker octave jump.
  for (let center = mono.length - margin; center >= margin; center -= hop) {
    const period = estimatePeriod(mono, center, rate, Math.max(0.0015, peak * 0.035));
    const previous = run.at(-1);
    if (!period || (previous && Math.abs(Math.log2(period * step / previous.period)) > 0.45)) {
      if (run.length >= 9) break;
      run = [];
    }
    if (period) run.push({ at: offset + center * step, period: period * step });
    if (run.length >= 31 || (!run.length && mono.length - center > 0.22 * rate)) break;
  }
  if (run.length < 9 || end - run[0].at > 0.23 * sampleRate) return null;
  // The last pair of windows can still see the preceding vowel across the
  // release. Keep twelve extra milliseconds of the transition completely dry.
  return run.slice(2).reverse();
}

function trackPulses(channel, frames) {
  const first = frames[0], last = frames.at(-1);
  let pulse = first.at;
  // Start at a waveform peak, then follow the same peak once per period.
  for (let i = first.at + 1; i < first.at + first.period; i++) {
    if (channel[i] > channel[pulse]) pulse = i;
  }
  const pulses = [pulse];
  let frame = 0;
  while (pulse < last.at) {
    while (frame + 1 < frames.length && frames[frame + 1].at <= pulse) frame++;
    const period = frames[frame].period;
    const predicted = pulse + period;
    let next = Math.round(predicted);
    for (let i = Math.ceil(predicted - period * 0.13); i <= predicted + period * 0.13; i++) {
      if (channel[i] > channel[next]) next = i;
    }
    pulses.push(next);
    pulse = next;
  }
  return pulses;
}

/**
 * Shape the last periodic part of a Japanese statement or a real question.
 * span.start/end are seconds on buffer's time axis. Only the changed samples
 * are mixed, so cue times, unvoiced consonants, and stereo alignment survive.
 */
export function shapePhraseEnding(context, buffer, span, role) {
  if (role !== 'statement' && role !== 'question') return buffer;
  if (!Number.isFinite(span?.start) || !Number.isFinite(span?.end)) return buffer;
  const { sampleRate, length, numberOfChannels } = buffer;
  const first = Math.max(0, Math.ceil(span.start * sampleRate));
  const end = Math.min(length, Math.floor(span.end * sampleRate));
  if (end - first < 0.08 * sampleRate) return buffer;
  const channel = buffer.getChannelData(0);
  const frames = endingFrames(channel, first, end, sampleRate);
  if (!frames) return buffer;
  const pulses = trackPulses(channel, frames);
  if (pulses.length < 6) return buffer;
  const start = pulses[1], stop = pulses.at(-2);
  if (stop - start < 0.045 * sampleRate) return buffer;

  // Existing TTS sometimes already delivers the entire intended inflection.
  const direction = role === 'question' ? 1 : -1;
  const observed = 12 * Math.log2(frames[1].period / frames.at(-2).period) * direction;
  const strength = Math.min(1, Math.max(0, (3.5 - observed) / 2));
  if (strength < 0.1) return buffer;
  const semitones = direction * strength * (role === 'question' ? 0.85 : 1.8);
  const samples = stop - start;
  const weights = new Float32Array(samples);
  const sums = Array.from({ length: numberOfChannels }, () => new Float32Array(samples));
  const channels = sums.map((_, index) => buffer.getChannelData(index));
  let mark = 1, frame = 0;
  let position = start;
  while (position <= stop) {
    while (mark + 1 < pulses.length - 1 && (pulses[mark] + pulses[mark + 1]) / 2 < position) mark++;
    const source = pulses[mark];
    const left = source - pulses[mark - 1], right = pulses[mark + 1] - source;
    const center = Math.round(position);
    for (let j = Math.max(-left, start - center); j < Math.min(right, stop - center); j++) {
      const index = center + j - start;
      const weight = 0.5 + 0.5 * Math.cos(Math.PI * j / (j < 0 ? left : right));
      weights[index] += weight;
      for (let c = 0; c < channels.length; c++) sums[c][index] += channels[c][source + j] * weight;
    }
    while (frame + 1 < frames.length && frames[frame + 1].at <= position) frame++;
    const progress = Math.min(1, (position - start) / (samples * 0.68));
    const curve = progress * progress * (3 - 2 * progress);
    position += frames[frame].period / 2 ** (semitones * curve / 12);
  }
  const output = context.createBuffer(numberOfChannels, length, sampleRate);
  const fade = Math.min(samples / 4, Math.round(sampleRate * 0.012));
  for (let c = 0; c < numberOfChannels; c++) {
    const result = output.getChannelData(c);
    result.set(channels[c]);
    for (let j = 0; j < samples; j++) {
      if (weights[j] < 0.05) continue;
      const amount = Math.min(1, j / fade, (samples - j - 1) / fade);
      result[start + j] += amount * (sums[c][j] / weights[j] - result[start + j]);
    }
  }
  return output;
}
