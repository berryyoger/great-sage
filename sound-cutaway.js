const SVG = 'http://www.w3.org/2000/svg';
const TAU = 2 * Math.PI;
let serial = 0;

function make(parent, tag, attrs = {}) {
  const el = parent.ownerDocument.createElementNS(SVG, tag);
  for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, String(value));
  parent.append(el);
  return el;
}

const path = (parent, d, fill, attrs) => make(parent, 'path', { d, fill, ...attrs });
const circle = (parent, cx, cy, r, fill) => make(parent, 'circle', { cx, cy, r, fill });
const group = (parent, attrs) => make(parent, 'g', attrs);
const clamp = value => Math.min(1, Math.max(0, value));
function ease(x) { const t = clamp(x); return t * t * (3 - 2 * t); }

function makePaints(defs, prefix) {
  function gradient(name, tag, attrs, stops) {
    const id = prefix + '-' + name;
    const grad = make(defs, tag, { id, ...attrs });
    for (const [offset, color, opacity = 1] of stops) {
      make(grad, 'stop', {offset, 'stop-color': color, 'stop-opacity': opacity});
    }
    return 'url(#' + id + ')';
  }
  const across = { x1: 0, y1: 0, x2: 1, y2: 0 };
  const diagonal = { x1: 0, y1: 0, x2: .9, y2: 1 };
  return {
    cabinet: gradient('walnut','linearGradient',diagonal,[[0,'#cc8854'],[.32,'#965b39'],[1,'#432a28']]),
    face: gradient('baffle','linearGradient',diagonal,[[0,'#4e5658'],[.34,'#2e373c'],[1,'#192329']]),
    rim: gradient('metal','linearGradient',diagonal,[[0,'#d5c4a9'],[.18,'#666d70'],[.45,'#303337'],[.74,'#a69785'],[1,'#4d4a47']]),
    cone: gradient('cone','radialGradient',{cx:'.54',cy:'.52',r:'.55'},[[0,'#362c29'],[.42,'#945c36'],[.74,'#d39655'],[.9,'#be8145'],[1,'#755038']]),
    dome: gradient('dust-cap','radialGradient',{cx:'.32',cy:'.24',r:'.81'},[[0,'#f4d399'],[.35,'#ce975e'],[.72,'#98603b'],[1,'#4e3530']]),
    coil: gradient('coil','linearGradient',across,[[0,'#654141'],[.38,'#f6bd7d'],[.78,'#bb7553'],[1,'#734341']]),
    membrane: gradient('paper','linearGradient',diagonal,[[0,'#efd39a'],[.4,'#bd8651'],[1,'#6a5146']]),
    skin: gradient('outer-ear','linearGradient',diagonal,[[0,'#eac59d'],[.38,'#ce927a'],[.72,'#a56561'],[1,'#643f49']]),
    tissue: gradient('ear-section','linearGradient',across,[[0,'#c78e7b'],[.48,'#995e5d'],[1,'#70444e']]),
    ambience: gradient('air','radialGradient',{},[[0,'#437480',.22],[.67,'#294451',.095],[1,'#15232f',0]]),
  };
}

function buildCabinet(parent, defs, paints, id) {
  // One oblique face holds both drivers. The cone travels on its depth axis.
  const side = 'M-122 -104 Q-123 -110 -117 -108 L-49 -90 V112 L-117 94 Q-122 92 -122 86Z';
  path(parent, 'M-120 -107 -24 -132 49 -113 -49 -89Z', '#ce9b6e', {stroke:'#e4b683','stroke-width':1.3});
  path(parent, side, paints.cabinet, {stroke:'#835c48','stroke-width':1.7});
  const clip = make(defs, 'clipPath', {id:id+'-veneer'});
  path(clip, side, '#fff');
  const grain = group(parent, {'clip-path':'url(#'+id+'-veneer)',stroke:'#4e342e','stroke-width':.8,opacity:.36});
  for (let i = 0; i < 18; i++) {
    const x = -125 + i * 4.7;
    path(grain, 'M'+x+' -117 q'+(2+i%3)+' 52 0 106 t2 125','none');
  }
  const face = group(parent, {transform:'matrix(.72 -.16 0 1 0 0)'});
  make(face,'rect',{x:-68,y:-102,width:136,height:204,rx:5,fill:paints.face,stroke:'#8c887e','stroke-width':2.5});
  make(face,'rect',{x:-63,y:-97,width:126,height:194,rx:3,fill:'none',stroke:'#a6a299','stroke-opacity':.23});
  const woofer = group(face,{transform:'translate(0 23)'});
  circle(woofer,0,0,59,'#11191c'); circle(woofer,0,0,55.8,paints.rim);
  circle(woofer,0,0,53.1,'#252b2b'); circle(woofer,0,0,48,'#10191c');
  circle(woofer,0,0,44.8,'#454441');
  const cone = group(woofer,{'data-diaphragm':'whole'});
  circle(cone,0,0,42.4,paints.cone);
  for (const r of [37,34.5,32,29.5]) make(cone,'circle',{r,fill:'none',stroke:'#674b39','stroke-width':.85,opacity:.52});
  circle(cone,0,0,15.7,'#553d30'); circle(cone,0,0,14.5,paints.dome);
  for (const angle of [0,.25,.5,.75]) {
    const a = (angle + .125) * TAU;
    const x = 53.6 * Math.cos(a), y = 53.6 * Math.sin(a);
    circle(woofer,x,y,1.8,'#c7b89b');
    path(woofer,'M'+(x-.8)+' '+(y+.6)+'l1.6 -1.2','none',{stroke:'#423c34','stroke-width':.75});
  }
  const tweeter = group(face,{transform:'translate(0 -59)'});
  circle(tweeter,0,0,25,paints.rim); circle(tweeter,0,0,23,'#20292c'); circle(tweeter,0,0,16,'#424747');
  circle(tweeter,0,0,11.5,'#272e31'); circle(tweeter,0,0,8.8,paints.dome);
  return cone;
}

