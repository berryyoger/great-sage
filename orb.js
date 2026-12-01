const artworkURL = new URL('./assets/sage.svg', import.meta.url);
const states = new Set(['off', 'waiting', 'listening', 'thinking', 'preparing', 'speaking', 'complete', 'blocked']);
const tau = 2 * Math.PI;
let source;
let instance = 0;

function loadArtwork() {
  if (!source) {
    source = fetch(artworkURL).then(async response => {
      if (!response.ok) throw new Error("Couldn't load the sage artwork");
      const document = new DOMParser().parseFromString(await response.text(), 'image/svg+xml');
      if (document.documentElement.localName !== 'svg' || document.querySelector('parsererror')) {
        throw new Error('Invalid sage artwork');
      }
      return document.documentElement;
    }).catch(error => {
      source = undefined;
      throw error;
    });
  }
  return source;
}

function copyArtwork(original) {
  const art = document.importNode(original, true);
  const prefix = 'sage' + (++instance) + '-';
  for (const node of art.querySelectorAll('[id]')) node.id = prefix + node.id;
  for (const node of art.querySelectorAll('[fill],[stroke]')) {
    for (const attr of ['fill', 'stroke']) {
      const value = node.getAttribute(attr);
      if (value?.startsWith('url(#')) node.setAttribute(attr, value.replace('#', '#' + prefix));
    }
  }
  art.removeAttribute('role');
  art.removeAttribute('aria-labelledby');
  art.setAttribute('aria-hidden', 'true');
  art.setAttribute('width', '100%');
  art.setAttribute('height', '100%');
  art.setAttribute('data-driven', '');
  return art;
}

function unit(value) {
  return Math.max(0, Math.min(1, Number(value) || 0));
}

function value(node, attr, next) {
  const formatted = typeof next === 'number' ? String(Number(next.toFixed(3))) : next;
  if (node.getAttribute(attr) !== formatted) node.setAttribute(attr, formatted);
}

function centered(node, angle, scale = 1) {
  value(node, 'transform', 'translate(200 200) rotate(' + angle.toFixed(2) + ') scale(' + scale.toFixed(3) + ') translate(-200 -200)');
}

function approach(current, target, seconds, rate) {
  return current + (target - current) * (1 - Math.exp(-seconds * rate));
}

function approachAngle(current, target, seconds) {
  const delta = ((target - current + 180) % 360 + 360) % 360 - 180;
  return approach(current, current + delta, seconds, 4.7);
}

// A continuous contour displaces the existing circumference in response to RMS.
function membrane(radius, level, time) {
  if (level < .006) {
    return 'M200 ' + (200 - radius).toFixed(2) + ' a' + radius + ' ' + radius + ' 0 1 1 0 ' + (2 * radius) + ' a' + radius + ' ' + radius + ' 0 1 1 0 ' + (-2 * radius) + 'Z';
  }
  const points = [];
  const count = 64;
  for (let i = 0; i < count; i++) {
    const a = tau * i / count;
    const wave = 5 * Math.sin(3 * a + time * 1.45) + 3.7 * Math.cos(5 * a - time * 1.9);
    const r = radius + level * (6 + wave);
    points.push([(200 + r * Math.cos(a)).toFixed(2), (200 + r * Math.sin(a)).toFixed(2)].join(' '));
  }
  return 'M' + points.join('L') + 'Z';
}

function ring(node, radius, opacity, width = 1.35) {
  value(node, 'r', radius);
  value(node, 'opacity', unit(opacity));
  value(node, 'stroke-width', width);
}

const motion = {
  // Rotation rates of the two diagrams and the receiving arc, in degrees per second.
  off: [14, -9, 49],
  waiting: [7, -5, 94],
  listening: [4, -3, 40],
  thinking: [-36, 48, -126],
  speaking: [7, -5, 23],
};
const locked = { preparing: [13, 43, 66], complete: [-10, 18, -28], blocked: [0, 0, -105] };

