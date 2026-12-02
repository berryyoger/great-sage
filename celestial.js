const SVG = 'http://www.w3.org/2000/svg';
const RAD = Math.PI / 180;

// Natural Earth 1:110m land (public domain), orthographic at 116°E, 24°N.
// The paths include island coasts and the visible hemisphere's curved horizon.
const land = [
  'M-43.9,-87.5 -35.8,-87.6 -32.5,-86.8 -32.4,-85.8 -34.3,-84.5 -36.3,-81 -39,-79.6 -39.6,-80 -39.2,-81.8 -42.8,-79.2 -41.3,-79.5 -41.5,-78.4 -38.8,-79.4 -38,-78.7 -35,-80.4 -34.8,-79.6 -36.2,-79.1 -36.8,-78.2 -32,-78.3 -32.6,-77.8 -30.5,-77.3 -30.2,-76.6 -28.5,-77.8 -27.7,-77 -27.2,-74.7 -24.8,-77.8 -20.8,-79.1 -20.6,-78.2 -24.4,-75 -24.8,-73.9 -27.9,-72.2 -27.8,-71.9 -25,-72.9 -21.5,-77.2 -19.5,-78.3 -20,-77.2 -18.8,-77.4 -17.8,-76.7 -16.2,-78.3 -13.5,-78.1 -12.2,-79.2 -7.8,-79.5 -4.5,-80.7 -3.5,-79.6 -2,-79.7 -0.9,-78.8 -2.8,-77 -2.5,-76.7 2,-75.6 5.5,-76.3 8.5,-73.5 8.8,-74.6 12.5,-75 11.9,-75.8 12.2,-76.3 16.8,-76.7 19.5,-75.7 22.2,-76.6 24.5,-75.5 27.5,-76.8 29,-76.4 29.1,-77 27.8,-77.8 30,-78.8 36.5,-78.4 37.2,-79.1 39,-78.9 40.9,-76.5 38.2,-76.6 37.2,-76 38.1,-75.2 37.8,-74.2 41.1,-72.8 40.1,-70 40.6,-67.2 39.2,-67.4 38.8,-66 38,-66.1 37.2,-65 37.9,-62.8 39.6,-62 41.4,-58.5 40.8,-57.2 41.5,-55.8 40.8,-55 41.4,-53.5 41.1,-52 37.9,-55 35.2,-59 34.7,-61 35.6,-62 35.6,-66.5 34.5,-68.4 34,-68.2 34.1,-65.5 32.2,-66.4 31.2,-65.5 31.2,-63 32.2,-62.2 31.8,-61.9 30,-61.1 28.3,-61.8 27.5,-60.9 22.6,-59.5 19.1,-52.5 20.5,-52.5 22,-51.5 23.8,-52.3 25.8,-51 26.2,-52.8 31.1,-46 29.7,-45.5 29.9,-43.5 31.8,-41.2 30.8,-41.4 30.2,-40.8 27.9,-47.5 26.2,-49.7 26.9,-43.8 24.8,-37.2 23.5,-34.9 22,-33.7 19.8,-33.7 17.7,-31.5 17.9,-30 15.4,-27.8 15.3,-27 18.1,-24.2 18.9,-21.8 18.5,-20.2 16.2,-18.9 15,-18.7 14.7,-19.2 14,-22.5 14.7,-23 14.1,-24 12,-24.8 12.2,-27.3 10.5,-27.8 7,-26 7.9,-28.5 7.2,-29.2 4.1,-26.5 2.3,-25.8 2.7,-24.5 4.8,-23.1 6.5,-24.1 9,-23 5.4,-20.5 4.6,-19.2 6,-18.2 8.8,-13.5 8,-11.8 9.1,-10.2 8.8,-8 7.9,-7.5 4.2,-1.1 -0,2 -8.2,4.4 -9.5,6.2 -10.3,5.8 -10.3,4.2 -12.5,3.7 -16.6,6.8 -16.6,8.5 -11.9,15.2 -11.3,18 -11.6,21 -18.8,25.8 -19.1,23.2 -21.5,22 -23,19.3 -25.5,18.3 -25.5,16.9 -26.7,17 -28.6,23 -27.5,23.8 -26.5,27 -22.2,31 -20.5,37.8 -21.8,37.6 -25.4,34.8 -26.6,32.8 -27.1,29 -29.2,25.7 -30.4,25.5 -29.2,19.8 -30.7,11 -31,10.3 -34,11.8 -35.8,11 -35.2,7.3 -36,4.5 -37.8,2.2 -38.5,-1.3 -39.7,-1.5 -40.2,-0.2 -45,-0.4 -46.2,1.6 -48.5,2.4 -53.2,5.5 -53.5,6.3 -56,6.8 -58,15.6 -59,16 -59.4,17.2 -61.8,18.7 -63,16.5 -64.9,4.2 -64.2,-5.8 -66,-5.5 -66.8,-6 -67.6,-8.2 -67,-9.5 -68.5,-12.5 -68.9,-15.5 -74.2,-17.8 -76.9,-20.8 -76.6,-23.2 -78.5,-23.3 -79.8,-27.2 -79,-31.5 -79.5,-32.3 -80.2,-32.2 -81.6,-28.5 -82.1,-24.5 -81.1,-24.2 -82.1,-21.2 -80.5,-20.2 -77.4,-22 -78.2,-18.8 -76.7,-14 -80,-11.1 -80.5,-9.6 -82.2,-8.6 -86,-8.3 -86.8,-7.3 -90.8,-7.1 -93,-7.9 -93.6,-7 -93,-3.8 -88.6,-2.2 -91.5,6 -96.8,14.2 -97.1,18.2 -93.2,34.8 -93.5,35.3 -96.6,26 -98.8,15.2 -99.9,6 -99.9,-6 -97.3,-23 -92.1,-39 -84.8,-52.8 -85.3,-50.7 -83.7,-52.2 -85.6,-45.5 -84.9,-45 -84.8,-42.5 -79.2,-48.8 -80.4,-52 -80.1,-53.8 -76.9,-58.2 -76,-58.6 -75,-57.5 -73.5,-57.2 -73.6,-53.5 -73,-52.6 -71.2,-53.5 -69.2,-59.5 -70.7,-60 -70.6,-60.5 -69.8,-61.9 -69,-62 -68.5,-64.1 -73.5,-61 -75.2,-58.7 -76.3,-59 -75.8,-60.7 -78.6,-57.5 -80.1,-56.8 -69.2,-70.8 -75.2,-64.1 -75.1,-64.8 -68.1,-73 -58.5,-81.1 -56.2,-81.8 -56,-81.2 -54,-81.2 -51.7,-82.8 -53.5,-81.9 -54.2,-81.9 -54,-82.3 -50.2,-83.4 -48.5,-85.6 -44,-87.4Z',
  'M43.7,52.8 45.1,55.5 45.2,57.4 46.2,57 47.3,57.8 47.7,62.5 50.7,63.8 51.2,65.6 52.6,66 54.2,69 53.3,72.5 51.4,75.2 44.2,82.4 39.2,84.8 37.5,84.4 36,85.4 32.8,85.4 32.1,84 30.7,83.8 31,82.9 29.8,83.3 30.8,81.7 27.8,83.5 25.8,81.6 22.5,81.1 14.8,82.6 11,84.3 5.5,84.7 2.8,85.7 1,85.8 -1.5,84.8 -0.4,83 -4.1,76.8 -4,76.2 -2.9,76.2 -4.3,74.5 -3.2,71.7 -2.8,72.1 0,70.6 8.2,68.6 11.4,64.8 12.8,65.3 12.8,64.2 17,60.9 18.5,60.6 20.5,61.6 22.2,61.6 24.2,58.4 27.6,57.2 27,56.2 27.5,55.9 32,56.8 34.5,56.2 34.6,57 33.2,58.2 32.3,60.5 39,63.1 41.7,59.2 41.9,56.8 43.5,52.9Z',
  'M14.7,-98.8 26,-96.6 35.2,-93.6 48.8,-87.3 54.5,-83.8 55.3,-83.2 50,-84.8 50.1,-84 49.2,-83.8 48.5,-82 50.9,-79.8 50.2,-79.5 50.5,-79.1 52.8,-77.5 56.1,-73.5 57,-70.1 55.3,-73.2 52.5,-76.3 51.8,-76.8 51.2,-75.2 50,-76.1 49.2,-75.5 48,-75.7 44.5,-78 43.2,-80.1 42.4,-80.2 42,-78.9 40,-79.2 39.1,-80.8 39.9,-81.2 35.6,-81.8 32,-86 33.2,-86.8 34.3,-89.5 30.2,-92 28.7,-94.5 27.2,-95 28,-94.2 26.1,-94 27.5,-92.9 23.5,-93.4 22,-94.5 22.5,-95.1 19.7,-96.2 22,-97.1 20,-97.2 18.8,-97.9 12.7,-97.2 13.3,-97.5 13,-97.9 15.5,-97.7 15.8,-98.3 14.8,-98.7Z',
  'M1.1,29.2 2,29.2 3,30.9 5.4,32 4.4,32.5 4.5,33.2 3.2,33.9 2.5,35.2 3.4,37.8 5,39 2.7,40 2.5,42 1,43 0.2,46.7 -2,47.1 -2.8,46.2 -4.8,45.6 -7,45.9 -7.5,45.2 -10,45.1 -10.6,43 -12.3,41 -12.1,38 -11.2,37.1 -8.8,37.5 -7.8,35.9 -5.5,35.4 1,29.4Z',
  'M27.6,39.8 30.8,39.8 31.7,42.8 33,43.4 36.8,40.4 47.5,41.7 49.5,42.7 49.8,43.6 52.1,44 52.3,44.8 51.2,45.2 51.5,46.2 53.5,48.1 56.1,49.2 55,49.9 52,50 49.5,47.7 47.8,47.5 45.5,48.7 45.5,49.8 44.2,50.6 41.8,50.9 39.5,49.8 36.8,50.6 38,48.8 37,46 30.2,44.4 29,45.3 27.5,43.5 29.7,42.5 28,42.6 25.2,41 27.5,39.9Z',
  'M-35.4,29.2 -31.8,29.9 -26.8,35.5 -24.8,36 -21.2,39.4 -21.6,40.8 -20.2,41.5 -19.3,43.5 -18,43.8 -17.2,44.8 -17.5,49.1 -15,49.4 -12.5,50.8 -8,50.7 -0.8,53.5 -2.5,54 -7.8,53.4 -18.4,50.5 -17.6,49.2 -19.5,48.9 -23.5,46 -28.8,38.8 -30,35.8 -31.6,34.5 -35.4,29.5Z',
  'M2.3,-99.8 13.2,-99.1 12.7,-98.8 13.8,-98.2 10.9,-98 12.2,-97.5 12,-96.7 10,-97.9 8.2,-97.8 9.5,-97.5 8.2,-97 9.5,-96.5 8.5,-95.7 -0.2,-95.7 0.8,-96.2 0.5,-96.6 -3.8,-95.8 -6.5,-94.4 -9.8,-94.8 -10.8,-94.1 -13.8,-95.4 -19.2,-96 -19.5,-96.6 -22.3,-96.5 -18,-98.4 -9,-99.6 -5.5,-99.6 2.9,-97.8 0.8,-97.3 1.2,-96.6 8.8,-98.5 2.5,-99.7Z',
  'M31.4,-32.5 32.2,-32.6 33.6,-30.5 33.2,-27.5 33.6,-22.5 32,-21.2 29.8,-20.7 28,-18.6 26.8,-20 25.9,-20 26.6,-19 26.4,-18.2 25.2,-18.1 24.5,-16.9 23.5,-17 23.4,-18 25,-19.6 21.8,-18.3 23.1,-17 22.5,-14.2 21.5,-13.6 20.8,-15.7 19.4,-17 23.2,-21.3 27.3,-22.2 28,-25.1 29,-24.7 29.8,-25.5 31.1,-27.2 31.4,-29.2 30.6,-31.2 31.2,-32.4Z',
  'M-63.8,-55.1 -66.6,-54 -68.3,-51 -69.5,-46.6 -72.4,-44.2 -72.6,-41.2 -71.5,-40.2 -70.2,-40.3 -68.7,-42.8 -68.2,-45.1 -67.5,-45.6 -66.2,-45.2 -65.7,-47.2 -66.6,-47.2 -65.6,-48.8 -65.1,-52 -63.5,-52.6 -62.5,-52.2 -60.9,-54 -61.8,-55.1 -63.5,-55.1Z',
  'M15.1,37.8 16,37.8 14.5,39.5 7.6,40 7.1,40.8 8.5,42.6 12.7,41.5 9.7,43.5 12.3,47.5 12.2,48.6 11.2,49.1 11,47.6 9.6,47.8 8.2,44.9 7.6,45.2 7.7,49 5.8,49 6,46.5 4.7,45 7,39.5 8.2,38.4 13.2,38.8 15,37.9Z',
  'M-87.8,-37.9 -92.9,-21.8 -93.6,-16 -93.2,-8.7 -91.9,-14.2 -90.9,-24.2 -87.2,-37.2 -87.6,-37.8Z',
  'M7.7,9.2 10.3,9.5 10.8,12 9.5,13.8 9.6,16.2 13.2,17.2 13.5,19.3 11.8,18.1 11.2,18.4 7.7,17.2 8,16.2 7.2,16.3 6.7,15.5 6.3,13.5 7.6,9.5Z',
  'M-42,-84.3 -47,-83.3 -49.5,-81.7 -54,-80.2 -55.2,-80.2 -55.5,-81.1 -57.5,-78.8 -57,-78 -57.5,-77.2 -56.5,-77.2 -54,-78.6 -53.5,-78.5 -53.8,-77.7 -51.2,-79.4 -50.5,-78.2 -49.8,-78.2 -49.1,-79 -49.9,-80.2 -48.8,-81.3 -45.8,-82.8 -41.8,-83.2 -40.7,-84 -41.8,-84.4Z',
  'M-90,35 -87.9,40 -85,51.4 -88.6,45.5 -90.8,39.2 -91,38 -89.9,37.2 -90,35.2Z',
  'M16.1,24.2 17.5,24.8 18.1,28.2 17.5,29.6 16.8,28.5 16.2,29 16.2,30.9 14.3,30.2 13.2,27.6 10.2,28.9 11.2,26.9 12.8,26.1 13.8,26.6 15.9,25.2 16,24.5Z',
  'M30.7,-39.5 33.8,-37.9 35,-38.5 35.8,-37 34.4,-36 34,-34.5 32,-34.8 31.5,-33 30.5,-32.8 29.6,-34.8 30.9,-36.5 30.6,-39.2Z',
  'M-57.9,17 -56.7,18.2 -55.9,20.8 -56.1,23 -56.8,23.4 -58,23.3 -58.6,22 -58.8,19.2 -58,17.1Z',
  'M-22.6,-83 -16.9,-82.8 -25.5,-81.3 -28,-79.4 -29.1,-80 -27.8,-81.6 -22.8,-82.9Z',
  'M10.1,21 12,21.2 12.8,22.5 13.7,22 13.6,23.2 12,25.4 10.8,24.2 11.7,22.8 10.2,23.1 10.1,21.2Z',
  'M-10,6.5 -8.8,6.6 -8.3,7.5 -9.5,9.1 -11,9.8 -12.3,9 -12.2,7.8 -10,6.5Z',
  'M58,39.5 59,39.4 59.1,40.2 57.5,42.3 55.8,43.6 53.2,43.2 55.8,41.6 56.8,41.8 57.9,39.8Z',
  'M8.3,-2.2 9.3,-1.8 7.5,3.2 6.5,0.8 8.2,-2.2Z',
  'M20.4,36.5 21.9,37.8 21.8,39 20.8,40 21,41 19.5,38.2 20.2,36.6Z',
  'M14.4,19.2 15.8,19.4 16.6,21.5 15.5,21.5 15.8,23 15.2,23.3 14.1,21.5 14.8,20.8 14.2,19.3Z',
  'M18.1,52.8 19.2,52.8 15.5,54.4 14.5,55.6 12.7,55.8 13.5,54.4 18,52.8Z',
  'M-17.9,-91.8 -17.1,-91.8 -16.4,-90.2 -17.8,-89.9 -18.2,-90.6 -22.3,-90.5 -18,-91.7Z',
  'M39.5,86 40,86.2 39,87.3 36.2,88.2 36.3,86.8 39.2,86.1Z',
  'M22.1,44 24.8,44.1 25.3,45 20.5,45 20.8,44.2 22,44Z',
  'M68.8,70.2 69.3,70.2 69.1,71.8 65.5,75 68.8,70.3Z',
  'M9.2,-79.8 12,-79.6 12.3,-79 10.2,-78.2 9.1,-78.8 9,-79.6Z',
  'M3.2,53 5,53.4 5.3,54 1.4,54.5 1.8,53.6 3,53.2Z',
  'M-5.5,-84.5 -4.9,-82.8 -6.2,-82.2 -7,-83 -6.8,-84 -5.8,-84.4Z',
  'M16.5,-96 19.9,-95.2 20,-94.7 18.8,-94.5 20,-94 17.8,-94.2 17.2,-94.5 18.2,-94.8 17.9,-95.5 16.5,-95.5 16.5,-96Z',
  'M5.7,22 6.1,23.2 2.2,26.5 5.6,22.2Z',
  'M-68.2,-61.6 -69,-60.8 -69,-59.7 -66.3,-61 -68,-61.7Z',
  'M56.9,37.5 58.8,37.7 60,38.6 60.1,39.5 59.8,39.8 59.2,38.7 56.8,37.8Z',
  'M11.2,53 11.8,53.2 9.5,54.1 6.6,53.8 11,53.1Z',
  'M8.1,18 9.3,18.8 8.8,20 7.4,18.5 8,18Z',
  'M69.7,57 70.8,56.9 71.8,58.2 71,58.5 69.7,57.2Z',
  'M62,40 63.7,41.2 63.5,41.9 62.7,41.8 62,40.1Z',
  'M17.2,45 19,44.8 19.4,45.2 17.8,45.8 17.2,45.2Z'
];

