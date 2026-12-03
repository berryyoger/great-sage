import { buildEclipse, buildBalance } from './scenes.js';
import { buildDiagram } from './diagram.js';
import { buildNodeSymbol } from './semantic-symbol.js';
import { buildIllustration } from './illustration.js';
import { buildMaterialImage, buildDrawnMaterial } from './material-film.js';
import { buildPastryCutaway } from './pastry-cutaway.js';
import { buildSoundCutaway } from './sound-cutaway.js';
import { buildModel3D } from './model3d.js';

const illustratedScenes = {
  illustration: { height: 480, build: buildIllustration },
  model3d: { height: 480, build: buildModel3D },
  quantity: { height: 460, build: buildQuantity },
  contrast: { height: 460, build: buildContrast },
  'pastry-cutaway': { height: 460, build: (group, scene, compact) => buildPastryCutaway(group, compact, scene.shots) },
  'sound-cutaway': { height: 520, build: (group, scene, compact) => buildSoundCutaway(group, compact, scene.shots) },
};

const SVG = 'http://www.w3.org/2000/svg';
const ink = '#f3f3f3';
const mid = '#a6a6a6';
const line = '#696969';
const clamp = value => Number.isFinite(value) ? Math.max(0, Math.min(value, 1)) : 0;
const smooth = value => { const t = clamp(value); return t * t * (3 - 2 * t); };

function append(parent, tag, attributes = {}) {
  const node = document.createElementNS(SVG, tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, String(value));
  parent.append(node);
  return node;
}

function labelsFor(scene) {
  if (!Array.isArray(scene?.labels)) return [];
  return scene.labels.filter(label => typeof label === 'string')
    .map(label => label.trim().replace(/\s+/gu, ' ')).filter(Boolean).slice(0, 4);
}

function sceneKey(scene) {
  const fields = [scene?.type, labelsFor(scene), scene?.cueCount, scene?.beats];
  if (scene?.type === 'diagram') fields.push(scene.nodes, scene.edges);
  if (Object.hasOwn(illustratedScenes, scene?.type)) fields.push(scene.subjects, scene.shots);
  if (scene?.type === 'model3d') fields.push(scene.objects);
  if (scene?.type === 'quantity' || scene?.type === 'contrast') fields.push(scene.unit, scene.entries);
  try { return JSON.stringify(fields); }
  catch { return null; }
}

// Body progress follows the active subtitle, including when audio is paused
// or replayed. Sampling the motion at a time also makes seeking reversible.
function sampleBeat(beats, progress, reduced, bodyCue) {
  const time = progress * beats.length;
  const cue = Number.isInteger(bodyCue) && bodyCue >= 0 && bodyCue < beats.length ? bodyCue :
    Math.min(beats.length - 1, Math.floor(time));
  const { action, from, to } = beats[cue];
  const fraction = clamp(time - cue);
  const travel = reduced ? 1 : smooth((fraction - .12) / .72);
  const entry = reduced ? 1 : .55 + .45 * smooth(fraction / .27);
  function strength(index) {
    if (action === 'trace' && !reduced) {
      if (index === from) return 1 - .85 * travel;
      if (index === to) return .15 + .85 * travel;
    }
    return index === from || index === to ? entry : 0;
  }
  return { cue, action, from, to, fraction, travel, strength };
}

function usableBeats(scene) {
  const beats = scene?.beats;
  const count = scene?.type === 'diagram' ? scene.nodes?.length : labelsFor(scene).length;
  const index = value => Number.isInteger(value) && value >= 0 && value < count;
  return Array.isArray(beats) && Number.isInteger(scene.cueCount) && scene.cueCount >= 1 &&
    scene.cueCount <= 5 && beats.length === scene.cueCount &&
    beats.every(beat => beat && ['focus', 'trace', 'compare'].includes(beat.action) &&
      index(beat.from) && index(beat.to)) ? beats : null;
}

