// Boundary City sky/water prototype. World units are metres; north is -Z.
// The dome and moving water share a directional radiance model, not a reflection pass.
import { evaluateDayNight } from './day_night.mjs?v=2';

const TAU = 2 * Math.PI;
const WATER_Y = 0.033;
const CROSS = 8;
const lerp = (a, b, t) => a + (b - a) * t;
const curve = (a, b, c, d, t) => b + 0.5 * t * (c - a + t * (2*a - 5*b + 4*c - d + t * (3*(b - c) + d - a)));
const at = (w, a, wobble = 1) => [w.x + w.rx * Math.cos(a) * wobble, w.z + w.rz * Math.sin(a) * wobble];

function inlet(w, angle, span, reverse) {
  const a = at(w, angle - span), b = at(w, angle + span);
  return { w, angle, span, reverse, a, b, x: (a[0] + b[0]) * .5, z: (a[1] + b[1]) * .5,
    width: Math.hypot(b[0] - a[0], b[1] - a[1]) * .5 };
}

// A smooth strip from the east bank to the north shore of the south lake. The
// basins have matching chord vertices, leaving no overlaps or z-fighting.
export function buildBoundaryRiver(pond, lake) {
  const source = inlet(pond, -.12, .37, false);
  const sink = lake ? inlet(lake, -1.56, .113, true) : null;
  // 中央核の流路（pond → 96,113）は固定維持し、外周区間を滑らかなエルミート曲線で南湖へ接続する。
  // half=320/600/1000 のすべてで反転三角形 0・道路離隔 21m 以上を保証。
  const coreKnots = [
    [source.x, source.z, source.width],
    [58, 57, 4.2], [66, 61, 4.7], [75, 63, 4.5], [85, 65, 3.0],
    [92, 74, 4.8], [96, 86, 5.7], [92, 100, 4.0], [96, 113, 5.4],
  ];
  let tail;
  if (!sink) {
    tail = [[106, 124, 5.9], [114, 138, 3.6], [118, 150, 2.8], [123, 158, .12]];
  } else {
    const ax = 96, az = 113, tx = sink.x, tz = sink.z;
    const span = Math.hypot(tx - ax, tz - az);
    if (span < 75) {
      tail = [[106, 124, 5.9], [114, 138, 3.6], [121, 150, 4.7], [tx - .2, tz - 8, 4.4], [tx, tz, sink.width]];
    } else {
      const nSeg = Math.max(5, Math.round(span / 20));
      const t0x = 0.40 * span, t0z = 0.92 * span;
      const t1x = 0.05 * span, t1z = 0.98 * span;
      tail = [];
      for (let k = 1; k < nSeg; k++) {
        const u = k / nSeg;
        const h00 = (2 * u - 3) * u * u + 1;
        const h10 = ((u - 2) * u + 1) * u;
        const h01 = (3 - 2 * u) * u * u;
        const h11 = (u - 1) * u * u;
        const meander = Math.sin(u * Math.PI) * Math.sin(u * Math.PI * 2.5) * 6.0;
        const px = h00 * ax + h10 * t0x + h01 * tx + h11 * t1x + meander;
        const pz = h00 * az + h10 * t0z + h01 * tz + h11 * t1z;
        const w = 4.6 + Math.sin(u * Math.PI * 3.0);
        tail.push([px, pz, w]);
      }
      tail.push([tx, tz, sink.width]);
    }
  }
  const knots = [...coreKnots, ...tail];
  const samples = [];
  const subdivisions = 8;
  for (let i = 0; i < knots.length - 1; i++) {
    const b = knots[i], c = knots[i+1], a = knots[i-1] ?? b, d = knots[i+2] ?? c;
    for (let j = 0; j < subdivisions; j++) samples.push(b.map((v, k) => curve(a[k], v, c[k], d[k], j/subdivisions)));
  }
  samples.push(knots.at(-1));
  const sections = [];
  let distance = 0;
  for (let i = 0; i < samples.length; i++) {
    const [x, z, width] = samples[i];
    const prev = samples[Math.max(0, i-1)], next = samples[Math.min(i+1, samples.length-1)];
    const dx = next[0]-prev[0], dz = next[1]-prev[1], mag = Math.hypot(dx, dz);
    if (i) distance += Math.hypot(x-prev[0], z-prev[1]);
    const flow = [dx/mag, dz/mag];
    const mouth = i === 0 ? source : i === samples.length - 1 ? sink : null;
    const edge = (sign) => {
      if (mouth) return ((sign > 0) !== mouth.reverse) ? mouth.b : mouth.a;
      const spread = width + Math.min(.55, width*.25) * (.64*Math.sin(distance*1.25 + sign*2) + .36*Math.sin(distance*.62 - sign));
      return [x - sign*flow[1]*spread, z + sign*flow[0]*spread];
    };
    sections.push({ x, z, distance, flow, left: edge(-1), right: edge(1) });
  }
  return { source, sink, sections };
}

