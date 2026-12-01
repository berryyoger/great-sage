const TAU = 2 * Math.PI;
const GOLD = [226, 180, 99];
const PALE = [255, 222, 157];
const AMBER = [239, 151, 65];
const BRONZE = [149, 104, 49];

const modes = {
  off:       { speed: 0,    glow: 0.34, pulse: 0,    frequency: 0 },
  waiting:   { speed: 0.42, glow: 0.77, pulse: 0.04, frequency: 1.1 },
  listening: { speed: 0.65, glow: 0.90, pulse: 0.13, frequency: 2.7 },
  thinking:  { speed: 1.8,  glow: 1.00, pulse: 0.08, frequency: 3.5 },
  speaking:  { speed: 0.82, glow: 1.10, pulse: 0.17, frequency: 4.3 }
};

function color(rgb, alpha) {
  return `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${Math.min(1, Math.max(0, alpha))})`;
}

function facetColor(shade) {
  const s = Math.min(1, shade);
  return [Math.round(38 + 215 * s), Math.round(21 + 164 * s), Math.round(13 + 91 * s)];
}

function triangleMesh() {
  // An elongated, bevelled bicone with alternating facet directions.
  const vertices = [[0, -0.49, 0]];
  const count = 6;
  for (const [height, radius, offset] of [[-0.13, 0.255, 0], [0.1, 0.265, 0.12]]) {
    for (let i = 0; i < count; i++) {
      const a = i * TAU / count + offset;
      vertices.push([Math.cos(a) * radius, height, Math.sin(a) * radius]);
    }
  }
  vertices.push([0, 0.47, 0]);
  const faces = [];
  for (let i = 0; i < count; i++) {
    const next = (i + 1) % count;
    const [u, v, l, m] = [1 + i, 1 + next, 7 + i, 7 + next];
    faces.push([0, u, v], [u, l, v], [v, l, m], [l, 13, m]);
  }
  return { vertices, faces };
}

const crystal = triangleMesh();
const dust = Array.from({ length: 54 }, (_, i) => ({
  angle: i * 2.399963,
  radius: 0.31 + ((i * 29) % 67) / 70,
  size: 0.0024 + (i % 4) * 0.0009,
  opacity: 0.15 + ((i * 17) % 37) * 0.011
}));