function node(parent, name, attributes = {}) {
  const child = parent.ownerDocument.createElementNS(SVG, name);
  for (const [key, value] of Object.entries(attributes)) child.setAttribute(key, value);
  parent.appendChild(child);
  return child;
}

function gradient(defs, id, kind, attributes, stops) {
  const paint = node(defs, kind, { id, gradientUnits: 'userSpaceOnUse', ...attributes });
  for (const [offset, color, opacity = 1] of stops) {
    node(paint, 'stop', { offset, 'stop-color': color, 'stop-opacity': opacity });
  }
  return 'url(#' + id + ')';
}

function stretchDisk(parent, fill) {
  return node(parent, 'circle', { r: 100, fill });
}

function stroke(parent, d, color, width, opacity = 1) {
  return node(parent, 'path', {
    d, fill: 'none', stroke: color, 'stroke-width': width, opacity,
    'stroke-linejoin': 'round', 'stroke-linecap': 'round'
  });
}

function sun(defs, plate, id) {
  const surface = gradient(defs, id + '-photosphere', 'radialGradient',
    { cx: -12, cy: -10, r: 121 }, [
      [0, '#fff'], [.52, '#f0f0f0'], [.83, '#cdcdcd'], [1, '#9c9c9c']
    ]);
  stretchDisk(plate, surface);

  // Short strokes follow a magnetic field around paired active regions. Angular
  // sampling avoids latitude bands and keeps the limb quieter than the center.
  let darkFilaments = '';
  let brightFilaments = '';
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < 430; i++) {
    const startRadius = 97 * Math.sqrt((i + .5) / 430);
    const theta = i * goldenAngle;
    const x = Math.cos(theta) * startRadius;
    const y = Math.sin(theta) * startRadius;
    const field = 1.6 * Math.sin(.03 * x + .019 * y) -
      1.25 * Math.cos(.023 * x - .041 * y) + .37 * Math.sin(i * 5.3);
    const length = 1.3 + 3.6 * (.5 + .5 * Math.sin(i * 1.51)) ** 2;
    const dx = length * Math.cos(field), dy = length * Math.sin(field);
    const bend = .24 + .48 * Math.sin(i * 2.3);
    const segment = 'M' + (x - dx).toFixed(1) + ' ' + (y - dy).toFixed(1) +
      'Q' + (x - dy * bend).toFixed(1) + ' ' + (y + dx * bend).toFixed(1) +
      ' ' + (x + dx).toFixed(1) + ' ' + (y + dy).toFixed(1);
    if (i % 3 === 0) brightFilaments += segment;
    else darkFilaments += segment;
  }
  stroke(plate, darkFilaments, '#797979', .48, .29);
  stroke(plate, brightFilaments, '#fff', .69, .85);

  // Against the photosphere large arched fibrils converge toward active regions.
  for (let k = 0; k < 4; k++) {
    const d = 'M' + (18 + 2*k) + ' ' + (48 - k) + 'q2 -13 13 -21t13 -25';
    stroke(plate, d, k % 2 ? '#fff' : '#777', .52, .47);
  }
  const active = node(plate, 'g', { transform: 'rotate(-18 -29 -27)' });
  for (let k = 0; k < 5; k++) {
    const h = k * 1.8;
    stroke(active, 'M-50 ' + (-21 + h) + 'q10 -21 24 -11q11 8 25 -3',
      k % 2 ? '#777' : '#fff', .8, .58);
  }
  node(active, 'ellipse', { cx: -27, cy: -31, rx: 2.6, ry: 1.15, fill: '#777' });
  node(active, 'ellipse', { cx: -20, cy: -28, rx: 1.45, ry: .75, fill: '#888' });
  node(plate, 'circle', { r: 98.9, fill: 'none', stroke: '#fbfbfb', 'stroke-width': 1.6 });
}