export function frontierRiver(map) {
  if (!map?.pond || !map.highways || map.half < 240) return null;
  const lake = map.lakes?.find((w) => w.id === 'south_lake') || null;
  return buildBoundaryRiver(map.pond, lake);
}

// Placement exclusion only: these never become physics or navigation boxes.
export function waterwayExclusion(pond, lakes = [], river) {
  const basins = pond ? [pond,...lakes] : lakes;
  return (x,z,margin=0) => {
    if (basins.some(w=>Math.hypot((x-w.x)/(w.rx*1.07+margin),(z-w.z)/(w.rz*1.07+margin))<1)) return true;
    return river?.sections.some((s,i,sections)=>{
      if (!i) return false;
      const a = sections[i-1], dx=s.x-a.x, dz=s.z-a.z;
      const t = Math.max(0,Math.min(1,((x-a.x)*dx+(z-a.z)*dz)/(dx*dx+dz*dz)));
      const w = (p) => Math.max(Math.hypot(p.left[0]-p.x,p.left[1]-p.z),Math.hypot(p.right[0]-p.x,p.right[1]-p.z));
      return Math.hypot(x-a.x-dx*t,z-a.z-dz*t)<lerp(w(a),w(s),t)+margin;
    }) ?? false;
  };
}

const atmosphere = /* glsl */`
  uniform vec3 uFog, uSun, uMoon;
  uniform float uDay, uDawn, uDusk, uAurora, uTime;

  // Small ALU-only value noise. Use a 3D hash for stars so there is no pole/seam.
  float hash21(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973));
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
  vec3 hash33(vec3 p) {
    p = fract(p * vec3(.1031, .1030, .0973));
    p += dot(p, p.yxz + 33.33);
    return fract((p.xxy + p.yxx) * p.zyx);
  }
  float noise2(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f*f*(3.0 - 2.0*f);
    return mix(mix(hash21(i), hash21(i+vec2(1,0)), f.x),
      mix(hash21(i+vec2(0,1)), hash21(i+vec2(1,1)), f.x), f.y);
  }
  float cloudFbm(vec2 p) {
    float n = .60 * noise2(p) + .29 * noise2(p * 2.09 + 13.2);
    #ifndef WATER
      n += .11 * noise2(p * 4.17 - 10.8);
    #else
      n += .055;
    #endif
    return n;
  }
  float starLayer(vec3 d, float grid, float footprint, float field, out vec3 color) {
    vec3 p = d * grid + 31.713;
    vec3 cell = floor(p), r = hash33(cell);
    vec3 v = fract(p) - mix(vec3(.29), vec3(.71), r);
    float magnitude = hash21(cell.xy + cell.z * 29.21);
    float size = mix(.041, .145, pow(magnitude, 6.0));
    float aa = clamp(footprint * grid * .53, .025, .25);
    float hit = 1.0 - smoothstep(max(.006, size-aa*.44), min(.285, size+aa), length(v));
    float flux = size / (size + aa*.86);
    float blink = .91 + .09 * sin(uTime * (1.0 + 2.3*r.x) + r.z*110.0);
    color = mix(vec3(.63,.80,1.0), vec3(1.0,.81,.60), r.y*r.y);
    return hit * flux * flux * blink * mix(.17,1.05,pow(magnitude,5.0)) * step(field,r.x);
  }
  vec3 nightLights(vec3 d, float footprint) {
    // Oblique great circle and mottled dust lanes, rather than a straight screen overlay.
    float plane = dot(d, vec3(.68,.69,-.245));
    float band = exp(-abs(plane)*14.0);
    vec2 st = vec2(dot(d,vec3(.51,0,.86)),d.y);
    float dust = cloudFbm(st * vec2(13.0,18.0) + d.xz*3.2);
    float knot = noise2(st * vec2(44.0,68.0) - d.xz*10.0);
    float nebula = band * (0.16 + 1.58*dust*dust) * (0.40 + .60*knot);
    nebula *= 1.0 - 0.64*exp(-abs(plane + .021 + .034*(dust-.5))*64.0)*dust;
    vec3 c = mix(vec3(.052,.092,.216), vec3(.175,.18,.28), dust) * nebula;
    vec3 star;
    #ifdef WATER
      float starLight = starLayer(d, 103.0, footprint, .66 - band*.33, star);
      c += star * starLight * .18;
    #else
      float starLight = starLayer(d, 123.0, footprint, .50 - band*.32, star);
      c += star * starLight;
      starLight = starLayer(d.zxy, 256.0, footprint, .76 - band*.41, star);
      c += star * starLight * .58;
    #endif
    return c;
  }
  vec3 auroraCurtain(vec3 d, float footprint) {
    // North polar curtain. Vertical fibres travel with a meandering lower edge.
    float face = -d.z;
    float x = atan(d.x, max(.02, face));
    float t = uTime*.075;
    float bow = .106 + .065*sin(3.4*x - .29*t) + .046*sin(7.3*x + .46*t);
    float w = x + .05*sin(4.0*x + .31*t) + .09*d.y;
    float ribs = noise2(vec2(w*58.0, .4*t))* .64 + noise2(vec2(w*147.0, .19*t+9.5))*.36;
    ribs = mix(ribs, .5, smoothstep(.002, .029, footprint));
    float veil = .30 + .70*noise2(vec2(w*10.0-t*.29, 3.5));
    float h = d.y - bow;
    float fold = exp(-max(0.0,h)*mix(7.0, 13.0, ribs)) * smoothstep(-.018,.022,h);
    float arc = exp(-abs(h - .104 - .044*sin(7.0*x + .22*t))*21.0)*.19;
    vec3 tint = mix(vec3(.019,.40,.235), vec3(.175,.093,.43), smoothstep(.03,.24,h));
    float mask = smoothstep(.31,.80,face) * smoothstep(.018,.075,d.y) * (1.0-smoothstep(.40,.68,d.y));
    return mask * (tint * fold * (.18 + 1.32*ribs*ribs) * veil + vec3(.034,.112,.23)*arc) * uAurora;
  }
  vec3 moonlight(vec3 d, float footprint, float visibility) {
    float theta = length(d-uMoon);
    float halo = .029*exp(-theta * 18.0) + .018*exp(-theta*theta*47.0);
    float ring = .030*exp(-abs(theta - .108)*154.0) + .006*exp(-abs(theta - .122)*95.0);
    #ifdef WATER
      float crescent = .32*exp(-theta*theta*865.0);
    #else
      vec3 right = normalize(cross(uMoon,vec3(0,1,0)));
      vec3 up = cross(right,uMoon);
      vec3 bite = normalize(uMoon + .0072*right + .0029*up);
      float aa = max(.00065, footprint*.62);
      float disk = 1.0 - smoothstep(.019-aa, .019+aa, theta);
      float shade = smoothstep(.0186-aa, .0186+aa,length(d-bite));
      float crescent = disk*(shade*1.48 + (1.0-shade)*.017) + .16*exp(-theta*theta*638.0);
    #endif
    return vec3(.57,.73,1.0) * (halo + ring + crescent) * visibility;
  }
  vec3 skyRadiance(vec3 d, float footprint) {
    float h = max(d.y,0.0);
    float warmth = uDawn+uDusk;
    float light = smoothstep(-.25,.17,uSun.y);
    float dayMix = smoothstep(-.13,.29,uSun.y);
    float blueHour = smoothstep(-.31,-.13,uSun.y)*(1.0-smoothstep(-.11,.14,uSun.y));
    float v = 1.0-exp(-h*3.15);
    vec3 zenith = mix(vec3(.028,.123,.36), vec3(.013,.059,.239), h);
    vec3 noon = mix(vec3(.42,.58,.66),zenith,v);
    vec3 dark = mix(vec3(.023,.043,.083),vec3(.0022,.0051,.018),v);
    vec3 c = mix(dark, noon, dayMix);
    c += vec3(.004,.021,.095) * blueHour * (.50 + .50*v);

    vec2 ray = normalize(d.xz + vec2(.00001));
    vec2 solar = normalize(uSun.xz);
    float facing = .5 + .5*dot(solar,ray);
    float belt = exp(-h * mix(9.5,6.0,uDawn));
    vec3 rose = mix(vec3(.42,.091,.084),vec3(.57,.23,.18),uDawn);
    vec3 amber = mix(vec3(1.50,.36,.072),vec3(1.36,.54,.139),uDawn);
    c = mix(c, rose, warmth*pow(facing,3.0)*exp(-h*8.1)*.56);
    c += amber * warmth * belt * (.013+.85*pow(facing,6.0));
    c += vec3(.31,.082,.022)*uDawn*pow(facing,3.0)*exp(-h*4.8);
    float thetaSun = length(uSun-d);
    float sunVis = smoothstep(-.025,.035,uSun.y);
    float sunDisk = 1.0-smoothstep(.014,.019+footprint*.45,thetaSun);
    c += vec3(1.0,.67,.32) * sunVis * (.16*exp(-thetaSun*6.8) + .60*exp(-thetaSun*30.0) + sunDisk*4.5);

    float cloud = 0.0;
    // Project to a tilted, stretched cloud sheet; the horizon fades into aerial haze.
    if (h > .021 && light > .002) {
      vec2 sheet = (d.xz + vec2(.20,-.14))/(h+.31);
      vec2 p = mat2(.19,.98,-.98,.19)*sheet;
      p *= vec2(2.0,7.8);
      p += vec2(uTime*.018,uTime*.007);
      #ifndef WATER
        p += vec2(noise2(p*.44)*.39,noise2(p*.57)*.45);
      #endif
      float q = cloudFbm(p);
      float f = smoothstep(.49,.81,q)*smoothstep(.025,.10,h)*(1.0-smoothstep(.80,1.0,h));
      float edge = (1.0 - smoothstep(.53,.70,q))*f;
      vec3 shade = mix(vec3(.43,.52,.59), vec3(.20,.096,.135), warmth*pow(facing,.9));
      vec3 rim = mix(vec3(.35,.39,.40), vec3(.88,.40,.22),warmth);
      c = mix(c, shade, f*light*.49) + rim * edge * light * (.25+.91*pow(facing,4.0));
      cloud = f*light;
    }
    float stars = 1.0-smoothstep(-.32,-.066,uSun.y);
    float nightSky = smoothstep(.006,.135,h);
    if (stars > .003 && nightSky > .004) c += nightLights(d, footprint)*sqrt(stars)*nightSky*(1.0-cloud);
    if (uAurora > .001 && d.z < -.31 && h > .018) c += auroraCurtain(d, footprint);
    float moonVis = (1.0-smoothstep(-.06,.20,uSun.y))*smoothstep(.040,.13,uMoon.y);
    if (moonVis > .002 && dot(d,uMoon) > .72) c += moonlight(d, footprint, moonVis*(1.0-.72*cloud));
    return mix(uFog, c, smoothstep(-.045,.021,d.y));
  }
`;

