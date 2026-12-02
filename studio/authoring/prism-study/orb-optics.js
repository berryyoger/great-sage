// Orthographic ray/sphere intersections keep the source at the same position
// as the SVG seal. Only the emissive part is blurred, at quarter resolution.
const vertexSource = `
attribute vec2 position;
varying vec2 uv;
void main() {
  uv = position * 0.5 + 0.5;
  gl_Position = vec4(position, 0.0, 1.0);
}`;

const sceneSource = `
precision highp float;
varying vec2 uv;
uniform sampler2D grain;
uniform vec2 gaze;
uniform float clock, radius, energy, aperture, dimmer, pixel;
const vec3 gold = vec3(1.0, .55, .19);
const vec3 pearl = vec3(1.0, .88, .65);
const vec3 ice = vec3(.25, .66, .94);

mat2 rotate(float a) { return mat2(cos(a), sin(a), -sin(a), cos(a)); }
float peak(vec3 c) { return max(c.r, max(c.g, c.b)); }
float noise(vec3 p) {
  return texture2D(grain, p.xy + p.z * vec2(.39, .23)).r;
}
// Finite-width strip lights reflected in a curved dielectric surface.
vec3 environment(vec3 r) {
  float top = exp(-26.0 * abs(r.y - .55 - .18*r.x)) * smoothstep(-.9, .18, -r.x);
  float blue = exp(-16.0 * abs(r.x - .76 + .12*r.y)) * smoothstep(-.7, .3, r.y);
  float bottom = pow(max(0.0, dot(r, normalize(vec3(.12,-.86,-.26)))), 18.0);
  return .13 * vec3(.38,.45,.53) + 3.4*pearl*top + 2.8*ice*blue + 1.5*gold*bottom;
}

float dust(vec2 p, float t, float cells) {
  vec2 at = p*cells+vec2(t*.16,-t*.12);
  vec2 cell = floor(at);
  vec2 random = vec2(texture2D(grain,(cell+17.5)/128.).r,texture2D(grain,(cell.yx+65.5)/128.).r);
  vec2 delta = fract(at)-.5-(random-.5)*.85;
  float selection = smoothstep(.55,.76,fract(43.1*random.x+13.7*random.y));
  float flicker = .67+.33*sin(6.28*random.y+t);
  return selection * flicker * exp(-dot(delta,delta)*mix(210.,920.,random.x));
}

vec3 chamber(vec2 p, vec3 normal, float thickness) {
  vec3 ray = refract(vec3(0.,0.,-1.), normal, 1.0/1.48);
  vec3 col = vec3(.012,.023,.04);
  float travel = -2.0*dot(normal,ray);
  float anim = clock*.13;
  mat2 turn = rotate(anim*.65 + .37);
  float stepLen = travel / 12.0;
  // Front-to-back emission and absorption along the refracted chord. Veins
  // come from warped sheets inside the glass, so the rim bends them inwards.
  float transmission = 1.0;
  for (int i=0; i<12; i++) {
    vec3 q = normal + ray * (float(i)+.5) * stepLen;
    q.xz = turn * q.xz;
    q.yz = rotate(.30) * q.yz;
    float slow = noise(q*.20 + vec3(anim*.045, -.32, .18));
    float fine = noise(q*.51 + vec3(slow*.15,anim*.028,-.08));
    float curl = q.y*.87 + q.x*.41 + sin(q.x*3.2 + q.z*2.7 + anim)*.12;
    float sheet = curl + .73*(slow-.5) + .23*(fine-.5);
    float filament = exp(-18.0*abs(sheet)) * (.28+.72*pow(.5+.5*cos(38.*sheet + 6.*fine),3.));
    float frost = exp(-38.0*abs(sheet+.20 + .13*sin(4.*q.z+anim)));
    float spiral = .5+.5*sin(9.*q.x-5.*q.z + 7.*slow + 2.*anim);
    float veil = exp(-4.8*abs(sheet));
    vec3 dye = mix(ice, gold, smoothstep(-.50,.53,q.x+.63*q.y+.52*(fine-.5)));
    float strength = (.55 + energy*.60) * transmission * stepLen;
    col += strength*(dye*(1.65*filament + .85*frost*spiral + .11*veil) + .19*pearl*frost);
    transmission *= exp(-stepLen*(.33 + .9*veil));
  }
  vec3 reflectRay = reflect(vec3(0.,0.,-1.),normal);
  // Two layers of caustic folds have different depths and counter-rotate.
  // Their positions are sampled along the bent ray, not stuck to the viewport.
  for (int j=0; j<2; j++) {
    float k = float(j);
    vec3 site = normal + ray * travel * (.39+.30*k);
    vec2 q = rotate(-.52+.82*k+.13*sin(anim)) * site.xy;
    q.y *= 1.25+.37*k;
    float az = atan(q.y,q.x);
    float bend = noise(vec3(site.xy*.31 + .11*k,anim*.045));
    float ridge = .39+.055*k + .086*sin(3.*az+anim+.8*k) + .042*sin(5.*az-anim*1.4)
      + .052*sin(7.*az+12.*bend) + .014*sin(19.*az-anim+11.*bend);
    float d = length(q)-ridge;
    float strand = exp(-abs(d)*110.) + .38*exp(-abs(d+.027*sin(4.*az+anim))*165.);
    float diffuse = .38*exp(-abs(d)*16.);
    float side = .5+.5*cos(az*2.+anim*.55+3.7*k);
    float light = (.18+1.28*pow(side,2.))*(.6+.4*sin(az*11.+18.*bend));
    vec3 color = mix(vec3(.12,.63,.88),vec3(1.,.47,.11),smoothstep(.17,.72,side));
    col += color*(strand+diffuse)*light*(.7+.55*energy);
    col += mix(ice,pearl,bend)*dust(q+.19*k,anim,19.+8.*k)*(.08+.16*side);
  }
  float fresnel = .055 + .945*pow(1.0-normal.z, 3.0);
  col += environment(reflectRay)*(fresnel+.18);
  vec3 light = normalize(vec3(-.45,.67,.58));
  col += 2.8*pearl*pow(max(0.,dot(reflectRay,light)),72.);
  col += .78*ice*pow(max(0.,dot(reflectRay,normalize(vec3(.65,-.62,.13)))),38.);
  // Transmitted glint has a narrow hot core and a wider scattering lobe.
  vec2 center = p - gaze*.042 - vec2(-.06+.035*sin(anim),.025);
  float d = length(center);
  col += (1.+energy) * (pearl*3.8*exp(-31.*d) + gold*.55*exp(-7.*d)) * thickness;
  col += pearl*.58*exp(-abs(center.y+center.x*.11)*185.)*exp(-6.*abs(center.x));
  col += gold*.31*exp(-abs(center.x-center.y*.10)*200.)*exp(-11.*abs(center.y));
  return col;
}

// Recover depth and angular position in the plane of an inclined circular
// orbit. The front shell occludes the back half when they overlap.
vec3 band(vec2 p, float orbit, float tilt, float angle, float phase, vec3 tint, float surface) {
  vec2 local = rotate(angle)*p;
  float tiltCos = cos(tilt);
  vec2 inPlane = vec2(local.x,local.y/tiltCos);
  float len = length(inPlane);
  vec2 radial = inPlane / max(.001,len);
  float slope = length(vec2(radial.x,radial.y/tiltCos));
  float dist = abs(len-orbit)/max(.1,slope);
  float z = radial.y * sin(tilt) * orbit;
  float visible = smoothstep(surface-.008, surface+.010, z);
  float light = .5+.5*dot(radial,vec2(cos(phase),sin(phase)));
  float arc = .12 + .48*pow(light,3.) + 1.9*pow(light,35.);
  float line = exp(-dist/max(.0012,pixel*.9));
  float aura = exp(-dist/.012);
  return visible * tint * arc * (line+.16*aura);
}

void main() {
  vec2 p = uv*2.-1.;
  float dist = length(p);
  vec2 direction = p/max(.001,dist);
  float t = clock*.13;
  float angle = atan(p.y,p.x);
  float centerDepth = -2.;
  float coverage = 1.-smoothstep(radius-pixel,radius+pixel,dist);
  float shellDistance = abs(dist-radius);
  float falloff = 1.-smoothstep(.86,1.0,dist);
  vec3 rimColor = mix(ice,pearl,.5+.5*dot(direction,vec2(-.75,.66)));
  float rays = noise(vec3(direction*1.32,t*.035));
  float mist = noise(vec3(p*.30 + direction*.09,t*.08));
  vec3 col = rimColor * exp(-shellDistance*8.5) * (.055+.12*rays) * (.4+mist);
  col += gold * (.035 + .072*energy) * exp(-abs(p.y-p.x*.085)*9.) * falloff;
  col += mix(ice,pearl,mist) * dust(p+gaze*.019,t,15.) * (.05+.24*exp(-shellDistance*4.));
  if (coverage>.0) {
    vec2 local = p/radius;
    float z = sqrt(max(.00001,1.-dot(local,local)));
    vec3 normal = normalize(vec3(local,z));
    normal.xy += (noise(normal*.62+t*.013)-.5)*.018;
    normal.xy += gaze*.035;
    normal = normalize(normal);
    centerDepth = z*radius;
    vec3 glass = chamber(local,normal,z);
    float ring = exp(-shellDistance/.0034);
    glass += rimColor*(.42+1.6*pow(abs(direction.x*.83+direction.y*.57),9.))*ring;
    glass *= mix(1., .12+.88*smoothstep(.28,.82,length(local)), aperture);
    col = mix(col,glass,coverage);
  }
  col += rimColor * (.16+.14*energy) * exp(-shellDistance/.019);
  col += band(p,.729,.98+.17*sin(t*.6), .61+t*.13, t*.87+.4, pearl,centerDepth);
  col += band(p,.798,1.18+.07*cos(t*.5),-.51+t*.12, -t*.73+2.2,ice,centerDepth);
  col += band(p,.851,.78+.10*cos(t*.3),1.44-t*.11,t*.64+5.2,gold*.79,centerDepth);
  col *= dimmer*falloff;
  col = 1.-exp(-col*1.46);
  float alpha = max(coverage, peak(col));
  gl_FragColor = vec4(col,alpha);
}`;