function label(parent, value, x, y, width, font, options = {}) {
  if (!value) return;
  const node = append(parent, 'text', {
    x, y, fill: options.color || ink, 'font-size': font, 'font-weight': options.weight || 500,
    'text-anchor': options.anchor || 'middle', 'dominant-baseline': 'central',
    'font-family': options.family || '"Instrument Sans","Noto Sans KR","Apple SD Gothic Neo","Malgun Gothic",sans-serif',
    'aria-label': value,
  });
  // Shape the label using this SVG's font. Estimate advances if the host is
  // mounted offscreen. Only scene/viewport changes run the wrapping step.
  const chars = Array.from(value).slice(0, 256);
  const maxLines = options.rows || 3;
  function measured(chunk) {
    node.textContent = chunk;
    const actual = node.getComputedTextLength?.();
    if (actual > 0) return actual;
    return Array.from(chunk).reduce((sum, c) => sum + (/\s/u.test(c) ? .35 : c.codePointAt(0) < 128 ? .62 : 1.05), 0) * font;
  }
  const rows = [];
  let start = 0;
  while (start < chars.length && rows.length < maxLines) {
    let low = start + 1, high = chars.length;
    while (low < high) {
      const next = Math.ceil((low + high) / 2);
      if (measured(chars.slice(start, next).join('')) <= width) low = next;
      else high = next - 1;
    }
    let end = low;
    if (end < chars.length && rows.length + 1 < maxLines) {
      const space = chars.lastIndexOf(' ', end);
      if (space > start + (end - start) * .5) end = space;
    }
    let row = chars.slice(start, end).join('').trim();
    if (rows.length + 1 === maxLines && (end < chars.length || chars.length < Array.from(value).length)) {
      const tail = Array.from(row);
      while (tail.length && measured(tail.join('') + '…') > width) tail.pop();
      row = tail.join('').trimEnd() + '…';
    }
    rows.push(row);
    start = end;
    while (chars[start] === ' ') start++;
  }
  node.replaceChildren();
  rows.forEach((row, i) => {
    const baseline = y + (i - (rows.length - 1) / 2) * font * 1.25;
    append(node, 'tspan', { x, y: baseline }).textContent = row;
  });
  return rows.length;
}

function diamond(parent, x, y, r) {
  const group = append(parent, 'g', { transform: 'translate(' + x + ' ' + y + ')' });
  append(group, 'path', { d: 'M0 ' + -r + ' L' + r + ' 0 0 ' + r + ' ' + -r + ' 0Z', fill: '#080808', stroke: mid, 'stroke-width': 1.55 });
  const face = append(group, 'path', { d: 'M0 ' + -r + ' L' + r + ' 0 0 ' + r + 'Z', fill: ink });
  return face;
}