const horizon = /* glsl */`
  // Three ridge profiles in the same dome draw as the sky. The foot is exactly
  // scene fog; the crests blend toward it instead of making a ground/sky seam.
  vec3 ridges(vec3 col, vec3 d, float aa) {
    if (d.y > .22 || d.y < -.10) return col;
    float a = atan(d.x, -d.z);
    for (int i = 0; i < 3; ++i) {
      float layer = float(i);
      float a1 = .5 + .5*sin(a*5.0 + layer*2.26);
      float a2 = .5 + .5*sin(a*11.0 - layer*1.7);
      float a3 = .5 + .5*cos(a*23.0 + layer*3.6);
      float valley = 1.0-.58*smoothstep(.70,.97,d.x);
      float relief = .46*a1*a1 + .32*a2*a2 + .16*a3 + .06*sin(a*47.0) + .018*sin(a*99.0+layer);
      float r = .012 + (.112-layer*.039)*relief*valley;
      float mask = 1.0-smoothstep(r-aa, r+aa, d.y);
      float crest = smoothstep(-.053,r,d.y);
      vec3 duskRidge = mix(vec3(.0054,.0081,.018),vec3(.0048,.0076,.014),layer*.5);
      vec3 dayRidge = vec3(.14,.19,.235) - layer*.020;
      vec3 face = mix(uFog, mix(duskRidge,dayRidge,uDay),crest*.91);
      col = mix(col,face,mask*(.89+.05*layer));
    }
    return col;
  }
`;