function project(lon, lat) {
  const phi = 24 * RAD, a = (lon - 116) * RAD, b = lat * RAD;
  const c = Math.cos(b);
  return [
    100 * c * Math.sin(a),
    100 * (Math.sin(phi) * c * Math.cos(a) - Math.cos(phi) * Math.sin(b)),
    Math.sin(phi) * Math.sin(b) + Math.cos(phi) * c * Math.cos(a)
  ];
}

function mapLine(points) {
  let path = '', penDown = false;
  for (const [lon, lat] of points) {
    const [x, y, depth] = project(lon, lat);
    if (depth < 0) {
      penDown = false;
      continue;
    }
    path += (penDown ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1);
    penDown = true;
  }
  return path;
}

let graticule;
function globeGrid() {
  if (graticule !== undefined) return graticule;
  const arcs = [];
  for (let lat = -60; lat <= 60; lat += 30) {
    const points = [];
    for (let lon = -64; lon <= 296; lon += 3) points.push([lon, lat]);
    arcs.push(mapLine(points));
  }
  for (let lon = -64; lon < 296; lon += 30) {
    const points = [];
    for (let lat = -90; lat <= 90; lat += 3) points.push([lon, lat]);
    arcs.push(mapLine(points));
  }
  graticule = arcs.join('');
  return graticule;
}

