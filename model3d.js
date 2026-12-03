import {buildRadial,buildSweep} from './model3d-shapes.js';

// Model dimensions are full XYZ extents; the world is right-handed with Y up.
// Project the actual surfaces into a depth buffer, including inside a torus.
const SVG = 'http://www.w3.org/2000/svg';
const TAU = 2 * Math.PI;
const radians = Math.PI / 180;
const kinds = new Set(['box','wedge','cylinder','cone','torus','ellipsoid','lathe','sweep','radial']);
const actions = new Set(['show','orbit','rotate','spin','highlight','separate','approach','section']);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const ease = t => t * t * (3 - 2 * t);
const dot = (a,b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
const minus = (a,b) => [a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const cross = (a,b) => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const unit = a => { const m = Math.hypot(...a) || 1; return a.map(v => v/m); };
const identity = [1,0,0,0,1,0,0,0,1];
const views = {threeQuarter:[26,17], front:[0,0], side:[90,0], back:[180,0], top:[0,90]};

function rotation(axis, angle) {
  const c = Math.cos(angle), s = Math.sin(angle);
  if (axis === 'x') return [1,0,0,0,c,-s,0,s,c];
  if (axis === 'z') return [c,-s,0,s,c,0,0,0,1];
  return [c,0,s,0,1,0,-s,0,c];
}

function multiply(a,b) {
  return a.map((_,i) => {
    const r = i - i%3, c = i%3;
    return a[r]*b[c] + a[r+1]*b[c+3] + a[r+2]*b[c+6];
  });
}

function apply(m, v) {
  const [x,y,z] = v;
  return [m[0]*x+m[1]*y+m[2]*z, m[3]*x+m[4]*y+m[5]*z, m[6]*x+m[7]*y+m[8]*z];
}

function valid(scene) {
  const bounded = (v,min,max) => Number.isFinite(v) && v >= min && v <= max;
  const triple = (v,min,max) => Array.isArray(v) && v.length === 3 && v.every(n => bounded(n,min,max));
  const profile = p => Array.isArray(p) && p.length >= 2 && p.length <= 12 &&
    p.every((v,i) => Array.isArray(v) && v.length === 2 && bounded(v[0],0,1) &&
      bounded(v[1],-1,1) && (!i || v[1] >= p[i-1][1])) && p.some(v => v[0] > 0) && p[0][1] < p.at(-1)[1];
  const spine = (p,minRadius) => Array.isArray(p) && p.length>=2 && p.length<=12 &&
    p.every((v,i)=>Array.isArray(v) && v.length===4 && triple(v.slice(0,3),-1,1) && bounded(v[3],minRadius,1) &&
      (!i || Math.hypot(...minus(v,p[i-1]))>1e-5));
  const part = p => p && kinds.has(p.shape) && triple(p.at,-3,3) && triple(p.size,.04,6) &&
    triple(p.rotate,-180,180) && /^#[0-9a-f]{6}$/i.test(p.color) && (p.shape !== 'lathe' || profile(p.profile)) &&
    (p.shape !== 'sweep' || (spine(p.spine,p.worldScale===true ? .025/3 : .025) && typeof p.hollow==='boolean')) &&
    (p.shape !== 'radial' || (Number.isInteger(p.blades) && bounded(p.blades,3,16)));
  if (!scene || !Array.isArray(scene.objects) || !scene.objects.length || scene.objects.length > 6 ||
      !scene.objects.every(o => o && Array.isArray(o.parts) && o.parts.length >= 1 && o.parts.length <= 16 && o.parts.every(part))) return false;
  const index = n => Number.isInteger(n) && n >= 0 && n < scene.objects.length;
  return Array.isArray(scene.shots) && scene.shots.length >= 1 && scene.shots.length <= 5 &&
    scene.cueCount === scene.shots.length && scene.shots.every(s => s && actions.has(s.action) && index(s.subject) && index(s.other));
}

function meshOf(part, segments) {
  const {shape:kind,profile}=part;
  const vertices = [], normals = [], faces = [], shades=[];
  function vertex(point, normal, shade=1) {
    vertices.push(point); normals.push(normal); shades.push(shade); return vertices.length-1;
  }
  function triangle(a,b,c) {
    const n = cross(minus(vertices[b],vertices[a]),minus(vertices[c],vertices[a]));
    if (dot(n,n) < 1e-16) return;
    if (dot(n,normals[a]) < 0) faces.push(a,c,b); else faces.push(a,b,c);
  }
  function disk(y, radius, sign) {
    if (!radius) return;
    const normal = [0,sign,0], center = vertex([0,y,0],normal), ring = [];
    for (let j=0;j<segments;j++) {
      const a = j*TAU/segments;
      ring.push(vertex([Math.cos(a)*radius,y,Math.sin(a)*radius],normal));
    }
    for (let j=0;j<segments;j++) triangle(center,ring[j],ring[(j+1)%segments]);
  }
  if (kind === 'box' || kind === 'wedge') {
    const points = [[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]].map(p=>p.map(x=>x*.5));
    const sides = kind === 'box' ? [[0,3,2,1],[4,5,6,7],[0,4,7,3],[1,2,6,5],[0,1,5,4],[3,7,6,2]]
      : [[0,2,1],[4,5,6],[0,1,5,4],[1,2,6,5],[0,4,6,2]];
    for (const side of sides) {
      const [a,b,c] = side.map(i=>points[i]);
      const normal = unit(cross(minus(b,a),minus(c,a)));
      const ids = side.map(i=>vertex(points[i],normal));
      for (let j=1;j+1<ids.length;j++) triangle(ids[0],ids[j],ids[j+1]);
    }
  } else if (kind === 'ellipsoid' || kind === 'torus') {
    const sphere = kind === 'ellipsoid', bands = Math.ceil(segments/2);
    const rings = [];
    for (let i=0;i<=bands;i++) {
      const b = sphere ? Math.PI*(i/bands-.5) : TAU*i/bands;
      const cb = Math.cos(b), sb = Math.sin(b);
      const radius = sphere ? .5*cb : .36+.14*cb;
      const ring = [];
      for (let j=0;j<segments;j++) {
        const a = TAU*j/segments, ca = Math.cos(a), sa = Math.sin(a);
        const normal = sphere ? [ca*cb,sb,sa*cb] : unit([ca*cb/.14,sb/.5,sa*cb/.14]);
        ring.push(vertex([ca*radius,.5*sb,sa*radius],normal));
      }
      rings.push(ring);
    }
    for (let i=0;i<bands;i++) for (let j=0;j<segments;j++) {
      const k=(j+1)%segments, low=rings[i], high=rings[i+1];
      triangle(low[j],high[j],high[k]); triangle(low[j],high[k],low[k]);
    }
  } else if (kind==='sweep') {
    buildSweep(part,segments,vertex,triangle);
  } else {
    if (kind==='radial') buildRadial(part.blades,segments,vertex,triangle);
    const outline = kind === 'lathe' ? profile : kind==='radial' ?
      [[.17,-1],[.225,-.8],[.225,.54],[.20,.78],[.115,.97],[.02,1]] :
      [[1,-1],[kind === 'cone'?0:1,1]];
    const slopes=outline.slice(1).map(([r,y],i)=>unit([y-outline[i][1],outline[i][0]-r,0]));
    function bandNormal(i,adjacent) {
      const current=slopes[i], next=slopes[adjacent];
      // Soft profile transitions average normals. Flat shelves and shoulders
      // keep the intentional line where their slope changes abruptly.
      if (!next || current[0]===0 || next[0]===0 || dot(current,next)<.74) return current;
      return unit([current[0]+next[0],current[1]+next[1],0]);
    }
    for (let i=1;i<outline.length;i++) {
      const [r0,y0]=outline[i-1], [r1,y1]=outline[i], ring0=[], ring1=[];
      if (r0 === r1 && y0 === y1) continue;
      const from=bandNormal(i-1,i-2), to=bandNormal(i-1,i);
      for (let j=0;j<segments;j++) {
        const angle=TAU*j/segments, x=Math.cos(angle), z=Math.sin(angle);
        ring0.push(vertex([r0*x*.5,y0*.5,r0*z*.5],[from[0]*x,from[1],from[0]*z]));
        ring1.push(vertex([r1*x*.5,y1*.5,r1*z*.5],[to[0]*x,to[1],to[0]*z]));
      }
      for (let j=0;j<segments;j++) {
        const k=(j+1)%segments;
        triangle(ring0[j],ring1[j],ring1[k]); triangle(ring0[j],ring1[k],ring0[k]);
      }
    }
    disk(outline[0][1]*.5,outline[0][0]*.5,-1);
    disk(outline.at(-1)[1]*.5,outline.at(-1)[0]*.5,1);
  }
  const box=bounds();
  for (const p of vertices) include(box,p);
  return {vertices,normals,faces,shades,meshCenter:midpoint(box),span:minus(box.hi,box.lo)};
}

function bounds() { return {lo:[Infinity,Infinity,Infinity], hi:[-Infinity,-Infinity,-Infinity]}; }
function include(box,p) {
  for (let i=0;i<3;i++) { box.lo[i]=Math.min(box.lo[i],p[i]); box.hi[i]=Math.max(box.hi[i],p[i]); }
}
const midpoint = box => box.lo.map((n,i)=>(n+box.hi[i])*.5);

function prepare(objects) {
  const count = objects.reduce((sum,o)=>sum+o.parts.length,0);
  const complexity = objects.flatMap(o=>o.parts).reduce((total,p)=>total+
    (p.shape==='sweep' ? p.spine.length*(p.hollow?2:1)/3 : p.shape==='radial' ? p.blades/3 : 1),0);
  const segments = complexity>128 ? 10 : count>32 || complexity>48 ? 18 : count>12 ? 24 : 36;
  const templates = new Map();
  return objects.map(object => {
    const box=bounds(), partBoxes=[], vertices=[], normals=[], faces=[], colors=[];
    for (const part of object.parts) {
      const partBox=bounds();
      const key=JSON.stringify([part.shape,part.profile,part.spine,part.hollow,part.blades]);
      if (!templates.has(key)) templates.set(key,meshOf(part,segments));
      const base = templates.get(key), offset=vertices.length;
      const [rx,ry,rz]=part.rotate.map(v=>v*radians);
      const m=multiply(rotation('z',rz),multiply(rotation('y',ry),rotation('x',rx)));
      const rgb=[1,3,5].map(i=>parseInt(part.color.slice(i,i+2),16));
      // For authored local profiles size is the *finished* bounding size.
      // A world-space spine already has real radii and an isotropic scale;
      // fitting it a second time would squash an open pipe into an ellipse.
      const fit=part.shape==='lathe' || (part.shape==='sweep' && !part.worldScale);
      const origin=fit ? base.meshCenter : [0,0,0];
      const scale=part.size.map((length,k)=>fit && base.span[k]>1e-7 ? length/base.span[k] : length);
      base.vertices.forEach((point,j) => {
        const pos=apply(m,point.map((v,i)=>(v-origin[i])*scale[i])).map((v,i)=>v+part.at[i]);
        include(box,pos); include(partBox,pos); vertices.push(pos);
        colors.push(base.shades[j]===1 ? rgb : rgb.map(c=>c*base.shades[j]));
        // Normals of a surface stretched on three axes use the inverse scale.
        normals.push(unit(apply(m,base.normals[j].map((v,i)=>v/scale[i]))));
      });
      for (const index of base.faces) faces.push(offset+index);
      partBoxes.push(partBox);
    }
    const center=midpoint(box);
    const local = vertices.map(p=>minus(p,center));
    const radius = Math.max(...local.map(v=>Math.hypot(...v)));
    // Bounding boxes keep camera fitting cheap for densely sampled curves.
    const framing = local.length>4096 || count>32 ? partBoxes.flatMap(({lo,hi})=>
      Array.from({length:8},(_,i)=>minus([i&1?hi[0]:lo[0],i&2?hi[1]:lo[1],i&4?hi[2]:lo[2]],center))) : local;
    return { center, local, framing, normals, colors, faces, radius, projected:new Float32Array(local.length*6) };
  });
}

function poseAt(start, shot, progress, groups, spread) {
  const t=ease(progress), poses=start.poses.map(p=>({offset:[...p.offset],matrix:p.matrix}));
  const pose=poses[shot.subject], other=poses[shot.other];
  const target=Object.hasOwn(views,shot.view) ? views[shot.view] : null;
  let yaw=start.yaw, pitch=start.pitch;
  if (target) {
    const arc=(shot.bearing ?? target[0]*radians)-start.yaw;
    yaw+=Math.atan2(Math.sin(arc),Math.cos(arc))*t;
    pitch+=(target[1]*radians-start.pitch)*t;
  }
  if (shot.action === 'orbit') {
    if (!target || (shot.view==='threeQuarter' && shot.bearing===undefined && !Object.hasOwn(views,shot.fromView))) yaw=start.yaw+78*radians*t;
    else if (Math.abs((shot.bearing ?? target[0]*radians)-start.yaw)<.01 && Math.abs(target[1]*radians-start.pitch)<.01) {
      yaw+=38*radians*Math.sin(Math.PI*t);
    }
  }
  if (shot.action === 'rotate' || shot.action === 'spin') {
    const angle=shot.action === 'spin' ? TAU*progress : 105*radians*t;
    pose.matrix=multiply(rotation(shot.axis,angle),pose.matrix);
  }
  if ((shot.action === 'separate' || shot.action === 'approach') && shot.subject !== shot.other) {
    const a=groups[shot.subject], b=groups[shot.other];
    const delta=a.center.map((v,i)=>v+pose.offset[i]-b.center[i]-other.offset[i]);
    const distance=Math.hypot(...delta);
    const direction=distance>1e-5 ? delta.map(v=>v/distance) : [1,0,0];
    // Reassemble to the original relative position when an earlier shot
    // separated these parts. Otherwise move closer without crossing centers.
    const originalDistance=Math.hypot(...minus(a.center,b.center));
    const apart=distance-originalDistance;
    const approach=apart>1e-5 ? apart : Math.max(distance*.25,distance-(a.radius+b.radius)*.78);
    const travel=shot.action === 'separate' ? spread*.55 : -approach;
    pose.offset=pose.offset.map((v,i)=>v+t*travel*direction[i]);
  }
  return {poses,yaw,pitch};
}

function camera(yaw,pitch) {
  const c=Math.cos(yaw), s=Math.sin(yaw), cp=Math.cos(pitch), sp=Math.sin(pitch);
  return [c,0,-s, -s*sp,cp,-c*sp, s*cp,sp,c*cp];
}

function storyboard(scene, groups, width, height) {
  const initialBounds=bounds();
  for (const group of groups) for (const local of group.framing) include(initialBounds,local.map((v,i)=>v+group.center[i]));
  const spread=Math.max(...minus(initialBounds.hi,initialBounds.lo));
  const main=groups.reduce((largest,g)=>g.radius>largest.radius?g:largest);
  const opening=scene.shots[0];
  const defaultView=opening.action==='orbit' ? 'threeQuarter' : opening.view;
  const viewName=Object.hasOwn(views,opening.fromView) ? opening.fromView : defaultView;
  const initialView=Object.hasOwn(views,viewName) ? views[viewName] : views.threeQuarter;
  let state={yaw:initialView[0]*radians,pitch:initialView[1]*radians,poses:groups.map(()=>({offset:[0,0,0],matrix:identity}))};
  const keyframes=scene.shots.map(input=>{
    const start=state;
    let shot=input;
    const subject=groups[input.subject];
    if (input.view==='threeQuarter' && !input.fromView && ['show','highlight','orbit'].includes(input.action) && subject!==main) {
      const dx=subject.center[0]-main.center[0], dz=subject.center[2]-main.center[2];
      // Show a side fitting in profile from its own side of the assembly,
      // instead of losing it behind a much larger central housing.
      if (Math.hypot(dx,dz)>.2*main.radius) {
        const offset=Math.atan2(dx,dz)-26*radians;
        const angle=Math.atan2(Math.sin(offset),Math.cos(offset));
        const bearing=26*radians+Math.sign(angle)*Math.max(0,Math.abs(angle)-48*radians);
        shot={...input,bearing};
      }
    }
    state=poseAt(start,shot,1,groups,spread);
    return fraction=>poseAt(start,shot,fraction,groups,spread);
  });
  // Fit the swept model at several orientations. One fixed camera distance
  // preserves parallax and lets a moving part separate from its neighbors.
  return keyframes.map((frame,i)=>{
    const action=scene.shots[i].action;
    const steps=['orbit','rotate','spin'].includes(action)?8:scene.shots[i].view?4:1;
    const samples=action==='show' ? [frame(1)] : Array.from({length:steps+1},(_,k)=>frame(k/steps));
    const wide=fitShot(samples,groups,width,height);
    const subject=scene.shots[i].subject;
    if (['show','highlight','orbit'].includes(action) && groups[subject]!==main && groups[subject].radius<.8*main.radius) {
      // Bring the named part closer to center and use the available margin.
      // Fit all surfaces about this new target so its host assembly stays visible.
      const pose=samples.at(-1).poses[subject];
      const center=wide.center.map((v,k)=>.78*v+.22*(groups[subject].center[k]+pose.offset[k]));
      return {frame,...fitShot(samples,groups,width,height,center),detail:true};
    }
    return { frame, ...wide };
  });
}

function fitShot(samples, groups, width, height, targetCenter) {
  const swept=bounds();
  if (!targetCenter) for (const {poses} of samples) {
    groups.forEach((group,i)=>{
      const pose=poses[i];
      for (const p of group.framing) include(swept,apply(pose.matrix,p).map((v,k)=>v+group.center[k]+pose.offset[k]));
    });
  }
  const center=targetCenter ?? midpoint(swept), focal=height*1.5;
  const usableX=width*(targetCenter ? .45 : .415), usableY=height*(targetCenter ? .435 : .375);
  let distance=.01;
  for (const {yaw,pitch,poses} of samples) {
    const view=camera(yaw,pitch);
    groups.forEach((group,i)=>{
      const pose=poses[i], m=multiply(view,pose.matrix);
      const shift=apply(view,group.center.map((v,k)=>v+pose.offset[k]-center[k]));
      for (const p of group.framing) {
        const x=m[0]*p[0]+m[1]*p[1]+m[2]*p[2]+shift[0];
        const y=m[3]*p[0]+m[4]*p[1]+m[5]*p[2]+shift[1];
        const z=m[6]*p[0]+m[7]*p[1]+m[8]*p[2]+shift[2];
        distance=Math.max(distance,z+focal*Math.max(Math.abs(x)/usableX,Math.abs(y)/usableY));
      }
    });
  }
  return {center,focal,distance:distance*1.025};
}

// Per-pixel reciprocal camera depth keeps interlocking parts and hollow
// objects correctly occluded regardless of insertion order.
function raster(v, ia, ib, ic, width, height, pixels, depth, cut) {
  const a=ia*6,b=ib*6,c=ic*6;
  const ax=v[a],ay=v[a+1],bx=v[b],by=v[b+1],cx=v[c],cy=v[c+1];
  const area=(bx-ax)*(cy-ay)-(by-ay)*(cx-ax);
  const back = area > 0; // the canvas Y axis points down
  if (Math.abs(area) < .001 || (back && !cut)) return;
  const insideShade = back ? .58 : 1;
  const x0=Math.max(0,Math.ceil(Math.min(ax,bx,cx)-.5)), x1=Math.min(width-1,Math.floor(Math.max(ax,bx,cx)-.5));
  const y0=Math.max(0,Math.ceil(Math.min(ay,by,cy)-.5)), y1=Math.min(height-1,Math.floor(Math.max(ay,by,cy)-.5));
  const dax=(by-cy)/area, day=(cx-bx)/area, dbx=(cy-ay)/area, dby=(ax-cx)/area;
  const za=v[a+2]-v[c+2],zb=v[b+2]-v[c+2];
  for (let y=y0;y<=y1;y++) {
    let wa=dax*(x0+.5-cx)+day*(y+.5-cy), wb=dbx*(x0+.5-cx)+dby*(y+.5-cy);
    let at=y*width+x0;
    for (let x=x0;x<=x1;x++,wa+=dax,wb+=dbx,at++) {
      const wc=1-wa-wb;
      if (wa < -1e-6 || wb < -1e-6 || wc < -1e-6) continue;
      const z=v[c+2]+wa*za+wb*zb;
      if (z<=depth[at] || (cut && z>cut)) continue;
      depth[at]=z;
      const off=at*4;
      for (let k=0;k<3;k++) pixels[off+k]=(wa*v[a+3+k]+wb*v[b+3+k]+wc*v[c+3+k])*insideShade;
      pixels[off+3]=255;
    }
  }
}

// Give the cut shell a visible material edge. Each segment is an actual
// triangle / viewing-plane intersection. The rim writes depth at that plane,
// so a component in front can cover it, including inside a torus.
function sectionRim(group, cut, buffer, depth) {
  const {width,height,data}=buffer, {projected:v,faces}=group;
  const radius=Math.max(1.35, height*.004);
  for (let i=0;i<faces.length;i+=3) {
    const a=faces[i]*6,b=faces[i+1]*6,c=faces[i+2]*6;
    if ((v[a+2]>cut)===(v[b+2]>cut) && (v[b+2]>cut)===(v[c+2]>cut)) continue;
    const hits=[];
    for (const [u,w] of [[a,b],[b,c],[c,a]]) {
      if ((v[u+2]>cut)===(v[w+2]>cut)) continue;
      const t=(cut-v[u+2])/(v[w+2]-v[u+2]);
      hits.push([v[u]+t*(v[w]-v[u]),v[u+1]+t*(v[w+1]-v[u+1])]);
    }
    const [[x0,y0],[x1,y1]]=hits;
    const dx=x1-x0,dy=y1-y0,length2=dx*dx+dy*dy;
    const color=group.colors[faces[i]];
    const left=clamp(Math.floor(Math.min(x0,x1)-radius),0,width-1), right=clamp(Math.ceil(Math.max(x0,x1)+radius),0,width-1);
    const top=clamp(Math.floor(Math.min(y0,y1)-radius),0,height-1), bottom=clamp(Math.ceil(Math.max(y0,y1)+radius),0,height-1);
    for (let y=top;y<=bottom;y++) for (let x=left;x<=right;x++) {
      const t=length2 ? clamp(((x+.5-x0)*dx+(y+.5-y0)*dy)/length2,0,1) : 0;
      const ex=x+.5-x0-t*dx, ey=y+.5-y0-t*dy, at=y*width+x;
      if (ex*ex+ey*ey>radius*radius || depth[at]>cut+1e-6) continue;
      depth[at]=cut;
      for (let k=0;k<3;k++) data[at*4+k]=color[k]*.82+44;
      data[at*4+3]=255;
    }
  }
}

function draw(ctx, buffer, depth, groups, shot, state, plan, progress, material, reliefReveal) {
  const {width,height,data}=buffer;
  data.fill(0); depth.fill(0);
  const view=camera(state.yaw,state.pitch);
  groups.forEach((group,index)=>{
    const pose=state.poses[index], m=multiply(view,pose.matrix);
    const shift=apply(view,group.center.map((v,i)=>v+pose.offset[i]-plan.center[i]));
    const v=group.projected;
    const intensity=.72+.28*ease(progress);
    const accent=shot.action==='highlight' ? intensity : plan.detail ? .5 : 0;
    const emphasis=index===shot.subject ? 1+.12*accent : 1-.32*accent;
    let nearest=Infinity, farthest=-Infinity;
    for (let j=0;j<group.local.length;j++) {
      const p=group.local[j], n=group.normals[j];
      const x=m[0]*p[0]+m[1]*p[1]+m[2]*p[2]+shift[0], y=m[3]*p[0]+m[4]*p[1]+m[5]*p[2]+shift[1];
      const eyeZ=plan.distance-m[6]*p[0]-m[7]*p[1]-m[8]*p[2]-shift[2], iz=1/eyeZ;
      nearest=Math.min(nearest,eyeZ); farthest=Math.max(farthest,eyeZ);
      const nx=m[0]*n[0]+m[1]*n[1]+m[2]*n[2], ny=m[3]*n[0]+m[4]*n[1]+m[5]*n[2], nz=m[6]*n[0]+m[7]*n[1]+m[8]*n[2];
      const key=Math.max(0,-.48*nx+.7*ny+.53*nz), fill=Math.max(0,.72*nx+.18*ny-.66*nz);
      const spec=Math.pow(Math.max(0,-.27*nx+.40*ny+.875*nz),24);
      const light=(.47+.51*key+.24*fill)*emphasis, shine=(spec*34+fill*9)*emphasis;
      const at=j*6;
      v[at]=width*.52+x*iz*plan.focal; v[at+1]=height*.535-y*iz*plan.focal; v[at+2]=iz;
      // A grazing-angle contour describes the outer profile of the real
      // surface while retaining the named part's original colour.
      const contour = material === 'profile' ? .26 + .8 * Math.pow(1 - Math.abs(nz), 2) : 1;
      for (let k=0;k<3;k++) v[at+3+k]=group.colors[j][k]*light*contour+shine;
    }
    const cut=shot.action==='section' && index===shot.subject && progress>0
      ? 1/(nearest+(farthest-nearest)*.54*ease(progress)) : 0;
    for (let i=0;i<group.faces.length;i+=3) raster(v,group.faces[i],group.faces[i+1],group.faces[i+2],width,height,data,depth,cut);
    if (cut) sectionRim(group,cut,buffer,depth);
  });
  if (material === 'relief') {
    // Isodepth lines are drawn on the *visible* surface after occlusion. A
    // recessed bore and a protruding shaft therefore produce different maps.
    const spacing = plan.distance * .014;
    const scanEnd = Math.min(height-1, height*(.22 + .78*reliefReveal));
    for (let y=1; y<scanEnd; y++) for (let x=1; x<width-1; x++) {
      const i=y*width+x;
      if (!depth[i]) continue;
      const band=Math.floor((1/depth[i]-plan.distance)/spacing);
      const right=depth[i+1], down=depth[i+width];
      if (right && down && Math.floor((1/right-plan.distance)/spacing)===band &&
          Math.floor((1/down-plan.distance)/spacing)===band) continue;
      for (let k=0;k<3;k++) data[4*i+k]=data[4*i+k]*.45+130;
    }
  }
  ctx.putImageData(buffer,0,0);
}

export function buildModel3D(root, scene, compact = false) {
  if (!valid(scene)) return null;
  const doc=root.ownerDocument, width=compact?400:720, height=compact?480:400;
  const frame=doc.createElementNS(SVG,'foreignObject');
  frame.setAttribute('width',width); frame.setAttribute('height',height);
  frame.setAttribute('data-model3d',''); frame.setAttribute('role','img');
  frame.setAttribute('aria-label',scene.objects.map(o=>o.name).join(', '));
  const canvas=doc.createElementNS('http://www.w3.org/1999/xhtml','canvas');
  const ctx=canvas.getContext('2d');
  if (!ctx) return null;
  const box=root.ownerSVGElement?.getBoundingClientRect();
  const scale=clamp(Math.min((box?.width || width)/width,(box?.height || height)/height)*(doc.defaultView?.devicePixelRatio || 1),1,1.5);
  canvas.width=Math.round(width*scale); canvas.height=Math.round(height*scale);
  canvas.style.cssText='display:block;width:100%;height:100%;pointer-events:none';
  canvas.setAttribute('data-model3d-canvas','');
  frame.append(canvas); root.append(frame);
  const groups=prepare(scene.objects), plan=storyboard(scene,groups,canvas.width,canvas.height);
  const buffer=ctx.createImageData(canvas.width,canvas.height), depth=new Float32Array(canvas.width*canvas.height);
  canvas.setAttribute('data-triangles',String(groups.reduce((n,g)=>n+g.faces.length/3,0)));
  const distinctShots=new Set(scene.shots.map(s=>[s.action,s.subject,s.other,s.view,s.axis].join('/'))).size;
  let lastCue=-1,lastStep=-1,lastMaterial,lastScan;
  return (progress=0,reduced=false,bodyCue) => {
    const time=clamp(Number.isFinite(progress)?progress:0,0,1)*scene.cueCount;
    const cue=clamp(Number.isInteger(bodyCue)?bodyCue:Math.floor(time),0,scene.cueCount-1);
    const shot=scene.shots[cue];
    const step=reduced || shot.action==='show' ? 120 : Math.round(clamp(time-cue,0,1)*120);
    const materialTime=time*3/scene.cueCount;
    const material=distinctShots >= 3 ? 'surface' : ['profile','relief','surface'][Math.min(2,Math.floor(materialTime))];
    const scan=material === 'relief' && !reduced ? Math.round(clamp((materialTime-1)*1.8,0,1)*20)/20 : 1;
    if (cue===lastCue && step===lastStep && material===lastMaterial && scan===lastScan) return;
    frame.setAttribute('data-model-material',material);
    if (cue!==lastCue) {
      frame.setAttribute('data-cue',cue); frame.setAttribute('data-action',shot.action);
      frame.setAttribute('data-subject',shot.subject);
      frame.setAttribute('data-view',Object.hasOwn(views,shot.view)?shot.view:'threeQuarter');
    }
    const t=step/120;
    const current=plan[cue];
    draw(ctx,buffer,depth,groups,shot,current.frame(t),current,t,material,scan);
    lastCue=cue; lastStep=step; lastMaterial=material; lastScan=scan;
  };
}
