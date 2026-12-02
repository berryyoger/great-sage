const svgNamespace = 'http://www.w3.org/2000/svg';
let nextDiagramId = 0;
const artwork = {
  circle: { tag: 'circle', attrs: { r: 56 } },
  rect: { tag: 'rect', attrs: { x: -78, y: -39, width: 156, height: 78, rx: 6 } },
  diamond: { tag: 'path', attrs: { d: 'M 0 -59 L 88 0 L 0 59 L -88 0 Z' } },
};

function svg(parent, tag, attributes = {}) {
  const element = parent.ownerDocument.createElementNS(svgNamespace, tag);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, String(value));
  parent.appendChild(element);
  return element;
}

function opticalMaterials(layer) {
  const prefix = 'diagram-' + ++nextDiagramId + '-';
  const defs = svg(layer, 'defs');
  function gradient(name, type, attributes, stops) {
    const id = prefix + name;
    const node = svg(defs, type, { id, ...attributes });
    for (const [offset, color, opacity] of stops) {
      svg(node, 'stop', { offset, 'stop-color': color, 'stop-opacity': opacity });
    }
    return 'url(#' + id + ')';
  }
  return {
    glass: gradient('glass', 'radialGradient', { cx: '.34', cy: '.12', r: '.99' },
      [[0, '#525760', 1], [.26, '#292d34', 1], [.74, '#101218', 1], [1, '#263039', 1]]),
    rim: gradient('rim', 'linearGradient', { x1: '.12', y1: '0', x2: '.91', y2: '1' },
      [[0, '#fff3d7', 1], [.25, '#b6b2a9', 1], [.60, '#535e68', 1], [1, '#bab8b0', 1]]),
    light: gradient('light', 'radialGradient', {}, [[0, '#fff8da', .85], [.2, '#ddc6a3', .52], [1, '#c8ad8a', 0]]),
  };
}

function validScene(scene) {
  if (scene?.type !== 'diagram' || !Array.isArray(scene.nodes) || !Array.isArray(scene.edges)) return false;
  const { nodes, edges, cueCount } = scene;
  if (nodes.length < 2 || nodes.length > 4 || !edges.length || edges.length > 4 ||
      !Number.isInteger(cueCount) || cueCount < 1 || cueCount > 5) return false;
  const shortText = (value, limit) => typeof value === 'string' && value.trim() !== '' && value.length <= limit;
  const validIndex = index => Number.isInteger(index) && index >= 0 && index < nodes.length;
  return nodes.every(node => shortText(node?.label, 18) && Object.hasOwn(artwork, node.shape) &&
      Number.isInteger(node.cue) && node.cue >= 0 && node.cue < cueCount) &&
    edges.every(edge => validIndex(edge?.from) && validIndex(edge.to) && edge.from !== edge.to &&
      typeof edge.directed === 'boolean' && (edge.label === null || shortText(edge.label, 12)));
}

// Fan a shared cause or consequence toward its leaves. For a cycle or a
// four-node graph prefer the arrangement with the shortest actual links.
function layout(nodes, edges) {
  if (nodes.length === 2) return [[160, 200], [560, 200]];
  const hub = nodes.findIndex((_, index) => edges.length === nodes.length - 1 &&
    edges.every(edge => edge.from === index || edge.to === index));
  if (hub >= 0 && edges.every(edge => edge.from === hub || !edge.directed)) {
    const leaves = nodes.length === 3 ? [110, 290] : [68, 200, 332];
    return nodes.map((_, index) => index === hub ? [150, 200] : [550, leaves.shift()]);
  }
  if (hub >= 0 && edges.every(edge => edge.to === hub || !edge.directed)) {
    const leaves = nodes.length === 3 ? [110, 290] : [68, 200, 332];
    return nodes.map((_, index) => index === hub ? [570, 200] : [170, leaves.shift()]);
  }
  if (nodes.length === 3) {
    if (hub < 0) return [[150, 246], [360, 86], [570, 246]];
    const leaves = [[116, 200], [604, 200]];
    return nodes.map((_, index) => index === hub ? [360, 200] : leaves.shift());
  }
  const corners = [[162, 86], [558, 86], [558, 314], [162, 314]];
  const arrangements = [[0, 1, 2, 3], [0, 1, 3, 2], [0, 2, 1, 3]];
  function cost(order) {
    return edges.reduce((total, edge) => {
      const [x, y] = corners[order[edge.from]], [otherX, otherY] = corners[order[edge.to]];
      return total + Math.hypot(x - otherX, y - otherY);
    }, 0);
  }
  arrangements.sort((a, b) => cost(a) - cost(b));
  return arrangements[0].map(index => corners[index]);
}