function buildDriver(parent, paints) {
  // The section exposes the stationary basket and magnet behind the flexible cone.
  path(parent,'M-91 -28H-61L-50 -40H-31V-21H-16V21H-31V40H-50L-61 28H-91Z',
    '#525d63',{stroke:'#adb1aa','stroke-width':1.6});
  path(parent,'M-91 -25H-69V25H-91Z','#27353d');
  path(parent,'M-51 -35H-37V-19H-51ZM-51 19H-37V35H-51Z','#a4abad');
  for (const sign of [-1,1]) {
    const arm = group(parent,{transform:'scale(1 '+sign+')'});
    path(arm,'M-49 -35 -30 -44 51 -85 72 -85 72 -76 58 -76 -31 -32Z','#56646b',{stroke:'#a4a9a5','stroke-width':1.4});
    path(arm,'M-25 -44 42 -79 48 -78 -28 -38Z','#8c9695');
    path(arm,'M66 -88H79V-76H66Z','#d6b993');
  }
  const moving = group(parent,{'data-diaphragm':'section'});
  path(moving,'M-43 -13H1V13H-43Z',paints.coil,{stroke:'#ddaa7b','stroke-width':1.2});
  for (let i=0; i<7; i++) path(moving,'M'+(-39+i*4.5)+' -12v24','none',{stroke:'#77493d','stroke-width':1.3});
  path(moving,'M-1 -13Q31 -31 60 -71Q65 -82 72 -78L69 -72Q67 -76 63 -68Q36 -25 5 -8Z',paints.membrane,{stroke:'#e8b87c','stroke-width':1.4});
  path(moving,'M-1 13Q31 31 60 71Q65 82 72 78L69 72Q67 76 63 68Q36 25 5 8Z',paints.membrane,{stroke:'#d59c67','stroke-width':1.4});
  path(moving,'M0 -13C16 -15 27 -8 28 0C26 8 16 15 0 13C7 5 7 -5 0 -13Z',paints.dome,{stroke:'#edc790','stroke-width':1.8});
  return moving;
}

function buildEar(parent, paints) {
  // The canal is a dark opening through the section. Its slanted end is the drum.
  path(parent,'M-17 -66C10 -84 37 -68 52 -45C71 -23 99 -22 125 -27L140 -14L131 49Q92 62 55 52Q25 42 11 64C-2 72 -23 60 -27 38Z',
    paints.tissue,{stroke:'#b57a6d','stroke-width':1.8});
  path(parent,'M-15 -59C-36 -66 -54 -41 -52 -7C-50 22 -39 59 -22 79C-15 88 -1 88 4 77Q14 60 4 40Q-1 28 10 17L22 2Q26 -9 15 -18C20 -51 3 -68 -15 -59Z',
    paints.skin,{stroke:'#e0b39a','stroke-width':2.5});
  path(parent,'M-36 4Q-42 -39 -23 -47Q-4 -57 6 -32M-36 16Q-36 39 -23 52',
    'none',{stroke:'#b27666','stroke-width':4});
  path(parent,'M-27 5C-28 -14 -21 -26 -12 -22Q-2 -18 -5 -5Q-13 7 -6 20Q-5 27 -10 33',
    'none',{stroke:'#83585b','stroke-width':5});
  path(parent,'M-6 -6C18 2 40 -15 65 -11Q88 -7 112 -12L115 17Q89 25 65 17Q41 11 20 21Q3 26 -9 15Z',
    '#362d37',{stroke:'#e8b093','stroke-width':2.7});
  path(parent,'M13 15Q39 0 64 6T103 9','none',{stroke:'#816565','stroke-width':1.1});
  const drum = group(parent,{'data-diaphragm':'ear'});
  path(drum,'M111 -12Q100 2 113 18Q119 18 120 14L118 -13Z','#e6c4a2',{stroke:'#f7daba','stroke-width':1.8});
  path(drum,'M115 2q10 -4 15 -1l6 -9','none',{stroke:'#b59883','stroke-width':3.3});
  return drum;
}

