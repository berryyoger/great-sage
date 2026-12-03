import { buildIllustration } from './illustration.js';

const SVG = 'http://www.w3.org/2000/svg';
const physical = new Set(['move', 'fall', 'rise', 'turn', 'pulse', 'cutaway']);
let nextId = 0;

function add(parent, tag, attrs = {}) {
  const node = document.createElementNS(SVG, tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
  parent.append(node);
  return node;
}

const limit = n => Math.max(0, Math.min(1, n));
const ease = n => { const t = limit(n); return t * t * (3 - 2 * t); };

function diagramPanel(group, scene, x, y, width, height, compact) {
  const panel = add(group, 'svg', { x, y, width, height,
    viewBox: compact ? '0 0 400 480' : '0 0 720 400', overflow: 'hidden' });
  return buildIllustration(panel, scene, compact);
}

// Give an actual moving subject its own full-stage beat, once per clause.
// A reference photograph never has to double as a diagram or a moving object.
function actionCut(frame, photo, material, compact) {
  if (!physical.has(material.action) || material.part !== Math.floor(material.parts / 2)) return;
  const { width, height, scene } = material;
  const group = add(frame, 'g', { 'data-action-cut': material.action });
  const animate = diagramPanel(group, scene, 0, 0, width, height, compact);
  if (!animate) { group.remove(); return; }
  const result = material.role === 'result';
  let wasVisible;
  return (within, reduced) => {
    const visible = !reduced && (result ? within < .43 : within >= .53);
    if (wasVisible !== visible) {
      group.setAttribute('display', visible ? 'inline' : 'none');
      photo.setAttribute('display', visible ? 'none' : 'inline');
      wasVisible = visible;
    }
    if (visible) {
      const movement = result ? within / .43 : (within - .53) / .47;
      animate((material.cue + limit(movement)) / scene.cueCount, false, material.cue);
    }
  };
}

// Extract actual edges from this source: a brief travelling band resolves
// contours into surface colour. The image plane stays fixed for the entire shot.
function contourPass(frame, image, material) {
  const { width, height, role, action } = material;
  const id = 'material-' + ++nextId;
  image.id = id;
  const defs = add(frame, 'defs');
  const filter = add(defs, 'filter', { id: id + '-contour', x: 0, y: 0, width: '100%', height: '100%',
    'color-interpolation-filters': 'sRGB' });
  add(filter, 'feColorMatrix', { type: 'saturate', values: 0 });
  add(filter, 'feConvolveMatrix', { order: 3, kernelMatrix: '-1 -1 -1 -1 8 -1 -1 -1 -1',
    divisor: .65, preserveAlpha: 'true' });
  const clip = add(defs, 'clipPath', { id: id + '-window' });
  const window = add(clip, 'rect', { width, height });
  const edge = add(frame, 'g', { 'clip-path': 'url(#' + clip.id + ')', style: 'mix-blend-mode:screen' });
  add(edge, 'use', { href: '#' + id, filter: 'url(#' + filter.id + ')' });
  const vertical = ['rise', 'fall', 'cutaway'].includes(action) || role === 'result';
  const dimension = vertical ? height : width, axis = vertical ? 'y' : 'x';
  window.setAttribute(vertical ? 'height' : 'width', dimension * .22);
  return (within, reduced) => {
    const t = ease(within / .48);
    edge.setAttribute('display', reduced || t === 1 ? 'none' : 'inline');
    if (reduced || t === 1) return;
    const front = (action === 'rise' || role === 'result') ? 1 - t : t;
    window.setAttribute(axis, (1.22 * front - .22) * dimension);
    edge.setAttribute('opacity', .65 * Math.sin(Math.PI * t));
  };
}

export function buildMaterialImage(group, material, compact) {
  const { width, height } = material;
  const frame = add(group, 'svg', { width, height, viewBox: '0 0 ' + width + ' ' + height,
    'data-illustration': '', 'data-material-index': material.index, 'data-cue': material.cue,
    'data-action': material.action, 'data-material-motion': material.action, overflow: 'hidden' });
  const photo = add(frame, 'g');
  const picture = add(photo, 'image', { href: material.url, width, height, 'data-scene-image': '',
    'data-image-role': material.role, 'aria-label': material.title });
  const trace = contourPass(photo, picture, material);
  const animate = actionCut(frame, photo, material, compact);
  return (progress, reduced, cue, within) => {
    trace(within, reduced);
    animate?.(within, reduced);
  };
}

// If the image service fails, build the matching material with the figures
// and poses supplied by the answer. Context, process and outcome use different
// compositions even when a short answer contains just one body sentence.
export function buildDrawnMaterial(group, material, compact) {
  const { scene, role, cue } = material;
  const w = compact ? 400 : 720, h = compact ? 480 : 400;
  const frame = add(group, 'g', { 'data-drawn-material': role, 'data-material-motion': material.action });
  if (role === 'context') return buildIllustration(frame, scene, compact);
  if (role === 'result' || role === 'evidence') {
    const subject = scene.subjects[material.subject], shot = scene.shots[cue];
    // Include a second object when the conclusion is a relationship.
    const ids = [...new Set([material.subject, shot.subject, shot.other])];
    const subjects = ids.map(i => scene.subjects[i]);
    const study = { type: 'illustration', cueCount: 1, subjects,
      shots: [{ ...shot, subject: ids.indexOf(shot.subject), other: ids.indexOf(shot.other) }] };
    const animate = diagramPanel(frame, study, 0, 0, w, h * .88, compact);
    if (!animate) return buildIllustration(frame, scene, compact);
    add(frame, 'text', { x: w / 2, y: h * .91, fill: '#d2c3a7', 'font-size': compact ? 18 : 20,
      'text-anchor': 'middle' }).textContent = subject.name;
    return (progress, reduced) => animate(limit(progress * scene.cueCount - cue), reduced, 0);
  }
  // Construct the mechanism from the supplied silhouette and component
  // outlines, then fill the sections as the explained motion takes place.
  const animate = buildIllustration(frame, scene, compact);
  if (!animate) return null;
  const paths = frame.querySelectorAll('[data-prop] path[d]');
  for (const path of paths) {
    path.setAttribute('pathLength', 1);
    path.setAttribute('stroke', '#d0c7b2');
    path.setAttribute('stroke-dasharray', 1);
    path.setAttribute('stroke-width', 1);
    path.setAttribute('vector-effect', 'non-scaling-stroke');
  }
  return (progress, reduced, bodyCue, within) => {
    animate(progress, reduced, cue);
    const pen = reduced ? 1 : ease(within / .6);
    for (const path of paths) {
      path.setAttribute('stroke-dashoffset', 1 - pen);
      path.setAttribute('fill-opacity', .24 + .76 * pen);
    }
  };
}