export function mountOrb(svg) {
  if (svg?.localName !== 'svg') return { setState() {}, setInputLevel() {}, setOutputLevel() {}, destroy() {} };

  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const angles = [0, 0, 0];
  const emissions = [];
  let art, part, observer, cueObserver;
  let state = 'off', active = true, visible = true, pending = false, frame = 0;
  let since = performance.now(), previous = 0, rawInput = 0, input = 0, rawOutput = 0, output = 0;
  let lastEmission = -Infinity;

  function emit(at, strength) {
    emissions.push({ at, strength });
    if (emissions.length > 3) emissions.shift();
    lastEmission = at;
  }

  function draw(now) {
    if (!part) return;
    const still = reduced.matches;
    const dt = previous ? Math.min((now - previous) / 1000, .12) : 0;
    previous = now;
    const elapsed = Math.max(0, (now - since) / 1000);
    const t = still ? 0 : elapsed;
    input = still ? 0 : approach(input, rawInput, dt, rawInput > input ? 27 : 8);
    output = still ? 0 : approach(output, rawOutput, dt, rawOutput > output ? 30 : 9);
    const gain = state === 'listening' || state === 'waiting' ? input : 0;
    const phase = t * tau;
    const intro = state === 'speaking' && document.body?.dataset.cue === 'intro';
    art.toggleAttribute('data-signature', state === 'speaking' && document.body?.dataset.cue === 'body');
    const subdued = state === 'blocked';
    const received = state === 'listening';
    const calculating = state === 'thinking';
    const preparing = state === 'preparing';
    const speaking = state === 'speaking';

    const rotation = motion[state];
    for (let i = 0; i < angles.length; i++) {
      if (still) angles[i] = (locked[state] || [0, -8, 25])[i];
      else if (rotation) angles[i] = (angles[i] + dt * rotation[i]) % 360;
      else angles[i] = approachAngle(angles[i], locked[state][i], dt);
    }
    // Two diagrams gather around the signal, then register as one diamond.
    const gathering = calculating && !still ? (1 - Math.cos(phase / 1.55)) / 2 : 0;
    let spread = 1;
    if (calculating) spread = .88 - .13 * gathering;
    if (preparing) spread = .86;
    if (received) spread = 1.04 + .035 * gain;
    if (subdued) spread = .88;
    centered(part.frameA, angles[0], spread);
    centered(part.frameB, angles[1], spread * (preparing ? .91 : 1));
    centered(part.sweep, angles[2], received ? 1.04 + .045 * gain : 1);
    value(part.assembly, 'opacity', subdued ? .52 : 1);
    value(part.frameA, 'opacity', received ? .72 : .94);
    value(part.frameB, 'opacity', preparing ? .88 : .55);
    value(part.sweep, 'opacity', subdued ? .20 : 1);

    const breath = Math.sin(phase / 3.8);
    let size = 1;
    if (state === 'off') size = 1 + .07 * breath;
    if (state === 'waiting') size = .97 + .025 * breath + .06 * gain;
    if (received) size = .76 + .22 * gain;
    if (calculating) size = .81 - .10 * gathering;
    if (preparing) size = .88;
    if (speaking) size = 1.03 + .13 * output;
    if (subdued) size = .71;
    centered(part.core, 0, size);
    value(part.glow, 'opacity', calculating ? .65 : .83 + .17 * Math.max(output, gain));
    value(part.field, 'opacity', intro ? 1 : 0);

    const radius = calculating ? 84 : preparing ? 80 : received ? 106 : 93;
    value(part.membrane, 'd', membrane(radius, gain, t));
    value(part.membrane, 'stroke-width', 1.15 + gain * 2.8);
    value(part.membrane, 'opacity', received || state === 'waiting' ? .67 + .33 * gain : .37);
    value(part.orbit, 'r', calculating ? 90 - 7 * gathering : preparing ? 88 : 99);
    value(part.orbit, 'opacity', preparing ? .88 : .57);

    // The two rim segments physically return to paired opposite arcs before speech.
    const settle = preparing && !still ? Math.exp(-t * 3.4) : 0;
    const rimAngle = calculating ? -angles[1] : received ? angles[0] * .4 : 0;
    if (received) {
      // Leave two open parentheses around a smaller core even in a silent room.
      const separation = 10 + gain * 4;
      value(part.rimA, 'transform', 'translate(' + -separation + ' -3) rotate(-17 200 200)');
      value(part.rimB, 'transform', 'translate(' + separation + ' 3) rotate(-17 200 200)');
    } else {
      centered(part.rimA, rimAngle + 65 * settle, intro ? 1.10 : 1);
      centered(part.rimB, rimAngle - 65 * settle, intro ? 1.10 : 1);
    }
    // The registration stays locked while light continues travelling until the voice is ready.
    if (preparing && !still) {
      const travel = (t / 1.85) % 1;
      value(part.charge, 'stroke-dashoffset', 17 - 122 * travel);
      value(part.charge, 'opacity', (1 - settle) * (.28 + .72 * Math.sin(Math.PI * travel)));
    } else value(part.charge, 'opacity', 0);
    value(part.rimA, 'opacity', preparing || intro ? 1 : .79);
    value(part.rimB, 'opacity', preparing || intro ? 1 : .79);

    const rings = [part.pulseA, part.pulseB, part.pulseC];
    for (let i = 0; i < rings.length; i++) {
      const node = rings[i];
      if (calculating && i < 2 && !still) {
        const travel = (t / 1.40 + i * .5) % 1;
        ring(node, 129 - 73 * travel, .72 * Math.sin(Math.PI * travel));
      } else if (speaking && emissions[i] && !still) {
        const wave = emissions[i];
        const travel = unit((now - wave.at) / 1150);
        const strength = wave.strength;
        ring(node, 66 + (63 + 21 * strength) * (1 - (1 - travel) ** 1.45), (1 - travel) * (.39 + .57 * strength), 1.25 + strength * 1.4);
      } else if (state === 'off' && i === 0 && !still) {
        const travel = (t / 3.55 + .15) % 1;
        ring(node, 67 + 58 * travel, .50 * Math.sin(Math.PI * travel));
      } else {
        ring(node, i === 0 ? 76 : 85, still && (calculating || speaking) && i === 0 ? .70 : 0);
      }
    }
  }

  function animate(now) {
    frame = 0;
    draw(now);
    const settled = (state === 'complete' || state === 'blocked') && now - since > 1650;
    if (!settled && !reduced.matches && visible && !document.hidden) frame = requestAnimationFrame(animate);
  }

  function refresh() {
    if (!active || !part) return;
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    if (!visible || document.hidden) { previous = 0; return; }
    animate(performance.now());
  }

  async function mount() {
    if (pending || !active || part) return;
    pending = true;
    try {
      const original = await loadArtwork();
      if (!active) return;
      art = copyArtwork(original);
      part = Object.fromEntries(Array.from(art.querySelectorAll('[data-part]'), node => [node.dataset.part, node]));
      svg.replaceChildren(art);
      art.dataset.state = state;
      refresh();
    } catch {
      if (!active || svg.firstElementChild) return;
      const disc = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      for (const [name, val] of Object.entries({ cx: 200, cy: 200, r: 52, fill: '#faf9f6' })) disc.setAttribute(name, val);
      svg.append(disc);
    } finally {
      pending = false;
    }
  }

  if (typeof IntersectionObserver === 'function') {
    observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      refresh();
    });
    observer.observe(svg);
  }
  if (document.body) {
    cueObserver = new MutationObserver(refresh);
    cueObserver.observe(document.body, { attributes: true, attributeFilter: ['data-cue'] });
  }
  document.addEventListener('visibilitychange', refresh);
  reduced.addEventListener('change', refresh);
  mount();

  return {
    setState(next) {
      if (!active || !states.has(next)) return;
      if (!part) mount();
      if (next === state) return;
      state = next;
      since = performance.now();
      emissions.length = 0;
      if (next === 'speaking') emit(since, 1);
      if (next !== 'speaking') rawOutput = output = 0;
      if (next !== 'listening' && next !== 'waiting') rawInput = input = 0;
      if (art) art.dataset.state = next;
      refresh();
    },
    setInputLevel(level) {
      if (active) rawInput = unit(level);
    },
    setOutputLevel(level) {
      if (!active) return;
      const next = unit(level);
      const now = performance.now();
      const gap = now - lastEmission;
      if (state === 'speaking' && next > .11 && gap > 180 && (next > rawOutput + .065 || gap > 525)) emit(now, next);
      rawOutput = next;
    },
    destroy() {
      active = false;
      if (frame) cancelAnimationFrame(frame);
      observer?.disconnect();
      cueObserver?.disconnect();
      reduced.removeEventListener('change', refresh);
      document.removeEventListener('visibilitychange', refresh);
      svg.replaceChildren();
    },
  };
}