function airField(parent, left, right, center, spread, count, trackParticle = false) {
  const dx = (right - left) / (count - 1);
  const columns = [];
  const track = trackParticle ? group(parent,{stroke:'#ccac77','stroke-width':1.1,opacity:.65}) : null;
  for (let col = 0; col < count; col++) {
    const column = group(parent,{'data-air-column':col});
    const rest = left + dx * col;
    const half = spread * (.53 + .47 * Math.sin(Math.PI * (col+.5) / count));
    for (let row = -4; row <= 4; row++) {
      const jitter = Math.sin(2.7*col + 4.13*row);
      const x = rest + dx * .10 * jitter;
      const y = center + row * half / 4 + Math.sin(col*1.79 + row*3.31) * half * .065;
      const r = 1.15 + .9 * (.5 + .5 * Math.cos(row*2.42-col*.76));
      if (track && row === 0 && col === Math.floor(count*.47)) {
        // A single traced particle makes the small local excursion visible
        // while consecutive compression bands move through the medium.
        path(track,'M'+(x-dx)+' '+y+'h'+(2*dx),'none');
        circle(column,x,y,3.1,'#ffe4ac');
        make(column,'circle',{cx:x,cy:y,r:5.4,fill:'none',stroke:'#dfb781','stroke-width':1.1});
      } else make(column,'circle',{cx:x,cy:y,r,opacity:.47 + .5 * (1 - Math.abs(row)/5)});
    }
    columns.push(column);
  }
  return cycles => {
    // Columns oscillate about fixed positions. The density maximum travels to the right.
    for (let i=0; i<count; i++) {
      const angle = TAU * (i / 8 - cycles);
      const shift = dx * 1.0 * Math.sin(angle);
      const density = (1 - Math.cos(angle)) / 2;
      const col = columns[i];
      col.setAttribute('transform','translate('+shift.toFixed(2)+' 0)');
      col.setAttribute('fill','rgb('+Math.round(129+105*density)+' '+Math.round(166+51*density)+' '+Math.round(182-12*density)+')');
    }
  };
}

