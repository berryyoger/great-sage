// Geometry emitters work in unit space; the caller applies full XYZ size,
// orientation and world translation uniformly to all primitive types.
const tau = Math.PI * 2;
const dot = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const sub = (a,b) => [a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const cross = (a,b) => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const unit = a => { const length=Math.hypot(...a) || 1; return a.map(v=>v/length); };

function joinRings(a,b,triangle) {
  for (let j=0;j<a.length;j++) {
    const k=(j+1)%a.length;
    triangle(a[j],b[j],b[k]); triangle(a[j],b[k],a[k]);
  }
}

function roundSpine(spine,passes) {
  let curve=spine;
  // Corner cutting keeps every bend inside the convex hull of its controls.
  // This also interpolates tube radius without pinching a flared mouth.
  for (let pass=0;pass<passes && curve.length>2;pass++) {
    const next=[curve[0]];
    for (let i=1;i<curve.length;i++) {
      const a=curve[i-1], b=curve[i];
      next.push(a.map((v,k)=>.75*v+.25*b[k]),a.map((v,k)=>.25*v+.75*b[k]));
    }
    next.push(curve.at(-1)); curve=next;
  }
  return curve;
}

export function buildSweep(part, segments, vertex, triangle) {
  const curve=roundSpine(part.spine,segments>=24?2:segments>=16?1:0);
  const sides=Math.max(8,Math.min(28,segments));
  const frames=[];
  for (let i=0;i<curve.length;i++) {
    const before=curve[Math.max(0,i-1)], after=curve[Math.min(curve.length-1,i+1)];
    const direction=sub(after,before);
    const tangent=Math.hypot(...direction)>1e-6 ? unit(direction) : frames.at(-1).tangent;
    // Project the previous axis into the next normal plane so the circular
    // cross section turns continuously through bends, including vertical ones.
    let reference=frames.at(-1)?.axis;
    if (!reference || Math.abs(dot(reference,tangent))>.97) {
      reference=Math.abs(tangent[1])<.85 ? [0,1,0] : [1,0,0];
    }
    const parallel=dot(reference,tangent);
    const axis=unit(reference.map((v,k)=>v-parallel*tangent[k]));
    frames.push({center:curve[i].slice(0,3).map(v=>v*.5),radius:curve[i][3]*.5,
      tangent,axis,across:cross(tangent,axis),slope:(after[3]-before[3])/Math.max(1e-5,Math.hypot(...direction))});
  }
  function point(frame,j,scale) {
    const angle=tau*j/sides, cos=Math.cos(angle),sin=Math.sin(angle);
    const radial=frame.axis.map((v,k)=>cos*v+sin*frame.across[k]);
    return { position:frame.center.map((v,k)=>v+scale*frame.radius*radial[k]), radial };
  }
  function skin(scale,inside) {
    let previous;
    for (const frame of frames) {
      const row=[];
      for (let j=0;j<sides;j++) {
        const {position,radial}=point(frame,j,scale);
        const normal=unit(radial.map((v,k)=>(v-frame.slope*scale*frame.tangent[k])*(inside?-1:1)));
        row.push(vertex(position,normal,inside?.37:1));
      }
      if (previous) joinRings(previous,row,triangle);
      previous=row;
    }
  }
  skin(1,false);
  const bore=.78;
  if (part.hollow) skin(bore,true);
  for (const i of [0,frames.length-1]) {
    const frame=frames[i], normal=frame.tangent.map(v=>i?v:-v);
    const rim=[], inner=[];
    const center=part.hollow ? -1 : vertex(frame.center,normal);
    for (let j=0;j<sides;j++) {
      rim.push(vertex(point(frame,j,1).position,normal));
      if (part.hollow) inner.push(vertex(point(frame,j,bore).position,normal));
    }
    if (part.hollow) joinRings(rim,inner,triangle);
    else for (let j=0;j<sides;j++) triangle(center,rim[j],rim[(j+1)%sides]);
  }
}

export function buildRadial(blades, segments, vertex, triangle) {
  const spans=segments>=24 ? 9 : segments>=16 ? 6 : 4;
  const chord=segments>=24 ? 10 : segments>=16 ? 8 : 6;
  const sector=tau/blades;
  function point(blade,u,v) {
    const tip=u>.81 ? Math.sqrt(Math.max(0,1-((u-.81)/.19)**2)) : 1;
    const radius=.086+.414*u;
    // Swept, pitched airfoils with a thick root and rounded tip. Blade width
    // tracks the angular pitch, leaving actual air gaps even at 16 blades.
    const center=sector*(blade+.38*u*u);
    const halfChord=sector*(.1+.19*Math.sin(Math.PI*u*.75))*tip;
    const angle=center+halfChord*Math.cos(v);
    const lift=(.11*Math.sin(Math.PI*u)+(.26-.16*u)*Math.cos(v)*tip+
      (.11-.06*u)*Math.sin(v)*tip);
    return [radius*Math.cos(angle),lift,radius*Math.sin(angle)];
  }
  for (let blade=0;blade<blades;blade++) {
    let prev;
    for (let i=0;i<=spans;i++) {
      const u=i/spans,row=[];
      for (let j=0;j<chord;j++) {
        const v=tau*j/chord, p=point(blade,u,v);
        const du=sub(point(blade,Math.min(1,u+.002),v),point(blade,Math.max(0,u-.002),v));
        const dv=sub(point(blade,u,v+.002),point(blade,u,v-.002));
        const normal=u===1 ? unit([p[0],0,p[2]]) : unit(cross(du,dv));
        row.push(vertex(p,normal));
      }
      if (prev) joinRings(prev,row,triangle);
      prev=row;
    }
  }
}
