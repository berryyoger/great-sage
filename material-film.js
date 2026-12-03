import { buildIllustration } from './illustration.js';

const SVG = 'http://www.w3.org/2000/svg';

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

// Each photograph or plate stays intact from the cut to the next spoken beat.
export function buildMaterialImage(group, material) {
  const { width, height } = material;
  const frame = add(group, 'svg', { width, height, viewBox: '0 0 ' + width + ' ' + height,
    'data-illustration': '', 'data-material-index': material.index, 'data-cue': material.cue,
    'data-action': material.action, 'data-material-motion': material.action, overflow: 'hidden' });
  const picture = add(frame, 'image', { href: material.url, width, height, 'data-scene-image': '',
    'data-image-role': material.role, 'aria-label': material.credit?.title || material.title });
  return (progress, reduced, cue, within) => {
    if (material.stillUrl) {
      const url = reduced ? material.stillUrl : material.url;
      if (picture.getAttribute('href') !== url) picture.setAttribute('href', url);
    }
    const opacity = reduced ? 1 : .65 + .35 * ease(within / .14);
    picture.setAttribute('opacity', opacity);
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