function boundary(shape, dx, dy) {
  if (shape === 'circle') return 56;
  if (shape === 'diamond') return 1 / (Math.abs(dx) / 88 + Math.abs(dy) / 59);
  return Math.min(78 / Math.abs(dx), 39 / Math.abs(dy));
}

function textUnits(text) {
  return Array.from(text).reduce((sum, ch) => sum + (ch.codePointAt(0) < 256 ? 0.58 : 1), 0);
}

function nodeText(group, node) {
  const chars = Array.from(node.label.trim());
  const lines = [chars.join('')];
  if (textUnits(lines[0]) > 6) {
    let cut = Math.ceil(chars.length / 2);
    const nearbySpace = chars.findIndex((ch, i) => ch === ' ' && Math.abs(i - cut) <= 2);
    if (nearbySpace >= 0) cut = nearbySpace;
    lines.splice(0, 1, chars.slice(0, cut).join('').trim(), chars.slice(cut).join('').trim());
  }
  const width = node.shape === 'circle' ? 91 : 126;
  const size = Math.min(22, width / Math.max(1, ...lines.map(textUnits)));
  const label = svg(group, 'text', { fill: '#f2f2f5', 'font-size': size, 'font-weight': 500,
    'text-anchor': 'middle', 'dominant-baseline': 'central' });
  lines.forEach((line, index) => {
    const y = (index - (lines.length - 1) / 2) * (size + 3);
    svg(label, 'tspan', { x: 0, y }).textContent = line;
  });
}

function edgeArt(group, edge, positions, nodes, reverseLink, materials) {
  const [sourceX, sourceY] = positions[edge.from];
  const [targetX, targetY] = positions[edge.to];
  const distance = Math.hypot(targetX - sourceX, targetY - sourceY);
  const dx = (targetX - sourceX) / distance, dy = (targetY - sourceY) / distance;
  const sourceRadius = boundary(nodes[edge.from].shape, dx, dy) + 6;
  const targetRadius = boundary(nodes[edge.to].shape, dx, dy) + 6;
  const x1 = sourceX + dx * sourceRadius, y1 = sourceY + dy * sourceRadius;
  const x2 = targetX - dx * targetRadius, y2 = targetY - dy * targetRadius;
  const bend = reverseLink ? 46 : 0;
  const cx = (x1 + x2) / 2 - bend * dy, cy = (y1 + y2) / 2 + bend * dx;
  const trail = svg(group, 'path', { d: 'M ' + x1 + ' ' + y1 + ' Q ' + cx + ' ' + cy + ' ' + x2 + ' ' + y2,
    fill: 'none', stroke: '#a7a9b0', 'stroke-width': 1.65,
    pathLength: 1, 'stroke-dasharray': 1 });
  const glint = svg(group, 'g', { opacity: 0 });
  svg(glint, 'circle', { r: 10, fill: materials.light });
  svg(glint, 'circle', { r: 1.7, fill: '#fff5e0' });
  function revealTrail(fraction, reduced) {
    trail.setAttribute('stroke-dashoffset', String(1 - fraction));
    // The glint leads the growing connection, including a curved return edge.
    const s = 1 - fraction;
    const x = s * s * x1 + 2 * s * fraction * cx + fraction * fraction * x2;
    const y = s * s * y1 + 2 * s * fraction * cy + fraction * fraction * y2;
    glint.setAttribute('transform', 'translate(' + x + ' ' + y + ')');
    glint.setAttribute('opacity', String(reduced ? 0 : Math.sin(Math.PI * fraction)));
  }
  const annotation = svg(group, 'g');
  if (edge.directed) {
    const length = Math.hypot(x2 - cx, y2 - cy);
    const ux = (x2 - cx) / length, uy = (y2 - cy) / length;
    svg(annotation, 'path', {
      d: 'M ' + (x2 - ux * 9 - uy * 4) + ' ' + (y2 - uy * 9 + ux * 4) +
        ' L ' + x2 + ' ' + y2 + ' L ' + (x2 - ux * 9 + uy * 4) + ' ' + (y2 - uy * 9 - ux * 4),
      fill: 'none', stroke: '#e1e2e6', 'stroke-width': 2, 'stroke-linejoin': 'round',
    });
  }
  if (edge.label) {
    const vertical = Math.abs(dx) < 0.40;
    const nearRight = cx > 360;
    const x = (x1 + 2 * cx + x2) / 4 + (vertical ? (nearRight ? -10 : 10) : 0);
    const y = (y1 + 2 * cy + y2) / 4 - (vertical ? 0 : 9);
    const label = svg(annotation, 'text', { x, y, fill: '#c9cbd3', 'font-size': 17,
      'text-anchor': vertical ? (nearRight ? 'end' : 'start') : 'middle', stroke: '#030303', 'stroke-width': 5,
      'paint-order': 'stroke', 'stroke-linejoin': 'round' });
    label.textContent = edge.label;
  }
  return { revealTrail, annotation };
}

