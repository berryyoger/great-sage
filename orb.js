// The transparent plate is an original studio render of a double-terminated
// optical crystal. Its three colour channels were traced at different indices
// of refraction. Draw it as one object so even the still pose keeps the optics.
const prismURL = new URL('./assets/sage-prism.webp', import.meta.url).href;
const states = {
  off:       { speed: 0,    lift: 0,      light: 1,    arc: 0.78 },
  waiting:   { speed: 0.46, lift: 0.001,  light: 1.01, arc: 0.85 },
  listening: { speed: 0.66, lift: -0.011, light: 1.06, arc: 1.15 },
  thinking:  { speed: 1.12, lift: -0.006, light: 1.03, arc: 1.04 },
  speaking:  { speed: 0.82, lift: -0.004, light: 1.07, arc: 0.95 },
};

function bloom(ctx, x, y, radiusX, radiusY, colour, alpha) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(radiusX, radiusY);
  const light = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  light.addColorStop(0, `rgba(${colour},${alpha})`);
  light.addColorStop(0.35, `rgba(${colour},${alpha * 0.48})`);
  light.addColorStop(1, `rgba(${colour},0)`);
  ctx.fillStyle = light;
  ctx.fillRect(-1, -1, 2, 2);
  ctx.restore();
}

function orbit(ctx, phase, strength, near) {
  ctx.save();
  ctx.rotate(-0.25 + Math.sin(phase * 0.32) * 0.018);
  const line = ctx.createLinearGradient(-0.43, 0, 0.43, 0);
  const stops = near
    ? [[0, 0.01], [0.13, 0.13], [0.35, 0.11], [0.50, 0.03], [0.85, 0.05], [1, 0]]
    : [[0, 0.04], [0.15, 0.13], [0.49, 0.018], [0.78, 0.13], [1, 0.035]];
  for (const [offset, opacity] of stops) {
    line.addColorStop(offset, `rgba(196,207,223,${opacity * strength})`);
  }
  ctx.beginPath();
  ctx.ellipse(0, 0, 0.433, 0.086, 0, near ? 0 : Math.PI, near ? Math.PI : 2 * Math.PI);
  ctx.strokeStyle = line;
  ctx.lineWidth = 0.0011;
  ctx.stroke();
  ctx.restore();
}

export function mountOrb(canvas) {
  const ctx = canvas?.getContext('2d');
  if (!ctx) return { setState() {}, destroy() {} };
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const plate = new Image();
  const pose = { ...states.off };
  let state = 'off';
  let width = 0, height = 0;
  let phase = 0, last = 0, frame = 0;
  let visible = true, alive = true;
  let shown = true;

  function draw() {
    if (!alive || !width || !height) return;
    const unit = Math.min(width, height);
    const aspect = plate.naturalHeight ? plate.naturalWidth / plate.naturalHeight : 0.45;
    const h = 0.745;
    const w = h * aspect;
    const sway = reduced.matches ? 0 : Math.sin(phase * 0.46);
    const float = reduced.matches ? 0 : Math.sin(phase * 0.80) * 0.0045;
    ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.translate(width / 2, height / 2);
    ctx.scale(unit, unit);

    // A faint reflection on the black field locates the suspended lower point.
    bloom(ctx, 0.011, 0.407, 0.15, 0.012, '153,167,192', 0.029 * pose.light);
    ctx.translate(0, -0.008 + pose.lift + float);
    bloom(ctx, 0, -0.006, 0.267, 0.407, '137,153,179', 0.054 * pose.light);
    orbit(ctx, phase, pose.arc, false);
    if (plate.naturalWidth) {
      ctx.save();
      ctx.rotate(sway * 0.014);
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(plate, -w / 2, -h / 2, w, h);
      if (pose.light > 1.001) {
        // Lift the reflections without tinting the dark faces.
        ctx.globalCompositeOperation = 'screen';
        ctx.globalAlpha = (pose.light - 1) * 1.8;
        ctx.drawImage(plate, -w / 2, -h / 2, w, h);
      }
      ctx.restore();
    }
    orbit(ctx, phase, pose.arc, true);
  }

  function animate(now) {
    frame = 0;
    if (!alive || !visible || !shown || document.hidden) return;
    const dt = last ? Math.min((now - last) / 1000, 0.08) : 0;
    if (last && now - last < 32) { frame = requestAnimationFrame(animate); return; }
    last = now;
    const target = states[state];
    const blend = reduced.matches ? 1 : 1 - Math.exp(-4.2 * dt);
    let settling = false;
    for (const key of Object.keys(target)) {
      pose[key] += (target[key] - pose[key]) * blend;
      if (Math.abs(target[key] - pose[key]) > 0.0001) settling = true;
    }
    if (!reduced.matches) phase += dt * pose.speed;
    draw();
    if (!reduced.matches && (state !== 'off' || settling)) frame = requestAnimationFrame(animate);
  }

  function refresh() {
    cancelAnimationFrame(frame);
    frame = 0;
    last = 0;
    shown = getComputedStyle(canvas).visibility !== 'hidden';
    if (alive && visible && shown && !document.hidden) frame = requestAnimationFrame(animate);
  }

  function resize() {
    const bounds = canvas.getBoundingClientRect();
    width = bounds.width;
    height = bounds.height;
    if (!width || !height) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const pixelsX = Math.round(width * dpr), pixelsY = Math.round(height * dpr);
    if (canvas.width !== pixelsX || canvas.height !== pixelsY) {
      canvas.width = pixelsX;
      canvas.height = pixelsY;
    }
    draw();
  }

  const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(resize) : null;
  const inView = typeof IntersectionObserver === 'function' ? new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    refresh();
  }) : null;
  const view = new MutationObserver(refresh);
  view.observe(document.body, { attributes: true, attributeFilter: ['data-view'] });
  observer?.observe(canvas);
  inView?.observe(canvas);
  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', refresh);
  reduced.addEventListener('change', refresh);
  plate.onload = () => { draw(); refresh(); };
  plate.src = prismURL;
  resize();
  refresh();

  return {
    setState(next) {
      if (!alive || next === state || !Object.hasOwn(states, next)) return;
      state = next;
      refresh();
    },
    destroy() {
      alive = false;
      cancelAnimationFrame(frame);
      view.disconnect();
      observer?.disconnect();
      inView?.disconnect();
      plate.onload = null;
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', refresh);
      reduced.removeEventListener('change', refresh);
    },
  };
}
