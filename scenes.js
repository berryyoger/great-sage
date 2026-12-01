import { makeCelestialPlate } from './celestial.js';

const SVG = 'http://www.w3.org/2000/svg';
const silver = '#cecece';
let instance = 0;

function element(parent, name, attrs = {}) {
  const node = parent.ownerDocument.createElementNS(SVG, name);
  set(node, attrs);
  parent.append(node);
  return node;
}

function set(node, attrs) {
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
}

function path(parent, d, attrs = {}) {
  return element(parent, 'path', { d, fill: 'none', ...attrs });
}

function gradient(parent, tag, id, attrs, stops) {
  const g = element(parent, tag, { id, ...attrs });
  for (const [offset, color, opacity = 1] of stops) {
    element(g, 'stop', { offset, 'stop-color': color, 'stop-opacity': opacity });
  }
  return 'url(#' + id + ')';
}

function label(parent, x, y, value, size = 22, family = 'system-ui, sans-serif') {
  const text = element(parent, 'text', { x, y, 'text-anchor': 'middle', 'font-family': family,
    'font-size': size, 'font-weight': 500, fill: '#eee' });
  text.textContent = value;
  return text;
}

function progress(position) {
  return Number.isFinite(position) ? Math.min(1, Math.max(0, position)) : 0;
}

function ease(start, end, position) {
  const t = progress((position - start) / (end - start));
  return t * t * (3 - 2 * t);
}

function prism(parent, definitions, id, x, y, radius) {
  const glow = gradient(definitions, 'linearGradient', id,
    { x1: '0%', y1: '0%', x2: '100%', y2: '100%' },
    [[0, '#9bdfff', 0], [0.32, '#9bdfff', 0.85], [0.69, '#c0acff', 0.9], [1, '#c0acff', 0]]);
  const start = -1.15, end = -0.35;
  const d = 'M ' + (x + radius * Math.cos(start)) + ' ' + (y + radius * Math.sin(start))
    + ' A ' + radius + ' ' + radius + ' 0 0 1 ' + (x + radius * Math.cos(end)) + ' ' + (y + radius * Math.sin(end));
  path(parent, d, { stroke: glow, 'stroke-width': 1.9, 'stroke-linecap': 'round' });
}

function useBody(parent, id, x, y, radius) {
  return element(parent, 'use', { href: '#' + id, transform: 'translate(' + x + ' ' + y + ') scale(' + radius / 100 + ')' });
}

