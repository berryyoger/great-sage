const TAU = Math.PI * 2;
const ink = '#f4f4f4';
const silver = '#cdcdcd';
const accent = '#f1f1f1';
const quietLine = 'rgba(162,162,162,0.28)';
const sans = '"Pretendard","Apple SD Gothic Neo","Noto Sans CJK KR","Malgun Gothic",system-ui,sans-serif';
const serif = 'Georgia,"Noto Serif CJK KR","Batang",serif';
const stageTypes = new Set(['eclipse', 'balance', 'sequence', 'compare', 'focus']);

function clamp(value, low = 0, high = 1) {
  return Math.min(high, Math.max(low, value));
}

function ease(start, end, value) {
  const t = clamp((value - start) / (end - start));
  return t * t * (3 - 2 * t);
}

function line(ctx, points, color = quietLine, width = 1) {
  ctx.beginPath();
  ctx.moveTo(...points[0]);
  for (const point of points.slice(1)) ctx.lineTo(...point);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
}

function circle(ctx, x, y, radius, color, width = 0) {
  if (radius <= 0) return;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, TAU);
  if (width) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  } else {
    ctx.fillStyle = color;
    ctx.fill();
  }
}

function polygon(ctx, points, color) {
  ctx.beginPath();
  ctx.moveTo(...points[0]);
  for (const point of points.slice(1)) ctx.lineTo(...point);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

function glow(ctx, x, y, radius, inner, outer) {
  const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
  gradient.addColorStop(0, inner);
  gradient.addColorStop(1, outer);
  circle(ctx, x, y, radius, gradient);
}

function withOpacity(ctx, amount, draw) {
  if (amount <= 0) return;
  ctx.save();
  ctx.globalAlpha *= clamp(amount);
  draw();
  ctx.restore();
}

function cleanLabels(scene) {
  if (!Array.isArray(scene?.labels)) return [];
  return scene.labels
    .filter(label => typeof label === 'string')
    .map(label => Array.from(label.trim().replace(/\s+/g, ' ')).slice(0, 90).join(''))
    .filter(Boolean)
    .slice(0, 4);
}

// Labels can contain unbroken Korean or Latin text. Measure the actual font
// and reserve no more than two lines, even with unexpected model output.
function drawLabel(ctx, value, x, y, maxWidth, size, color = ink, family = sans, weight = 500) {
  if (!value || maxWidth <= 0) return;
  ctx.font = weight + ' ' + size + 'px ' + family;
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (ctx.measureText(value).width <= maxWidth) {
    ctx.fillText(value, x, y);
    return;
  }

  const chars = Array.from(value);
  let count = 0;
  let lastSpace = -1;
  while (count < chars.length && ctx.measureText(chars.slice(0, count + 1).join('')).width <= maxWidth) {
    if (chars[count] === ' ') lastSpace = count;
    count++;
  }
  const firstEnd = lastSpace >= count * 0.52 ? lastSpace : Math.max(1, count);
  const first = chars.slice(0, firstEnd).join('').trim();
  let rest = chars.slice(firstEnd).join('').trim();
  if (ctx.measureText(rest).width > maxWidth) {
    const parts = Array.from(rest);
    while (parts.length && ctx.measureText(parts.join('') + '…').width > maxWidth) parts.pop();
    rest = parts.join('') + '…';
  }
  ctx.fillText(first, x, y - size * 0.57);
  ctx.fillText(rest, x, y + size * 0.62);
}

// A short pair of off-axis glints bends around a lit edge. Keep the rest
// of the frame achromatic, including the source texture and its halo.
function prismEdge(ctx, x, y, radius, start, sweep = 0.65) {
  const width = clamp(radius * 0.019, 0.9, 1.65);
  const sources = [
    [-0.65, -0.35, '120,218,249'],
    [0.75, 0.45, '177,150,255'],
  ];
  for (const [dx, dy, rgb] of sources) {
    const cx = x + dx * width, cy = y + dy * width;
    const end = start + sweep;
    const fade = ctx.createLinearGradient(cx + radius * Math.cos(start), cy + radius * Math.sin(start),
      cx + radius * Math.cos(end), cy + radius * Math.sin(end));
    fade.addColorStop(0, 'rgba(' + rgb + ',0)');
    fade.addColorStop(0.48, 'rgba(' + rgb + ',0.85)');
    fade.addColorStop(1, 'rgba(' + rgb + ',0)');
    ctx.beginPath();
    ctx.arc(cx, cy, radius, start, end);
    ctx.lineWidth = width;
    ctx.strokeStyle = fade;
    ctx.stroke();
  }
}

function drawBody(ctx, image, x, y, radius, light, shade) {
  if (image?.naturalWidth > 0) {
    // Textures have a 278-pixel disk radius within their 600-pixel canvas.
    const size = radius * 600 / 278;
    ctx.drawImage(image, x - size / 2, y - size / 2, size, size);
  } else {
    const fill = ctx.createLinearGradient(x - radius, y, x + radius, y);
    fill.addColorStop(0, light);
    fill.addColorStop(1, shade);
    circle(ctx, x, y, radius, fill);
  }
}

function solarPlate(ctx, w, h, p, images) {
  const sun = { x: w * 0.16, r: Math.min(w * 0.105, h * 0.22) };
  const earth = { x: w * 0.844, r: sun.r * 0.66 };
  const moon = { x: w * 0.55, r: sun.r * 0.35 };
  const y = h * 0.45;
  // The Moon crosses the sight line between the Sun and the Earth.
  const moonY = y - Math.min(h * 0.19, w * 0.11) * (1 - ease(0.04, 0.46, p));
  ctx.save();
  ctx.setLineDash([2, 7]);
  line(ctx, [[w * 0.035, y], [w * 0.963, y]], quietLine);
  ctx.restore();

  withOpacity(ctx, ease(0.24, 0.50, p), () => {
    const hit = earth.x - earth.r + 1;
    polygon(ctx, [[moon.x, moonY - moon.r], [hit, y - earth.r * 0.73],
      [hit, y + earth.r * 0.73], [moon.x, moonY + moon.r]], 'rgba(170,170,170,0.21)');
    polygon(ctx, [[moon.x, moonY - moon.r], [hit, y - earth.r * 0.075],
      [hit, y + earth.r * 0.075], [moon.x, moonY + moon.r]], 'rgba(0,0,0,0.84)');
    for (const sign of [-1, 1]) {
      line(ctx, [[sun.x, y + sign * sun.r], [moon.x, moonY + sign * moon.r],
        [hit, y + sign * earth.r * 0.075]], 'rgba(188,188,188,0.58)', 1.1);
    }
  });

  glow(ctx, sun.x, y, sun.r * 1.65, 'rgba(185,185,185,0.29)', 'rgba(108,108,108,0)');
  drawBody(ctx, images.sun, sun.x, y, sun.r, '#fcfcfc', '#c8c8c8');
  circle(ctx, sun.x, y, sun.r + 3, 'rgba(167,167,167,0.5)', 0.8);
  prismEdge(ctx, sun.x, y, sun.r + 0.6, -1.16);
  drawBody(ctx, images.earth, earth.x, y, earth.r, '#bababa', '#464646');
  circle(ctx, earth.x, y, earth.r + 1.4, '#8d8d8d', 0.8);
  drawBody(ctx, images.moon, moon.x, moonY, moon.r, '#c5c5c5', '#434343');
  circle(ctx, moon.x, moonY, moon.r + 0.6, '#818181', 0.7);
  const size = clamp(w * 0.027, 12, 19);
  for (const [name, body, posY] of [['태양', sun, y], ['달', moon, moonY], ['지구', earth, y]]) {
    const bottom = posY + body.r;
    line(ctx, [[body.x, bottom + 5], [body.x, bottom + 11]], quietLine);
    drawLabel(ctx, name, body.x, bottom + 13 + size * 0.77, w * 0.21, size);
  }
}

function eclipseView(ctx, w, h, p, images, reduced) {
  // At reduced motion the aligned section diagram explains the cause in one view.
  const camera = reduced ? 0 : ease(0.59, 0.72, p);
  withOpacity(ctx, 1 - camera, () => solarPlate(ctx, w, h, reduced ? 0.55 : p, images));
  withOpacity(ctx, camera, () => {
    const x = w / 2, y = h * 0.49, r = Math.min(w * 0.198, h * 0.29);
    const pos = ease(0.61, 0.91, p);
    glow(ctx, x, y, r * 2.1, 'rgba(215,215,215,0.6)', 'rgba(116,116,116,0)');
    for (let i = 0; i < 110; i++) {
      const a = i * TAU / 110;
      const length = r * (0.075 + 0.14 * Math.pow(Math.sin(i * 3.79) * 0.5 + 0.5, 2));
      const dx = Math.cos(a), dy = Math.sin(a);
      line(ctx, [[x + dx * r, y + dy * r], [x + dx * (r + length), y + dy * (r + length)]],
        'rgba(194,194,194,.25)', 0.8);
    }
    drawBody(ctx, images.sun, x, y, r, '#fdfdfd', '#d0d0d0');
    circle(ctx, x, y, r + 0.6, '#e6e6e6', 1.2);
    const offset = r * (1 - pos);
    circle(ctx, x - offset * 1.14, y - offset * 0.14, r * 0.99, '#060606');
    prismEdge(ctx, x, y, r + 0.6, -1.13, 0.82);
  });
}

function weight(ctx, x, y, size) {
  const fill = ctx.createLinearGradient(x - size, y, x + size, y + size);
  fill.addColorStop(0, '#d8d8d8');
  fill.addColorStop(0.53, '#afafaf');
  fill.addColorStop(1, '#7c7c7c');
  circle(ctx, x, y - size * 1.08, size * 0.14, '#bdbdbd', Math.max(1.5, size * 0.065));
  polygon(ctx, [[x - size * 0.28, y - size * 0.94], [x + size * 0.28, y - size * 0.94],
    [x + size * 0.51, y], [x - size * 0.51, y]], fill);
  line(ctx, [[x - size * 0.51, y], [x + size * 0.51, y]], '#e4e4e4', 1);
}

function balanceView(ctx, w, h, p, labels) {
  const x = w / 2, cy = h * 0.46;
  const half = w * 0.257, pan = Math.min(half * 0.42, h * 0.168);
  const panY = cy + Math.min(h * 0.22, half * 0.71);
  const floor = Math.min(h * 0.86, panY + pan * 0.81);
  const positions = [x - half, x + half];
  const weightSize = Math.min(pan * 0.70, (panY - cy) * 0.55);
  const pivot = Math.min(half * 0.055, 8);
  line(ctx, [[x, cy], [x, floor]], '#828282', Math.max(2, pivot * 0.63));
  polygon(ctx, [[x - pan * 0.33, floor - 4], [x + pan * 0.33, floor - 4],
    [x + pan * 0.7, floor + 1], [x - pan * 0.7, floor + 1]], '#949494');

  polygon(ctx, [[positions[0], cy], [x - pivot * 2, cy - 1.7], [x, cy - pivot * 0.74],
    [x + pivot * 2, cy - 1.7], [positions[1], cy], [positions[1], cy + 1.7],
    [x, cy + pivot * 0.75], [positions[0], cy + 1.7]], silver);
  circle(ctx, x, cy, pivot, '#131313');
  circle(ctx, x, cy, pivot, silver, 1.2);
  circle(ctx, x, cy, pivot * 0.29, accent);
  prismEdge(ctx, x, cy, pivot, -1.42, 1.28);
  for (const pos of positions) {
    circle(ctx, pos, cy, 2.2, silver);
    line(ctx, [[pos, cy + 2], [pos - pan, panY], [pos + pan, panY], [pos, cy + 2]], '#b5b5b5', 1.1);
    ctx.beginPath();
    ctx.moveTo(pos - pan, panY);
    ctx.lineTo(pos + pan, panY);
    ctx.quadraticCurveTo(pos + pan * 0.5, panY + pan * 0.28, pos, panY + pan * 0.25);
    ctx.quadraticCurveTo(pos - pan * 0.5, panY + pan * 0.28, pos - pan, panY);
    ctx.fillStyle = '#9d9d9d';
    ctx.fill();
    weight(ctx, pos, panY - (1 - ease(0, 0.33, p)) * weightSize * 0.73 - 1.2, weightSize);
  }

  const font = clamp(w * 0.067, 20, 49);
  const labelY = Math.max(font, cy - Math.min(h * 0.205, half * 0.61));
  for (let i = 0; i < 2; i++) {
    drawLabel(ctx, labels[i] || ['1 kg', '1,000 g'][i], positions[i], labelY, half * 1.54, font, ink, serif, 400);
  }
  withOpacity(ctx, 0.3 + ease(0.15, 0.45, p) * 0.7, () => {
    const length = clamp(w * 0.024, 6, 18);
    for (const dy of [-1, 1]) line(ctx, [[x - length, labelY + dy * font * 0.13],
      [x + length, labelY + dy * font * 0.13]], accent, 2);
  });
}

function sequenceView(ctx, w, h, p, labels) {
  const vertical = w < 400 && h > w * 0.57 && labels.length > 2;
  const n = labels.length;
  const x = vertical ? w * 0.21 : w * 0.10;
  const y = vertical ? h * 0.13 : h * 0.43;
  const dx = vertical ? 0 : w * 0.80 / (n - 1);
  const dy = vertical ? h * 0.73 / (n - 1) : 0;
  const active = Math.min(n - 1, Math.floor(p * n));
  const size = clamp(Math.min(w * 0.035, h * 0.089), 12, 20);
  const r = clamp(Math.min(w, h) * 0.047, 6, 13);
  const end = [x + dx * (n - 1), y + dy * (n - 1)];
  line(ctx, [[x, y], end], quietLine, 1.3);
  line(ctx, [[x, y], [x + (end[0] - x) * p, y + (end[1] - y) * p]], '#9e9e9e', 1.5);
  for (let i = 0; i < n; i++) {
    const nx = x + i * dx, ny = y + i * dy;
    if (i < n - 1) {
      const ax = nx + dx * 0.54, ay = ny + dy * 0.54;
      line(ctx, vertical ? [[ax - 3.5, ay - 3], [ax, ay + 1], [ax + 3.5, ay - 3]]
        : [[ax - 3, ay - 3.5], [ax + 1, ay], [ax - 3, ay + 3.5]], '#868686', 1.15);
    }
    circle(ctx, nx, ny, r, '#0c0c0c');
    circle(ctx, nx, ny, r, i <= active ? silver : '#6d6d6d', 1.25);
    circle(ctx, nx, ny, r * 0.39, i === active ? accent : i < active ? silver : '#454545');
    if (i === active) {
      circle(ctx, nx, ny, r + 3, quietLine, 0.8);
      prismEdge(ctx, nx, ny, r + 1, -1.55, 1.05);
    }
    const centerX = vertical ? w * 0.61 : clamp(nx, w * 0.125, w * 0.875);
    const labelWidth = vertical ? w * 0.66 : w * (n === 2 ? 0.36 : 0.92 / n);
    drawLabel(ctx, labels[i], centerX, vertical ? ny : ny + r + size * 1.73, labelWidth, size,
      i <= active ? ink : '#b8b8b8');
  }
}

function compareView(ctx, w, h, p, labels) {
  const r = Math.min(w * 0.071, h * 0.134);
  const y = h * 0.39, x = w / 2;
  const positions = [w * 0.25, w * 0.75];
  // Parallel paths give both options equal visual weight. Only the supplied
  // comparison result can state a ranking or equality.
  line(ctx, [[positions[0] + r, y], [positions[1] - r, y]], quietLine);
  for (const sign of [-1, 1]) {
    const cx = positions[sign === -1 ? 0 : 1];
    circle(ctx, cx, y, r, sign < 0 ? '#1b1b1b' : '#121212');
    circle(ctx, cx, y, r, sign < 0 ? '#a4a4a4' : '#a9a9a9', 1.4);
    circle(ctx, cx, y, r * (0.39 + ease(0, 0.35, p) * 0.12), sign < 0 ? '#a8a8a8' : '#b5b5b5', 1.2);
    prismEdge(ctx, cx, y, r, sign < 0 ? -1.26 : 1.89);
    drawLabel(ctx, labels[sign < 0 ? 0 : 1], cx, y + r + Math.max(19, h * 0.077), w * 0.41,
      clamp(w * 0.038, 13, 23));
  }
  const mark = Math.min(r * 0.23, 7);
  for (const direction of [-1, 1]) {
    const yy = y + direction * 4;
    line(ctx, [[x - mark, yy], [x + mark, yy]], '#adadad', 1);
    line(ctx, [[x + direction * (mark - 3), yy - 2.6], [x + direction * mark, yy],
      [x + direction * (mark - 3), yy + 2.6]], '#adadad', 1);
  }
  if (labels[2]) {
    withOpacity(ctx, 0.5 + 0.5 * ease(0.3, 0.69, p), () => {
      drawLabel(ctx, labels[2], x, h * 0.85, w * 0.85, clamp(w * 0.036, 13, 21), silver);
    });
  }
}

function focusView(ctx, w, h, p, labels) {
  const main = labels[0] || '';
  const x = w / 2, y = h * (labels.length > 1 ? 0.405 : 0.5);
  const radius = Math.min(w * 0.20, h * (labels.length > 1 ? 0.265 : 0.34));
  glow(ctx, x, y, radius * 1.78, 'rgba(115,115,115,0.20)', 'rgba(90,90,90,0)');
  circle(ctx, x, y, radius, '#0b0b0b');
  circle(ctx, x, y, radius, '#9b9b9b', 1.3);
  circle(ctx, x, y, radius + 4 + (1 - ease(0, 0.46, p)) * 4, 'rgba(134,134,134,0.42)', 0.9);
  prismEdge(ctx, x, y, radius, -1.17);
  if (main) {
    const font = clamp(Math.min(w * 0.043, radius * 0.38), 11.5, 29);
    const fits = main.length <= 8;
    if (fits) {
      drawLabel(ctx, main, x, y, radius * 1.71, font, ink);
    } else {
      // Longer terms sit across the diameter rather than being squeezed.
      const stripWidth = w * 0.78;
      ctx.fillStyle = '#0c0c0c';
      ctx.fillRect(x - stripWidth / 2, y - font * 1.27, stripWidth, font * 2.54);
      drawLabel(ctx, main, x, y, stripWidth - 10, font, ink);
    }
  } else {
    circle(ctx, x, y, radius * 0.30, '#efefef');
    circle(ctx, x, y, radius * 0.47, '#787878', 1);
  }
  const support = labels.slice(1, 4);
  const gap = w * 0.9 / Math.max(1, support.length);
  for (let i = 0; i < support.length; i++) {
    const cx = w * 0.05 + gap * (i + 0.5);
    const bottom = h * 0.82;
    line(ctx, [[x, y + radius + 12], [x, bottom - 26], [cx, bottom - 26], [cx, bottom - 19]], quietLine);
    drawLabel(ctx, support[i], cx, bottom, gap * 0.90, clamp(w * 0.029, 12, 17), '#c8c8c8');
  }
}

export function mountStage(canvas) {
  const ctx = canvas.getContext('2d', { alpha: true });
  const images = {};
  const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
  let active = null;
  let progress = 0;
  let texturesRequested = false;

  function paint() {
    if (!active || !ctx) return;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    const ratio = Math.min(3, window.devicePixelRatio || 1);
    const viewportWidth = Math.max(1, Math.round(w * ratio));
    const viewportHeight = Math.max(1, Math.round(h * ratio));
    if (canvas.width !== viewportWidth || canvas.height !== viewportHeight) {
      canvas.width = viewportWidth;
      canvas.height = viewportHeight;
    }
    ctx.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const { type, labels } = active;
    const reduced = motionPreference.matches;
    const p = reduced ? 1 : progress;
    if (type === 'eclipse') eclipseView(ctx, w, h, p, images, reduced);
    else if (type === 'balance') balanceView(ctx, w, h, p, labels);
    else if (type === 'sequence' && labels.length > 1) sequenceView(ctx, w, h, p, labels);
    else if (type === 'compare' && labels.length > 1) compareView(ctx, w, h, p, labels);
    else focusView(ctx, w, h, p, labels);
  }

  function requestTextures() {
    if (texturesRequested) return;
    texturesRequested = true;
    for (const key of ['sun', 'moon', 'earth']) {
      const image = new Image();
      image.decoding = 'async';
      image.onload = paint;
      images[key] = image;
      image.src = new URL('./assets/stage-' + key + '.webp', import.meta.url).href;
    }
  }

  // The host drives the timeline. Paint only when time, dimensions, or a
  // texture changes so the underlying orb retains its own idle animation.
  const observer = new ResizeObserver(paint);
  observer.observe(canvas);
  motionPreference.addEventListener('change', paint);
  canvas.hidden = true;

  return {
    show(scene, position = 0) {
      const type = stageTypes.has(scene?.type) ? scene.type : 'focus';
      active = { type, labels: cleanLabels(scene) };
      progress = Number.isFinite(position) ? clamp(position) : 0;
      canvas.hidden = false;
      if (type === 'eclipse') requestTextures();
      paint();
    },
    idle() {
      active = null;
      if (ctx) {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
      canvas.hidden = true;
    },
  };
}
