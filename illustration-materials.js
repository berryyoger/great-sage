// A nearly solid rectangle is useful for a book or a wall, but not for a
// fruit or a bird. Only substitute when all of the authored layers are boxy.
function boxCoverage(path) {
  if (/[CQ]/.test(path)) return 0;
  let x = 0, y = 0;
  const pts = [];
  for (const part of path.match(/[MLHVZ][^MLHVZ]*/g) || []) {
    const cmd = part[0];
    if (cmd === 'Z') continue;
    if (cmd === 'M' && pts.length) return 0;
    const numbers = (part.slice(1).match(/[-+]?\d*\.?\d+/g) || []).map(Number);
    for (let j = 0; j < numbers.length;) {
      if (cmd !== 'V') x = numbers[j++];
      if (cmd !== 'H') y = numbers[j++];
      pts.push([x, y]);
    }
  }
  if (pts.length < 3) return 0;
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  const box = (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys));
  if (!box) return 0;
  const area = pts.reduce((total, [px, py], i) => {
    const next = pts[(i + 1) % pts.length];
    return total + px * next[1] - py * next[0];
  }, 0);
  return Math.abs(area) / (2 * box);
}

const pome = 'M49 25 C40 23 33 17 23 22 C6 28 9 50 15 68 C20 82 29 94 41 90 C47 88 51 87 57 90 C69 96 79 84 85 68 C93 48 95 30 82 23 C70 16 59 23 52 25 Q50 26 49 25Z';
const pear = 'M45 17 C36 18 39 31 31 42 C22 53 10 60 12 73 C13 88 29 95 49 94 C70 95 87 85 87 70 C87 55 71 47 65 35 C58 19 57 14 49 17Z';
const round = 'M50 17 C70 16 86 29 89 48 C94 69 78 89 58 92 C35 97 14 84 10 62 C5 39 23 18 45 17Z';
const peach = 'M49 24 C38 17 23 17 15 28 C3 46 12 65 26 77 C35 85 48 92 51 94 C55 89 70 85 81 73 C93 59 95 37 83 25 C73 16 61 17 49 24Z';
const kiwi = 'M19 34 C27 21 50 15 67 20 C86 25 94 42 89 59 C84 78 64 89 43 88 C21 87 8 74 10 57 Q11 44 19 34Z';
const stroke = (path, fill, width = .8, opacity = 1) => ({ path, fill, width, opacity });
const plate = (path, fill, transform) => ({ path, fill, transform });
const inset = 'translate(50 54) scale(.934) translate(-50 -54)';
const pip = 'M0 -6 C-1 -3 -4 1 -3 4 C-1 7 3 5 3 2 C3 -1 1 -4 0 -6Z';

function profile(subject) {
  if (!subject) return null;
  const n = subject.name + ' ' + (subject.pictograph || '');
  if (/나무|줄기|가지|꽃|음료|주스|파이|잼|케이크|상자|봉지/.test(subject.name)) return null;
  if (/사과|능금|apple\b|🍎|🍏/iu.test(n)) return { type: 'pome', outline: pome, skin: /청사과|풋사과|초록|녹색|🍏/u.test(n) ? '#84aa4d' : '#bd443c', flesh: '#f8eac8' };
  if (/서양배|동양배|배나시|asian pear|\bpear\b|🍐|^배(?:\s|의|를|$)/iu.test(n)) {
    const western = /서양배|🍐|western/i.test(n);
    return { type: 'pome', outline: western ? pear : round, skin: western ? '#a1af57' : '#c29a58', flesh: '#f5e9c9' };
  }
  if (/복숭아|살구|자두|peach|apricot|plum|🍑/iu.test(n)) return { type: 'stone', outline: peach, skin: /자두|plum/iu.test(n) ? '#895276' : '#ed9476', flesh: '#fbd79a' };
  if (/오렌지|감귤|귤|레몬|라임|자몽|orange|lemon|lime|grapefruit|🍊|🍋/iu.test(n)) {
    const lime = /라임|lime/iu.test(n), lemon = /레몬|lemon|🍋/iu.test(n);
    return { type: 'citrus', outline: round, skin: lime ? '#91ad44' : lemon ? '#ecc24d' : '#e9973a',
      flesh: lime ? '#c9d887' : lemon ? '#f2d777' : /자몽|grapefruit/iu.test(n) ? '#e78770' : '#f8ac56' };
  }
  if (/키위|kiwi|🥝/iu.test(n)) return { type: 'kiwi', outline: kiwi, skin: '#937450', flesh: '#b4ca69' };
  if (/아보카도|avocado|🥑/iu.test(n)) return { type: 'avocado', outline: pear, skin: '#52664a', flesh: '#ceda88' };
  return null;
}

