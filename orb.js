const artworkURL = new URL('./assets/prism.svg', import.meta.url);
const states = new Set(['off', 'waiting', 'listening', 'thinking', 'speaking']);
let source;
let nextInstance = 0;

function loadArtwork() {
  if (!source) {
    source = fetch(artworkURL).then(async response => {
      if (!response.ok) throw new Error('프리즘 SVG를 불러오지 못했습니다.');
      const file = new DOMParser().parseFromString(await response.text(), 'image/svg+xml');
      if (file.documentElement.localName !== 'svg' || file.querySelector('parsererror')) {
        throw new Error('프리즘 SVG를 읽지 못했습니다.');
      }
      return file.documentElement;
    }).catch(error => {
      source = undefined;
      throw error;
    });
  }
  return source;
}

function copyArtwork(original) {
  const artwork = document.importNode(original, true);
  artwork.removeAttribute('id');
  // Fragment identifiers are document-wide, even inside separate inline SVGs.
  const prefix = `sage${++nextInstance}-`;
  for (const element of artwork.querySelectorAll('[id]')) {
    element.id = prefix + element.id;
  }
  for (const element of artwork.querySelectorAll('[fill],[stroke],[clip-path]')) {
    for (const name of ['fill', 'stroke', 'clip-path']) {
      const value = element.getAttribute(name);
      if (value?.startsWith('url(#')) element.setAttribute(name, value.replace('url(#', `url(#${prefix}`));
    }
  }
  artwork.setAttribute('width', '100%');
  artwork.setAttribute('height', '100%');
  artwork.setAttribute('aria-hidden', 'true');
  artwork.setAttribute('data-prism-mounted', '');
  return artwork;
}

export function mountOrb(svg) {
  if (svg?.localName !== 'svg') return { setState() {}, destroy() {} };

  let alive = true;
  let artwork;
  let state = 'off';
  let inView = true;
  let loading = false;

  function syncVisibility() {
    if (!artwork) return;
    const hidden = document.hidden || !inView || getComputedStyle(svg).visibility === 'hidden';
    artwork.toggleAttribute('data-prism-paused', hidden);
  }

  async function mount() {
    if (loading || artwork || !alive) return;
    loading = true;
    try {
      const original = await loadArtwork();
      if (!alive) return;
      artwork = copyArtwork(original);
      artwork.setAttribute('data-prism-state', state);
      svg.replaceChildren(artwork);
      syncVisibility();
    } catch {
      // The standalone vector remains available if DOMParser or inline mounting
      // is unavailable. A later state transition can retry the interactive copy.
      if (alive && !svg.firstElementChild) {
        const fallback = document.createElementNS('http://www.w3.org/2000/svg', 'use');
        fallback.setAttribute('href', artworkURL.href + '#sp-standalone');
        fallback.setAttribute('width', '100%');
        fallback.setAttribute('height', '100%');
        svg.append(fallback);
      }
    } finally {
      loading = false;
    }
  }

  const observer = typeof IntersectionObserver === 'function' ? new IntersectionObserver(([entry]) => {
    inView = entry.isIntersecting;
    syncVisibility();
  }) : null;
  const views = new MutationObserver(syncVisibility);
  observer?.observe(svg);
  views.observe(document.body, { attributes: true, attributeFilter: ['data-view'] });
  document.addEventListener('visibilitychange', syncVisibility);
  mount();

  return {
    setState(next) {
      if (!alive || !states.has(next)) return;
      state = next;
      if (!artwork) { mount(); return; }
      artwork.setAttribute('data-prism-state', state);
      syncVisibility();
    },
    destroy() {
      alive = false;
      observer?.disconnect();
      views.disconnect();
      document.removeEventListener('visibilitychange', syncVisibility);
      svg.replaceChildren();
    },
  };
}
