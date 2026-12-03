import { captionPageBreaks } from './speech-dynamics.js';

// Find how much of the translation fits before each page boundary. Reading
// the rendered lines also accounts for mobile wrapping and Korean word breaks.
function printedBreaks(element, pageCount, pageHeight) {
  const node = element.firstChild;
  if (node?.nodeType !== Node.TEXT_NODE || pageCount < 2) return [];
  const range = document.createRange();
  const top = element.getBoundingClientRect().top - element.scrollTop;
  const cuts = [];
  let first = 0;
  for (let page = 1; page < pageCount; page++) {
    const edge = top + pageHeight * page;
    let lo = first, hi = node.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      range.setStart(node, mid);
      range.setEnd(node, mid + 1);
      const box = range.getBoundingClientRect();
      if (box.top + box.height / 2 < edge) lo = mid + 1;
      else hi = mid;
    }
    cuts.push(lo / node.length);
    first = lo;
  }
  return cuts;
}

export function mountCaptions(element) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const segmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('ko', {granularity:'grapheme'}) : null;
  let progress = 0, page = -1, height = 0, overflow = 0;
  let pauses = [], breaks = [], letters = [], visible = 0;

  function paint(position) {
    progress = Math.max(0, Math.min(1, position));
    let next = 0;
    while (next < breaks.length && progress >= breaks[next]) next++;
    if (page !== next) {
      element.scrollTop = Math.min(next * height, overflow);
      page = next;
    }
    if (letters.length) {
      // Leave the completed line up long enough to read. Keep the full text
      // in one live-region update while only the visible letters change.
      const count = reduced.matches || overflow > 1 ? letters.length :
        Math.min(letters.length, 1 + Math.floor(progress / .72 * letters.length));
      while (visible < count) letters[visible++].classList.remove('caption-pending');
      while (visible > count) letters[--visible].classList.add('caption-pending');
    }
  }
  function measure() {
    height = element.clientHeight;
    overflow = Math.max(0, element.scrollHeight - height);
    const count = height ? Math.max(1, Math.ceil((element.scrollHeight - 1) / height)) : 1;
    breaks = captionPageBreaks(count, pauses, printedBreaks(element, count, height));
    page = -1;
    paint(progress);
  }
  new ResizeObserver(measure).observe(element);
  reduced.addEventListener('change', () => paint(progress));

  return {
    paint,
    set(text, quiet = [], dialogue = false) {
      pauses = quiet;
      progress = visible = 0;
      letters = [];
      if (dialogue && text && text.length <= 60 && !reduced.matches) {
        const parts = segmenter ? Array.from(segmenter.segment(text), part => part.segment) : Array.from(text);
        letters = parts.map(part => {
          const letter = document.createElement('span');
          letter.className = 'caption-pending';
          letter.textContent = part;
          return letter;
        });
        element.replaceChildren(...letters);
      } else element.textContent = text;
      measure();
    },
  };
}
