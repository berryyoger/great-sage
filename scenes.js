import { coronaTexture, makeCelestialPlate } from './celestial.js';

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

function addBloom(defs, id, extent) {
  // Blur only the emissive plate. Preserve the silhouette and type at full
  // resolution; the narrow diffusion and the wide halo have different radii.
  const filter = element(defs, 'filter', {
    id, filterUnits: 'userSpaceOnUse', ...extent, 'color-interpolation-filters': 'sRGB',
  });
  element(filter, 'feGaussianBlur', { in: 'SourceGraphic', stdDeviation: 2.1, result: 'near' });
  element(filter, 'feGaussianBlur', { in: 'SourceGraphic', stdDeviation: 8, result: 'far' });
  const merge = element(filter, 'feMerge');
  for (const source of ['far', 'near', 'SourceGraphic']) element(merge, 'feMergeNode', { in: source });
  return 'url(#' + id + ')';
}

function lunarLimb(angle) {
  return 83 + .17 * Math.sin(43 * angle + .3) + .22 * Math.sin(69 * angle) + .13 * Math.cos(113 * angle);
}

export function buildEclipse(root, compact = false) {
  const id = 'solar-' + ++instance;
  const defs = element(root, 'defs');
  for (const kind of ['sun', 'moon', 'earth']) makeCelestialPlate(defs, kind, id + '-' + kind);
  const halo = gradient(defs, 'radialGradient', id + '-halo', {},
    [[0, '#fff', 0.40], [.45, '#fff', 0.22], [.70, '#d9d9d9', .09], [1, '#fff', 0]]);
  const earthClip = element(defs, 'clipPath', { id: id + '-surface' });
  const sunX = 113, moonX = 390, earthX = 609, y = 179;
  const sunR = 65, moonR = 28, earthR = 46;
  element(earthClip, 'circle', { cx: earthX, cy: y, r: earthR });

  const sideCamera = element(root, 'g');
  const side = element(sideCamera, 'g', { 'data-plate': 'orbital-alignment' });
  // Use the long axis of a phone for the light path. The ray construction and
  // lunar motion share this transform; the labels are kept upright below.
  if (compact) side.setAttribute('transform', 'matrix(0 .91 -.91 0 318 -18)');
  path(side, 'M 24 179 H 698', { stroke: '#839294', 'stroke-width': .75, 'stroke-dasharray': '2 7' });
  let divisions = '';
  for (let x = 33; x < 700; x += 20) {
    const length = (x - 33) % 100 === 0 ? 3.2 : 1.5;
    divisions += 'M' + x + ' ' + (y - length) + 'v' + (2 * length);
  }
  path(side, divisions, { stroke: '#9eafb0', 'stroke-width': .65, opacity: .55 });
  element(side, 'circle', { cx: sunX, cy: y, r: 113, fill: halo });
  const partialShade = gradient(defs, 'linearGradient', id + '-partial-shadow',
    { gradientUnits: 'userSpaceOnUse', x1: moonX, x2: earthX + earthR, y1: 0, y2: 0 },
    [[0, '#d8d8d8', .15], [.48, '#d8d8d8', .12], [1, '#d8d8d8', 0]]);
  const penumbra = path(side, '', { fill: partialShade });
  const umbra = path(side, '', { fill: '#050505', 'fill-opacity': .97 });
  const rayEdges = path(side, '', { stroke: '#ede0c6', 'stroke-width': 1.1, 'stroke-opacity': .72 });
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
    const leader = element(parent, 'g', { transform: 'translate(' + x + ' ' + yy + ')' + (compact ? ' rotate(-90)' : '') });
    if (compact) {
      path(leader, 'M' + (r + 4) + ' 0h10', { stroke: '#93a3a7' });
      const name = label(leader, r + 20, 6, text, 23);
      name.setAttribute('text-anchor', 'start');
    } else {
      path(leader, 'M0 ' + (r + 5) + 'v10', { stroke: '#93a3a7' });
      label(leader, 0, r + 39, text, 22);
    }
  }

  const view = element(root, 'g', { 'data-plate': 'observed-eclipse' });
  const optics = element(view, 'g');
  const exposure = gradient(defs, 'radialGradient', id + '-sky', {},
    [[0, '#11151c', 1], [.48, '#090c11', .98], [.76, '#070a10', .7], [1, '#070a10', 0]]);
  element(optics, 'ellipse', { cx: 360, cy: 182, rx: 320, ry: 176, fill: exposure });
  const maskId = id + '-occultation';
  const mask = element(defs, 'mask', { id: maskId, maskUnits: 'userSpaceOnUse', maskContentUnits: 'userSpaceOnUse',
    x: 0, y: -48, width: 720, height: 460, 'mask-type': 'luminance' });
  element(mask, 'rect', { y: -48, width: 720, height: 460, fill: 'white' });
  let rim = '';
  for (let i = 0; i < 720; i++) {
    const angle = i * Math.PI / 360, r = lunarLimb(angle);
    rim += (i ? 'L' : 'M') + (r * Math.cos(angle)).toFixed(2) + ' ' + (r * Math.sin(angle)).toFixed(2);
  }
  const limb = path(defs, rim + 'Z', { id: id + '-limb' });
  limb.removeAttribute('fill');
  const silhouette = element(mask, 'use', { href: '#' + id + '-limb', fill: '#000' });
  const moonFace = element(optics, 'use', { href: '#' + id + '-limb', fill: '#06070a' });
  const sunlight = element(optics, 'g', { mask: 'url(#' + maskId + ')' });
  const coronalLight = element(sunlight, 'g', { 'data-part': 'corona' });
  element(coronalLight, 'circle', { cx: 360, cy: 182, r: 146, fill: halo });
  const coronaImage = element(coronalLight, 'image', { x: 149.4, y: -28.6, width: 421.2, height: 421.2 });
  coronaTexture(root.ownerDocument).then(url => {
    if (url) coronaImage.setAttribute('href', url);
  });
  const prominence = element(coronalLight, 'g', { transform: 'translate(360 182)',
    stroke: '#e18c93', 'stroke-width': .62 });
  for (const [angle, height, width] of [[-74, 4.8, 1], [33, 1.6, .8], [104, 3.9, 1.5]]) {
    path(prominence, 'M80 -3.4Q' + (84 + height) + ' -8 85 -1Q83 2 80 5',
      { transform: 'rotate(' + angle + ') scale(1 ' + width + ')' });
  }
  useBody(sunlight, id + '-sun', 360, 182, 81);
  element(sunlight, 'circle', { cx: 360, cy: 182, r: 81.8, fill: 'none', stroke: '#fff', 'stroke-width': 1.45 });
  const scattered = element(optics, 'g', { filter: addBloom(defs, id + '-crescent', { x: 263, y: 87, width: 194, height: 190 }) });
  const brightDisc = element(scattered, 'g', { mask: 'url(#' + maskId + ')' });
  element(brightDisc, 'circle', { cx: 360, cy: 182, r: 81, fill: '#fff8e8' });
  const beadLight = gradient(defs, 'radialGradient', id + '-last-light', {},
    [[0, '#ffffed'], [.08, '#ffe8af', .95], [.28, '#f8d39e', .27], [1, '#f9ce9c', 0]]);
  const bloom = addBloom(defs, id + '-glass', { x: 389, y: 98, width: 126, height: 156 });
  const contacts = element(optics, 'g', { filter: bloom, 'data-part': 'contact-lights' });
  const beads = [-.45, -.24, -.06, .13, .33, .49].map((angle, i) => {
    const x = 360 + 81 * Math.cos(angle), y = 182 + 81 * Math.sin(angle);
    const light = element(contacts, 'g', { transform: 'translate(' + x + ' ' + y + ')' });
    const last = i === 3;
    element(light, 'circle', { r: last ? 33 : 7, fill: beadLight });
    element(light, 'circle', { r: last ? 2.1 : 1.1, fill: '#fffbed' });
    if (last) element(light, 'ellipse', { rx: 43, ry: 1.3, fill: beadLight, transform: 'rotate(-7)' });
    return { x, y, light };
  });
  const perspective = label(view, compact ? 200 : 360, compact ? 521 : 350, '지구에서 본 모습', compact ? 18 : 14);
  perspective.setAttribute('fill', '#bac6c9');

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

  function draw(position, reducedMotion, cue) {
    // Each half follows one spoken clause, including the shorter backup recording.
    const p = progress(position);
    const observing = Number.isInteger(cue) ? cue >= 1 : p >= .5;
    const shot = observing ? 'observation' : (reducedMotion || p < .30) ? 'alignment' : 'shadow';
    if (root.dataset.eclipseShot !== shot) {
      root.dataset.eclipseShot = shot;
      sideCamera.setAttribute('display', observing ? 'none' : 'inline');
      view.setAttribute('display', observing ? 'inline' : 'none');
      if (shot === 'shadow') {
        // Keep the Moon, shadow cone and near side of Earth in the same frame.
        sideCamera.setAttribute('transform', compact
          ? 'translate(200 310) scale(1.34) translate(-158 -430)'
          : 'translate(360 180) scale(1.42) translate(-503 -188)');
      } else sideCamera.removeAttribute('transform');
    }
    if (!observing) {
      const my = reducedMotion ? y : y - (1 - ease(.01, .43, p)) * 81;
      drawAlignment(my);
      return;
    }
    drawObservation(reducedMotion ? .60 : (p - .5) * 2);
  }

  function drawAlignment(my) {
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
  }

  function drawObservation(within) {
    const zoom = (compact ? 1.26 : 1.13) + .11 * ease(0, .86, within);
    optics.setAttribute('transform', 'translate(' + (compact ? '200 313' : '360 178') +
      ') scale(' + zoom + ') translate(-360 -182)');
    // Slow the final few arc units so the disintegration of the thin crescent
    // is readable at the short duration of the narrated example.
    const separation = 125 * (1 - ease(0, .60, within)) + 6 * (1 - ease(.5, .88, within));
    const mx = 360 - separation, mySky = 182 - separation * 16 / 131;
    const placement = 'translate(' + mx + ' ' + mySky + ')';
    silhouette.setAttribute('transform', placement);
    moonFace.setAttribute('transform', placement);
    coronalLight.setAttribute('opacity', .18 + .82 * ease(.48, .88, within));
    scattered.setAttribute('opacity', .60 * ease(0, .35, within) * (1 - ease(.72, .86, within)));
    for (const { x, y, light } of beads) {
      const dx = x - mx, dy = y - mySky;
      const clearance = Math.hypot(dx, dy) - lunarLimb(Math.atan2(dy, dx));
      // Only the uncovered sliver emits light. Lens bloom may spill over the
      // black disk, then disappears as the last valley passes the photosphere.
      light.setAttribute('opacity', (1 - ease(1.5, 6.9, clearance)) * ease(-.35, .55, clearance));
    }
  }
  draw(0, false);
  return draw;
}

