// Intervals are measured from the start of one utterance to the next.
const markers = {
  '解': { url: '/assets/kai.wav', reading: 'かい。', interval: .74, start: .065, end: .3172 },
  '問': { url: '/assets/mon.wav', reading: 'もん。', interval: null, start: .065, end: .3551 },
  '了': { url: '/assets/ryo.wav', reading: 'りょう。', interval: .89, roomRelease: .375 },
  '是': { url: '/assets/ze.wav', reading: 'ぜ。', interval: .79, roomRelease: .277 },
  '否': { url: '/assets/hi.wav', reading: 'ひ。', interval: .74, roomRelease: .278 },
};
const readings = { '答': '解', 'かい': '解', 'もん': '問', 'りょう': '了', 'ぜ': '是', 'ひ': '否' };

export function openingMarker(text) {
  const word = (text || '').trim().replace(/[。．.!！?？]+$/u, '');
  const key = Object.hasOwn(readings, word) ? readings[word] : word;
  return Object.hasOwn(markers, key) ? markers[key] : null;
}
