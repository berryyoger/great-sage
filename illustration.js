import { fruitExterior, isPictograph, selectArtwork } from './illustration-materials.js';

const SVG = 'http://www.w3.org/2000/svg';
const actions = new Set(['reveal', 'detail', 'cutaway', 'move', 'fall', 'rise', 'turn', 'pulse']);
const color = /^#[\da-f]{6}$/i;
const pathData = /^M[MLHVQCZ\d\s.,+\-]+$/;
let serial = 0;

function element(parent, type, attrs = {}) {
  const el = parent.ownerDocument.createElementNS(SVG, type);
  for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, String(value));
  parent.append(el);
  return el;
}

const clamp = (x, min = 0, max = 1) => Math.max(min, Math.min(max, x));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = t => { t = clamp(t); return t * t * (3 - 2 * t); };

function validScene(scene) {
  const { subjects, shots, cueCount } = scene || {};
  if (!Array.isArray(subjects) || !subjects.length || subjects.length > 5 || !Array.isArray(shots) ||
      !Number.isInteger(cueCount) || shots.length !== cueCount || cueCount < 1 || cueCount > 5) return false;
  const fits = (v, min, max) => Number.isFinite(v) && v >= min && v <= max;
  if (!subjects.every(s => s && typeof s.name === 'string' && fits(s.x, 0, 100) && fits(s.y, 0, 100) &&
      fits(s.size, 12, 80) && Array.isArray(s.shapes) && (s.shapes.length || isPictograph(s.pictograph)) && s.shapes.length <= 6 &&
      s.shapes.every(p => p && typeof p.path === 'string' && p.path.length <= 1800 && pathData.test(p.path) &&
        color.test(p.fill)))) return false;
  const index = n => Number.isInteger(n) && n >= 0 && n < subjects.length;
  return shots.every(s => s && actions.has(s.action) && index(s.subject) && index(s.other));
}

// A single soft light across each ink gives the cutout depth without changing
// the hue the illustration assigned to its materials.
function shade(hex, target, amount) {
  const channel = at => Math.round(lerp(parseInt(hex.slice(at, at + 2), 16), target, amount));
  return 'rgb(' + [channel(1), channel(3), channel(5)].join(',') + ')';
}