// If a short answer loses its pictures, compose three readable views from the
// original nodes. All names, relationships, symbols and directions come from
// the scene already paired with this sentence.
function buildNativeEvidence(group, scene, material, compact) {
  const source = scene.beats[material.cue];
  const comparison = scene.type === 'compare';
  const fullView = comparison ? 'result' : 'mechanism';
  if (material.role === fullView) {
    group.setAttribute('data-native-material', 'overview');
    return;
  }
  const names = scene.nodes?.map(node => node.label) || scene.labels;
  const { from, to } = source;
  const edge = scene.edges?.find(link => link.from === from && link.to === to ||
    !link.directed && link.from === to && link.to === from);
  const relation = material.role === 'result' && from !== to && (scene.type !== 'diagram' || edge);
  const incoming = material.role === 'context';
  const kind = relation ? 'relationship' : incoming ? 'source' : 'destination';
  group.setAttribute('data-native-material', kind);
  const w = compact ? 400 : 720, h = compact ? 360 : 400;
  const geometry = append(group, 'g', { 'data-material-motion': kind });
  function drawNode(i, x, y, radius) {
    const node = scene.nodes?.[i];
    const shape = node?.shape || (comparison && i === 0 ? 'diamond' : 'circle');
    const holder = append(geometry, 'g', { 'data-node': i, 'data-evidence-index': i,
      transform: 'translate(' + x + ' ' + y + ')' });
    const attrs = { fill: '#19202a', stroke: '#cad2c8', 'stroke-width': 1.6 };
    if (shape === 'diamond') append(holder, 'path', { ...attrs, d: 'M0 ' + -radius + 'l' + radius + ' ' + radius + ' ' + -radius + ' ' + radius + ' ' + -radius + ' ' + -radius + 'Z' });
    else if (shape === 'rect') append(holder, 'rect', { ...attrs, x: -radius, y: -radius * .72, width: radius * 2, height: radius * 1.44, rx: 5 });
    else append(holder, 'circle', { ...attrs, r: radius });
    const icon = append(holder, 'g', { transform: 'scale(' + radius / 17 + ')' });
    const symbol = buildNodeSymbol(icon, node?.symbol);
    const accent = append(holder, 'path', { 'data-emphasis': '', d: 'M' + -radius * .38 + ' ' + radius * .56 + 'h' + radius * .76,
      'pathLength': 1, 'stroke-dasharray': 1, stroke: '#e9c38d', 'stroke-width': 2 });
    return (t, reduced) => {
      accent.setAttribute('opacity', 1);
      accent.setAttribute('stroke-dashoffset', reduced ? 0 : 1 - smooth(t * 3));
      symbol?.(t, reduced);
    };
  }
  if (!relation) {
    const i = incoming ? from : to;
    const x = compact ? w * .5 : w * (incoming ? .32 : .68), y = compact ? h * .36 : h * .48;
    const paint = drawNode(i, x, y, compact ? 62 : 84);
    label(geometry, names[i], compact ? x : w - x, compact ? h * .72 : h * .49,
      w * (compact ? .86 : .43), compact ? 27 : 30, { rows: 3 });
    return (progress, reduced, beat, within) => paint(within, reduced);
  }
  const x1 = w * .23, y1 = h * .52, x2 = w * .77, y2 = h * .31;
  const link = append(geometry, 'g', { 'data-edge': from + '-' + to });
  const path = append(link, 'path', { d: 'M' + x1 + ' ' + y1 + 'C' + w * .5 + ' ' + y1 + ' ' +
    w * .5 + ' ' + y2 + ' ' + x2 + ' ' + y2, fill: 'none', stroke: '#aebbc3', 'stroke-width': 2.5 });
  const length = path.getTotalLength();
  if (edge?.directed !== false) {
    const tip = path.getPointAtLength(length * .62), behind = path.getPointAtLength(length * .60);
    const angle = Math.atan2(tip.y - behind.y, tip.x - behind.x) * 180 / Math.PI;
    append(link, 'path', { d: 'M-6 -4l6 4-6 4', fill: 'none', stroke: '#e1c795', 'stroke-width': 2,
      transform: 'translate(' + tip.x + ' ' + tip.y + ') rotate(' + angle + ')' });
  }
  const tracer = append(link, 'circle', { r: compact ? 4 : 6, fill: '#f4d193', 'data-tracer': '' });
  const first = drawNode(from, x1, y1, compact ? 36 : 55);
  const second = drawNode(to, x2, y2, compact ? 36 : 55);
  label(geometry, names[from], x1, y1 + h * .22, w * .43, compact ? 17 : 22);
  label(geometry, names[to], x2, y2 + h * .22, w * .43, compact ? 17 : 22);
  if (edge?.label) label(geometry, edge.label, w * .5, h * .26, w * .27, compact ? 14 : 17);
  return (progress, reduced, beat, within) => {
    first(within, reduced); second(within, reduced);
    const t = reduced ? 1 : smooth(within);
    const point = path.getPointAtLength(t * length);
    tracer.setAttribute('opacity', reduced || edge?.directed === false ? 0 : Math.sin(Math.PI * t));
    tracer.setAttribute('transform', 'translate(' + point.x + ' ' + point.y + ')');
  };
}