function fitMassLabel(parent, x, value, compact) {
  const chars = Array.from(value);
  const shown = chars.length > 16 ? chars.slice(0, 15).join('') + '…' : value;
  const width = compact ? 143 : 205;
  const units = Array.from(shown).reduce((sum, c) => sum + (c.codePointAt(0) < 128 ? .57 : 1), 0);
  const size = Math.min(compact ? 38 : 47, width / Math.max(1, units));
  label(parent, x, compact ? 91 : 76, shown, size, 'Georgia,"Noto Serif CJK KR",serif');
}

export function buildBalance(root, labels = [], compact = false) {
  const id = 'balance-' + ++instance;
  const defs = element(root, 'defs');
  const steel = gradient(defs, 'linearGradient', id + '-weight',
    { x1: '0%', y1: '0%', x2: '99%', y2: '19%' },
    [[0, '#353d47'], [.16, '#7a858a'], [.29, '#ddd7c8'], [.36, '#aca58f'],
      [.46, '#515963'], [.62, '#343b45'], [.83, '#879499'], [.94, '#c2c9c6'], [1, '#687277']]);
  const panSteel = gradient(defs, 'linearGradient', id + '-pan',
    { x1: '0%', y1: '0%', x2: '0%', y2: '100%' },
    [[0, '#edf0ea'], [.17, '#a6b0ae'], [.36, '#39444d'], [.57, '#65727a'], [.85, '#c0b39b'], [1, '#323c44']]);
  const reflection = gradient(defs, 'linearGradient', id + '-reflection', {},
    [[0, '#fff4d4', 0], [.38, '#fff4d4', .12], [.53, '#fffcf1', .72], [.7, '#dae7ed', .27], [1, '#dee1e1', 0]]);
  const weightProfile = 'M-11 5H11L21 35Q0 39 -21 35Z';
  const weightClip = element(defs, 'clipPath', { id: id + '-mass-outline' });
  path(weightClip, weightProfile, { fill: '#fff' });
  const cx = compact ? 200 : 360, cy = compact ? 198 : 163, arm = compact ? 116 : 232;
  const values = ['1 kg', '1,000 g'].map((fallback, i) => {
    const value = Array.isArray(labels) && typeof labels[i] === 'string' && labels[i].trim();
    return value || fallback;
  });
  const captions = element(root, 'g');
  values.forEach((value, i) => fitMassLabel(captions, cx + (i ? arm : -arm), value, compact));
  const equals = path(captions, 'M-12 -4h24 M-12 4h24', { stroke: '#ebdcc0',
    transform: 'translate(' + cx + ' ' + (compact ? 80 : 62) + ')', 'stroke-width': 2.1 });
  const activeLines = [-1, 1].map(sign => path(captions, 'M' + (cx + sign * arm - 24) + ' ' + (compact ? 106 : 90) + 'h48',
    { stroke: '#dcc59d', 'stroke-width': 1.4 }));

  const frame = element(root, 'g', { transform: 'translate(' + cx + ' ' + cy + ')' });
  // A fixed zero mark and moving index make balance legible even before
  // the equality sign appears. Only the beam and index rotate together.
  const dial = element(frame, 'g', { fill: 'none', stroke: '#a5b5b8' });
  path(dial, 'M-34 -57A66 66 0 0 1 34 -57', { 'stroke-width': .85 });
  for (let i = -5; i <= 5; i++) {
    const length = i === 0 ? 11 : i % 2 ? 4 : 7;
    path(dial, 'M0 -66v' + length, { transform: 'rotate(' + i * 6 + ')',
      stroke: i === 0 ? '#e7c895' : '#a5b5b8', 'stroke-width': i === 0 ? 1.6 : .8 });
  }
  path(frame, 'M-4 0H4L7 140H-7Z', { fill: steel });
  path(frame, 'M-2 13V139 M3 14V139', { stroke: '#313537', 'stroke-width': .8 });
  path(frame, 'M-8 133H8L12 143H-12Z M-25 143H25L48 153H-48Z',
    { fill: panSteel, stroke: '#b9b4a9', 'stroke-width': .8 });
  path(frame, 'M-56 156H56 M-31 148H31', { stroke: '#879699', 'stroke-width': .8 });
  path(frame, 'M' + (-arm - 42) + ' 94h' + (arm * 2 + 84), { stroke: '#91a1a6',
    'stroke-width': .7, 'stroke-dasharray': '2 7', opacity: .56 });
  const beam = element(frame, 'g', { 'data-part': 'beam' });
  path(beam, 'M-2 0 0 -57 2 0Z', { fill: '#d8c09a' });
  path(beam, 'M' + -arm + ' -2L-33 -5 -12 -9 0 -12 12 -9 33 -5 ' + arm + ' -2V3L33 7 0 11 -33 7 ' + -arm + ' 3Z', { fill: steel });
  path(beam, 'M' + (-arm + 10) + ' 0L-31 -2 M31 -2L' + (arm - 10) + ' 0', { stroke: '#61686b', 'stroke-width': 1.25 });
  for (const sign of [-1, 1]) {
    for (const fraction of [.18, .36, .54, .72, .9]) {
      element(beam, 'circle', { cx: sign * arm * fraction, cy: 0, r: 1.5, fill: '#363d40', stroke: '#c3beb4', 'stroke-width': .55 });
    }
  }
  const pans = [-1, 1].map(sign => {
    const pan = element(root, 'g', { 'data-part': 'pan' });
    const radius = compact ? 43 : 56;
    path(pan, 'M' + -radius + ' 85L0 1 ' + radius + ' 85', { stroke: '#b8babc', 'stroke-width': 1.15 });
    path(pan, 'M0 5 4 82', { stroke: '#8e9899', 'stroke-width': .7, opacity: .64 });
    path(pan, 'M' + -radius + ' 85H' + radius + 'Q30 99 0 99Q-30 99 ' + -radius + ' 85Z', { fill: panSteel });
    element(pan, 'ellipse', { cy: 85, rx: radius, ry: 3.2, fill: '#6e7779', stroke: '#d7d9d6', 'stroke-width': .95 });
    element(pan, 'circle', { r: 3.4, fill: '#303437', stroke: '#d9ccb6', 'stroke-width': 1.3 });
    const weight = element(pan, 'g', { 'data-part': 'weight' });
    element(weight, 'ellipse', { cx: 0, cy: 0, rx: 5.5, ry: 6.5, fill: 'none', stroke: '#c3c3c3', 'stroke-width': 2.1 });
    path(weight, weightProfile, { fill: steel, stroke: '#d7d7d7', 'stroke-width': .7 });
    const clipped = element(weight, 'g', { 'clip-path': 'url(#' + id + '-mass-outline)' });
    const highlight = element(clipped, 'rect', { x: -6.5, y: -3, width: 13, height: 46, fill: reflection });
    path(weight, 'M-17 31L-10 8 M-18 32Q0 35 18 32', { stroke: '#fff', 'stroke-opacity': .67, 'stroke-width': .9 });
    path(weight, 'M0 12l5 7-5 7-5-7Z', { stroke: '#617074', 'stroke-width': .95 });
    return { sign, pan, weight, highlight };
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
    beam.setAttribute('transform', 'rotate(' + angle + ')');
    const radians = angle * Math.PI / 180;
    for (const { sign, pan, weight, highlight } of pans) {
      const x = cx + sign * arm * Math.cos(radians);
      const y = cy + sign * arm * Math.sin(radians);
      const landing = reducedMotion ? 1 : ease(.78 + (sign > 0 ? .09 : 0), 1.33 + (sign > 0 ? .09 : 0), t);
      const afterImpact = Math.max(0, t - 1.29 - (sign > 0 ? .09 : 0));
      const pendulum = reducedMotion ? 0 : sign * 3.8 * Math.sin(11.3 * afterImpact) * Math.exp(-2.9 * afterImpact);
      pan.setAttribute('transform', 'translate(' + x + ' ' + y + ') rotate(' + pendulum + ')');
      weight.setAttribute('transform', 'translate(0 ' + (49 - (1 - landing) * 22) + ')');
      const lightX = -5 + 1.9 * angle + 1.25 * pendulum + 12 * (1 - landing);
      highlight.setAttribute('transform', 'translate(' + lightX + ' 0) skewX(-12)');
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