function drawPictograph(parent, pictograph) {
  // Rasterize the local color emoji font once so the result can be scaled,
  // moved and cut on the same image plane as the generated artwork.
  const canvas = parent.ownerDocument.createElement('canvas');
  canvas.width = canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    element(parent, 'text', { x: 50, y: 81, 'font-size': 83, 'text-anchor': 'middle',
      'font-family': '"Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif' }).textContent = pictograph;
    return;
  }
  ctx.font = '380px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif';
  const m = ctx.measureText(pictograph);
  const width = m.actualBoundingBoxLeft + m.actualBoundingBoxRight, height = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
  const scale = 470 / Math.max(1, width, height);
  ctx.translate(256, 256);
  ctx.scale(scale, scale);
  ctx.fillText(pictograph, (m.actualBoundingBoxLeft - m.actualBoundingBoxRight) / 2,
    (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
  element(parent, 'image', { x: 0, y: 0, width: 100, height: 100, href: canvas.toDataURL('image/png') });
}

function addSurface(paint, defs, id, art, box) {
  const outline = art.shapes?.[0]?.path;
  if (!outline) return;
  const skin = art.type.endsWith('-exterior');
  if (art.type !== 'water' && !skin) return;
  const mask = element(defs, 'clipPath', { id });
  element(mask, 'path', { d: outline });
  const clipped = element(paint, 'g', { 'clip-path': 'url(#' + id + ')' });
  const local = element(clipped, 'g', { transform: 'translate(' + box.x + ' ' + box.y +
    ') scale(' + box.width / 100 + ' ' + box.height / 100 + ')' });
  if (art.type === 'water') {
    // The bright edge and the inverted strip of reflected sky stay inside
    // the model's actual droplet outline as it stretches and detaches.
    for (const [d, color, width, opacity] of [
      ['M36 34 Q16 56 20 68', '#edfcff', 2.6, .85],
      ['M16 73 Q36 93 61 82 Q79 76 87 62 Q79 87 62 94 Q34 103 16 86Z', '#b7e4e9', 0, .62],
      ['M64 82 Q78 76 83 64', '#f1ffff', 1.2, .9],
    ]) {
      element(local, 'path', { d, fill: width ? 'none' : color, stroke: width ? color : 'none',
        'stroke-width': width, 'stroke-linecap': 'round', opacity });
    }
  } else {
    // Broken flecks in the wax give the peel a material scale at close range.
    let flecks = '';
    for (let i = 1; i <= 130; i++) {
      const x = (i * 37.27 + Math.sin(i * 2.3) * 8 + 10) % 100;
      const y = (i * 23.73 + Math.cos(i * 4.1) * 13 + 15) % 100;
      flecks += 'M' + x.toFixed(1) + ' ' + y.toFixed(1) + 'v.13';
    }
    element(local, 'path', { d: flecks, stroke: '#fff1ce', 'stroke-width': .48, 'stroke-linecap': 'round', opacity: .38 });
  }
}

function makeArtwork(defs, camera, subjects, artwork, id) {
  const inks = new Map();
  function ink(hex, finish) {
    const key = hex + finish;
    if (inks.has(key)) return inks.get(key);
    const gradientId = id + '-ink-' + inks.size;
    const soft = finish === 'skin', glass = finish === 'glass';
    const gradient = soft || glass ? element(defs, 'radialGradient', { id: gradientId, cx: '.29', cy: '.23', r: '.91' }) :
      element(defs, 'linearGradient', { id: gradientId, x1: 0, y1: 0, x2: .72, y2: 1 });
    const stops = glass ? [[0, '#d5eef0'], [.23, '#94b1bb'], [.57, '#355362'], [.76, '#193442'], [1, '#9ccad3']] :
      [[0, shade(hex, 255, soft ? .28 : .15)], [soft ? .42 : .53, hex], [1, shade(hex, 10, soft ? .53 : .24)]];
    for (const [offset, color] of stops) element(gradient, 'stop', { offset, 'stop-color': color });
    const paint = 'url(#' + gradientId + ')';
    inks.set(key, paint);
    return paint;
  }
  return subjects.map((subject, i) => {
    const art = artwork[i];
    const prop = element(camera, 'g', { 'data-prop': i, 'data-artwork': art.type, 'aria-label': subject.name });
    const key = id + '-section-' + i;
    const clip = element(defs, 'clipPath', { id: key, clipPathUnits: 'userSpaceOnUse' });
    const slice = element(clip, 'rect', { x: -8, y: -8, width: 116, height: 116 });
    const paint = element(prop, 'g', { 'clip-path': 'url(#' + key + ')' });
    if (art.image) element(paint, 'image', { href: art.image, x: 0, y: 0, width: 100, height: 100 });
    if (art.pictograph) drawPictograph(paint, art.pictograph);
    for (const [index, { path, fill, width, transform, opacity }] of (art.shapes || []).entries()) {
      const finish = art.type === 'water' ? 'glass' : index === 0 && art.type.endsWith('-exterior') ? 'skin' : 'matte';
      const node = element(paint, 'path', {
        d: path, fill: width ? 'none' : ink(fill, finish), stroke: width ? fill : shade(fill, 20, .24), 'stroke-width': width || .65,
        'stroke-linejoin': 'round', 'stroke-linecap': 'round',
      });
      if (transform) node.setAttribute('transform', transform);
      if (opacity !== undefined) node.setAttribute('opacity', opacity);
    }
    // Fit the ink itself: an authored path may occupy just part of its local frame.
    const bounds = paint.getBBox();
    const box = bounds.width > 1 && bounds.height > 1 ? bounds : { x: 0, y: 0, width: 100, height: 100 };
    addSurface(paint, defs, key + '-surface', art, box);
    const rim = { x: box.x + box.width / 2, y: box.y + box.height };
    if (/잎|leaf/iu.test(subject.name)) {
      const outline = paint.querySelector('path'), len = outline?.getTotalLength();
      if (len > 0) {
        let score = -Infinity;
        for (let j = 0; j < 60; j++) {
          const point = outline.getPointAtLength(len * j / 60);
          const lowerEdge = point.y + .12 * point.x;
          if (lowerEdge > score) { score = lowerEdge; rim.x = point.x; rim.y = point.y; }
        }
      }
    }
    return { prop, slice, box, rim };
  });
}

function poseAt(start, shot, t) {
  const poses = start.map(pose => ({ ...pose }));
  const hero = poses[shot.subject], other = poses[shot.other];
  const amount = ease(t);
  if (shot.action === 'cutaway' && hero !== other) {
    // Reveal the inside in the shell's exact image plane. The complementary
    // clipping windows let the viewer follow the cut through both materials.
    const hold = shot.establish ? .23 : .1;
    const cut = ease((t - hold) / (.9 - hold));
    other.x = hero.x; other.y = hero.y; other.size = hero.size; other.angle = hero.angle;
    hero.left = cut; hero.alpha = cut === 1 ? 0 : 1;
    other.left = 0; other.right = cut; other.alpha = cut > 0 ? 1 : 0;
  } else if (shot.action === 'move' && hero !== other) {
    const dx = other.x - hero.x, dy = other.y - hero.y;
    const dist = Math.hypot(dx, dy);
    const travel = Math.max(0, dist - (other.size + hero.size) * .25);
    if (dist > 0) {
      hero.x += dx / dist * travel * amount;
      hero.y += dy / dist * travel * amount;
    }
    hero.alpha = 1;
  } else if (shot.action === 'fall' || shot.action === 'rise') {
    const travel = clamp((t - .12) / .83);
    const fraction = shot.action === 'fall' ? travel * travel : 1 - (1 - travel) ** 2;
    hero.y += shot.distance * fraction;
    hero.alpha = 1;
    if (shot.drop) hero.stretch = 1 + .12 * Math.sin(Math.PI * clamp(t / .36)) ** 2;
  } else if (shot.action === 'turn') {
    hero.angle += amount * 360;
  } else if (shot.action === 'pulse') {
    const pulse = Math.sin(4 * Math.PI * t) * Math.sin(Math.PI * t);
    hero.size *= 1 + .075 * pulse;
  } else if (shot.action === 'reveal') {
    hero.left = 0; hero.right = 1;
    const arrival = ease(t / .48);
    if (hero.alpha < 1) {
      hero.alpha = arrival;
      hero.y += (1 - arrival) * hero.size * .055;
    }
  }
  return poses;
}

function framing(poses, drawings, indices, width, height, close, turning) {
  let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
  for (const i of indices) {
    const { x, y, size } = poses[i], { box } = drawings[i];
    const dx = (box.x - 50) * size / 100, dy = (box.y - 50) * size / 100;
    const ex = dx + box.width * size / 100, ey = dy + box.height * size / 100;
    const reach = i === turning ? Math.hypot(Math.max(-dx, ex), Math.max(-dy, ey)) : 0;
    left = Math.min(left, x + (reach ? -reach : dx));
    right = Math.max(right, x + (reach || ex));
    top = Math.min(top, y + (reach ? -reach : dy));
    bottom = Math.max(bottom, y + (reach || ey));
  }
  const w = Math.max(1, right - left), h = Math.max(1, bottom - top);
  const compact = width < height;
  const zoom = Math.min(width * (compact || close ? .9 : .82) / w, height * (close ? .78 : .66) / h, close ? 4.5 : 3.2);
  return { x: (left + right) / 2, y: (top + bottom) / 2, zoom };
}

function drawCallouts(layer, subjects, width, height, compact) {
  const font = compact ? 16 : 14;
  const gap = 12;
  let labels = [];
  return {
    select(indices) {
      layer.replaceChildren();
      labels = indices.map(index => {
        const leader = element(layer, 'path', { fill: 'none', stroke: '#98a7a8', 'stroke-width': .8 });
        const text = element(layer, 'text', { fill: '#efece2', 'font-family': 'system-ui, sans-serif',
          'font-size': font, 'font-weight': 500, 'text-anchor': 'middle', 'dominant-baseline': 'central' });
        const name = subjects[index].name;
        text.textContent = [...name].length > 16 ? [...name].slice(0, 15).join('') + '…' : name;
        return { index, leader, text, half: text.getComputedTextLength() / 2 };
      });
    },
    paint(boxes) {
      const occupied = boxes.filter(Boolean);
      for (const { index, leader, text, half } of labels) {
        const box = boxes[index];
        let selected;
        if (box) {
          const x = (box.left + box.right) / 2, y = (box.top + box.bottom) / 2;
          const options = [
            [x, box.bottom, x, box.bottom + gap + font / 2],
            [box.right, y, box.right + gap + half, y],
            [box.left, y, box.left - gap - half, y],
            [x, box.top, x, box.top - gap - font / 2],
          ];
          for (const [ax, ay, tx, ty] of options) {
            const rect = { left: tx - half - 2, right: tx + half + 2, top: ty - font * .62, bottom: ty + font * .62 };
            if (rect.left < 5 || rect.right > width - 5 || rect.top < 5 || rect.bottom > height - 5) continue;
            if (occupied.some(b => rect.left < b.right && rect.right > b.left && rect.top < b.bottom && rect.bottom > b.top)) continue;
            const vertical = tx === ax;
            const dir = Math.sign(vertical ? ty - ay : tx - ax);
            leader.setAttribute('d', vertical ? 'M' + ax + ' ' + (ay + 2 * dir) + 'v' + (gap - 6) * dir :
              'M' + (ax + 2 * dir) + ' ' + ay + 'h' + (gap - 6) * dir);
            text.setAttribute('x', tx); text.setAttribute('y', ty);
            occupied.push(rect);
            selected = true;
            break;
          }
        }
        for (const node of [leader, text]) node.setAttribute('visibility', selected ? 'visible' : 'hidden');
      }
    },
  };
}

export function buildIllustration(root, scene, compact = false) {
  if (!validScene(scene)) return null;
  const { cueCount } = scene;
  const subjects = [...scene.subjects];
  const shells = new Map(scene.shots.filter(s => s.action === 'cutaway' && s.subject !== s.other).map(s => [s.other, s.subject]));
  const paired = new Set(shells.values());
  const artwork = subjects.map((s, i) => selectArtwork(s, subjects[shells.get(i)], paired.has(i)));
  const drawable = artwork.findIndex(art => art.type !== 'unavailable');
  if (drawable < 0) return null;
  // An unavailable interior gets a closer view of its shell. Reprinting
  // that same object's emoji inside a cut would suggest false anatomy.
  const shots = scene.shots.map((shot, cue) => {
    const index = shot.action === 'cutaway' ? shot.other : shot.subject;
    if (cue === 0 && ['reveal','detail'].includes(shot.action) && !shells.has(index) &&
        artwork[index].type.endsWith('-section')) {
      const outer = fruitExterior(subjects[index]);
      if (outer) {
        const newIndex = subjects.length;
        subjects.push({ ...subjects[index], name: subjects[index].name + ' 겉면' });
        artwork.push(outer);
        shells.set(index, newIndex);
        return { action: 'cutaway', subject: newIndex, other: index };
      }
    }
    if (artwork[index].type !== 'unavailable') return shot;
    const outer = shells.get(index);
    const subject = outer !== undefined && artwork[outer].type !== 'unavailable' ? outer : drawable;
    return { action: 'detail', subject, other: subject };
  });
  const w = compact ? 400 : 720, h = compact ? 480 : 400;
  const layer = element(root, 'g', { 'data-illustration': '', role: 'img',
    'aria-label': subjects.map(subject => subject.name).join(', ') });
  const defs = element(layer, 'defs');
  const camera = element(layer, 'g', { 'data-camera': '' });
  const trace = element(camera, 'path', { fill: 'none', stroke: '#a4b9bd', opacity: .62,
    'stroke-width': 1, 'stroke-dasharray': '2 5', 'vector-effect': 'non-scaling-stroke' });
  const drawings = makeArtwork(defs, camera, subjects, artwork, 'illustration-' + ++serial);
  const callouts = drawCallouts(element(layer, 'g', { 'aria-hidden': 'true' }), subjects, w, h, compact);
  const initial = subjects.map((s, index) => {
    const first = shots.find(shot => shot.subject === index || shot.other === index);
    const entersLater = first?.action === 'reveal' || (first?.action === 'cutaway' && first.other === index);
    return {
      x: w * s.x / 100, y: h * s.y / 100, size: Math.min(w, h) * s.size / 100,
      angle: 0, alpha: entersLater || artwork[index].type === 'unavailable' ? 0 : 1, left: 0, right: 1,
    };
  });
  // For a drop already on a leaf, use the illustrated blade's actual rim
  // as the point of contact. A raindrop drawn above the leaf stays airborne.
  const falling = new Set(shots.filter(s => s.action === 'fall').map(s => s.subject));
  const leaf = subjects.findIndex((s, i) => !falling.has(i) && /잎|leaf/iu.test(s.name));
  if (leaf >= 0) {
    const blade = initial[leaf], { box, rim } = drawings[leaf];
    for (const shot of shots) {
      if (shot.action !== 'fall' || shot.subject === leaf || !/물방울|빗방울|이슬|droplet/iu.test(subjects[shot.subject].name)) continue;
      const drop = initial[shot.subject], ink = drawings[shot.subject].box;
      if (drop.y < blade.y - h * .22) continue;
      drop.size = Math.min(drop.size, .31 * blade.size * Math.max(box.width, box.height) / Math.max(1, ink.height));
      drop.x = blade.x + (rim.x - 50) * blade.size / 100 - (ink.x + ink.width / 2 - 50) * drop.size / 100;
      drop.y = blade.y + (rim.y - 50) * blade.size / 100 - (ink.y - 50) * drop.size / 100 - .025 * drop.size;
    }
  }
  // Precompute the state at each cut so resizing, replaying and seeking do
  // not depend on any frames having run previously.
  let poses = initial, previousFrame;
  const cuts = shots.map(input => {
    const start = poses;
    const shot = { ...input, establish: cueCount === 1 };
    const vertical = shot.action === 'rise' || shot.action === 'fall';
    if (vertical) {
      const hero = start[shot.subject];
      // Reserve actual travel even when the model located the prop near the
      // edge. The fixed shot fits both ends before playback begins.
      shot.distance = shot.action === 'fall' ? Math.max(h * .32, h * .87 - hero.y - hero.size / 2) :
        -Math.max(h * .32, hero.y - hero.size / 2 - h * .12);
      shot.drop = shot.action === 'fall' && /방울|빗물|droplet|raindrop/iu.test(subjects[shot.subject].name);
    }
    poses = poseAt(start, shot, 1);
    const close = shot.action === 'detail' || shot.action === 'cutaway';
    const visible = poses.flatMap((p, i) => p.alpha > 0 ? [i] : []);
    const ids = close ? [shot.action === 'cutaway' ? shot.other : shot.subject] : visible;
    let frame = framing(poses, drawings, ids.length ? ids : [shot.subject], w, h, close,
      shot.action === 'turn' ? shot.subject : null);
    if (vertical) {
      frame = framing([...poses, start[shot.subject]], [...drawings, drawings[shot.subject]],
        [...visible, poses.length], w, h, false);
    } else if (shot.action === 'move') {
      // Keep both ends of the journey visible, even if the travelling object
      // occupies the same screen position as the receiver at the end.
      Object.assign(frame, framing(start, drawings, [...new Set([...visible, shot.subject, shot.other])], w, h, false));
    }
    const from = vertical ? frame : previousFrame || (close ? framing(start, drawings, [shot.subject], w, h, false) : frame);
    let alternate;
    if (shot.action === 'reveal') alternate = framing(poses, drawings, [shot.subject], w, h, true);
    if (shot.action === 'detail' && visible.length) alternate = framing(poses, drawings, visible, w, h, false);
    previousFrame = frame;
    return { start, shot, frame, from, alternate };
  });
  for (let i = 1; i < cuts.length; i++) {
    if (!['rise','fall'].includes(cuts[i].shot.action) || ['rise','fall'].includes(cuts[i - 1].shot.action)) continue;
    cuts[i - 1].nextFrame = cuts[i].frame;
  }

  let lastCue = -1;
  return (progress, reduced = false, bodyCue, cutAt) => {
    const position = clamp(Number.isFinite(progress) ? progress : 0) * cueCount;
    const cue = Number.isInteger(bodyCue) && bodyCue >= 0 && bodyCue < cueCount ?
      bodyCue : Math.min(cueCount - 1, Math.floor(position));
    const { start, shot, from, frame, nextFrame, alternate } = cuts[cue];
    const t = reduced ? 1 : clamp(position - cue);
    const at = ease(t / .24);
    let zoom = lerp(from.zoom, frame.zoom, at);
    let cx = lerp(from.x, frame.x, at), cy = lerp(from.y, frame.y, at);
    if (alternate && !nextFrame && !reduced && Number.isFinite(cutAt) && t >= cutAt) {
      zoom = alternate.zoom; cx = alternate.x; cy = alternate.y;
    } else if (nextFrame) {
      const widen = ease((t - .68) / .32);
      zoom = lerp(zoom, nextFrame.zoom, widen);
      cx = lerp(cx, nextFrame.x, widen); cy = lerp(cy, nextFrame.y, widen);
    }
    camera.setAttribute('transform', 'translate(' + (w * (compact ? .5 : .53)) + ' ' + (h * .55) +
      ') scale(' + zoom + ') translate(' + -cx + ' ' + -cy + ')');
    if (lastCue !== cue) {
      for (const name of ['action', 'subject', 'other']) layer.setAttribute('data-' + name, shot[name]);
      layer.setAttribute('data-cue', cue);
      const named = artwork.flatMap((art, i) => art.type === 'celestial' || art.type === 'pictograph' ? [i] : []);
      const physical = ['fall', 'rise', 'move', 'cutaway'].includes(shot.action);
      if (physical) named.unshift(shot.action === 'cutaway' ? shot.other : shot.subject);
      if (shot.action === 'move') named.push(shot.other);
      callouts.select([...new Set(named)].slice(0, compact ? 2 : 3));
      lastCue = cue;
    }
    const poses = poseAt(start, shot, t);
    const moving = ['move', 'fall', 'rise'].includes(shot.action);
    const origin = start[shot.subject], tip = poses[shot.subject];
    trace.setAttribute('d', moving ? 'M' + origin.x + ' ' + origin.y + 'L' + tip.x + ' ' + tip.y : '');
    const boxes = poses.map((pose, i) => {
      const { prop, slice, box } = drawings[i];
      const size = artwork[i].type === 'pictograph' ? Math.min(pose.size, (compact ? 42 : 50) / zoom) : pose.size;
      const scale = size / 100, stretch = pose.stretch || 1;
      prop.setAttribute('transform', 'translate(' + pose.x + ' ' + pose.y + ') rotate(' + pose.angle +
        ') scale(' + scale / stretch + ' ' + scale * stretch + ') translate(-50 -50)');
      prop.setAttribute('opacity', pose.alpha);
      slice.setAttribute('x', -8 + 116 * pose.left);
      slice.setAttribute('width', 116 * Math.max(0, pose.right - pose.left));
      if (pose.alpha < .4 || pose.right <= pose.left) return null;
      const angle = pose.angle * Math.PI / 180, c = Math.cos(angle), s = Math.sin(angle);
      const dx = (box.x + box.width / 2 - 50) * scale / stretch, dy = (box.y + box.height / 2 - 50) * scale * stretch;
      const x = w * (compact ? .5 : .53) + (pose.x - cx + dx * c - dy * s) * zoom;
      const y = h * .55 + (pose.y - cy + dx * s + dy * c) * zoom;
      const hx = box.width / 2 * scale / stretch, hy = box.height / 2 * scale * stretch;
      const rx = (Math.abs(hx * c) + Math.abs(hy * s)) * zoom, ry = (Math.abs(hx * s) + Math.abs(hy * c)) * zoom;
      return { left: x - rx, right: x + rx, top: y - ry, bottom: y + ry };
    });
    callouts.paint(boxes);
  };
}
