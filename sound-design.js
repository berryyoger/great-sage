// A centered line and a short, diffuse stereo return. In the episode 11
// trailer the L-R field appears with the word and resolves in its following pause.
export const ROOM_TAIL = 0.39;

export function renderRoom(context) {
  const rate = context.sampleRate;
  const room = context.createBuffer(2, Math.ceil(ROOM_TAIL * rate), rate);
  const begin = Math.round(0.044 * rate);
  const lowPole = Math.exp(-2 * Math.PI * 4900 / rate);
  const highPole = Math.exp(-2 * Math.PI * 400 / rate);
  for (let channel = 0; channel < room.numberOfChannels; channel++) {
    const signal = room.getChannelData(channel);
    let state = 19217 + 6001 * channel;
    let low = 0, bass = 0, energy = 0;
    for (let i = begin; i < signal.length; i++) {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      const noise = state / 0x80000000 - 1;
      low = lowPole * low + (1 - lowPole) * noise;
      bass = highPole * bass + (1 - highPole) * low;
      const time = (i - begin) / rate;
      // Several overlapping arrivals build up, then decay without a discrete echo.
      const rise = 1 - Math.exp(-time / 0.038);
      const decay = 10 ** (-3 * Math.max(0, time - 0.060) / 0.275);
      signal[i] = (low - bass) * rise * rise * decay;
      energy += signal[i] ** 2;
    }
    const gain = 0.235 / Math.sqrt(energy);
    for (let i = begin; i < signal.length; i++) signal[i] *= gain;
  }
  return room;
}

export function connectVoice(context, input, output, impulse) {
  // The archived preset masters are already stereo. Keep their center and
  // rebuild the space once, so they take the same path as freshly rendered lines.
  input.channelCount = 1;
  input.channelCountMode = 'explicit';
  input.gain.value = 0.84;
  const lowCut = context.createBiquadFilter();
  lowCut.type = 'highpass';
  lowCut.frequency.value = 90;
  lowCut.Q.value = 0.707;
  input.connect(lowCut).connect(output);

  const room = context.createConvolver();
  room.normalize = false;
  room.buffer = impulse;
  lowCut.connect(room).connect(output);
  return [lowCut, room];
}

// Round coincident voice and room peaks before they reach the output meter.
export function createMixLimiter(context) {
  const limiter = context.createWaveShaper();
  const curve = new Float32Array(2049);
  for (let i = 0; i < curve.length; i++) {
    const x = 2 * i / (curve.length - 1) - 1;
    const level = Math.abs(x);
    curve[i] = level < 0.78 ? x :
      Math.sign(x) * (0.78 + 0.17 * Math.tanh((level - 0.78) / 0.17));
  }
  limiter.curve = curve;
  return limiter;
}