function makeDome(T, uniforms) {
  const geometry = new T.SphereGeometry(1, 32, 20);
  const material = new T.ShaderMaterial({
    uniforms, side: T.BackSide, depthTest: false, depthWrite: false,
    vertexShader: /* glsl */`
      varying vec3 vDir;
      void main(){
        vDir = position;
        vec4 p = projectionMatrix * vec4(mat3(viewMatrix)*position,1.0);
        gl_Position = p.xyww;
      }
    `,
    fragmentShader: /* glsl */`
      varying vec3 vDir;
      ${atmosphere}
      ${horizon}
      void main(){
        vec3 d = normalize(vDir);
        float aa = max(length(dFdx(d)),length(dFdy(d)));
        vec3 c = ridges(skyRadiance(d, aa),d,max(.001,aa));
        gl_FragColor = vec4(c,1);
        #include <tonemapping_fragment>
        gl_FragColor.rgb = mix(uFog,gl_FragColor.rgb,smoothstep(-.035,.033,d.y));
        #include <colorspace_fragment>
      }
    `,
  });
  const dome = new T.Mesh(geometry, material);
  dome.frustumCulled = false;
  dome.renderOrder = -1000;
  dome.name = 'Painted mountain pass';
  return dome;
}

export function createWaterMaterial(T, uniforms = makeUniforms(T)) {
  return new T.ShaderMaterial({
    uniforms, defines: { WATER: 1 },
    vertexShader: /* glsl */`
      attribute vec4 channel;
      attribute vec2 current;
      varying vec4 vChannel;
      varying vec2 vFlow;
      varying vec3 vWorld;
      varying float vDepth;
      void main(){
        vChannel = channel;
        vFlow = current;
        vec4 world = modelMatrix*vec4(position,1.0);
        vec4 eye = viewMatrix*world;
        vDepth = -eye.z;
        vWorld = world.xyz;
        gl_Position = projectionMatrix*eye;
      }
    `,
    fragmentShader: /* glsl */`
      varying vec4 vChannel; // normalized depth, travelling distance, cross channel, flow mix
      varying vec2 vFlow;
      varying vec3 vWorld;
      varying float vDepth;
      uniform vec2 uFogRange;
      ${atmosphere}
      ${horizon}
      vec2 pebble(vec2 p) {
        // Jittered Voronoi stones straddle cell boundaries instead of forming a
        // checkerboard. Only evaluated when the gravel footprint is resolvable.
        vec2 cell = floor(p), f = fract(p);
        float nearest = 4.0, tone = .5;
        for (int j=-1; j<=1; ++j) for (int i=-1; i<=1; ++i) {
          vec2 offset = vec2(float(i),float(j));
          vec3 seed = hash33(vec3(cell+offset,13.73));
          vec2 delta = (offset + .5 + (seed.xy-.5)*.90 - f)*vec2(.91,1.12);
          float d = dot(delta,delta)*mix(.72,1.29,seed.z);
          if (d < nearest) { nearest=d; tone=seed.z; }
        }
        float shape = sqrt(nearest) + .034*sin(dot(p,vec2(8.3,11.2)));
        return vec2(1.0-smoothstep(.23,.49,shape),tone);
      }
      void main(){
        vec2 p = vWorld.xz;
        float depth = clamp(vChannel.x,0.0,1.0);
        float moving = vChannel.w;
        vec2 uv = p - vFlow*uTime*.51;
        vec2 uv2 = p - (vFlow*.72 + vec2(.12,-.062))*uTime*.30;
        float bend = 6.0*noise2(p*.34-vec2(uTime*.09,0.0));
        float a = dot(uv,vec2(1.8,3.9)) + bend + 1.9*sin(dot(p,vec2(.51,-.91))-uTime*.68);
        float b = dot(uv,vec2(-6.2,4.2)) - .57*bend + 1.4*sin(dot(uv,vec2(.72,1.4)));
        float c = dot(uv2,vec2(9.0,-13.6)), d = dot(uv2,vec2(15.2,8.7));
        float aaW = max(length(dFdx(p)),length(dFdy(p)));
        float rolloff = 1.0-smoothstep(.066,.46,aaW);
        vec2 coarse = vec2(.55,.98)*sin(a) + vec2(-.59,.45)*sin(b);
        vec2 ripple = vec2(.39,-.72)*sin(c) + vec2(.66,.39)*sin(d);
        float longRoll = 1.0-smoothstep(.18,1.35,aaW);
        vec2 slope = coarse*(.016+.018*moving)*longRoll + ripple*rolloff*.014;
        vec3 normal = normalize(vec3(slope.x,1.0,slope.y));
        vec3 view = normalize(cameraPosition-vWorld);
        float nv = clamp(dot(normal,view),0.0,1.0);
        vec3 r = reflect(-view,normal);
        float fresnel = .035 + .965*pow(1.0-nv,4.7);
        float angular = max(.003, aaW*.036);
        vec3 env = skyRadiance(r, angular);
        env = mix(env,ridges(env,r,max(.017,angular*2.2)),.63);

        vec2 stone = vec2(.48,.46);
        float bedVisibility = (1.0-smoothstep(.065,.43,aaW))*(1.0-smoothstep(.45,.99,depth))*smoothstep(.04,.24,uDay);
        if (bedVisibility > .025) {
          vec2 floorUV = p + slope*(.9+depth*1.8) + .14*vec2(noise2(p*.91),noise2(p*.77+9.3));
          stone = mix(stone, pebble(floorUV*3.4), bedVisibility);
        }
        vec3 gravel = mix(vec3(.056,.073,.047),vec3(.173,.214,.143),stone.y);
        float bedDetail = mix(.59, 1.26, stone.x);
        vec3 shallows = mix(vec3(.090,.214,.130),gravel*bedDetail, .70);
        float caustic = pow(max(0.0, .49 + .26*sin(a+c*.17) + .25*cos(b+d*.13)),5.0);
        shallows = mix(shallows,vec3(.055,.255,.168),smoothstep(.02,.54,depth)*.63);
        shallows += vec3(.093,.178,.118)*caustic*rolloff*(1.0-depth)*.66;
        vec3 base = mix(shallows,vec3(.004,.084,.067),smoothstep(.26,.99,depth));
        base = mix(base,gravel*bedDetail*.42,1.0-smoothstep(.001,.12,depth));
        base *= mix(vec3(.040,.070,.118),vec3(1),uDay);
        float nearBank = 1.0-smoothstep(.03,.16,depth);
        // Break the shoreline foam into short streaks; a few shallow rock sills
        // generate cross-channel seams of broken white water.
        float swash = noise2(uv*vec2(1.9,1.6));
        float streak = noise2(vec2(vChannel.y*.8-uTime*.75,vChannel.z*16.0));
        float sill = 1.0-smoothstep(.06,.39,abs(sin(vChannel.y*.218 + .22*sin(vChannel.z*9.0))));
        float foam = nearBank*smoothstep(.68,.88,swash)*.23;
        foam += sill*moving*smoothstep(.59,.92,streak)*(1.0-nearBank)*.32;
        foam *= 1.0-smoothstep(.24,1.1,aaW);
        vec3 water = mix(base,env,(.10+mix(.71,.59,uDay)*fresnel)*(1.0-nearBank*.72));
        float moonVis = (1.0-smoothstep(-.075,.15,uSun.y))*smoothstep(.02,.10,uMoon.y);
        // Anisotropic, bounded glitter tracks the same moon direction as the dome.
        float alignment = max(0.0,dot(normalize(r.xz+vec2(.00001)), normalize(uMoon.xz)));
        float moonPath = pow(alignment,108.0)*exp(-abs(r.y-uMoon.y)*5.9);
        float flecks = pow(max(0.0,.53+coarse.y*.25+ripple.y*.18),4.0);
        water += vec3(.19,.31,.57)*moonPath*flecks*moonVis*(1.0-nearBank*.68)*longRoll;
        water = mix(water, mix(vec3(.050,.078,.115),vec3(.63,.72,.65),uDay), foam);
        float fog = smoothstep(uFogRange.x,uFogRange.y,vDepth);
        gl_FragColor = vec4(water,1.0);
        #include <tonemapping_fragment>
        gl_FragColor.rgb = mix(gl_FragColor.rgb,uFog,fog*(.91+.09*uDay));
        #include <colorspace_fragment>
      }
    `,
  });
}

