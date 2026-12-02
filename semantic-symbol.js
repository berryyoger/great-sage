// All artwork is authored here. Answer data selects a symbol by name.
const symbols = {
  wave: {
    detail: 'M-10 2 Q-7 -7 -4 2 T2 2 T8 2',
    motion: 'wave',
  },
  particles: {
    base: 'M-9 4h.15 M-3 -5h.15 M3 6h.15 M9 -3h.15',
    detail: 'M-6 -1h.15 M1 1h.15 M6 -7h.15',
    dots: true, motion: 'compress',
  },
  rays: {
    base: 'M-9 0h6',
    detail: 'M-1 0 9 -6 M-1 0h11 M-1 0l10 6',
  },
  droplet: {
    base: 'M0 -9 C-1 -5 -6 0 -6 3 A6 6 0 0 0 6 3 C6 0 1 -5 0 -9Z',
    detail: 'M-3 2q-.5 3 2 4',
  },
  cloud: {
    base: 'M-6 5a4 4 0 0 1-1-8 5.5 5.5 0 0 1 10-1 4.7 4.7 0 1 1 3 9Z',
    detail: 'M-2 2H5',
  },
  leaf: {
    base: 'M-6 6Q-10 -5 8 -9Q9 6 -6 6Z',
    detail: 'M-8 9 4 -4 M-1 2v-4 M-1 2h4',
  },
  thermometer: {
    base: 'M-2 2v-9a2 2 0 0 1 4 0v9a4 4 0 1 1-4 0Z M5 -6h3 M5 -2h2',
    detail: 'M0 5v-8',
  },
  clock: {
    base: 'M0 -8.5a8.5 8.5 0 1 1 0 17 8.5 8.5 0 1 1 0-17Z M0 0l-3-2',
    detail: 'M0 0v-6', motion: 'sweep',
  },
  storage: {
    base: 'M-8 -5a8 3 0 1 1 16 0 8 3 0 1 1-16 0Z M-8 -5v11c0 4 16 4 16 0V-5',
    detail: 'M-8 1c0 4 16 4 16 0',
  },
  signal: {
    base: 'M-8 7h.2',
    detail: 'M-7 2a5 5 0 0 1 5 5 M-7 -2a9 9 0 0 1 9 9 M-7 -6A13 13 0 0 1 6 7',
  },
  document: {
    base: 'M-7 -9h9l5 5V9H-7Z M2 -9v5h5',
    detail: 'M-4 0h8 M-4 4h6',
  },
};

export function buildNodeSymbol(parent, name) {
  if (!Object.hasOwn(symbols, name)) return null;
  const { base, detail, dots, motion } = symbols[name];
  const ns = 'http://www.w3.org/2000/svg';
  const group = parent.ownerDocument.createElementNS(ns, 'g');
  group.setAttribute('data-symbol', name);
  group.setAttribute('aria-hidden', 'true');
  group.setAttribute('fill', 'none');
  group.setAttribute('stroke', '#eee5d7');
  group.setAttribute('stroke-width', dots ? '2.8' : '1.55');
  group.setAttribute('stroke-linecap', 'round');
  group.setAttribute('stroke-linejoin', 'round');
  parent.appendChild(group);

  function path(d) {
    const node = group.ownerDocument.createElementNS(ns, 'path');
    node.setAttribute('d', d);
    group.appendChild(node);
    return node;
  }
  if (base) path(base);
  const accent = path(detail);
  accent.setAttribute('stroke', '#efcf9d');
  if (!motion) {
    accent.setAttribute('pathLength', '1');
    accent.setAttribute('stroke-dasharray', '1');
  }
  return (progress, reduced) => {
    const t = reduced ? 1 : Math.max(0, Math.min(1, progress));
    const pulse = reduced ? 0 : Math.sin(t * 2 * Math.PI);
    if (motion === 'compress') accent.setAttribute('transform', 'scale(' + (1 - .32 * pulse) + ' 1)');
    else if (motion === 'wave') accent.setAttribute('transform', 'translate(' + (1.6 * pulse) + ' 0) scale(1 ' + (1 + .3 * pulse) + ')');
    else if (motion === 'sweep') accent.setAttribute('transform', 'rotate(' + (t * 48) + ')');
    else accent.setAttribute('stroke-dashoffset', String(.58 * (1 - t)));
  };
}