export function buildEclipse(root) {
  const id = 'solar-' + ++instance;
  const defs = element(root, 'defs');
  for (const kind of ['sun', 'moon', 'earth']) makeCelestialPlate(defs, kind, id + '-' + kind);
  const halo = gradient(defs, 'radialGradient', id + '-halo', {},
    [[0, '#fff', 0.40], [.45, '#fff', 0.22], [.70, '#d9d9d9', .09], [1, '#fff', 0]]);
  const earthClip = element(defs, 'clipPath', { id: id + '-surface' });
  const sunX = 113, moonX = 390, earthX = 609, y = 179;
  const sunR = 65, moonR = 28, earthR = 46;
  element(earthClip, 'circle', { cx: earthX, cy: y, r: earthR });

  const side = element(root, 'g', { 'data-plate': 'orbital-alignment' });
  path(side, 'M 26 179 H 695', { stroke: '#555', 'stroke-width': .8, 'stroke-dasharray': '2 8' });
  element(side, 'circle', { cx: sunX, cy: y, r: 113, fill: halo });
  const partialShade = gradient(defs, 'linearGradient', id + '-partial-shadow',
    { gradientUnits: 'userSpaceOnUse', x1: moonX, x2: earthX + earthR, y1: 0, y2: 0 },
    [[0, '#d8d8d8', .15], [.48, '#d8d8d8', .12], [1, '#d8d8d8', 0]]);
  const penumbra = path(side, '', { fill: partialShade });
  const umbra = path(side, '', { fill: '#050505', 'fill-opacity': .97 });
  const rayEdges = path(side, '', { stroke: '#dbdbdb', 'stroke-width': 1.1, 'stroke-opacity': .62 });
  useBody(side, id + '-sun', sunX, y, sunR);
  prism(side, defs, id + '-sun-edge', sunX, y, sunR + .6);
  useBody(side, id + '-earth', earthX, y, earthR);
  const surface = element(side, 'g', { 'clip-path': 'url(#' + id + '-surface)' });
  const surfacePenumbra = path(surface, '', { fill: '#000', 'fill-opacity': .20 });
  const surfaceUmbra = path(surface, '', { fill: '#000', 'fill-opacity': .66 });
  const moon = element(side, 'g');
  useBody(moon, id + '-moon', 0, 0, moonR);
  for (const [parent, x, yy, r, text] of [[side, sunX, y, sunR, '태양'],
    [moon, 0, 0, moonR, '달'], [side, earthX, y, earthR, '지구']]) {
    path(parent, 'M ' + x + ' ' + (yy + r + 5) + ' v 8', { stroke: '#6d6d6d' });
    label(parent, x, yy + r + 38, text, 23);
  }

  const view = element(root, 'g', { 'data-plate': 'observed-eclipse' });
  const maskId = id + '-occultation';
  const mask = element(defs, 'mask', { id: maskId, maskUnits: 'userSpaceOnUse', maskContentUnits: 'userSpaceOnUse',
    x: 0, y: 0, width: 720, height: 400, 'mask-type': 'luminance' });
  element(mask, 'rect', { width: 720, height: 400, fill: 'white' });
  const silhouette = element(mask, 'circle', { cx: 355, cy: 182, r: 83, fill: '#000' });
  const sunlight = element(view, 'g', { mask: 'url(#' + maskId + ')' });
  element(sunlight, 'circle', { cx: 360, cy: 182, r: 152, fill: halo });
  let rays = '';
  for (let i = 0; i < 108; i++) {
    const angle = i * Math.PI / 54;
    const outer = 88 + 12 * Math.pow(0.5 + 0.5 * Math.sin(i * 9.47), 2) + 5 * Math.cos(angle * 3);
    const dx = Math.cos(angle), dy = Math.sin(angle);
    rays += 'M' + (360 + 81 * dx).toFixed(2) + ' ' + (182 + 81 * dy).toFixed(2)
      + 'L' + (360 + outer * dx).toFixed(2) + ' ' + (182 + outer * dy).toFixed(2);
  }
  path(sunlight, rays, { stroke: '#e1e1e1', 'stroke-opacity': .34, 'stroke-width': .9 });
  useBody(sunlight, id + '-sun', 360, 182, 81);
  element(sunlight, 'circle', { cx: 360, cy: 182, r: 81.8, fill: 'none', stroke: '#fff', 'stroke-width': 1.45 });
  prism(sunlight, defs, id + '-corona-edge', 360, 182, 82.7);

  // The ray positions are projected from the two rims of the finite Sun.
  // The umbra narrows to a point beyond the near side of the Earth.
  const hit = earthX - earthR + .5;
  const finalX = earthX + earthR;
  function shadowShape(my, xEnd, farRim) {
    const ratio = (xEnd - moonX) / (moonX - sunX);
    const centre = my + (my - y) * ratio;
    const half = moonR + (moonR + (farRim ? sunR : -sunR)) * ratio;
    let x = xEnd, top = centre - half, bottom = centre + half;
    if (half < 0) {
      const focalRatio = moonR / (sunR - moonR);
      x = moonX + focalRatio * (moonX - sunX);
      top = bottom = my + focalRatio * (my - y);
    }
    return 'M' + moonX + ' ' + (my - moonR) + 'L' + x + ' ' + top + 'V' + bottom
      + 'L' + moonX + ' ' + (my + moonR) + 'Z';
  }

  function draw(position, reducedMotion) {
    const t = reducedMotion ? 3.22 : progress(position) * 5.933;
    const my = y - (1 - ease(.97, 3.09, t)) * 81;
    const ratio = (hit - moonX) / (moonX - sunX);
    const center = my + (my - y) * ratio;
    const half = moonR + (moonR - sunR) * ratio;
    moon.setAttribute('transform', 'translate(' + moonX + ' ' + my + ')');
    penumbra.setAttribute('d', shadowShape(my, finalX, true));
    umbra.setAttribute('d', shadowShape(my, hit, false));
    surfacePenumbra.setAttribute('d', shadowShape(my, finalX, true));
    surfaceUmbra.setAttribute('d', shadowShape(my, finalX, false));
    rayEdges.setAttribute('d', 'M' + sunX + ' ' + (y - sunR) + 'L' + moonX + ' ' + (my - moonR)
      + 'L' + hit + ' ' + (center - half) + 'M' + sunX + ' ' + (y + sunR) + 'L' + moonX + ' ' + (my + moonR)
      + 'L' + hit + ' ' + (center + half));
    const camera = ease(3.37, 3.82, t);
    side.setAttribute('opacity', 1 - camera);
    view.setAttribute('opacity', camera);
    const contact = ease(3.42, 5.10, t);
    set(silhouette, { cx: 360 - (1 - contact) * 131, cy: 182 - (1 - contact) * 16 });
  }
  draw(0, false);
  return draw;
}

function fitMassLabel(parent, x, value) {
  const chars = Array.from(value);
  const text = label(parent, x, 94, chars.length > 16 ? chars.slice(0, 15).join('') + '…' : value,
    chars.length <= 8 ? 49 : Math.max(23, 230 / chars.length), 'Georgia,"Noto Serif CJK KR",serif');
  if (chars.length > 9) { text.setAttribute('textLength', '180'); text.setAttribute('lengthAdjust', 'spacingAndGlyphs'); }
}