function buildFocus(root, labels, compact) {
  if (!labels.length) return () => {};
  const width = compact ? 400 : 720;
  const centerY = compact ? 180 : 200;
  const cardWidth = width * (compact ? .82 : .66);
  const card = append(root, 'g');
  const border = append(card, 'rect', {
    x: -cardWidth / 2, y: 0, width: cardWidth, fill: '#0c0b10',
    stroke: '#d2cad2', 'stroke-width': .8,
  });
  const content = append(card, 'g');
  const accents = [];
  let cursor = 18;
  for (const [index, name] of labels.entries()) {
    const primary = index === 0;
    const font = primary ? (compact ? 22 : 30) : (compact ? 14 : 18);
    const group = append(content, 'g', { 'data-node': index });
    const rows = label(group, name, 0, 0, cardWidth - 32, font, {
      rows: primary ? 3 : 2,
      family: '"Noto Serif CJK KR","Batang","Yu Mincho",serif',
      color: primary ? '#f0ece9' : '#c3bcc2', weight: primary ? 550 : 400,
    });
    const height = rows * font * 1.25;
    const accent = append(group, 'path', {
      d: 'M-27 ' + (height / 2 + 1) + 'h54', stroke: '#e3cda4', 'stroke-width': 1.4,
      'data-emphasis': '', opacity: 0, pathLength: 1, 'stroke-dasharray': 1,
    });
    accents.push(accent);
    group.setAttribute('transform', 'translate(0 ' + (cursor + height / 2) + ')');
    cursor += height + 8;
  }
  const cardHeight = cursor + 10;
  border.setAttribute('height', cardHeight);
  card.setAttribute('transform', 'translate(' + width / 2 + ' ' + (centerY - cardHeight / 2) + ')');
  return (p, reduced, beat) => {
    content.setAttribute('opacity', String(reduced ? 1 : smooth(.52 + 7 * p)));
    if (beat) accents.forEach((accent, i) => {
      accent.setAttribute('opacity', String(beat.strength(i)));
      accent.setAttribute('stroke-dashoffset', String(reduced ? 0 : 1 - smooth(beat.fraction / .36)));
    });
  };
}

function buildCompare(root, labels, compact) {
  const width = compact ? 400 : 720, cy = compact ? 122 : 144, r = compact ? 35 : 51;
  const cx = width / 2;
  // Both alternatives use the same scale. The divided diamond and divided
  // circle distinguish the subjects without implying a numerical ranking.
  const leftGroup = append(root, 'g', { 'data-node': 0 });
  const left = diamond(leftGroup, width * .255, cy, r);
  const rightX = width * .745;
  const rightGroup = append(root, 'g', { 'data-node': 1 });
  append(rightGroup, 'circle', { cx: rightX, cy, r, fill: '#080808', stroke: mid, 'stroke-width': 1.55 });
  const right = append(rightGroup, 'path', { d: 'M' + rightX + ' ' + (cy - r) + 'a' + r + ' ' + r + ' 0 0 1 0 ' + 2 * r + 'Z', fill: ink });
  append(root, 'line', { x1: cx, x2: cx, y1: cy - .55 * r, y2: cy + .55 * r, stroke: line });
  const font = compact ? 20 : 25;
  const accents = [leftGroup, rightGroup].map((group, i) => {
    const x = i ? rightX : width * .255;
    label(group, labels[i], x, cy + r + 56, width * .43, font);
    const half = r + 12;
    return append(group, 'path', {
      d: 'M' + (x - half) + ' ' + (cy + r + 6) + 'v9h' + 2 * half + 'v-9',
      'data-emphasis': '', stroke: '#e3cda4', 'stroke-width': 1.8, fill: 'none', opacity: 0,
      pathLength: 1, 'stroke-dasharray': 1,
    });
  });
  if (labels.length > 2) label(root, labels.slice(2).join(' · '), cx, compact ? 328 : 344, width * .84, compact ? 15 : 19, { color: mid, rows: 2 });
  return (p, reduced, beat) => {
    const t = reduced ? 1 : p;
    [left, right].forEach((face, i) => {
      const strength = beat ? beat.strength(i) : smooth((t - i * .18) * 2.5);
      face.setAttribute('opacity', String(.23 + .55 * strength));
      if (beat) {
        accents[i].setAttribute('opacity', String(strength));
        accents[i].setAttribute('stroke-dashoffset', String(reduced ? 0 : 1 - smooth(beat.fraction / .36)));
      }
    });
  };
}

