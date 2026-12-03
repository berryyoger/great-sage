const SVG = 'http://www.w3.org/2000/svg';
let instance = 0;

function add(parent, tag, attributes = {}) {
  const node = parent.ownerDocument.createElementNS(SVG, tag);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  parent.appendChild(node);
  return node;
}

const body = 'M8 107 Q10 74 40 56 Q75 28 127 29 Q155 12 176 12 L174 25 Q188 12 203 13 L198 26 Q214 17 228 20 L222 32 Q262 37 294 64 Q313 78 325 78 Q346 58 391 43 Q406 41 402 56 L388 100 Q405 124 408 149 Q410 161 395 157 Q354 146 324 126 Q309 131 293 145 Q248 180 188 174 Q163 188 140 186 L145 174 Q119 183 110 177 L115 169 Q64 161 35 140 Q10 136 8 116 Q7 111 15 109Z';
const section = 'M-8 -67 C11 -70 30 -46 34 -13 C39 26 27 55 9 66 C-8 76 -29 59 -34 24 C-41 -13 -33 -53 -8 -67Z';
const filling = 'M-7 -47 C5 -55 20 -32 22 -13 C23 -3 29 12 21 27 C20 40 8 52 -3 51 C-18 47 -22 35 -24 19 C-30 2 -26 -19 -22 -28 C-20 -37 -15 -44 -7 -47Z';
const ease = value => { const t = Math.min(1, Math.max(0, value)); return t * t * (3 - 2 * t); };
const mix = (from, to, t) => from + (to - from) * t;

