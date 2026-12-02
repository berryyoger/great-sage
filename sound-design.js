export const ROOM_TAIL = 1.46;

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

export function connectVoice(context, input, output, impulse, startTime, plan, opening) {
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

  // A long 解 leaves room for a reflection. Short 問 and clause transitions
  // need less return through the first mora, especially a quiet initial /s/.
  const wet = reflection.gain;
  const underSpeech = 0.45;
  const openingLevel = opening === '解。' ? 1.12 : opening === '問。' ? 0.70 : underSpeech;
  wet.setValueAtTime(openingLevel, startTime);
  let settledAt = startTime;
  for (let i = 1; i < plan.starts.length; i++) {
    const at = startTime + plan.starts[i];
    const firstBody = i === 1;
    const dip = firstBody ? (opening === '問。' ? 0.14 : 0.27) : 0.125;
    const from = Math.max(settledAt, at - (firstBody ? 0.16 : 0.075));
    wet.setValueAtTime(firstBody ? openingLevel : underSpeech, from);
    wet.linearRampToValueAtTime(dip, Math.max(from, at - 0.035));
    const next = plan.starts[i + 1] ?? plan.speechEnd ?? plan.duration;
    const recovery = Math.min(firstBody ? 0.15 : 0.23, (next - plan.starts[i]) * 0.45);
    wet.setValueAtTime(dip, at + recovery * 0.55);
    settledAt = at + recovery;
    wet.linearRampToValueAtTime(underSpeech, settledAt);
  }
  if (plan.speechEnd !== undefined) {
    const end = startTime + plan.speechEnd;
    wet.setValueAtTime(underSpeech, Math.max(settledAt, end - 0.045));
    wet.linearRampToValueAtTime(1.02, end + 0.13);
  }
  return [lowCut, warmth, room, reflection];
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