function buildSequence(root, labels, compact) {
  const count = labels.length;
  const first = compact ? { x: 55, y: 45 } : { x: 88, y: 169 };
  const dx = compact ? 0 : 544 / (count - 1);
  const dy = compact ? 248 / (count - 1) : 0;
  const lineData = 'M' + first.x + ' ' + first.y + 'l' + dx * (count - 1) + ' ' + dy * (count - 1);
  append(root, 'path', { d: lineData, stroke: line, fill: 'none' });
  const activeLine = append(root, 'path', {
    d: lineData, stroke: ink, 'stroke-width': 2, fill: 'none', pathLength: 1, 'stroke-dasharray': '1 1',
  });
  const links = [];
  const emphases = [];
  const faces = labels.map((name, i) => {
    const x = first.x + i * dx, y = first.y + i * dy;
    if (i < count - 1) {
      const link = append(root, 'g', { 'data-edge': i + '-' + (i + 1) });
      const ax = x + dx * .54, ay = y + dy * .54;
      const mark = compact ? 'M-4 -3l4 4 4-4' : 'M-3 -4l4 4-4 4';
      append(link, 'path', { d: mark,
        transform: 'translate(' + ax + ' ' + ay + ')', stroke: mid, fill: 'none', 'stroke-width': 1.3 });
      const tracer = append(link, 'path', { d: mark, 'data-tracer': '', opacity: 0,
        stroke: '#ffe5b8', fill: 'none', 'stroke-width': 3 });
      links.push({ tracer, x, y });
    }
    const group = append(root, 'g', { 'data-node': i });
    const radius = compact ? 11 : 16;
    const face = diamond(group, x, y, radius);
    const r = radius + 6;
    emphases.push(append(group, 'path', { 'data-emphasis': '', d: 'M0 ' + -r + 'l' + r + ' ' + r + ' ' + -r + ' ' + r + ' ' + -r + ' ' + -r + 'Z',
      transform: 'translate(' + x + ' ' + y + ')', fill: 'none', stroke: '#ead3a9', opacity: 0, 'stroke-width': 1.6 }));
    if (compact) label(group, name, x + 43, y, 279, 19, { anchor: 'start', rows: 2 });
    else label(group, name, x, y + 67, Math.min(dx - 13, x * 1.83, (720 - x) * 1.83), 22);
    return face;
  });
  return (p, reduced, beat) => {
    const t = reduced ? 1 : smooth(p);
    const current = beat ? (beat.from + (beat.to - beat.from) * beat.travel) / (count - 1) : t;
    activeLine.setAttribute('stroke-dashoffset', String(1 - current));
    faces.forEach((face, i) => {
      const strength = beat ? beat.strength(i) : smooth(t * (count - 1) - i + 1);
      face.setAttribute('opacity', String(.17 + .73 * strength));
      if (beat) emphases[i].setAttribute('opacity', String(strength));
    });
    links.forEach(({ tracer, x, y }, i) => {
      const active = beat?.action === 'trace' && beat.from === i && beat.to === i + 1 && !reduced;
      tracer.setAttribute('opacity', String(active ? Math.sin(Math.PI * beat.travel) : 0));
      if (active) {
        const at = .13 + .74 * beat.travel;
        tracer.setAttribute('transform', 'translate(' + (x + dx * at) + ' ' + (y + dy * at) + ')');
      }
    });
  };
}

function buildContrast(group, scene, compact) {
  const { entries, shots } = scene;
  if (!Array.isArray(entries) || entries.length !== 2 || !entries.every(e =>
    typeof e?.label === 'string' && e.label.trim() && typeof e.example === 'string' && e.example.trim())) return null;
  const width = compact ? 310 : 241;
  const excerpts = entries.map((entry, i) => {
    const x = compact ? 46 : 150 + 278 * i;
    const y = compact ? 134 + 141 * i : 169;
    const row = append(group, 'g', { 'data-excerpt': i });
    const accent = append(row,'path',{d:'M' + x + ' ' + (y - 28) + 'h32',stroke:'#ebcd98','stroke-width':2});
    label(row, entry.label, x, y, width, 18, { anchor:'start',rows:2,weight:500,color:'#d9bd91' });
    label(row, entry.example, x, y + 63, width, compact ? 21 : 23, { anchor:'start',rows:3,weight:500 });
    return {row,accent};
  });
  return (progress, reduced, bodyCue) => {
    const time = clamp(progress) * shots.length;
    const cue = Math.max(0, Math.min(shots.length - 1, Number.isInteger(bodyCue) ? bodyCue : Math.floor(time)));
    const selected = shots[cue]?.index;
    const fraction = reduced ? 1 : smooth((time - cue) / .28);
    excerpts.forEach(({row, accent}, index) => {
      const active = selected === -1 || selected === index;
      row.setAttribute('opacity', active ? 1 : .67);
      accent.setAttribute('opacity', active ? .55 + .45 * fraction : .18);
    });
  };
}