function fruitLayers(f, inside) {
  const { type, outline, skin, flesh } = f;
  const layers = [plate(outline, skin)];
  if (inside) {
    layers.push(plate(outline, type === 'citrus' ? '#fff0c9' : flesh, inset));
    if (type === 'pome') {
      layers.push(stroke('M50 27 Q47 40 49 54 M50 66 Q53 79 51 88', '#c5a16a', 1.05),
        plate('M49 48 Q43 39 37 47 C35 52 43 63 50 72 C56 63 66 53 62 47 Q58 41 51 49Z', '#e9cf9b'),
        stroke('M39 46 Q36 52 47 62 M60 46 Q64 50 54 63', '#ad8a60', .7),
        plate(pip, '#704531', 'translate(43.6 54) rotate(-29)'), plate(pip, '#573c30', 'translate(56.3 54) rotate(29)'),
        stroke('M42 52 Q41 55 44 58 M57 52 Q57 55 55 57', '#b99569', .7),
        stroke('M22 46 Q19 60 29 72 M27 77l3 2 M77 40l2 4', '#fff5dc', 1.2));
    } else if (type === 'stone' || type === 'avocado') {
      layers.push(plate(type === 'stone' ? 'M50 34 C43 40 34 46 34 57 C34 68 43 75 50 78 C62 74 69 66 66 55 C64 46 57 41 50 34Z' :
        'M49 43 C34 43 27 56 31 70 C35 84 58 88 68 73 C77 59 65 44 53 43Z', '#98623e'));
      layers.push(type === 'stone' ? stroke('M48 40 Q40 48 44 58 Q48 68 49 72 M55 43 Q64 55 54 67 M39 51l2 6 M58 56l-2 5', '#62472e', 1.35) :
        stroke('M36 58 C37 51 43 47 49 47 M36 66l1 3', '#cc9b68', 1.3));
    } else if (type === 'citrus') {
      for (let i = 0; i < 9; i++) {
        const rotate = 'rotate(' + i * 40 + ' 50 55)';
        layers.push(plate('M49 51 Q42 40 39 26 Q47 22 59 25 Q55 39 51 51Z', flesh, rotate),
          { ...stroke('M48 31l2 12 M54 29l-2 8', '#fff1bb', .65), transform: rotate });
      }
    } else if (type === 'kiwi') {
      layers.push(plate('M36 52 Q40 44 53 42 C64 41 68 47 63 55 Q56 65 43 65 Q32 62 36 52Z', '#e8e9a4'));
      for (let i = 0; i < 16; i++) {
        const a = i * Math.PI / 8, x = 50 + 22 * Math.cos(a), y = 54 + 17 * Math.sin(a);
        layers.push(plate(pip, '#413e30', 'translate(' + x + ' ' + y + ') rotate(' + (i * 22.5 + 90) + ') scale(.34)'));
      }
    }
  } else {
    // A single curved blade of reflected light follows the peel; tiny pores
    // are inked into it instead of placed in a separate diagram.
    layers.push(stroke(outline === pear ? 'M40 34 Q37 45 27 54 Q24 57 23 61' : 'M21 47 C22 37 27 31 34 29', '#fff4d4', 2.15, .55),
      stroke('M23 60h.2 M27 65h.2 M24 69h.2 M30 70h.2 M71 68h.2 M75 63h.2 M70 75h.2 M76 57h.2 M72 73h.2', '#f0d3a0', 1, .68));
    if (type === 'stone') layers.push(stroke('M52 27 C58 39 58 60 53 80', '#bf705c', 1.3));
  }
  if (type === 'pome' || type === 'stone') {
    const dy = outline === pome || outline === peach ? 0 : -7;
    layers.push(plate('M48 26 C49 21 51 14 55 8 L59 9 Q52 18 52 26Z', '#775137', 'translate(0 ' + dy + ')'));
    if (!inside) layers.push(plate('M54 17 Q63 3 77 8 Q70 22 54 17Z', '#71864a', 'translate(0 ' + dy + ')'),
      { ...stroke('M55 17 Q65 12 72 10', '#b2b475', .8), transform: 'translate(0 ' + dy + ')' });
  }
  return layers;
}