function progressAt(t, start, duration, reduced) {
  if (reduced) return t >= start ? 1 : 0;
  const f = Math.min(1, Math.max(0, (t - start) / duration));
  return f * f * (3 - 2 * f);
}

// The caller maps the current body cue and its local playback fraction to
// 0..1. All SVG tags, paths, coordinates, and attributes come from this file.
export function buildDiagram(rootG, scene) {
  if (!validScene(scene)) return null;
  const { nodes, edges, cueCount } = scene;
  const positions = layout(nodes, edges);
  const layer = svg(rootG, 'g');
  const materials = opticalMaterials(layer);
  const edgeLayer = svg(layer, 'g');
  const rowsInCue = Array(cueCount).fill(0);
  const nodeStarts = nodes.map(node => node.cue + 0.07 * rowsInCue[node.cue]++);
  const nodeArt = nodes.map((node, i) => {
    const [x, y] = positions[i];
    const group = svg(layer, 'g', { transform: 'translate(' + x + ' ' + y + ')' });
    const shape = artwork[node.shape];
    svg(group, shape.tag, { ...shape.attrs, fill: materials.glass, stroke: materials.rim, 'stroke-width': 1.8 });
    svg(group, shape.tag, { ...shape.attrs, transform: 'scale(.94)', fill: 'none', stroke: materials.rim, 'stroke-width': .55, opacity: .55 });
    nodeText(group, node);
    return group;
  });
  const connections = edges.map(edge => {
    const reverseLink = edges.some(other => other.from === edge.to && other.to === edge.from);
    return { ...edgeArt(edgeLayer, edge, positions, nodes, reverseLink, materials),
      start: Math.max(nodeStarts[edge.from], nodeStarts[edge.to]) + 0.16 };
  });
  function paint(progress, reduced = false) {
    const t = Math.max(0, Math.min(1, Number.isFinite(progress) ? progress : 0)) * cueCount;
    nodeArt.forEach((group, index) => {
      group.setAttribute('opacity', String(progressAt(t, nodeStarts[index], 0.24, reduced)));
    });
    for (const { revealTrail, annotation, start } of connections) {
      const reveal = progressAt(t, start, 0.36, reduced);
      revealTrail(reveal, reduced);
      annotation.setAttribute('opacity', String(progressAt(reveal, 0.64, 0.36, reduced)));
    }
  }
  paint(0, false);
  return paint;
}