export function mountOrb(canvas) {
  const ctx = canvas?.getContext('2d');
  if (!ctx) return { setState() {}, destroy() {} };

  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  let state = 'waiting';
  let intensity = modes.waiting.glow;
  let speed = modes.waiting.speed;
  let phase = 0;
  let time = 0;
  let last = 0;
  let width = 0;
  let height = 0;
  let scale = 1;
  let request = 0;
  let alive = true;

  function line(x1, y1, x2, y2, tint, alpha, weight) {
    ctx.strokeStyle = color(tint, alpha);
    ctx.lineWidth = weight;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }

  function circle(radius, tint, alpha, weight, start = 0, end = TAU) {
    ctx.strokeStyle = color(tint, alpha);
    ctx.lineWidth = weight;
    ctx.beginPath();
    ctx.arc(0, 0, radius, start, end);
    ctx.stroke();
  }

  function glow(x, y, radius, stops) {
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
    for (const [position, tint, opacity] of stops) {
      gradient.addColorStop(position, color(tint, opacity));
    }
    ctx.fillStyle = gradient;
    ctx.fillRect(x - radius, y - radius, 2 * radius, 2 * radius);
  }

  function spark(x, y, r, alpha) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = color(PALE, alpha);
    ctx.beginPath();
    ctx.moveTo(0, -r);
    ctx.quadraticCurveTo(r * 0.11, -r * 0.12, r * 0.72, 0);
    ctx.quadraticCurveTo(r * 0.11, r * 0.12, 0, r);
    ctx.quadraticCurveTo(-r * 0.11, r * 0.12, -r * 0.72, 0);
    ctx.quadraticCurveTo(-r * 0.11, -r * 0.12, 0, -r);
    ctx.fill();
    ctx.restore();
  }

  function drawDial(light) {
    for (const [rad, alpha, weight] of [
      [0.954, 0.20, 0.003], [0.929, 0.45, 0.0038], [0.896, 0.62, 0.0047],
      [0.881, 0.30, 0.003], [0.789, 0.31, 0.0032], [0.775, 0.53, 0.0042],
      [0.751, 0.26, 0.003], [0.653, 0.25, 0.0032], [0.563, 0.42, 0.0033]
    ]) circle(rad, GOLD, alpha * light, weight);

    ctx.save();
    ctx.rotate(-Math.PI / 2 + phase * 0.028);
    for (let i = 0; i < 120; i++) {
      const major = i % 10 === 0;
      const medium = i % 5 === 0;
      const inner = major ? 0.900 : medium ? 0.912 : 0.920;
      line(inner, 0, 0.928, 0, major ? PALE : GOLD, (major ? 0.77 : 0.42) * light, major ? 0.005 : 0.0027);
      ctx.rotate(TAU / 120);
    }
    ctx.restore();

    ctx.save();
    ctx.rotate(phase * -0.035);
    for (let i = 0; i < 48; i++) {
      const marker = i % 4;
      if (marker === 0) {
        // Incised lozenge on each hour, with generous breathing room.
        ctx.beginPath();
        ctx.moveTo(0.811, 0);
        ctx.lineTo(0.839, -0.012);
        ctx.lineTo(0.862, 0);
        ctx.lineTo(0.839, 0.012);
        ctx.closePath();
        ctx.lineWidth = 0.004;
        ctx.strokeStyle = color(GOLD, light * 0.7);
        ctx.stroke();
        line(0.828, 0, 0.849, 0, PALE, light * 0.6, 0.0035);
      } else {
        const len = marker === 2 ? 0.031 : 0.017;
        line(0.837 - len / 2, -0.007, 0.837 + len / 2, 0.007, GOLD, 0.45 * light, 0.0035);
        if (marker === 2) line(0.832, 0.007, 0.84, -0.008, GOLD, 0.42 * light, 0.0025);
      }
      ctx.rotate(TAU / 48);
    }
    ctx.restore();

    for (let i = 0; i < 8; i++) {
      const angle = i * TAU / 8 + phase * 0.022;
      circle(0.738, GOLD, 0.42 * light, 0.006, angle + 0.06, angle + 0.41);
      circle(0.730, BRONZE, light * 0.4, 0.0027, angle + 0.09, angle + 0.48);
    }

    for (let i = 0; i < 4; i++) {
      ctx.save();
      ctx.rotate(i * Math.PI / 2);
      line(0.959, 0, 1.087, 0, BRONZE, light * 0.48, 0.0032);
      line(1.043, -0.016, 1.043, 0.016, GOLD, light * 0.56, 0.0035);
      spark(0.945, 0, 0.029, light * 0.8);
      ctx.restore();
    }
  }

  function orbit(rx, ry, angle, front, tint, strength) {
    ctx.save();
    ctx.rotate(angle);
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, front ? 0 : Math.PI, front ? Math.PI : TAU);
    ctx.lineWidth = front ? 0.0043 : 0.0031;
    ctx.strokeStyle = color(tint, strength * (front ? 1 : 0.52));
    ctx.stroke();
    ctx.restore();
  }

  function drawCrystal(light) {
    const turn = phase * 0.25 + 0.42;
    const lean = -0.085 + Math.sin(phase * 0.17) * 0.045;
    const tip = Math.sin(phase * 0.26) * 0.085 + 0.155;
    const projected = crystal.vertices.map(([x, y, z]) => {
      const xx = x * Math.cos(turn) - z * Math.sin(turn);
      const zz = x * Math.sin(turn) + z * Math.cos(turn);
      const yy = y * Math.cos(tip) - zz * Math.sin(tip);
      return [xx * Math.cos(lean) - yy * Math.sin(lean),
        xx * Math.sin(lean) + yy * Math.cos(lean), y * Math.sin(tip) + zz * Math.cos(tip)];
    });
    const faces = crystal.faces.map((idx, id) => {
      const points = idx.map(n => projected[n]);
      return { points, id, depth: points.reduce((v, p) => v + p[2], 0) / 3 };
    }).sort((a, b) => a.depth - b.depth);

    const maximum = Math.min(1.22, light);
    for (const { points: [a, b, c], id, depth } of faces) {
      const edgeX = b[0] - a[0], edgeY = b[1] - a[1], edgeZ = b[2] - a[2];
      const otherX = c[0] - a[0], otherY = c[1] - a[1], otherZ = c[2] - a[2];
      const nx = edgeY * otherZ - edgeZ * otherY;
      const ny = edgeZ * otherX - edgeX * otherZ;
      const nz = edgeX * otherY - edgeY * otherX;
      const sign = nz < 0 ? -1 : 1;
      const directional = sign * (-0.54 * nx - 0.48 * ny + 0.64 * nz) / (Math.hypot(nx, ny, nz) || 1);
      const k = Math.min(1, Math.max(0, directional * 1.3 - 0.18 + (id % 3) * 0.12)) * maximum;
      const gradient = ctx.createLinearGradient(a[0], a[1], c[0], c[1]);
      gradient.addColorStop(0, color(facetColor(k * 1.3 + 0.15), 0.96));
      gradient.addColorStop(0.53, color(facetColor(k * 0.9 + 0.13), 0.88));
      gradient.addColorStop(1, color(facetColor(k * 0.46 + 0.09), 0.92));
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
      ctx.lineTo(c[0], c[1]);
      ctx.closePath();
      ctx.fillStyle = gradient;
      ctx.fill();
      ctx.lineWidth = 0.0052;
      ctx.strokeStyle = color(PALE, (depth > 0 ? 0.59 : 0.26) * light);
      ctx.stroke();
      if (depth > 0.05 && depth < 0.22) {
        // Fine refraction lines give the larger facets an engraved, mineral texture.
        for (let j = 1; j <= 3; j++) {
          const inset = 0.085 + j * 0.023;
          line(a[0] + (b[0] - a[0]) * inset, a[1] + (b[1] - a[1]) * inset,
            c[0] + (b[0] - c[0]) * inset, c[1] + (b[1] - c[1]) * inset,
            PALE, light * 0.12, 0.0022);
        }
      }
    }
    const gleam = projected.slice(1, 13).reduce((best, point) =>
      point[2] - point[0] * 0.42 > best[2] - best[0] * 0.42 ? point : best
    );
    glow(gleam[0], gleam[1], 0.16, [[0, PALE, 0.55 * light], [0.17, GOLD, 0.19 * light], [1, AMBER, 0]]);
    spark(gleam[0], gleam[1], 0.035, 0.94 * light);
    const top = projected[0];
    const bottom = projected[13];
    glow(top[0], top[1], 0.11, [[0, PALE, light * 0.38], [0.2, GOLD, 0.16 * light], [1, AMBER, 0]]);
    spark(top[0], top[1], 0.052, Math.min(1, 0.94 * light));
    spark(bottom[0], bottom[1], 0.029, Math.min(1, 0.74 * light));
  }

  function draw() {
    if (!width || !height) return;
    const mode = modes[state];
    const beat = reduced.matches ? 0 : Math.sin(time * mode.frequency);
    const light = intensity * (1 + mode.pulse * beat);
    const dpr = canvas.width / width;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.translate(width / 2, height / 2);
    ctx.scale(scale, scale);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    glow(0, 0, 1.08, [[0, AMBER, 0.12 * light], [0.42, GOLD, 0.062 * light], [0.75, BRONZE, 0.023 * light], [1, BRONZE, 0]]);
    for (const particle of dust) {
      const angle = particle.angle + phase * 0.026 * (1.4 - particle.radius);
      const x = Math.cos(angle) * particle.radius;
      const y = Math.sin(angle) * particle.radius;
      ctx.fillStyle = color(GOLD, particle.opacity * light * (0.78 + 0.22 * Math.sin(phase + particle.angle)));
      ctx.beginPath();
      ctx.arc(x, y, particle.size, 0, TAU);
      ctx.fill();
    }
    drawDial(light);
    const tilt = Math.sin(phase * 0.11) * 0.09;
    const axes = [[0.693, 0.205, -0.54 + tilt, GOLD, 0.7], [0.618, 0.302, 0.89 - tilt, GOLD, 0.31]];
    for (const [rx, ry, ang, tint, power] of axes) orbit(rx, ry, ang, false, tint, power * light);
    glow(0, 0, 0.52, [[0, PALE, 0.16 * light], [0.55, AMBER, 0.095 * light], [1, AMBER, 0]]);
    drawCrystal(light);
    for (const [rx, ry, ang, tint, power] of axes) orbit(rx, ry, ang, true, tint, power * light);
    for (let i = 0; i < 3; i++) {
      const a = (phase * 0.09 + i * TAU / 3 - 0.68);
      const radius = i === 0 ? 0.781 : i === 1 ? 0.655 : 0.922;
      const x = Math.cos(a) * radius;
      const y = Math.sin(a) * radius;
      glow(x, y, 0.048, [[0, GOLD, light * 0.33], [1, GOLD, 0]]);
      spark(x, y, i === 0 ? 0.028 : 0.020, light * 0.84);
    }
  }

  function stop() {
    if (request) cancelAnimationFrame(request);
    request = 0;
    last = 0;
  }

  function animate(now) {
    request = 0;
    if (!alive || document.hidden || reduced.matches) return;
    const delta = last ? Math.min(0.067, (now - last) / 1000) : 0;
    last = now;
    const mode = modes[state];
    const blend = 1 - Math.exp(-delta * 3.5);
    intensity += (mode.glow - intensity) * blend;
    speed += (mode.speed - speed) * blend;
    phase += delta * speed;
    time += delta;
    draw();
    if (state !== 'off' || Math.abs(intensity - mode.glow) > 0.003) request = requestAnimationFrame(animate);
  }

  function resume() {
    stop();
    if (!alive || document.hidden) return;
    if (reduced.matches) {
      intensity = modes[state].glow;
      speed = modes[state].speed;
      draw();
    } else request = requestAnimationFrame(animate);
  }

  function resize() {
    const bounds = canvas.getBoundingClientRect();
    width = bounds.width;
    height = bounds.height;
    if (!width || !height) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    scale = Math.min(width, height) * 0.447;
    draw();
  }

  const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(resize) : null;
  observer?.observe(canvas);
  window.addEventListener('resize', resize);
  reduced.addEventListener('change', resume);
  document.addEventListener('visibilitychange', resume);
  resize();
  resume();

  return {
    setState(next) {
      if (!alive || !Object.hasOwn(modes, next) || next === state) return;
      state = next;
      if (reduced.matches || !request) resume();
    },
    destroy() {
      alive = false;
      stop();
      observer?.disconnect();
      window.removeEventListener('resize', resize);
      reduced.removeEventListener('change', resume);
      document.removeEventListener('visibilitychange', resume);
    }
  };
}