const blurSource = `
precision mediump float;
varying vec2 uv;
uniform sampler2D source;
uniform vec2 stepUV;
uniform float isolate;
vec3 bright(vec2 at) {
  vec3 c = texture2D(source,at).rgb;
  return c * mix(1.,smoothstep(.35,.86,max(max(c.r,c.g),c.b)),isolate);
}
void main() {
  vec3 light = .228 * bright(uv);
  light += .316 * (bright(uv-stepUV*1.38)+bright(uv+stepUV*1.38));
  light += .070 * (bright(uv-stepUV*3.23)+bright(uv+stepUV*3.23));
  gl_FragColor = vec4(light,1.);
}`;

const compositeSource = `
precision mediump float;
varying vec2 uv;
uniform sampler2D source, bloom;
void main() {
  vec4 base = texture2D(source,uv);
  vec3 halo = .73*texture2D(bloom,uv).rgb;
  vec3 c = base.rgb + (1.-base.rgb)*halo;
  gl_FragColor = vec4(c,max(base.a,max(max(c.r,c.g),c.b)));
}`;

function compile(gl, vertex, fragment, uniforms) {
  const shaders = [];
  const program = gl.createProgram();
  try {
    for (const [type, text] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]) {
      const shader = gl.createShader(type);
      shaders.push(shader);
      gl.shaderSource(shader,text);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
      gl.attachShader(program,shader);
    }
    gl.bindAttribLocation(program,0,'position');
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
    return { program, ...Object.fromEntries(uniforms.map(name=>[name,gl.getUniformLocation(program,name)])) };
  } catch (error) {
    gl.deleteProgram(program);
    throw error;
  } finally {
    for (const shader of shaders) gl.deleteShader(shader);
  }
}