export function isPictograph(value) {
  return typeof value === 'string' && value.length <= 32 &&
    /^(?:\p{Extended_Pictographic}[\uFE0F\uFE0E\p{Emoji_Modifier}]*(?:\u200D\p{Extended_Pictographic}[\uFE0F\uFE0E\p{Emoji_Modifier}]*)*|\p{Regional_Indicator}{2})$/u.test(value);
}

export function fruitExterior(subject) {
  const fruit = profile(subject);
  return fruit ? { type: fruit.type + '-exterior', shapes: fruitLayers(fruit, false) } : null;
}

function leafArtwork() {
  // The two faces share one curved midrib. Veins branch toward the tip
  // and terminate at the edge of the same blade that holds the drop.
  function point(t, side = 0) {
    const span = 23 * Math.pow(Math.max(0, Math.sin(Math.PI * t)), .88);
    const width = side * span * (side < 0 ? 1.04 : .93);
    return (11 + 83 * t - .61 * width).toFixed(2) + ' ' +
      (18 + 56 * t + 10 * t * t + .79 * width).toFixed(2);
  }
  function margin(side) {
    const points = [];
    for (let k = 1; k <= 36; k++) {
      const t = k / 36;
      points.push(point(t, side * (k % 2 ? 1.01 : .97)));
    }
    return points;
  }
  const start = 'M' + point(0) + 'L', top = margin(-1), bottom = margin(1);
  const outline = start + [...top, ...bottom.slice(0, -1).reverse()].join('L') + 'Z';
  const midrib = 'Q52.5 46 11 18Z';
  let veins = '', branches = '';
  for (const side of [-1, 1]) {
    for (let i = 0; i < 8; i++) {
      const t = .06 + i * .105 + (side < 0 ? .02 : 0);
      const reach = Math.min(.97, t + .15);
      veins += 'M' + point(t) + 'Q' + point(t + .07, side * .4) + ' ' + point(reach, side * .98);
      for (let j = 1; j < 4; j++) {
        const v = j / 4, start = t + (reach - t) * v;
        branches += 'M' + point(start, side * v) + 'Q' + point(start + .042, side * v) + ' ' +
          point(Math.min(.99, start + .079), side * (v + .12));
      }
    }
  }
  return { type: 'leaf', shapes: [
    plate(outline, '#56815c'), plate(start + bottom.join('L') + midrib, '#3d7053'), plate(start + top.join('L') + midrib, '#65975f'),
    { ...stroke(veins, '#254b3a', .85, .57), transform: 'translate(0 .42)' },
    stroke(branches, '#c0c799', .25, .54), stroke(veins, '#c3c994', .59, .76),
    stroke('M4 12 Q15 20 22 26', '#a5a774', 1.9),
    plate('M11 17.4 Q53 46 94 84 Q55 49 11 19.4Z', '#cfcd99'),
  ] };
}