function earth(defs, plate, id) {
  const ocean = gradient(defs, id + '-sea', 'linearGradient',
    { x1: -98, y1: -32, x2: 65, y2: 30 }, [
      [0, '#848484'], [.48, '#565656'], [1, '#2b2b2b']
    ]);
  const ground = gradient(defs, id + '-land', 'linearGradient',
    { x1: -96, y1: -25, x2: 76, y2: 24 }, [
      [0, '#d8d8d8'], [.55, '#b6b6b6'], [1, '#747474']
    ]);
  stretchDisk(plate, ocean);
  node(plate, 'path', {
    d: land.join(''), fill: ground, 'fill-rule': 'evenodd', stroke: '#d4d4d4',
    'stroke-width': .48, 'stroke-linejoin': 'round'
  });
  stroke(plate, globeGrid(), '#e4e4e4', .41, .37);
  // A column of low sun leaves the Pacific hemisphere in shade.
  const shade = gradient(defs, id + '-dusk', 'linearGradient',
    { x1: -16, y1: -40, x2: 82, y2: 6 }, [
      [0, '#111', 0], [.56, '#111', .2], [.81, '#101010', .46], [1, '#0d0d0d', .65]
    ]);
  stretchDisk(plate, shade);
  node(plate, 'circle', { r: 99.4, stroke: '#d8d8d8', 'stroke-width': 1.05, fill: 'none', opacity: .62 });
}