function buildQuantity(group, scene, compact) {
  const { entries, shots, unit } = scene;
  if (typeof unit !== 'string' || !Array.isArray(entries) || entries.length < 2 || entries.length > 4 ||
      !entries.every(item => typeof item?.label === 'string' && item.label.trim() && Number.isFinite(item.value)) ||
      !shots.every(shot => Number.isInteger(shot?.index) && shot.index >= 0 && shot.index < entries.length)) return null;
  const left = compact ? 28 : 158, right = compact ? 372 : 663;
  const step = compact ? 72 : 67;
  const startY = (compact ? 245 : 208) - (entries.length - 1) * step / 2;
  const values = entries.map(item => item.value);
  // Normalize first so even very large measurements share a finite zero baseline.
  const magnitude = Math.max(...values.map(Math.abs)) || 1;
  const ratios = values.map(value => value / magnitude);
  const lo = Math.min(0, ...ratios), hi = Math.max(0, ...ratios);
  const position = ratio => left + (right - left) * (ratio - lo) / (hi - lo || 1);
  const zero = position(0);
  const chart = append(group, 'g', { role: 'img', 'data-quantity': '',
    'aria-label': entries.map(({label, value}) => label + ' ' + value + ' ' + unit).join(', ') });
  const number = new Intl.NumberFormat('ko-KR', { maximumSignificantDigits: 14 });
  const format = value => Math.abs(value) >= 1e12 || (value !== 0 && Math.abs(value) < .0001)
    ? value.toExponential() : number.format(value);
  const center = (left + right) / 2, middle = compact ? 220 : 185;
  const reading = append(group, 'g', { 'data-measurement': 'reading' });
  const scale = append(group, 'g', { 'data-measurement': 'scale' });
  const scaleCaption = append(scale, 'g');
  append(scale, 'line', { x1: left, x2: right, y1: middle, y2: middle, stroke: mid });
  for (const value of new Set([Math.min(0, ...values), 0, Math.max(0, ...values)])) {
    const x = position(value / magnitude);
    append(scale, 'line', { x1: x, x2: x, y1: middle - 6, y2: middle + 7, stroke: mid });
    label(scale, format(value), x, middle + 26, 88, 15, {
      anchor: x === left ? 'start' : x === right ? 'end' : 'middle', rows: 1, color: mid,
    });
  }
  const measureLine = append(scale, 'line', { x1: zero, y1: middle, y2: middle, stroke: '#e7c48e', 'stroke-width': 3 });
  const dot = append(scale, 'circle', { cy: middle, r: 7, fill: '#e7c48e' });
  let lastActive;
  const rows = entries.map(({label: name, value}, index) => {
    const y = startY + index * step;
    const row = append(chart, 'g', { 'data-entry': index });
    const display = format(value);
    label(row, name, left, y - 13, (right - left) * .57, compact ? 17 : 19,
      { anchor: 'start', rows: 2, weight: 500 });
    label(row, [display, unit].filter(Boolean).join(' '), right, y - 13, (right - left) * .40, compact ? 17 : 19,
      { anchor: 'end', rows: 2, weight: 600 });
    append(row, 'line', { x1: left, x2: right, y1: y + 14, y2: y + 14, stroke: '#373c43', 'stroke-width': 1 });
    const bar = append(row, 'rect', { x: zero, y: y + 9, height: 10, width: 0 });
    append(row, 'line', { x1: zero, x2: zero, y1: y + 6, y2: y + 22, stroke: '#e2d9c8', 'stroke-width': 1 });
    return { bar, end: position(ratios[index]) };
  });
  return (progress, reduced, bodyCue) => {
    const time = clamp(progress) * shots.length;
    const cue = Number.isInteger(bodyCue) ? Math.max(0, Math.min(shots.length - 1, bodyCue)) :
      Math.min(shots.length - 1, Math.floor(time));
    const active = shots[cue].index;
    // Introduce the measured value, place it on its scale, then compare all
    // entries at the same baseline. The closing shot also works with one cue.
    const fraction = clamp(time - cue);
    let phase = Math.min(2, cue) + fraction;
    if (shots.length === 1) phase = 3 * fraction;
    if (shots.length === 2) phase = cue === 0 ? 2 * fraction : 2 + fraction;
    const view = phase < 1 ? 'reading' : phase < 2 ? 'scale' : 'comparison';
    reading.setAttribute('display', view === 'reading' ? 'inline' : 'none');
    scale.setAttribute('display', view === 'scale' ? 'inline' : 'none');
    chart.setAttribute('display', view === 'comparison' ? 'inline' : 'none');
    group.dataset.quantityView = view;
    if (active !== lastActive) {
      const item = entries[active];
      const value = [format(item.value), unit].filter(Boolean).join(' ');
      reading.replaceChildren();
      scaleCaption.replaceChildren();
      label(reading, item.label, center, middle - 53, right - left, 22, { rows: 2, color: mid });
      label(reading, value, center, middle + 24, right - left, compact ? 39 : 51, { rows: 2 });
      label(scaleCaption, item.label + '  ' + value, center, middle - 60, right - left, 23, { rows: 2 });
      lastActive = active;
    }
    const within = phase - Math.min(2, Math.floor(phase));
    const reveal = reduced ? 1 : smooth(within / .46);
    reading.setAttribute('opacity', reduced ? 1 : .65 + .35 * reveal);
    const measured = zero + (rows[active].end - zero) * reveal;
    measureLine.setAttribute('x2', measured);
    dot.setAttribute('cx', measured);
    rows.forEach(({bar, end}, i) => {
      const delta = (end - zero) * reveal;
      bar.setAttribute('x', String(zero + Math.min(0, delta)));
      bar.setAttribute('width', String(Math.abs(delta)));
      bar.setAttribute('fill', i === active ? '#e7c48e' : '#92abbd');
    });
    chart.setAttribute('data-active', active);
  };
}