export function buildBalance(root, labels = []) {
  const id = 'balance-' + ++instance;
  const defs = element(root, 'defs');
  const steel = gradient(defs, 'linearGradient', id + '-weight',
    { x1: '0%', y1: '0%', x2: '100%', y2: '85%' },
    [[0, '#f2f2f2'], [.32, '#cacaca'], [.71, '#888'], [1, '#aaa']]);
  const panSteel = gradient(defs, 'linearGradient', id + '-pan',
    { x1: '0%', y1: '0%', x2: '0%', y2: '100%' },
    [[0, '#ddd'], [.32, '#aaa'], [1, '#646464']]);
  const cx = 360, cy = 165, arm = 195;
  const values = ['1 kg', '1,000 g'].map((fallback, i) => {
    const value = Array.isArray(labels) && typeof labels[i] === 'string' && labels[i].trim();
    return value || fallback;
  });
  const captions = element(root, 'g');
  values.forEach((value, i) => fitMassLabel(captions, cx + (i ? arm : -arm), value));
  const equals = path(captions, 'M344 73h32 M344 84h32', { stroke: '#f1f1f1',
    'stroke-width': 2.7, 'stroke-linecap': 'round' });
  const activeLines = [-1, 1].map(sign => path(captions, 'M' + (cx + sign * arm - 18) + ' 109h36',
    { stroke: '#bcbcbc', 'stroke-width': 1.2 }));

  path(root, 'M357 165H363L366 312H354Z', { fill: '#777' });
  path(root, 'M358 181V309', { stroke: silver, 'stroke-width': .9 });
  path(root, 'M337 311H383L404 319H316Z', { fill: panSteel, stroke: '#aaa', 'stroke-width': .7 });
  const beam = path(root, 'M165 164L332 161L353 157L360 154L367 157L388 161L555 164V167'
    + 'L388 170L360 174L332 170L165 167Z', { fill: steel, 'data-part': 'beam' });
  const pans = [-1, 1].map(sign => {
    const pan = element(root, 'g', { 'data-part': 'pan' });
    path(pan, 'M-45 85L0 1L45 85', { stroke: '#b3b3b3', 'stroke-width': 1.05 });
    path(pan, 'M-46 85H46Q30 98 0 98Q-30 98-46 85Z', { fill: panSteel });
    path(pan, 'M-45 85H45', { stroke: '#e8e8e8', 'stroke-width': 1.05 });
    element(pan, 'circle', { r: 2, fill: silver });
    const weight = element(pan, 'g', { 'data-part': 'weight' });
    element(weight, 'ellipse', { cx: 0, cy: 0, rx: 5.5, ry: 6.5, fill: 'none', stroke: '#c3c3c3', 'stroke-width': 2.1 });
    path(weight, 'M-9 5H9L18 35H-18Z', { fill: steel, stroke: '#d7d7d7', 'stroke-width': .7 });
    path(weight, 'M-15 32L-8 8', { stroke: '#fff', 'stroke-opacity': .42 });
    return { sign, pan, weight };
  });
  element(root, 'circle', { cx, cy, r: 5.6, fill: '#161616', stroke: silver, 'stroke-width': 1.2 });
  element(root, 'circle', { cx, cy, r: 1.7, fill: '#eee' });
  prism(root, defs, id + '-glint', cx, cy, 5.9);

  function draw(position, reducedMotion) {
    const t = progress(position) * 6.117;
    // A small transient as each weight lands, then the same angle on both pans.
    const swing = t - .97;
    const angle = reducedMotion || swing < 0 || swing >= 1.63 ? 0
      : -5.8 * Math.sin(swing * 7.1) * Math.exp(-swing * 2.5) * (1 - ease(1.12, 1.63, swing));
    beam.setAttribute('transform', 'rotate(' + angle + ' ' + cx + ' ' + cy + ')');
    const radians = angle * Math.PI / 180;
    for (const { sign, pan, weight } of pans) {
      const x = cx + sign * arm * Math.cos(radians);
      const y = cy + sign * arm * Math.sin(radians);
      pan.setAttribute('transform', 'translate(' + x + ' ' + y + ')');
      const landing = reducedMotion ? 1 : ease(.78 + (sign > 0 ? .09 : 0), 1.33 + (sign > 0 ? .09 : 0), t);
      weight.setAttribute('transform', 'translate(0 ' + (49 - (1 - landing) * 22) + ')');
    }
    equals.setAttribute('opacity', reducedMotion ? 1 : ease(1.63, 2.15, t));
    // 千グラムは … 一キログラムに … points at the first and second units in speech order.
    for (const [i, start, end] of [[1, 2.757, 3.648], [0, 3.648, 4.638]]) {
      const alpha = reducedMotion ? 0 : ease(start, start + .13, t) * (1 - ease(end - .04, end + .11, t));
      activeLines[i].setAttribute('opacity', alpha);
    }
  }
  draw(0, false);
  return draw;
}