export function buildSoundCutaway(root, compact = false, shots) {
  const plan = Array.isArray(shots) && shots.length ? shots.map(s => ['source','medium','ear'].includes(s) ? s : 'medium') : ['source','medium','medium'];
  const width = compact ? 400 : 720, cy = compact ? 269 : 210;
  const id = 'sound-section-'+ ++serial;
  const defs = make(root,'defs');
  const paints = makePaints(defs,id);
  const layers = {};
  const paint = {};
  function shot(name) {
    const layer = group(root,{'data-sound-view':name});
    layers[name] = layer;
    make(layer,'ellipse',{cx:width*.55,cy,rx:width*.53,ry:compact?168:162,fill:paints.ambience});
    return layer;
  }
  if (plan.includes('source')) {
    const layer = shot('source');
    const x = compact ? 180 : 320, scale = compact ? 1.03 : 1.16;
    const field = airField(layer,x+42*scale,width-17,cy+16,compact?41:67,compact?13:24);
    const cabinet = group(layer,{transform:'translate('+x+' '+cy+') scale('+scale+')'});
    const cone = buildCabinet(cabinet,defs,paints,id);
    paint.source = cycles => {
      field(cycles);
      cone.setAttribute('transform','translate('+(-2.8*Math.sin(TAU*cycles)).toFixed(2)+' 0)');
    };
  }
  if (plan.includes('medium')) {
    const layer = shot('medium');
    const x = compact ? 74 : 175, scale = compact ? 1.08 : 1.38;
    const field = airField(layer,x+57*scale,width-16,cy,compact?87:106,compact?22:33,true);
    const driver = group(layer,{transform:'translate('+x+' '+cy+') scale('+scale+')'});
    const diaphragm = buildDriver(driver,paints);
    paint.medium = cycles => {
      field(cycles);
      diaphragm.setAttribute('transform','translate('+(-4.1*Math.sin(TAU*cycles)).toFixed(2)+' 0)');
    };
  }
  if (plan.includes('ear')) {
    const layer = shot('ear');
    const scale = compact ? 1.04 : 1.3;
    const x = width - (compact ? 146 : 214);
    const field = airField(layer,compact?22:88,x-40*scale,cy,compact?52:79,compact?18:28);
    const receiver = group(layer,{transform:'translate('+x+' '+cy+') scale('+scale+')'});
    const drum = buildEar(receiver,paints);
    paint.ear = cycles => {
      field(cycles);
      drum.setAttribute('transform','translate('+(2.3*Math.sin(TAU*(cycles-.375))).toFixed(2)+' 0)');
    };
  }
  const distinctViews = new Set(plan).size;
  const needsStudies = distinctViews < 3;
  let study, samples, trace, point, title;
  if (needsStudies) {
    study = group(root, { transform:'translate('+width/2+' '+cy+')', 'data-acoustic-study':'' });
    const half = compact ? 142 : 230;
    path(study,'M'+-half+' 0H'+half,'none',{stroke:'#7d9099','stroke-width':1});
    path(study,'M'+-half+' -80v160','none',{stroke:'#7d9099','stroke-width':1});
    samples = Array.from({length:29}, (_,i) => {
      const x = (i/28*2-1)*half;
      return { x, mark:circle(study,x,0,compact?3:4,'#ebce93') };
    });
    trace = path(study,'','none',{stroke:'#aacbd1','stroke-width':2.4});
    point = circle(study,0,0,5,'#e2c297');
    title = make(study,'text',{x:0,y:111,'text-anchor':'middle',fill:'#d9ddde','font-size':compact?17:19});
  }
  return (progress = 0, reduced = false, bodyCue) => {
    const time = clamp(Number.isFinite(progress) ? progress : 0) * plan.length;
    const cue = Number.isInteger(bodyCue) && bodyCue >= 0 && bodyCue < plan.length ? bodyCue : Math.min(plan.length-1,Math.floor(time));
    const active = plan[cue], prev = plan[Math.max(0,cue-1)];
    const fraction = clamp(time-cue);
    const mix = reduced || prev === active ? 1 : ease(fraction/.15);
    const cycles = reduced ? .19 : time * 1.75;
    root.setAttribute('data-sound-shot',active);
    const material = distinctViews===1 ? Math.min(2,Math.floor(clamp(progress)*3)) :
      distinctViews===2 && cue===0 && fraction>=.55 ? 2 : 0;
    root.setAttribute('data-sound-material',material===1?'displacement':material===2?'motion-trace':active);
    study?.setAttribute('display',material ? 'inline' : 'none');
    for (const [name,layer] of Object.entries(layers)) {
      const opacity = material ? 0 : name === active ? mix : name === prev ? 1-mix : 0;
      layer.setAttribute('opacity',String(opacity));
      layer.setAttribute('visibility',opacity > 0 ? 'visible' : 'hidden');
      if (opacity > 0) paint[name](cycles);
    }
    if (!material) return;
    const air = active === 'medium', moving = active === 'ear' ? '고막' : '진동판';
    const half = samples.at(-1).x;
    const value = (x, phase) => Math.sin(TAU*(x/half - phase)) * 56;
    let d='';
    if (material === 1) {
      title.textContent = air ? '공기 입자의 압축과 팽창' : moving+'의 왕복 운동';
      for (const [i,{x,mark}] of samples.entries()) {
        const visible = air || (i>8 && i<20);
        mark.setAttribute('display', visible ? 'inline' : 'none');
        if (air) mark.setAttribute('cx',x+.075*half*Math.sin(TAU*(x/half-cycles)));
        else {
          mark.setAttribute('cx', .16*half*Math.sin(TAU*cycles)*Math.sin(Math.PI*(i-8)/12));
          mark.setAttribute('cy',(i-14)*11);
        }
      }
      trace.setAttribute('d',''); point.setAttribute('visibility','hidden');
      return;
    }
    for (const {mark} of samples) mark.setAttribute('display','none');
    // A time series at one fixed observation point complements the spatial diagram.
    title.textContent = air ? '한 지점의 압력 변화' : '시간에 따른 '+moving+'의 변위';
    for (let i=0;i<=96;i++) {
      const x=(i/48-1)*half;
      d+=(i?'L':'M')+x.toFixed(2)+' '+value(x,cycles).toFixed(2);
    }
    trace.setAttribute('d',d);
    point.setAttribute('visibility','visible');
    point.setAttribute('cy',value(0,cycles));
  };
}
