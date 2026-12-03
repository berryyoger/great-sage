const clamp = value => Math.max(0, Math.min(1, value));
const tau = 2 * Math.PI;

function seededRandom(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

// A small tile of smooth noise gives the backlit ink washes a broken edge.
// The plate is painted once; only the projection lines and fragments move.
function paintPlate() {
  const random = seededRandom(19);
  const tile = Float32Array.from({length: 4096}, () => random());
  function noise(x, y) {
    const i = Math.floor(x), j = Math.floor(y);
    let u = x - i, v = y - j;
    u *= u * (3 - 2 * u);
    v *= v * (3 - 2 * v);
    const a = tile[(j & 63) * 64 + (i & 63)];
    const b = tile[(j & 63) * 64 + ((i + 1) & 63)];
    const c = tile[((j + 1) & 63) * 64 + (i & 63)];
    const d = tile[((j + 1) & 63) * 64 + ((i + 1) & 63)];
    return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
  }
  const plate = document.createElement('canvas');
  plate.width = 880;
  plate.height = 496;
  const ctx = plate.getContext('2d');
  const pixels = ctx.createImageData(plate.width, plate.height);
  for (let iy = 0; iy < plate.height; iy++) {
    const y = (iy + .5) / plate.height - .5;
    for (let ix = 0; ix < plate.width; ix++) {
      const x = ((ix + .5) / plate.width - .5) * 1.775;
      const warp = noise(x * 3 + 7, y * 4 + 11) - .5;
      const grain = noise(x * 55 + warp * 4, y * 50) * .11 + noise(x * 141, y * 150) * .045;
      const smoke = .56 * noise(x * 5.8 + warp, y * 7.1) +
        .29 * noise(x * 15 - y * 5 + warp, y * 16) + grain;
      const ray = x + .18 - y * .65 + warp * .3;
      const fall = Math.exp(-5.2 * (x*x + y*y));
      const light = Math.exp(-42 * ray*ray) * fall * Math.max(0, smoke * 2.4 - .5);
      const cloud = clamp((smoke - .34) * 2) * fall;
      const cool = Math.exp(-10 * ((x - .28)**2 + (y + .18)**2));
      // In the title cut, a pale film of light crosses behind the flat disc.
      // Only its torn upper-left and lower-right edges catch the exposure.
      const arc = Math.hypot((x + .018 + y * .18) / .37, (y + .16) / .43) - 1 +
        .082 * (noise(x * 7.2 + 2, y * 5.3) - .5);
      const exposed = clamp((.32 - y * .94 - x * .34) * (smoke + .72));
      const torn = clamp((.86 - noise(x * 19, y * 17)) * 2.4);
      const edgeLight = Math.exp(-((arc / .039) ** 2)) * exposed * torn;
      const sheet = Math.exp(-(((arc + .08) / .13) ** 2)) * exposed;
      const backing = Math.exp(-13 * ((x + .17) ** 2 + (y + .28) ** 2)) * smoke;
      const surface = 7 * (random() - .5);
      const i = 4 * (iy * plate.width + ix);
      pixels.data[i] = 7 + 19 * cloud + 26 * light + 12 * cool + 126 * backing + 95 * sheet + 80 * edgeLight + surface;
      pixels.data[i+1] = 12 + 55 * cloud + 138 * light + 14 * cool + 128 * backing + 103 * sheet + 75 * edgeLight + surface;
      pixels.data[i+2] = 26 + 65 * cloud + 87 * light + 22 * cool + 126 * backing + 107 * sheet + 72 * edgeLight + surface;
      pixels.data[i+3] = 255;
    }
  }
  ctx.putImageData(pixels, 0, 0);
  return plate;
}

function projection() {
  const random = seededRandom(350);
  const lines = Array.from({length: 89}, (_, index) => ({
    angle: index * tau / 89 + .028 * (random() - .5),
    bend: (random() - .5) * .28,
    start: .09 + .18 * random(),
    length: .45 + .88 * random(),
    width: .00058 + .0009 * random() + (index % 17 === 0 ? .00145 : 0),
    alpha: .18 + .45 * random(),
  }));
  const fragments = Array.from({length: 154}, () => ({
    angle: random() * tau,
    depth: random(),
    scale: .001 + random() ** 3 * .015,
    skew: random() * Math.PI,
    alpha: .13 + .64 * random(),
  }));
  return { lines, fragments };
}

function drawField(ctx, plate, geometry, seconds, activity) {
  const width = ctx.canvas.width, height = ctx.canvas.height;
  const unit = Math.max(height, width / 1.775);
  const middleX = width / 2, middleY = height / 2;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.drawImage(plate, middleX - unit * .888, middleY - unit / 2, unit * 1.776, unit);
  ctx.setTransform(unit, 0, 0, unit, middleX, middleY);
  ctx.strokeStyle = '#c7e2e1';
  for (const line of geometry.lines) {
    const angle = line.angle + .014 * Math.sin(seconds * .16 + line.angle);
    const dx = Math.cos(angle), dy = Math.sin(angle);
    const bow = line.bend;
    ctx.lineWidth = line.width;
    ctx.globalAlpha = line.alpha;
    ctx.beginPath();
    ctx.moveTo(dx * line.start, dy * line.start);
    ctx.quadraticCurveTo(dx * (line.start + line.length) * .5 - dy * bow, dy * (line.start + line.length) * .5 + dx * bow,
      dx * line.length, dy * line.length);
    ctx.stroke();
  }
  // Each fragment keeps its lane, getting broader as it crosses the picture.
  ctx.fillStyle = '#d7eeec';
  for (const piece of geometry.fragments) {
    const depth = (piece.depth + seconds * .019) % 1;
    const r = .15 + 1.02 * depth * depth;
    const x = Math.cos(piece.angle) * r, y = Math.sin(piece.angle) * r;
    const size = piece.scale * (.34 + depth * 1.55);
    const ax = size * Math.cos(piece.skew), ay = size * Math.sin(piece.skew);
    ctx.globalAlpha = piece.alpha * Math.min(1, depth * 8, (1 - depth) * 10);
    ctx.beginPath();
    ctx.moveTo(x - ax + ay * .65, y - ay - ax * .65);
    ctx.lineTo(x + ax + ay * .42, y + ay - ax * .42);
    ctx.lineTo(x + ax * .67 - ay * .5, y + ay * .67 + ax * .5);
    ctx.lineTo(x - ax - ay * .36, y - ay + ax * .36);
    ctx.closePath();
    ctx.fill();
  }
  // A single upright registration line passes behind the matte circular title plate.
  ctx.globalAlpha = .32 + activity * .18;
  ctx.lineWidth = .00088;
  ctx.beginPath();
  ctx.moveTo(.003, -.8);
  ctx.lineTo(-.003, .8);
  ctx.stroke();
}

export function mountOrb(emblem) {
  const canvas = document.getElementById('thought-field');
  const ctx = canvas?.getContext('2d', {alpha: false});
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const host = emblem.parentElement;
  let state = 'off', level = 0, previous = 0, elapsed = 0, frame = 0;
  let outputLevel = 0, outputTime = 0, orbitAngle = 0;
  let plate;
  const geometry = ctx ? projection() : null;

  function resize() {
    if (!ctx) return;
    const box = canvas.getBoundingClientRect();
    if (!box.width || !box.height) return;
    const scale = Math.min(window.devicePixelRatio || 1, 1.5, 1850 / box.width);
    canvas.width = Math.max(1, Math.round(box.width * scale));
    canvas.height = Math.max(1, Math.round(box.height * scale));
  }
  function paint(now) {
    frame = 0;
    if (!ctx || document.hidden || document.body.dataset.view === 'answer') return;
    if (!previous || now - previous >= 38 || reduced.matches) {
      const speed = state === 'thinking' || state === 'preparing' ? 2.9 : 1;
      elapsed += previous && !reduced.matches ? Math.min((now - previous) / 1000, .1) * speed : 0;
      previous = now;
      plate ??= paintPlate();
      drawField(ctx, plate, geometry, elapsed, level);
    }
    if (!reduced.matches) frame = requestAnimationFrame(paint);
  }
  function refresh() {
    cancelAnimationFrame(frame);
    previous = 0;
    paint(performance.now());
  }
  function resetVoice() {
    outputLevel = 0;
    outputTime = 0;
    orbitAngle = 0;
    host.style.removeProperty('--voice-level');
    host.style.removeProperty('--orbit-angle');
  }
  function motionChanged() {
    resetVoice();
    refresh();
  }
  const observer = new ResizeObserver(() => { resize(); refresh(); });
  if (canvas) observer.observe(canvas);
  document.addEventListener('visibilitychange', refresh);
  reduced.addEventListener('change', motionChanged);
  resize();
  refresh();

  return {
    setState(next) {
      if (state === next) return;
      state = next;
      level = 0;
      resetVoice();
      refresh();
    },
    setInputLevel(value) { level = clamp(Number(value) || 0); },
    setOutputLevel(value) {
      if (state !== 'speaking' || reduced.matches) return;
      const now = performance.now();
      const intensity = Math.round(clamp(Number(value) || 0) * 100) / 100;
      const seconds = outputTime ? Math.min((now - outputTime) / 1000, .1) : 0;
      outputTime = now;
      // The satellites travel only as the recorded voice supplies energy.
      // The spacing of the syllables remains visible as pauses in that motion.
      if (seconds && intensity > .025) {
        orbitAngle = (orbitAngle + 32 * intensity * seconds) % 360;
        host.style.setProperty('--orbit-angle', orbitAngle.toFixed(2) + 'deg');
      }
      if (intensity !== outputLevel) {
        host.style.setProperty('--voice-level', intensity.toFixed(2));
        outputLevel = intensity;
      }
    },
    destroy() {
      cancelAnimationFrame(frame);
      observer.disconnect();
      document.removeEventListener('visibilitychange', refresh);
      reduced.removeEventListener('change', motionChanged);
    },
  };
}