// A small, deliberately spaced set stays legible when the moon is a diagram marker.
const craters = [
  [-61,-42,14],[-80,-15,7.6],[-52,2,10.7],[-45,-68,6.5],[-20,-62,9.7],
  [9,-70,5],[-27,-35,4.1],[-9,-24,6.4],[13,-42,4.8],[26,-12,9.2],
  [53,-37,12],[67,-23,4.6],[-68,33,9.8],[-48,47,5],[-28,29,13.3],
  [-16,42,3.1],[2,64,9.1],[17,49,4.6],[40,49,9.4],[67,30,7.1],
  [-45,71,5.8],[15,80,4.2],[-14,5,3.4],[-4,17,2.1],[45,12,3.2]
];

function moon(defs, plate, id) {
  const surface = gradient(defs, id + '-regolith', 'radialGradient',
    { cx: -70, cy: -28, r: 171 }, [
      [0, '#c7c7c7'], [.48, '#a2a2a2'], [.78, '#606060'], [1, '#383838']
    ]);
  stretchDisk(plate, surface);
  const maria = [
    'M-73 -36C-74 -53 -54 -63 -42 -55C-34 -49 -34 -40 -23 -38C-18 -33 -27 -24 -39 -26C-53 -23 -68 -26 -73 -36Z',
    'M-6 -47C7 -58 25 -53 28 -39C31 -32 40 -35 44 -25C47 -16 34 -9 23 -14C15 -26 5 -20 -4 -30C-8 -34 -11 -43 -6 -47Z',
    'M-63 6C-58 -2 -45 -6 -39 -1C-32 7 -39 17 -47 19C-58 25 -66 17 -63 6Z',
    'M2 6C13 -3 28 4 31 15C31 23 20 28 12 22C3 21 -2 14 2 6Z'
  ];
  node(plate, 'path', { d: maria.join(''), fill: '#515151', opacity: .31 });
  const craterFill = gradient(defs, id + '-crater', 'linearGradient',
    { x1: -1, y1: 0, x2: 1, y2: 0 }, [
      [0, '#323232', .67], [.6, '#444', .34], [1, '#e1e1e1', .24]
    ]);
  for (const [x, y, r] of craters) {
    const radialCompression = Math.sqrt(Math.max(.13, 1 - (x*x + y*y) / 10000));
    const angle = Math.atan2(y, x) / RAD;
    const bowl = node(plate, 'g', {
      transform: 'translate(' + x + ' ' + y + ') rotate(' + angle.toFixed(1) + ') scale(' +
        (r * radialCompression).toFixed(2) + ' ' + r + ')'
    });
    node(bowl, 'circle', { r: 1, fill: craterFill, stroke: '#737373', 'stroke-width': .08 });
    // Two tapering ridges, one illuminated and one inside the bowl.
    stroke(bowl, 'M-.9 -.34A.96 .96 0 0 1 .53 -.78', '#ddd', .1, .75);
    stroke(bowl, 'M.83 .2A.78 .78 0 0 1 -.04 .81', '#4b4b4b', .09, .65);
  }
  const shade = gradient(defs, id + '-night', 'linearGradient',
    { x1: -40, y1: -35, x2: 79, y2: 5 }, [
      [0, '#101010', 0], [.54, '#121212', .17], [.85, '#101010', .58], [1, '#101010', .83]
    ]);
  stretchDisk(plate, shade);
  node(plate, 'circle', { r: 99.5, fill: 'none', stroke: '#bbb', 'stroke-width': .78, opacity: .65 });
}

