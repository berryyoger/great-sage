export const ROOM_TAIL = 1.46;

// A struck glass tone with a softer upper partial arriving after the attack.
// Its tail is inside the stereo buffer, independent of the voice's room.
export function renderCueChime(context) {
  const rate = context.sampleRate;
  const buffer = context.createBuffer(2, Math.round(rate * 1.15), rate);
  for (let channel = 0; channel < 2; channel++) {
    const data = buffer.getChannelData(channel);
    const detune = channel === 0 ? -0.8 : 0.8;
    for (let i = 0; i < data.length; i++) {
      const t = i / rate, angle = 2 * Math.PI * t;
      const strike = 1 - Math.exp(-t / .015);
      const tail = Math.exp(-Math.max(0, t - .125) / .139);
      const glint = (1 - Math.exp(-Math.max(0, t - .044) / .020)) * Math.exp(-t / .19);
      const tone = .55 * Math.sin(angle * 554.37) +
        .28 * Math.sin(angle * (831.55 + detune)) * Math.exp(-t / .34) +
        .17 * Math.sin(angle * (1474.2 - detune)) * glint;
      data[i] = .40 * strike * tail * tone * Math.min(1, (data.length - i) / (.012 * rate));
    }
  }
  return buffer;
}

// Lateral wall arrivals reach the listener after the centered consonant.
// The dense return below them loses its high frequencies first.
const wallArrivals = [
  [[0.047, 0.15], [0.081, -0.09], [0.126, 0.075], [0.167, 0.05]],
  [[0.059, 0.14], [0.096, 0.10], [0.141, -0.07], [0.188, 0.045]],
];

export function renderRoom(context) {
  const rate = context.sampleRate;
  const room = context.createBuffer(2, Math.ceil(ROOM_TAIL * rate), rate);
  const begin = Math.round(0.082 * rate);
  const pole = hz => Math.exp(-2 * Math.PI * hz / rate);
  const bassPole = pole(170), warmPole = pole(1050), airPole = pole(4600);
  const lowDecay = 10 ** (-3 / (1.30 * rate));
  const highDecay = 10 ** (-3 / (0.76 * rate));
  const risePole = Math.exp(-1 / (0.053 * rate));
  const tapPole = pole(2700);
  for (let ch = 0; ch < room.numberOfChannels; ch++) {
    const signal = room.getChannelData(ch);
    let state = 19217 + 6001 * ch;
    let bass = 0, warm = 0, air = 0, energy = 0;
    let lowTail = 1, highTail = 1, attack = 1;
    for (let i = begin; i < signal.length; i++) {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      const noise = state / 0x80000000 - 1;
      air = airPole * air + (1 - airPole) * noise;
      warm = warmPole * warm + (1 - warmPole) * air;
      bass = bassPole * bass + (1 - bassPole) * warm;
      signal[i] = ((warm - bass) * lowTail + (air - warm) * 0.70 * highTail) * (1 - attack) ** 2;
      energy += signal[i] ** 2;
      lowTail *= lowDecay;
      highTail *= highDecay;
      attack *= risePole;
    }
    const gain = 0.41 * Math.sqrt(48000 / (rate * energy));
    for (let i = begin; i < signal.length; i++) signal[i] *= gain;
    for (const [delay, level] of wallArrivals[ch]) {
      const first = Math.round(delay * rate);
      let reflection = level * (1 - tapPole);
      for (let i = first; i < first + Math.ceil(0.001 * rate); i++) {
        signal[i] += reflection;
        reflection *= tapPole;
      }
    }
  }
  return room;
}

function connectVocalRoom(context, input, output, impulse) {
  input.channelCount = 1;
  input.channelCountMode = 'explicit';
  input.gain.value = 1.07;
  const lowCut = context.createBiquadFilter();
  lowCut.type = 'highpass';
  lowCut.frequency.value = 73;
  lowCut.Q.value = 0.707;
  const warmth = context.createBiquadFilter();
  warmth.type = 'lowshelf';
  warmth.frequency.value = 330;
  warmth.gain.value = 1.75;
  input.connect(lowCut).connect(warmth).connect(output);

  const room = context.createConvolver();
  room.normalize = false;
  room.buffer = impulse;
  const reflection = context.createGain();
  warmth.connect(room).connect(reflection).connect(output);
  return [lowCut, warmth, room, reflection];
}

export function connectVoice(context, input, output, impulse, startTime, plan, marker, markerInput = null) {
  const nodes = connectVocalRoom(context, input, output, impulse);
  // Keep a short, intimate tail on the marker while the glass tone rings
  // independently. The body keeps the fuller room on its vowels and releases.
  const underSpeech = 0.45;
  const wet = nodes.at(-1).gain;
  wet.setValueAtTime(underSpeech, startTime);
  let settledAt = startTime;
  if (markerInput) {
    const markerNodes = connectVocalRoom(context, markerInput, output, impulse);
    const markerWet = markerNodes.at(-1).gain;
    const directEnd = startTime + plan.markerEnd;
    const release = marker?.roomRelease ?? .126;
    markerWet.setValueAtTime(.52, startTime);
    markerWet.setValueAtTime(.52, directEnd);
    markerWet.exponentialRampToValueAtTime(.012, directEnd + release);
    markerWet.linearRampToValueAtTime(0, directEnd + release + .06);
    nodes.push(...markerNodes);
  }
  for (let i = 1; i < plan.starts.length; i++) {
    const at = startTime + plan.starts[i];
    const firstBody = i === 1;
    const dip = firstBody ? (marker?.reading === 'もん。' ? 0.14 : 0.27) : 0.125;
    const from = Math.max(settledAt, at - (firstBody ? 0.16 : 0.075));
    wet.setValueAtTime(underSpeech, from);
    wet.linearRampToValueAtTime(dip, Math.max(from, at - 0.035));
    const next = plan.starts[i + 1] ?? plan.speechEnd ?? plan.duration;
    const recovery = Math.min(firstBody ? 0.15 : 0.23, (next - plan.starts[i]) * 0.45);
    wet.setValueAtTime(dip, at + recovery * 0.55);
    settledAt = at + recovery;
    wet.linearRampToValueAtTime(underSpeech, settledAt);
  }
  if (plan.speechEnd !== undefined && (plan.markerEnd === undefined || plan.starts.length > 1)) {
    const end = startTime + plan.speechEnd;
    wet.setValueAtTime(underSpeech, Math.max(settledAt, end - 0.045));
    wet.linearRampToValueAtTime(1.02, end + 0.13);
  }
  return nodes;
}

export function createMixLimiter(context) {
  const limiter = context.createWaveShaper();
  const curve = new Float32Array(2049);
  for (let i = 0; i < curve.length; i++) {
    const x = 2 * i / (curve.length - 1) - 1;
    const level = Math.abs(x);
    curve[i] = level < 0.76 ? x :
      Math.sign(x) * (0.76 + 0.125 * Math.tanh((level - 0.76) / 0.125));
  }
  limiter.curve = curve;
  limiter.oversample = '2x';
  return limiter;
}