function makeUniforms(T) {
  return {
    uFog: { value: new T.Color(0xb6b9ba) }, uFogRange: { value: new T.Vector2(65,240) },
    uSun: { value: new T.Vector3(1,.5,0).normalize() }, uMoon: { value: new T.Vector3(0,.3,-1).normalize() },
    uDay: { value: 1 }, uDawn: { value: 0 }, uDusk: { value: 0 }, uAurora: { value: 0 }, uTime: { value: 0 },
  };
}

function makeWaterGeometry(T, basins, river) {
  const positions = [], channels = [], currents = [], indices = [];
  const push = ([x,z], depth, distance, cross, moving, flow) => {
    const id = positions.length / 3;
    positions.push(x,WATER_Y,z); channels.push(depth,distance,cross,moving); currents.push(...flow);
    return id;
  };
  const depthAt = (t) => .58*Math.pow(Math.sin(Math.PI*t),.78);
  const row = (s, j, n) => {
    const moving = Math.min(1, .35 + s.distance*.13, .35 + (river.sections.at(-1).distance-s.distance)*.13);
    return Array.from({ length: CROSS+1 }, (_, k) => {
      const t = k/CROSS;
      const shallow = j === 0 || j === n-1 ? depthAt(t) : (depthAt(t)/.58)*(.73+.22*Math.sin(s.distance*.19));
      return push([lerp(s.left[0],s.right[0],t), lerp(s.left[1],s.right[1],t)], shallow, s.distance, t, moving, s.flow);
    });
  };
  let mouthRows = [];
  if (river) {
    const rows = river.sections.map((s, i, all) => row(s,i,all.length));
    for (let i = 0; i < rows.length-1; i++) for (let k = 0; k < CROSS; k++) {
      const a = rows[i][k], b = rows[i][k+1], c = rows[i+1][k], d = rows[i+1][k+1];
      indices.push(a,b,c,b,d,c);
    }
    mouthRows = [[river.source,rows[0]], [river.sink,[...rows.at(-1)].reverse()]];
  }
  for (const basin of basins) {
    const connection = mouthRows.find(([mouth]) => mouth?.w === basin);
    const [mouth, chord] = connection ?? [];
    const rim = chord ? [...chord] : [];
    const start = mouth ? mouth.angle + mouth.span : 0;
    const sweep = mouth ? TAU - 2*mouth.span : TAU;
    const count = 80;
    const wind = [.28,-.11];
    for (let j = mouth ? 1 : 0; j < count; j++) {
      const a = start + j/count*sweep;
      const w = 1 + .022*Math.sin(a*9+basin.x) + .027*Math.sin(a*5-basin.z) + .018*Math.cos(a*15);
      rim.push(push(at(basin,a,w),0,0,0,0,wind));
    }
    let outside = rim;
    for (const radius of [.87,.62,.34]) {
      const inside = rim.map((id) => push([lerp(basin.x,positions[id*3],radius),lerp(basin.z,positions[id*3+2],radius)],
        Math.max(channels[id*4],1-radius)*1.12,0,0,0,wind));
      for (let j = 0; j < rim.length; j++) {
        const k = (j+1)%rim.length;
        indices.push(outside[j],inside[j],outside[k],inside[j],inside[k],outside[k]);
      }
      outside = inside;
    }
    const center = push([basin.x,basin.z],1,0,0,0,wind);
    for (let j = 0; j < rim.length; j++) indices.push(center,outside[(j+1)%rim.length],outside[j]);
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geo.setAttribute('channel',new T.Float32BufferAttribute(channels,4));
  geo.setAttribute('current',new T.Float32BufferAttribute(currents,2));
  geo.setIndex(indices);
  return geo;
}

// A deterministic draw-only bank dressing. Occupied points are rejected by the
// caller before batching, so existing props, trees, and footpaths needn't move.
export function riverBankDetails(river, emit, isReserved = () => false) {
  let seed = 895438;
  const random = () => ((seed = (Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  for (let i = 2; i < river.sections.length-2; i++) {
    const s = river.sections[i];
    for (const side of [-1,1]) {
      const bank = side < 0 ? s.left : s.right;
      for (let k = 0; k < 3; k++) {
        if (random() < .17) continue;
        const offset = (k === 0 ? -.12 : .2+k*.66)*(.45+random());
        const along = (random()-.5)*1.3;
        const x = bank[0] + s.flow[0]*along - side*s.flow[1]*offset;
        const z = bank[1] + s.flow[1]*along + side*s.flow[0]*offset;
        const size = (.26+random()**2*1.7)*(k === 0 ? .66 : 1);
        if (!isReserved(x,z,size*.65)) emit({ kind:'rock', x,z, size, yaw:random()*TAU, moss:random() });
      }
      if (random() < .68) {
        const x = bank[0] - side*s.flow[1]*.61, z = bank[1] + side*s.flow[0]*.61;
        if (!isReserved(x,z,.53)) emit({ kind:'reed',x,z,size:.4+random(),yaw:random()*TAU,moss:random() });
      }
      if (i%13 === 7 && side === 1) {
        const x = lerp(bank[0],s.x,.33), z = lerp(bank[1],s.z,.33);
        if (!isReserved(x,z,.53)) emit({ kind:'rock',x,z,size:.8,yaw:random()*TAU,moss:random() });
      }
    }
  }
}

// Faceted stones with fractured outlines and patchy moss on the upper faces.
export function makeBankStoneGeometry(T) {
  const geo = new T.IcosahedronGeometry(1, 1);
  const pos = geo.getAttribute('position'), colors = [];
  const shale = new T.Color(0x62615a), moss = new T.Color(0x748547), c = new T.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const crust = .5 + .5*Math.sin(x*18.4+z*13.1)*Math.cos(y*10.1-z*7.7);
    const lump = .86+.14*crust+.065*Math.sin(x*20.1-y*14.6+z*12.9);
    pos.setXYZ(i,x*lump,Math.max(-.44,Math.min(.77,y))*lump,z*lump);
    const coverage = Math.max(0,Math.min(1,y*1.7+crust*.72-.36));
    c.copy(shale).lerp(moss,coverage).multiplyScalar(.70+.44*crust);
    colors.push(c.r,c.g,c.b);
  }
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geo.computeVertexNormals();
  return geo;
}

export function makeBankReedGeometry(T) {
  const positions = [], colors = [];
  const root = new T.Color(0x4c4b2b), leaf = new T.Color(0x879250), dry = new T.Color(0x97824c);
  const seed = new T.Color(0x6b4127), crown = new T.Color(0x8b603a);
  function tri(a,b,c,ca,cb,cc) {
    positions.push(...a,...b,...c);
    for (const shade of [ca,cb,cc]) colors.push(shade.r,shade.g,shade.b);
  }
  for (let i=0;i<19;i++) {
    const a = i*2.39996, rx=Math.cos(a), rz=Math.sin(a), x=rx*(.034+(i%5)*.049), z=rz*(.035+(i%4)*.061);
    const cattail = i%4===0;
    const h = cattail ? .94+(i%3)*.24 : .31+(i%7)*.12;
    const breadth = cattail ? .011 : .022+(i%3)*.009;
    const tip = cattail ? dry : i%5===1 ? dry : leaf;
    const lean = cattail ? .085+(i%3)*.024 : .29+(i%3)*.17;
    const point=(t,side,w)=>[x+rx*lean*t*t-rz*w*side,t*h,z+rz*lean*t*t+rx*w*side];
    const l=point(0,-1,breadth), r=point(0,1,breadth);
    const m=point(.54,-1,breadth*.67), n=point(.54,1,breadth*.67);
    const p=point(1,-1,breadth*.15), q=point(1,1,breadth*.15);
    tri(l,r,m,root,root,tip); tri(r,n,m,root,tip,tip);
    tri(m,n,p,tip,tip,tip); tri(n,q,p,tip,tip,tip);
    if (!cattail) continue;
    const head=point(1,0,0), radius=.028+(i%3)*.004;
    for (let j=0;j<5;j++) {
      const rim=(k,y,w)=>[head[0]+Math.cos(k*TAU/5)*radius*w,head[1]+y,head[2]+Math.sin(k*TAU/5)*radius*w];
      const a=rim(j,-.14,.7),b=rim(j+1,-.14,.7),c=rim(j,.016,1),d=rim(j+1,.016,1);
      tri(a,b,c,seed,seed,crown); tri(b,d,c,seed,crown,crown);
      tri(c,d,rim(j,.064,.25),crown,crown,dry);
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geo.computeVertexNormals();
  return geo;
}

export function createSkyWater(T, root, { pond, lakes = [], river } = {}) {
  const uniforms = makeUniforms(T);
  const sky = makeDome(T, uniforms);
  root.add(sky);
  const meshes = [sky];
  if (pond || lakes.length || river) {
    const geo = makeWaterGeometry(T, pond ? [pond,...lakes] : lakes, river);
    const water = new T.Mesh(geo,createWaterMaterial(T,uniforms));
    water.name = 'Boundary River · pond and lakes';
    root.add(water);
    meshes.push(water);
  }
  const defaultDay = evaluateDayNight(0);
  const defaultNight = evaluateDayNight(225);
  let disposed = false;
  return {
    update(dt, clock, fog) {
      if (disposed) return;
      if (fog) {
        uniforms.uFog.value.copy(fog.color);
        if (Number.isFinite(fog.near) && Number.isFinite(fog.far)) uniforms.uFogRange.value.set(fog.near,fog.far);
      }
      const fc = fog?.color;
      const inheritedDay = fc ? Math.min(1, Math.max(0,(.25*fc.r+.55*fc.g+.2*fc.b-.006)*8.8)) : 1;
      const state = clock?.sunDir ? clock : (1-(clock?.night ?? 1-inheritedDay) > .5 ? defaultDay : defaultNight);
      uniforms.uSun.value.fromArray(state.sunDir);
      uniforms.uMoon.value.fromArray(state.moonDir);
      uniforms.uDawn.value = state.dawn;
      uniforms.uDusk.value = state.dusk;
      uniforms.uAurora.value = clock?.sunDir ? state.aurora : 0;
      uniforms.uDay.value = clock ? 1-clock.night : inheritedDay;
      uniforms.uTime.value += dt;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const mesh of meshes) {
        mesh.removeFromParent(); mesh.geometry.dispose(); mesh.material.dispose();
      }
    },
  };
}