const painters = { earth, sun, moon };

// Bake the angular detail once; only exposure, the camera and the foreground
// lunar limb move during the shot. A narrow bright base feeds curved streamers.
async function bakeCorona(doc) {
  const canvas = doc.createElement('canvas');
  const size = 640;
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d');
  if (!context) return '';
  const image = context.createImageData(size, size);
  const bands = new Float32Array(512);
  let seed = 42861;
  for (let i = 0; i < bands.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    bands[i] = seed / 4294967296;
  }
  function noise(angle, scale, offset) {
    const phase = angle * scale;
    const base = Math.floor(phase);
    const f = phase - base, blend = f * f * (3 - 2 * f);
    return bands[(base % scale + offset) & 511] * (1 - blend) +
      bands[((base + 1) % scale + offset) & 511] * blend;
  }
  const radius = size / 5.2;
  for (let y = 0; y < size; y++) {
    // The camera reaches the corona late in the answer. Build it in slices
    // during the alignment shot without stalling audio-driven animation.
    if (y % 32 === 0) await new Promise(resolve => setTimeout(resolve, 0));
    for (let x = 0; x < size; x++) {
      const dx = (x + .5 - size / 2) / radius, dy = (y + .5 - size / 2) / radius;
      const r = Math.hypot(dx, dy);
      if (r < .95 || r >= 2.6) continue;
      const h = Math.max(0, r - 1);
      const a = Math.atan2(dy, dx);
      const bend = (1 - Math.exp(-3.5 * h)) * (.23 * Math.sin(2 * a + .7) +
        .095 * Math.sin(6 * a - .42) + .033 * Math.sin(11 * a - h));
      // Periodic sampling keeps the far limb seamless. High frequencies
      // describe individual threads, low frequencies the fan they belong to.
      const theta = (a + bend) / (2 * Math.PI) + 1;
      const ray = .32 * noise(theta, 128, 17) + .68 * noise(theta, 512, 39);
      const fine = Math.pow(ray, 2.1);
      const fan = Math.pow(.5 + .5 * Math.cos(2 * a + .47 + .42 * Math.sin(3 * a)), 2);
      const sheets = .18 + 1.6 * noise(theta, 16, 3) ** 2 + .42 * noise(theta, 48, 65);
      const polar = Math.exp(-h * 9) * (.78 + .63 * fine);
      const sweep = Math.exp(-h * (2.2 + 3.7 * (1 - fan))) * (.37 + .88 * fine) * (.25 + 1.7 * fan) * sheets;
      const inner = Math.exp(-h * 42) * (1.36 + .46 * noise(theta, 128, 117));
      const radiance = inner + polar + sweep;
      const edgeFade = Math.min(1, (2.6 - r) * 2.7);
      const pixel = 4 * (x + size * y);
      image.data[pixel] = 226 + 29 * Math.exp(-h * 5);
      image.data[pixel + 1] = 237 + 13 * Math.exp(-h * 5);
      image.data[pixel + 2] = 252 - 24 * Math.exp(-h * 5);
      image.data[pixel + 3] = 255 * (1 - Math.exp(-radiance)) * edgeFade;
    }
  }
  context.putImageData(image, 0, 0);
  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
  return blob ? URL.createObjectURL(blob) : '';
}

let coronaPlate;
export function coronaTexture(doc) {
  return coronaPlate ??= bakeCorona(doc).catch(() => '');
}

/** Append a reusable SVG group centered on the origin, with radius 100. */
export function makeCelestialPlate(defs, kind, id) {
  if (!Object.hasOwn(painters, kind)) throw new RangeError('Unknown celestial body: ' + kind);
  const clipId = id + '-disc';
  const clip = node(defs, 'clipPath', { id: clipId, clipPathUnits: 'userSpaceOnUse' });
  node(clip, 'circle', { r: 100 });
  const plate = node(defs, 'g', { id, 'clip-path': 'url(#' + clipId + ')' });
  painters[kind](defs, plate, id);
  // Film plates have a transparent margin: the sphere is 417 of 450 px.
  // Leave the vector underneath until the detailed surface arrives.
  const half = 100 * 450 / 417;
  node(plate, 'image', { href: '/assets/' + kind + '.png', x: -half, y: -half, width: 2 * half, height: 2 * half });
}