// A tile of correlated noise breaks up the clouds without a texture download.
function noiseTile() {
  const size = 128;
  const data = new Uint8Array(size*size);
  let seed = 0x1c05a;
  for (const period of [4,8,16,32,64,128]) {
    const level = Array.from({length:period*period}, () => {
      seed = (Math.imul(1664525,seed)+1013904223)>>>0;
      return seed/4294967296;
    });
    const at = (x,y) => level[(x%period) + (y%period)*period];
    const smooth = x=>x*x*(3-2*x);
    const weight = 122*Math.pow(4/period,.85);
    for (let y=0; y<size; y++) {
      const py = y*period/size, iy = Math.floor(py), fy = smooth(py-iy);
      for (let x=0; x<size; x++) {
        const px = x*period/size, ix = Math.floor(px), fx = smooth(px-ix);
        const top = at(ix,iy)*(1-fx)+at(ix+1,iy)*fx;
        const bottom = at(ix,iy+1)*(1-fx)+at(ix+1,iy+1)*fx;
        data[x+y*size] = Math.min(255,data[x+y*size]+weight*(top*(1-fy)+bottom*fy));
      }
    }
  }
  return data;
}

export function mountOptics(host, refresh) {
  const canvas = document.createElement('canvas');
  canvas.className = 'orb-optics';
  canvas.setAttribute('aria-hidden','true');
  host.setAttribute('data-glass-fallback','');
  let gl;
  try {
    gl = canvas.getContext('webgl',{alpha:true,antialias:false,depth:false,stencil:false,powerPreference:'low-power'});
  } catch { return null; }
  if (!gl) return null;
  let scene, blur, composite, vertices, noise;
  let targets = [], lastFrame = -Infinity, size = 0, alive = true, cssWidth = 0;
  const programs = [];
  const textures = [];
  const framebuffers = [];
  function texture(wrap) {
    const handle = gl.createTexture();
    textures.push(handle);
    gl.bindTexture(gl.TEXTURE_2D,handle);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,wrap);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,wrap);
    return handle;
  }
  function create() {
    scene = compile(gl,vertexSource,sceneSource,['grain','gaze','clock','radius','energy','aperture','dimmer','pixel']);
    programs.push(scene);
    blur = compile(gl,vertexSource,blurSource,['source','stepUV','isolate']);
    programs.push(blur);
    composite = compile(gl,vertexSource,compositeSource,['source','bloom']);
    programs.push(composite);
    vertices = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER,vertices);
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);
    noise = texture(gl.REPEAT);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.LUMINANCE,128,128,0,gl.LUMINANCE,gl.UNSIGNED_BYTE,noiseTile());
    targets = Array.from({length:3},()=>{
      const tex = texture(gl.CLAMP_TO_EDGE);
      const fbo = gl.createFramebuffer();
      framebuffers.push(fbo);
      gl.bindFramebuffer(gl.FRAMEBUFFER,fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,tex,0);
      return {tex,fbo};
    });
    size = 0;
  }
  function release() {
    for (const {program} of programs) gl.deleteProgram(program);
    for (const tex of textures) gl.deleteTexture(tex);
    for (const fbo of framebuffers) gl.deleteFramebuffer(fbo);
    if (vertices) gl.deleteBuffer(vertices);
    programs.length = textures.length = framebuffers.length = 0;
  }
  try { create(); } catch { release(); return null; }
  const observer = new ResizeObserver(([entry]) => { cssWidth = entry.contentRect.width; refresh(); });
  host.append(canvas);
  observer.observe(host);
  function lost(event) {
    event.preventDefault();
    host.setAttribute('data-glass-fallback','');
    host.removeAttribute('data-optics');
    alive = false;
  }
  function restored() {
    programs.length = textures.length = framebuffers.length = 0;
    try { create(); alive = true; refresh(); } catch { release(); }
  }
  canvas.addEventListener('webglcontextlost',lost);
  canvas.addEventListener('webglcontextrestored',restored);
  function drawPass(target, w) {
    gl.bindFramebuffer(gl.FRAMEBUFFER,target?.fbo ?? null);
    gl.viewport(0,0,w,w);
    gl.drawArrays(gl.TRIANGLES,0,3);
  }
  return {
    draw(now, time, radius, energy, intro, dimmer, gazeX, gazeY, still) {
      if (!alive || (!still && now-lastFrame < 1000/35)) return;
      lastFrame = now;
      const width = Math.max(64,Math.min(680,Math.round((cssWidth || host.clientWidth)*Math.min(1.5,devicePixelRatio))));
      const low = Math.max(16,Math.ceil(width/4));
      if (size !== width) {
        canvas.width = canvas.height = size = width;
        for (const [i,target] of targets.entries()) {
          const side = i===0 ? width : low;
          gl.bindTexture(gl.TEXTURE_2D,target.tex);
          gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,side,side,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
          gl.bindFramebuffer(gl.FRAMEBUFFER,target.fbo);
          if (gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE) {
            alive = false;
            host.setAttribute('data-glass-fallback','');
            host.removeAttribute('data-optics');
            return;
          }
        }
      }
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D,noise);
      gl.useProgram(scene.program);
      gl.uniform2f(scene.gaze,gazeX,gazeY);
      gl.uniform1f(scene.clock,time);
      gl.uniform1f(scene.radius,radius);
      gl.uniform1f(scene.energy,energy);
      gl.uniform1f(scene.aperture,intro?1:0);
      gl.uniform1f(scene.dimmer,dimmer);
      gl.uniform1f(scene.pixel,2/width);
      drawPass(targets[0],width);
      gl.useProgram(blur.program);
      gl.bindTexture(gl.TEXTURE_2D,targets[0].tex);
      gl.uniform2f(blur.stepUV,2.2/low,0);
      gl.uniform1f(blur.isolate,1);
      drawPass(targets[1],low);
      gl.bindTexture(gl.TEXTURE_2D,targets[1].tex);
      gl.uniform2f(blur.stepUV,0,2.2/low);
      gl.uniform1f(blur.isolate,0);
      drawPass(targets[2],low);
      gl.useProgram(composite.program);
      gl.bindTexture(gl.TEXTURE_2D,targets[0].tex);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D,targets[2].tex);
      gl.uniform1i(composite.bloom,1);
      drawPass(null,width);
      host.setAttribute('data-optics','');
      host.removeAttribute('data-glass-fallback');
    },
    destroy() {
      observer.disconnect();
      canvas.removeEventListener('webglcontextlost',lost);
      canvas.removeEventListener('webglcontextrestored',restored);
      host.removeAttribute('data-optics');
      host.removeAttribute('data-glass-fallback');
      release();
      canvas.remove();
    },
  };
}