export function buildPastryCutaway(root, compact, shots = ['exterior', 'cut', 'inside']) {
  if (!shots?.length) return null;
  const id = 'pastry-' + ++instance + '-';
  const defs = add(root, 'defs');
  function gradient(name, stops, radial = false) {
    const g = add(defs, radial ? 'radialGradient' : 'linearGradient', radial
      ? { id: id + name, cx: '.37', cy: '.27', r: '.86' }
      : { id: id + name, x1: '.08', x2: '.85', y1: '0', y2: '1' });
    for (const [offset, color] of stops) add(g, 'stop', { offset, 'stop-color': color });
    return 'url(#' + id + name + ')';
  }
  const crust = gradient('crust', [[0,'#f9d08a'],[.32,'#e8a75e'],[.65,'#ca8040'],[1,'#955128']], true);
  const crumb = gradient('crumb', [[0,'#fff1c3'],[.45,'#f4d898'],[.88,'#ddaa65'],[1,'#bc7945']]);
  const paste = gradient('paste', [[0,'#ab6262'],[.34,'#884450'],[.72,'#622f3a'],[1,'#512934']], true);
  const clip = (name, tag, attrs) => add(add(defs,'clipPath',{id:id+name}),tag,attrs);
  clip('body', 'path', {d:body});
  clip('left', 'rect', {x:0, y:0, width:214.6, height:205});
  clip('right', 'rect', {x:214, y:0, width:208, height:205});
  clip('slice', 'path', {d:section});
  clip('paste', 'path', {d:filling});

  const model = add(defs, 'g', {id:id+'bake'});
  add(model, 'path', { d:body, fill:crust, stroke:'#9e5b31', 'stroke-width':4 });
  const baked = add(model,'g',{'clip-path':'url(#'+id+'body)'});
  // The two close impressions come from the rim and scale pattern of the iron mold.
  add(baked,'path',{d:body, transform:'translate(5 4) scale(.973 .945)', fill:'none',stroke:'#f4c080','stroke-width':4});
  const impress = (d, width = 3) => {
    add(baked,'path',{d,fill:'none',stroke:'#fad89b','stroke-width':width+1,transform:'translate(0 1.6)',opacity:'.78'});
    add(baked,'path',{d,fill:'none',stroke:'#9e5e36','stroke-width':width,opacity:'.85'});
  };
  impress('M84 46 Q121 78 107 114 Q99 139 69 147',3.6);
  impress('M18 110 Q34 103 42 111 Q33 115 20 116',2.4);
  add(baked,'ellipse',{cx:62,cy:82,rx:11,ry:10,fill:'#e8ae67',stroke:'#a5653a','stroke-width':2.8});
  add(baked,'circle',{cx:62,cy:82,r:4.3,fill:'#8b532e'});
  impress('M105 106 Q127 83 158 82 Q154 105 128 122 Q121 112 105 106Z M122 107l23-16 M128 111l17-14',2.4);
  for (let row = 0; row < 4; row++) {
    const y = 47 + row * 26;
    for (let col = 0; col < 5; col++) {
      const x = 126 + col * 34 + (row % 2) * 17;
      if ((x < 159 && row === 2) || (row === 3 && x > 270) || (row === 0 && x > 240)) continue;
      impress('M'+x+' '+y+'q20 1 23 15q-5 7-18 11',2.1);
    }
  }
  impress('M325 92 Q352 74 389 56 M330 101 Q358 96 384 75 M332 111 Q367 112 392 134 M334 118 Q363 132 393 148',2.8);
  impress('M125 35 Q158 36 192 33 M137 164 Q165 169 187 163',2);
  let seed = 1835;
  function rand() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
  for (let i = 0; i < 235; i++) {
    add(baked,'ellipse',{cx:rand()*410,cy:rand()*190,rx:.4+rand()*1.85,ry:.35+rand()*1.2,
      fill:i%4?'#764026':'#fff0c0',opacity:.13+rand()*.2});
  }

  const camera = add(root,'g',{'data-pastry-camera':''});
  const composition = add(camera,'g');
  const halves = ['left','right'].map(name => {
    const g = add(composition,'g',{'data-half':name});
    add(g,'use',{href:'#'+id+'bake','clip-path':'url(#'+id+name+')'});
    return g;
  });
  const face = add(halves[1],'g',{'data-section':''});
  const sliceArt = add(defs,'g',{id:id+'face'});
  add(face,'use',{href:'#'+id+'face'});
  add(sliceArt,'path',{d:section,fill:crumb,stroke:'#a86f42','stroke-width':3.5});
  const pores = add(sliceArt,'g',{'clip-path':'url(#'+id+'slice)'});
  for (let i = 0; i < 130; i++) add(pores,'ellipse',{cx:rand()*74-37,cy:rand()*140-70,
    rx:.7+rand()*2,ry:.55+rand()*2.5,fill:i%3?'#b78149':'#fff9de',opacity:.34+rand()*.37});
  add(sliceArt,'path',{d:filling,fill:paste,stroke:'#69333d','stroke-width':1.5});
  const beans = add(sliceArt,'g',{'clip-path':'url(#'+id+'paste)'});
  for (let i = 0; i < 78; i++) {
    const x=rand()*59-30, y=rand()*112-56, r=1.2+rand()*3.7;
    add(beans,'ellipse',{cx:x,cy:y,rx:r,ry:r*(.35+rand()*.48),transform:'rotate(-27 '+x+' '+y+')',
      fill:i%4?'#542736':'#c7817b',opacity:.27+rand()*.4});
  }
  const center = 'translate('+(compact?200:360)+' '+(compact?245:190)+')';
  const cross = add(root,'g',{transform:center,'data-pastry-detail':'cross-section'});
  const exhibit = add(cross,'use',{href:'#'+id+'face',transform:'rotate(-78) scale(2)'});
  const distinct = new Set(shots).size;
  let texture, ridge, interior, crumbPores;
  if (distinct<3) {
    texture=add(root,'g',{transform:center,'data-pastry-detail':'texture'});
    ridge=add(texture,'g');
    add(ridge,'path',{d:'M-133 -52 Q-40 -89 123 -54L132 48 Q35 77 -125 55Z',fill:crust,stroke:'#ac733e','stroke-width':3});
    for(let row=0;row<3;row++) for(let col=0;col<5;col++) {
      const x=-115+col*46+(row%2)*15, y=-40+row*29;
      add(ridge,'path',{d:'M'+x+' '+y+'q17 3 26 15q-6 9-21 12',fill:'none',stroke:'#98532f','stroke-width':3});
    }
    interior=add(texture,'g');
    add(interior,'path',{d:'M-129 -21 Q-111 -63 -21 -66 Q91 -70 132 -21 L116 41 Q15 73 -119 39Z',fill:crumb,stroke:'#bb8851','stroke-width':4});
    add(interior,'path',{d:'M-116 -8 Q-48 -38 -2 -31 Q80 -39 118 -14 L107 17 Q-25 56 -112 23Z',fill:paste});
    for(let i=0;i<42;i++) {
      const x=-101+rand()*197, y=-13+rand()*37;
      add(interior,'ellipse',{cx:x,cy:y,rx:2+rand()*4,ry:1+rand()*2,fill:i%2?'#63343d':'#c28581'});
    }
    if (shots.includes('inside')) {
      crumbPores = add(root,'g',{transform:center,'data-pastry-detail':'crumb'});
      add(crumbPores,'path',{d:'M-131 -36Q-71 -75 20 -61Q104 -69 134 -37L128 43Q61 75 -44 58Q-110 72 -138 32Z',fill:crumb});
      for(let i=0;i<47;i++) add(crumbPores,'ellipse',{cx:-114+rand()*227,cy:-41+rand()*78,
        rx:2+rand()*7,ry:2+rand()*4,fill:i%3?'#c69960':'#fbebc3'});
      add(crumbPores,'path',{d:'M-132 17Q-113 2 -86 9Q-63 4 -41 18Q-14 15 8 31Q19 46 44 53Q-25 62 -93 55Q-131 57 -132 17Z',fill:paste});
    }
  }
  // A low side elevation shows the shallow molded ridges without revealing
  // a filling that was never mentioned by an exterior-only answer.
  const profile=distinct<3 && shots.includes('exterior') ? add(root,'g',{transform:center,'data-pastry-detail':'edge-profile'}) : null;
  if(profile) {
    add(profile,'path',{d:'M-147 13Q-134 -10 -110 -13Q-92 -27 -73 -17Q-49 -34 -24 -20Q-3 -37 17 -22Q49 -35 70 -18Q91 -27 107 -10Q138 -9 148 11Q144 23 112 26H-112Q-140 24 -147 13Z',
      fill:crust,stroke:'#e0ad69','stroke-width':3});
    add(profile,'path',{d:'M-144 14Q-23 23 146 12',fill:'none',stroke:'#8b542e','stroke-width':3});
  }
  const poses = { exterior:[0,1], cut:[.9,1.05], inside:[1,1.6] };
  return (progress, reduced, bodyCue) => {
    const time = Math.min(1,Math.max(0,progress)) * shots.length;
    const cue = Math.max(0,Math.min(shots.length-1,Number.isInteger(bodyCue)?bodyCue:Math.floor(time)));
    const shot = shots[cue];
    const slot=distinct===1 ? Math.min(2, Math.floor(progress*3)) : distinct===2 && cue===0 && time-cue>=.55 ? 1 : 0;
    const material=slot===1?'texture':slot===2?(shot==='exterior'?'edge-profile':shot==='inside'?'crumb':'cross-section'):shot;
    const faceOn=material==='inside'||material==='cross-section';
    root.setAttribute('data-pastry-material',material);
    camera.setAttribute('display',faceOn||slot?'none':'inline');
    cross.setAttribute('display',faceOn?'inline':'none');
    texture?.setAttribute('display',material==='texture'?'inline':'none');
    profile?.setAttribute('display',material==='edge-profile'?'inline':'none');
    crumbPores?.setAttribute('display',material==='crumb'?'inline':'none');
    if (material==='texture') {
      ridge.setAttribute('display',shot==='exterior'?'inline':'none');
      interior.setAttribute('display',shot==='exterior'?'none':'inline');
    }
    if(faceOn) exhibit.setAttribute('transform','rotate('+(-78+(reduced?0:5*(1-ease(time-cue))))+') scale(2)');
    const previous = poses[shots[cue-1]] || poses.exterior, target = poses[shot] || poses.exterior;
    const t = reduced ? 1 : ease((time-cue)*1.5);
    const opened = mix(previous[0],target[0],t);
    const zoom = mix(previous[1],target[1],t);
    const scale = (compact ? .75 : 1.23)*zoom;
    const focusX = mix(202,244,opened);
    camera.setAttribute('transform','translate('+(compact?204:383)+' '+(compact?245:210)+') scale('+scale+') translate('+ -focusX +' -101)');
    halves[0].setAttribute('transform','translate('+(-37*opened)+' '+(-7*opened)+') rotate('+(-5*opened)+' 130 101)');
    halves[1].setAttribute('transform','translate('+(29*opened)+' '+(5*opened)+') rotate('+(5*opened)+' 258 101)');
    face.setAttribute('transform','translate(215 102) scale('+Math.max(.001,opened)+' 1)');
    face.setAttribute('opacity',String(ease(opened*3)));
    root.setAttribute('data-pastry-shot',shot);
  };
}