export function selectArtwork(subject, shell, pairedExterior = false) {
  const { shapes, name, pictograph } = subject;
  const basic = { type: 'generated', shapes: shapes.map(({ path, fill }) => ({ path, fill })) };
  const looksBoxy = shapes.length && boxCoverage(shapes[0].path) > .94 &&
    shapes.slice(1).every(s => boxCoverage(s.path) > .78);
  const inside = Boolean(shell) || /단면|반으로 자른|반쪽|과육|속살|내부|심지|cross.section/iu.test(name);
  // The stored plates show whole bodies with a specific illumination.
  // A phase, ray, orbit, core or shadow needs its own authored silhouette.
  if (!inside) {
    const whole = name.trim().toLowerCase().replace(/\s+(?:전체|본체|모습|원반)$/u, '');
    const body = { '태양': 'sun', 'sun': 'sun', '달': 'moon', 'moon': 'moon', '지구': 'earth', 'earth': 'earth' };
    if (Object.hasOwn(body, whole)) return { type: 'celestial', image: '/assets/' + body[whole] + '.png' };
    if (/^(?:물방울|빗방울|이슬방울|맺힌 물방울|water drop|water droplet|raindrop|droplet)$/iu.test(whole) && shapes.length <= 1) {
      const outline = shapes.length && !looksBoxy ? shapes[0].path :
        'M50 8 C45 29 19 49 23 65 C23 90 74 96 79 65 C82 46 59 23 50 8Z';
      return { type: 'water', shapes: [plate(outline, '#749ba8')] };
    }
  }
  const fruit = profile(subject) || (inside ? profile(shell) : null);
  if (!inside && shapes.length <= 1 && /^(?:잎|잎사귀|나뭇잎|나무 잎|leaf)$/iu.test(name.trim())) {
    return leafArtwork();
  }
  if (shapes.length && !looksBoxy && !(fruit && (inside || pairedExterior || shapes.length < 3))) return basic;
  if (shapes.length && /(?:^|\s|교과|그림|동화)책|벽돌|문서|도마|창문|카드|상자|깃발|모니터|화면|휴대폰|스마트폰|키보드|현관문|직사각|사각형|네모|큐브|book|brick|document|screen|window/iu.test(name)) return basic;
  if (/씨앗|씨(?:들)?(?:$|\s*(?:한 알|여러 알|확대|모습|외형))|\bseeds?\b/iu.test(name) && !/단면|과육|심지/.test(name)) {
    return { type: 'seed', shapes: [plate('M47 12 C43 26 21 40 22 61 C20 80 37 91 53 88 C78 83 86 62 74 42 Q62 24 47 12Z', '#795039'),
      stroke('M46 23 C45 37 29 48 30 64 Q31 76 38 78', '#be9470', 2.1)] };
  }
  if (fruit?.type === 'pome' && /심지|씨방/.test(name) && !shell && !/과육|단면/.test(name)) {
    return { type: 'seed-chamber', shapes: [
      plate('M48 10 Q52 22 57 33 C72 35 79 44 72 58 C66 69 57 74 53 89 Q50 95 48 87 C46 76 35 73 28 59 C22 46 29 35 40 33 Q44 23 45 11Z', '#e8c995'),
      stroke('M46 17 Q44 34 40 38 Q31 44 35 54 M60 38 Q72 44 65 57 M50 66Q50 77 52 82', '#b58f64', 1.3),
      plate(pip, '#694630', 'translate(39 51) rotate(-25) scale(1.4)'),
      plate(pip, '#65412c', 'translate(60 51) rotate(25) scale(1.4)'),
    ] };
  }
  if (fruit) return { type: fruit.type + (inside ? '-section' : '-exterior'), shapes: fruitLayers(fruit, inside) };
  const wholeFruit = /[🍇🍈🍉🍊🍋🍌🍍🥭🍎🍏🍐🍑🍒🍓🫐🥥🥑]/u;
  if (isPictograph(pictograph) && (!inside || (!wholeFruit.test(pictograph) && pictograph !== shell?.pictograph))) {
    return { type: 'pictograph', pictograph };
  }
  return shapes.length && !shell ? basic : { type: 'unavailable', shapes: [] };
}