export function mountStage(svg) {
  const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
  svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
  svg.setAttribute('hidden', '');
  let scene, key, group, beats, lastCue, bodyCue, tick = null, position = 0, bodyPosition = 0, compact = false;
  let paintingIllustration = false, plate, materialPosition = 0;
  function needsCompact() {
    const { width, height } = svg.getBoundingClientRect();
    if (scene?.type === 'eclipse' || scene?.type === 'balance') {
      return width > 0 && height > 0 && width / height < 1.05;
    }
    return width > 0 && width < 520;
  }
  function paint() {
    if (!tick) return;
    const reduced = preference.matches;
    if (paintingIllustration) {
      const shots = plate?.scene?.shots || scene.shots;
      const cue = Number.isInteger(bodyCue) ? bodyCue : Math.min(shots.length - 1, Math.floor(bodyPosition * shots.length));
      if (cue !== lastCue) {
        group.setAttribute('data-cue', cue);
        const shot = shots[cue];
        group.setAttribute('data-action', typeof shot === 'string' ? shot : shot?.action || 'highlight');
        lastCue = cue;
      }
      tick(bodyPosition, reduced, cue, materialPosition);
      return;
    }
    const beat = beats ? sampleBeat(beats, bodyPosition, reduced, bodyCue) : null;
    if (beat && lastCue !== beat.cue) {
      for (const field of ['cue', 'action', 'from', 'to']) group.setAttribute('data-' + field, beat[field]);
      lastCue = beat.cue;
    }
    if (scene?.type === 'eclipse' || scene?.type === 'balance') tick(bodyPosition, reduced, bodyCue);
    else tick(beats || scene?.type === 'diagram' ? bodyPosition : position, reduced, beat, materialPosition);
  }
  function build() {
    const type = scene?.type;
    let labels = labelsFor(scene);
    group = document.createElementNS(SVG, 'g');
    group.setAttribute('data-scene', type || 'focus');
    group.setAttribute('stroke-linecap', 'round');
    group.setAttribute('stroke-linejoin', 'round');
    svg.replaceChildren(group);
    compact = needsCompact();
    svg.setAttribute('viewBox', '0 0 720 400');
    beats = usableBeats(scene);
    const illustration = Object.hasOwn(illustratedScenes, type) ? illustratedScenes[type] : null;
    svg.toggleAttribute('data-storyboard', Boolean(beats || illustration));
    lastCue = -1;
    tick = null;
    paintingIllustration = false;
    if (plate) {
      group.setAttribute('data-material-index', plate.index);
      group.setAttribute('data-material-role', plate.role);
      if (plate.url) {
        svg.setAttribute('viewBox', '0 0 ' + plate.width + ' ' + plate.height);
        tick = buildMaterialImage(group, plate, compact);
        paintingIllustration = true;
        return;
      }
      if (['sequence', 'compare', 'diagram'].includes(type) && scene.cueCount < 3) {
        tick = buildNativeEvidence(group, scene, plate, compact);
        if (tick) {
          if (compact) svg.setAttribute('viewBox', '0 0 400 360');
          return;
        }
      }
    }
    if (illustration && Array.isArray(scene.shots) && scene.shots.length) {
      if (compact) svg.setAttribute('viewBox', '0 0 400 ' + illustration.height);
      tick = type === 'illustration' && plate ? buildDrawnMaterial(group, plate, compact) : illustration.build(group, scene, compact);
      if (typeof tick === 'function') {
        paintingIllustration = true;
        return;
      }
      group.replaceChildren();
    }
    if (illustration && !labels.length) {
      const terms = scene.objects || scene.subjects || scene.entries;
      if (Array.isArray(terms)) labels = labelsFor({ labels: terms.map(term => term?.name || term?.label) });
    }
    if (type === 'diagram') {
      if (compact) svg.setAttribute('viewBox', '0 0 400 544');
      try { tick = buildDiagram(group, scene, compact); }
      catch { /* Malformed scene data falls back to a single concept. */ }
      if (typeof tick === 'function') return;
      group.replaceChildren();
      if (Array.isArray(scene.nodes) && !labels.length) labels = labelsFor({ labels: scene.nodes.map(node => node?.label) });
    }
    if (type === 'eclipse') {
      svg.setAttribute('viewBox', compact ? '0 0 400 630' : '8 18 704 340');
      tick = buildEclipse(group, compact);
    } else if (type === 'balance') {
      svg.setAttribute('viewBox', compact ? '0 0 400 400' : '10 20 700 348');
      tick = buildBalance(group, labels, compact);
    } else {
      if (compact) svg.setAttribute('viewBox', '0 0 400 360');
      if (type === 'compare' && labels.length > 1) tick = buildCompare(group, labels, compact);
      else if (type === 'sequence' && labels.length > 1) tick = buildSequence(group, labels, compact);
      else tick = buildFocus(group, labels, compact);
    }
  }
  const observer = new ResizeObserver(() => {
    if (tick && needsCompact() !== compact) {
      build();
      paint();
    }
  });
  observer.observe(svg);
  preference.addEventListener('change', paint);
  function idle() {
    svg.setAttribute('hidden', '');
    svg.replaceChildren();
    scene = undefined;
    plate = undefined;
    key = undefined;
    beats = null;
    svg.removeAttribute('data-storyboard');
    tick = null;
  }
  return {
    show(next, nextPosition = 0, nextBodyPosition = nextPosition, nextBodyCue, nextPlate, withinMaterial = 0) {
      position = clamp(nextPosition);
      bodyPosition = clamp(nextBodyPosition);
      bodyCue = nextBodyCue;
      materialPosition = clamp(withinMaterial);
      svg.removeAttribute('hidden');
      if (!tick || scene !== next || plate !== nextPlate) {
        const nextKey = sceneKey(next);
        const imageChanged = plate !== nextPlate;
        scene = next;
        plate = nextPlate;
        if (imageChanged || !tick || nextKey === null || nextKey !== key) build();
        key = nextKey;
      }
      paint();
    },
    idle,
    destroy() {
      observer.disconnect();
      preference.removeEventListener('change', paint);
      idle();
    },
  };
}
