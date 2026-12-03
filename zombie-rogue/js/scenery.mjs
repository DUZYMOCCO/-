// Boundary City · Golden-hour overgrown ruins, with procedural sky and inherited lights.
// Integrates Opus's scenery_flora.mjs (birch/cedar/broadleaf/vineCurtain/meadow/crack)
// + env_overgrown.mjs (abandoned cars, street relics, puddles, sunlit drifting spores)
// within the strict mobile draw budget (<= 8 Meshes via InstancedMesh batching).
import {farBoxes} from '../../zombie-tps/js/world.js?v=46';
import {mergeGeometries} from '../vendor/BufferGeometryUtils.js';
import {generateOvergrownCity,stepSpores} from './env_overgrown.mjs?v=67';
import {
  tree,treeKind,birch,cedar,shrub,vineCurtain,meadow,crack,makeRng,
  buildReservedRects,isInReservedRect,filterFloraParts,scatterFrontierMeadows,
} from './scenery_flora.mjs?v=31';
import {applyHeightFog,DAY_SUN} from './render_profile.mjs?v=40';
import {biomeAt,BIOME_FLORA} from './world_biomes.mjs?v=1';

const TAU = Math.PI * 2;
function sequence(seed) { return () => ((seed = (Math.imul(seed,1664525)+1013904223)>>>0)/4294967296); }

// 根元原点(0..1)の草束ジオメトリ（5枚の細長くしなる草ブレードが放射状に広がる）
function makeTuftGeo(T) {
  const blades = [];
  for (let i = 0; i < 5; i++) {
    const a = (i * TAU) / 5 + (i % 2) * 0.25;
    const h = 0.72 + (i % 3) * 0.16;
    const w = 0.11 + (i % 2) * 0.03;
    const pos = new Float32Array([
      -w, 0, 0,  w, 0, 0,  -w * 0.55, h * 0.55, 0.12,
       w, 0, 0,  w * 0.55, h * 0.55, 0.12,  -w * 0.55, h * 0.55, 0.12,
      -w * 0.55, h * 0.55, 0.12,  w * 0.55, h * 0.55, 0.12,  0, h, 0.34,
    ]);
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(pos, 3));
    g.computeVertexNormals();
    g.rotateY(a);
    blades.push(g);
  }
  const merged = mergeGeometries(blades, false);
  for (const g of blades) g.dispose();
  return merged;
}

// 繊細な針葉樹の枝葉スカート（14方向へ張り出してわずかに垂れ下がる有機的シルエット）
function makeConiferTierGeo(T) {
  const segs = 28;
  const pos = [], idx = [];
  const tip = 0;
  pos.push(0, 0.52, 0);
  // 上段の枝張り（中腹）
  for (let i = 0; i < segs; i++) {
    const a = (i * TAU) / segs;
    const frond = i % 2 === 0 ? 1.0 : 0.68;
    const r = 0.36 * frond;
    const y = 0.06 - (i % 2 === 0 ? 0.08 : 0.0);
    pos.push(Math.cos(a) * r, y, Math.sin(a) * r);
  }
  // 下段の垂れ枝（裾）
  for (let i = 0; i < segs; i++) {
    const a = (i * TAU) / segs + (TAU / segs) * 0.25;
    const frond = i % 2 === 0 ? 1.06 : 0.72;
    const r = 0.58 * frond;
    const y = -0.50 - (i % 2 === 0 ? 0.10 : -0.02);
    pos.push(Math.cos(a) * r, y, Math.sin(a) * r);
  }
  for (let i = 0; i < segs; i++) {
    const n = (i + 1) % segs;
    idx.push(tip, 1 + n, 1 + i);
    const u0 = 1 + i, u1 = 1 + n;
    const d0 = 1 + segs + i, d1 = 1 + segs + n;
    idx.push(u0, u1, d1, u0, d1, d0);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// プロシージャル枝葉アルファテクスチャ（数十枚の小さな葉が重なる繊細なシルエット）
function makeFoliageTexture(T) {
  if (typeof document === 'undefined') return null;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size; canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.clearRect(0, 0, size, size);
  let s = 0x91e5b3;
  const rand = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
  // 中心から放射状に重なる小葉クラスターを描画
  for (let i = 0; i < 64; i++) {
    const ang = rand() * TAU;
    const dist = Math.sqrt(rand()) * 78;
    const cx = 128 + Math.cos(ang) * dist;
    const cy = 128 + Math.sin(ang) * dist;
    const rx = 18 + rand() * 18;
    const ry = 9 + rand() * 9;
    const rot = ang + (rand() - 0.5) * 1.1;
    const shade = Math.round(188 + (1 - dist / 95) * 42 + (rand() - 0.5) * 30);
    const gCol = Math.min(255, shade + 12);
    const bCol = Math.max(140, shade - 14);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    ctx.fillStyle = `rgb(${shade},${gCol},${bCol})`;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// 8枚の交差・湾曲葉カードによる立体的な広葉樹クラスター（球外向き＋上向き柔法線）
function makeFoliageClusterGeo(T) {
  const cards = [];
  const angles = [
    [0, 0, 0], [0.55, 0.85, 0.25], [-0.52, 1.7, -0.22], [0.42, 2.55, 0.3],
    [-0.48, 3.4, -0.18], [0.6, 4.25, 0.2], [-0.35, 5.1, -0.3], [1.15, 0.4, 0.15],
  ];
  for (let i = 0; i < angles.length; i++) {
    const [rx, ry, rz] = angles[i];
    const g = new T.PlaneGeometry(2.15, 2.15, 2, 2);
    const p = g.attributes.position;
    for (let v = 0; v < p.count; v++) {
      const x = p.getX(v), y = p.getY(v);
      // わずかにドーム状に膨らませる
      p.setZ(v, -(x * x + y * y) * 0.12);
    }
    g.rotateX(rx); g.rotateY(ry); g.rotateZ(rz);
    const n = g.attributes.normal;
    for (let v = 0; v < p.count; v++) {
      // 柔らかな木漏れ日陰影のため、法線を球外向き＋上向きへブレンド
      const nx = p.getX(v) * 0.65, ny = p.getY(v) * 0.65 + 0.72, nz = p.getZ(v) * 0.65;
      const len = Math.hypot(nx, ny, nz) || 1;
      n.setXYZ(v, nx / len, ny / len, nz / len);
    }
    cards.push(g);
  }
  const merged = mergeGeometries(cards, false);
  for (const g of cards) g.dispose();
  return merged;
}

// 上端原点(0..-1)の垂れツタ。葉の裏表を別の折面で造形する。
function makeFrondGeo(T) {
  const pos = [], index = [];
  for (let i = 0; i < 7; i++) for (const side of [-1, 1]) {
    const y = -i * 0.128 - (side + 1) * 0.027;
    const w = (0.48 - i * 0.048) * side, size = 0.25 - i * 0.018;
    const z = Math.sin(i * 1.1 + side) * 0.15;
    const start = pos.length / 3;
    pos.push(0, y, 0, w * 0.38, y + size * .32, z, w, y - size * .88, z + 0.21,
      w * .38, y - size*.82, z + 0.05, w * .44, y - size*.26, z + 0.39);
    for (let j = 0; j < 4; j++) index.push(start + j, start + (j + 1) % 4, start + 4);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

function makePuddleGeo(T) {
  const pos = [0, 0, 0], indices = [];
  const segments = 18;
  for (let i = 0; i < segments; i++) {
    const a = i * TAU / segments;
    const r = 0.43 + 0.064 * Math.sin(3 * a + 0.1) + 0.04 * Math.cos(7 * a);
    pos.push(r * Math.cos(a), 0, r * Math.sin(a));
    indices.push(0, 1 + (i + 1) % segments, i + 1);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

// Painted golden-hour sky cyclorama with 3 smooth ridged mountain ranges and warm sun halo.
function cyclorama(T, random) {
  const pos=[], rgb=[], c=new T.Color(), c2=new T.Color();
  function vertex(a,h,col) { pos.push(Math.sin(a),h,-Math.cos(a)); c.set(col); rgb.push(c.r,c.g,c.b); }
  function vertexRGB(a,h,r,g,b) { pos.push(Math.sin(a),h,-Math.cos(a)); rgb.push(r,g,b); }
  function face(p,q,r,col) { for (const [a,h] of [p,q,r]) vertex(a,h,col); }
  const rings=[[-4,0xdfb596],[0,0xf6c89e],[.13,0xfce0b8],[.30,0xe8ceb8],[.56,0x96b3d4],[1.08,0x5a89b8],[3,0x376d9e],[100,0x274e78]];
  for(let i=0;i<72;i++) for(let j=1;j<rings.length;j++) {
    const a=i*TAU/72,b=(i+1)*TAU/72,[h,k]=rings[j-1],[u,v]=rings[j];
    for(const [x,y,col] of [[a,h,k],[b,h,k],[a,u,v],[a,u,v],[b,h,k],[b,u,v]]) vertex(x,y,col);
  }
  // Soft layered golden-hour clouds.
  for(let i=0;i<64;i++) {
    const a=random()*TAU,h=.16+random()**1.35*.72,w=.10+random()*.46,d=.007+random()*.022;
    face([a,h],[a+w*.36,h+d],[a+w,h+d*.16],0xe3cad2);
    face([a+w*.12,h-.002],[a+w*.56,h+d*.28],[a+w,h+d*.16],0xfde3c8);
  }
  // 3 smooth multi-octave ridged mountain ranges (far alpine -> mid forested ridge -> near rolling hills).
  const sunA = Math.atan2(DAY_SUN[0], -DAY_SUN[2]);
  const ridgeHeight = (a, layer, base, amp) => {
    const n1 = 1 - Math.abs(Math.sin(1.5 * a + layer * 1.7 + 0.4));
    const n2 = 1 - Math.abs(Math.sin(3.5 * a - layer * 2.3 + 1.1));
    const n3 = 0.5 + 0.5 * Math.sin(7.0 * a + layer * 3.1);
    const n4 = 0.5 + 0.5 * Math.cos(13.0 * a - layer * 1.9);
    const n5 = 0.5 + 0.5 * Math.sin(23.0 * a + layer * 4.3);
    const shape = (n1 * n1 * 0.46 + n2 * n2 * 0.28 + n3 * 0.14 + n4 * 0.08 + n5 * 0.04);
    return base + amp * shape;
  };
  const mountainLayers = [
    // [layer, segs, base, amp, ridgeLit, ridgeShade, midCol, footMist]
    [0, 220, .095, .215, 0xd8c6cf, 0x8e9bb2, 0x9aa4b6, 0xddc6ba],
    [1, 200, .048, .135, 0x8ea6a6, 0x5c7785, 0x738e93, 0xbdb9ad],
    [2, 180, .016, .068, 0x6f916c, 0x486b5c, 0x5b7f64, 0x9aa88c],
  ];
  for (const [layer, n, base, amp, litHex, shadeHex, midHex, footHex] of mountainLayers) {
    const hs = Array.from({ length: n }, (_, i) => ridgeHeight(i * TAU / n, layer, base, amp));
    const cLit = new T.Color(litHex), cShade = new T.Color(shadeHex), cMid = new T.Color(midHex), cFoot = new T.Color(footHex);
    const bandFrac = [0.0, 0.36, 0.72, 1.0];
    const colAt = (i, frac) => {
      const prev = hs[(i - 1 + n) % n], next = hs[(i + 1) % n];
      const slope = (next - prev) * n * 0.08;
      const a = i * TAU / n;
      const sunSide = Math.max(0, Math.min(1, 0.5 + slope * Math.cos(a - sunA) * 0.55 + Math.cos(a - sunA) * 0.22));
      c.copy(cShade).lerp(cLit, sunSide);
      if (frac < 0.45) {
        c2.copy(cFoot).lerp(cMid, frac / 0.45);
        c.lerp(c2, 1 - frac * 1.4);
      } else {
        c2.copy(cMid).lerp(c, (frac - 0.45) / 0.55);
        c.copy(c2);
      }
      return [c.r, c.g, c.b];
    };
    const footY = -0.14;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const a = i * TAU / n, b = (i + 1) * TAU / n;
      for (let k = 0; k < bandFrac.length - 1; k++) {
        const f0 = bandFrac[k], f1 = bandFrac[k + 1];
        const y00 = footY + (hs[i] - footY) * f0, y01 = footY + (hs[i] - footY) * f1;
        const y10 = footY + (hs[j] - footY) * f0, y11 = footY + (hs[j] - footY) * f1;
        const c00 = colAt(i, f0), c01 = colAt(i, f1), c10 = colAt(j, f0), c11 = colAt(j, f1);
        vertexRGB(a, y00, ...c00); vertexRGB(b, y10, ...c10); vertexRGB(a, y01, ...c01);
        vertexRGB(a, y01, ...c01); vertexRGB(b, y10, ...c10); vertexRGB(b, y11, ...c11);
      }
    }
  }
  const geo=new T.BufferGeometry(); geo.setAttribute('position',new T.Float32BufferAttribute(pos,3)); geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
  const mat=new T.ShaderMaterial({vertexColors:true,side:T.DoubleSide,depthWrite:false,depthTest:false,
    uniforms:{uDay:{value:1},uSunset:{value:0},uTwilight:{value:new T.Color(0xd98758)},uSun:{value:new T.Vector3(...DAY_SUN).normalize()}},
    vertexShader:`varying vec3 tint; varying vec3 dir; void main(){ tint=color; dir=normalize(position); vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.); gl_Position=p.xyww; }`,
    fragmentShader:`
      varying vec3 tint; varying vec3 dir;
      uniform float uDay, uSunset;
      uniform vec3 uTwilight, uSun;
      void main(){
        float s=max(0.0,dot(normalize(dir),uSun));
        vec3 halo=vec3(1.0,0.88,0.62)*(pow(s,12.0)*0.27+pow(s,70.0)*0.37+pow(s,1200.0)*0.68);
        vec3 dayCol=min(vec3(1.0),tint+halo);
        vec3 nightCol=tint*vec3(.016,.03,.068);
        float glow=dot(dayCol,vec3(.2126,.7152,.0722));
        vec3 twilight=uTwilight*(.20+.80*glow);
        gl_FragColor=vec4(mix(mix(nightCol,dayCol,uDay),twilight,uSunset),1.);
        #include <colorspace_fragment>
      }`});
  const mesh=new T.Mesh(geo,mat); mesh.frustumCulled=false; mesh.renderOrder=-1000; mesh.name='Painted mountain pass'; return mesh;
}

// 丘の地面色（中央の2丘は翻案した芝、外周はバイオームの土色へ寄せる）
function hillPalette(hill) {
  switch (hill.biome) {
    case 'wasteland': return [0x6e4230, 0x8a5236, 0x9f6a44];
    case 'forest': return [0x273c26, 0x35512e, 0x476238];
    case 'wetlands': return [0x3a4c42, 0x4d6350, 0x5f7660];
    default: return [0x5c6e41, 0x74884c, 0x889957];
  }
}

// 滑らかなS字プロファイルの芝生丘陵ジオメトリ（頂点カラーで麓→頂上の自然な草グラデーション）
function makeHillsGeo(T, hills) {
  const parts = [];
  const segs = 32, rings = 6;
  for (const hill of hills) {
    const [b, m, t] = hillPalette(hill);
    const baseCol = new T.Color(b), midCol = new T.Color(m), topCol = new T.Color(t), c = new T.Color();
    const pos = [], col = [], idx = [];
    // 頂上中心
    pos.push(hill.x, hill.height + 0.02, hill.z);
    col.push(topCol.r, topCol.g, topCol.b);
    for (let r = 0; r <= rings; r++) {
      const t = r / rings; // 0=頂上縁, 1=麓
      const rad = hill.rTop + (hill.rBase - hill.rTop) * t;
      const h = hill.height * (0.5 + 0.5 * Math.cos(Math.PI * t));
      c.copy(topCol).lerp(midCol, Math.min(1, t * 1.4)).lerp(baseCol, Math.max(0, (t - 0.45) / 0.55));
      for (let s = 0; s < segs; s++) {
        const a = (s * TAU) / segs;
        const wobble = 1 + 0.045 * Math.sin(a * 3 + hill.x) + 0.03 * Math.cos(a * 5 + hill.z);
        const rr = rad * (r === 0 ? 1 : wobble);
        pos.push(hill.x + Math.cos(a) * rr, h + (r === rings ? -0.04 : 0.02), hill.z + Math.sin(a) * rr);
        const shade = 0.94 + 0.06 * Math.cos(a - 0.7);
        col.push(c.r * shade, c.g * shade, c.b * shade);
      }
    }
    // 頂上キャップ
    for (let s = 0; s < segs; s++) idx.push(0, 1 + ((s + 1) % segs), 1 + s);
    // 斜面リング
    for (let r = 0; r < rings; r++) {
      const rowA = 1 + r * segs, rowB = 1 + (r + 1) * segs;
      for (let s = 0; s < segs; s++) {
        const n = (s + 1) % segs;
        idx.push(rowA + s, rowA + n, rowB + n, rowA + s, rowB + n, rowB + s);
      }
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new T.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    parts.push(g);
  }
  const merged = mergeGeometries(parts, false);
  for (const g of parts) g.dispose();
  return merged;
}

// 外周バイオームの地面色を、頂点カラーの低ポリ地面パッチ1枚で表現する（追加ドロー 1）。
// 中央 115m は town の草色へ溶かし、外周は赤土・深緑・湿地・灰色の工業土へ。継ぎ目は円環ブレンドで隠す。
function makeBiomeGround(T, half) {
  if (half < 200) return null;
  const n = 26;
  const size = half * 2;
  const geo = new T.PlaneGeometry(size, size, n, n).rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const col = new Float32Array(pos.count * 3);
  const c = new T.Color();
  const townTint = new T.Color(0x7f9a6a);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const biome = biomeAt(x, z);
    c.set(biome.groundTint);
    // 核へ近づくほど town の草色へ（外周と中央の境目を柔らかく）
    const r = Math.hypot(x, z);
    const k = Math.min(1, Math.max(0, (r - 96) / 46));
    c.lerp(townTint, 1 - k);
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new T.BufferAttribute(col, 3));
  const mat = new T.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.78, depthWrite: false });
  applyHeightFog(mat);
  const mesh = new T.Mesh(geo, mat);
  mesh.name = 'Boundary City biome ground';
  // 地面(0)より上・水面(0.005)より下に置く。水面は不透明で先に描かれるので深度で負け、
  // 池や水たまりを色付きオーバーレイが覆わない（追加ドローは 1 枚だけ）。
  mesh.position.y = 0.003;
  mesh.renderOrder = 1;
  mesh.matrixAutoUpdate = false;
  mesh.updateMatrix();
  return { mesh, dispose() { mesh.removeFromParent(); geo.dispose(); mat.dispose(); } };
}

const DEFAULT_FRONTIER_HILLS = [
  { id: 'east_hill', x: 56, z: -58, rBase: 22, rTop: 9, height: 2.5 },
  { id: 'west_hill', x: -54, z: 44, rBase: 19, rTop: 7.5, height: 2.0 },
];
const DEFAULT_FRONTIER_POND = { x: 38, z: 58, rx: 13, rz: 9.5 };
const DEFAULT_FRONTIER_LAKES = [
  { id: 'south_lake', x: 125, z: 195, rx: 38, rz: 28 },
];

export function attachScenery(scene,T,{map,surfaces,hasRuinFacade}={}) {
  const root=new T.Group(),random=sequence(0x3cd64),floraRng=makeRng(0x6f10a3),half=map?.half??44;
  root.name='Boundary City scenery'; const sky=cyclorama(T,random);root.add(sky);
  const batches=new Map(),geos={
    box:new T.BoxGeometry(1,1,1),
    tank:new T.CylinderGeometry(.5,.5,1,12),
    peak:makeConiferTierGeo(T),
    leaf:makeFoliageClusterGeo(T),
    tuft:makeTuftGeo(T),
    frond:makeFrondGeo(T),
  };
  const paint = new T.MeshStandardMaterial({flatShading:true,roughness:.92,envMapIntensity:.58,side:T.DoubleSide});
  applyHeightFog(paint);
  const foliageTex = makeFoliageTexture(T);
  const leafPaint = new T.MeshStandardMaterial({
    map: foliageTex,
    alphaTest: foliageTex ? .40 : 0,
    roughness: .84,
    envMapIntensity: .62,
    side: T.DoubleSide,
  });
  applyHeightFog(leafPaint);
  const smoothPaint = new T.MeshStandardMaterial({
    roughness: .88,
    envMapIntensity: .58,
    side: T.DoubleSide,
  });
  applyHeightFog(smoothPaint);
  const tmp=new T.Object3D(),color=new T.Color();
  function part(key,x,y,z,w,h,d,tint,rz=0,ry=0,rx=0) {
    if(!geos[key])return;
    tmp.position.set(x,y,z);tmp.scale.set(w,h,d);tmp.rotation.set(rx,ry,rz);tmp.updateMatrix();
    if(!batches.has(key))batches.set(key,[]);batches.get(key).push([tmp.matrix.clone(),tint]);
  }
  const emit=list=>{for(const p of list)part(p.shape,p.x,p.y,p.z,p.w,p.h,p.d,p.color,p.rz,p.ry,p.rx);};
  const reserved=buildReservedRects({ruins:map?.ruins,houses:map?.houses,includeDefaultRuins:half>=90,margin:0.5});
  const emitFlora=list=>emit(filterFloraParts(list,reserved));
  const steel=0x425456,cream=0xe7d7b1,oxide=0xa65236;

  // Elevated rusted municipal water tank (north-west landmark).
  const tx=-8,tz=-half-5;
  for(const dx of [-1.8,1.8])for(const dz of [-1.8,1.8])part('box',tx+dx,6,tz+dz,.28,12,.28,steel);
  for(const dz of [-1.8,1.8])for(const y of [4,9])for(const s of [-1,1])part('box',tx,y,tz+dz,.13,6,.13,steel,s*.63);
  part('tank',tx,14,tz,6.3,5,6.3,oxide);part('tank',tx,14.6,tz,6.36,1.1,6.36,cream);
  part('tank',tx,11.55,tz,6.7,.35,6.7,steel);part('peak',tx,17.25,tz,6.8,1.6,6.8,0x536e70);

  // Eastern emergency relay tower.
  for(let i=0;i<8;i++){const w=1.45-i*.14;part('box',half+5,1.6+3.2*i,-12,w,3.2,w,i%2?cream:oxide);}
  part('box',half+5,25.8,-12,3.2,.16,.18,steel);

  // Distant city shells + rooftop birch/cedar trees.
  if(map?.theme?.far==='city') for(const [i,b] of farBoxes(map).entries()) {
    const x=(b.minX+b.maxX)/2,z=(b.minZ+b.maxZ)/2,w=b.maxX-b.minX,h=b.maxY;
    const facingZ=Math.abs(z)>Math.abs(x),front=(facingZ?z:x)-Math.sign(facingZ?z:x)*(w*.5+.05);
    part('box',x,h+.14,z,w+.28,.28,w+.28,0x617579);
    if(i%3!==0)part('box',x+.3,h+.72,z,w*.57,1.16,w*.46,0x687d7e);
    if(i%7===0){part('box',x,h+3,z,.14,6,.14,steel);part('box',x,h+4.7,z,2.5,.08,.1,steel);}
    if(i%4===1) emit(birch(floraRng,x-(w*.18),z,{y:h+.25,height:4.2+floraRng()*2.2}));
    else if(i%4===3) emit(cedar(floraRng,x+(w*.16),z,{y:h+.25,height:4.8+floraRng()*2.6}));
    for(let row=2;row<h-1;row+=2.9){
      for(const col of [-.31,0,.31]){
        const warm=random()<.18,tint=warm?0xe8ba83:0x475961;
        const faceX=facingZ?x+col*w:front,faceZ=facingZ?front:z+col*w;
        part('box',faceX,row,faceZ,facingZ?w*.19:.13,1.14,facingZ?.13:w*.19,tint);
      }
      // Distant concrete strip runs under all three bays, like a shared floor slab.
      part('box',facingZ?x:front,row-.60,facingZ?front:z,facingZ?w*.88:.24,.16,facingZ?.24:w*.88,0x858c84);
      if(i%3===0) part('box',facingZ?x:front,row+.63,facingZ?front:z,facingZ?w*.86:.24,.15,facingZ?.24:w*.86,0x999b8f);
    }
  }

  // Perimeter forest: mixed cedars, birches, and broadleaves (replacing blocky firs).
  // 第21弾: 外周林の本数は half に連動するが総数は据え置き。
  // 640m: 外周林 110 ＋ 街路樹 56 ＋ 屋上 8 ＝ 木合計 174 ≤ 180（モバイル予算）。狭いマップは従来 78 本。
  const perimeterTrees = half >= 200 ? 110 : 78;
  for(let i=0;i<perimeterTrees;i++) {
    // 640m では外周 4 バイオームの外側（half+35〜half+110）へ遠景の林縁リングを広げる。
    const ringLo = half >= 200 ? 35 : 4.5, ringSpan = half >= 200 ? 75 : 8;
    const side=i%4,axis=(random()*2-1)*(half+12),edge=half+ringLo+random()*ringSpan;
    const x=side<2?axis:(side===2?edge:-edge),z=side<2?(side===0?edge:-edge):axis;
    if(Math.abs(x-tx)<4.5&&Math.abs(z-tz)<4.5)continue;
    const h=5+random()*5.5;
    // 外周はバイオームで樹種が変わる（原生林=杉、湿地=白樺、荒野/工業筋=まばらな広葉樹）。
    const biome=biomeAt(x,z);
    const warmth=BIOME_FLORA[biome.id]?.tree ?? 0.4;
    const kind=biome.treeKind==='cedar'?'cedar':biome.treeKind==='birch'?(random()<0.7?'birch':'broadleaf')
      :(random()>warmth?'cedar':random()<0.5?'birch':'broadleaf');
    emit(tree(kind,floraRng,x,z,{height:h}));
  }

  // Upgrade street tree anchors (mat==='log') with proper birch / broadleaf / cedar + lush meadow base.
  for(const b of map?.boxes??[]) if(b.mat==='log'&&b.collide&&b.minY===0&&b.maxY>2&&b.maxX-b.minX<1) {
    const x=(b.minX+b.maxX)/2,z=(b.minZ+b.maxZ)/2;
    const kind=treeKind(x,z);
    emit(tree(kind,floraRng,x,z,{height:Math.max(4.6,b.maxY+2.4)}));
    emitFlora(meadow(floraRng,x,z,{radius:1.45,flowers:.8}));
  }

  // Cascading vine curtains & rooftop saplings on ruined brick buildings.
  let roofTrees=0;
  for(const b of map?.boxes??[]) if(b.mat==='brick'&&b.maxY>1.8&&Math.abs(b.minX)<half-2&&Math.abs(b.minZ)<half-2) {
    const w=b.maxX-b.minX,d=b.maxZ-b.minZ,cx=(b.minX+b.maxX)/2,cz=(b.minZ+b.maxZ)/2;
    if(random()<.55){
      const alongX=w>=d;
      const side=random()<.5?1:-1;
      if(alongX){
        emitFlora(vineCurtain(floraRng,{x0:b.minX+.25,z0:side>0?b.maxZ:b.minZ,x1:b.maxX-.25,z1:side>0?b.maxZ:b.minZ,nx:0,nz:side,top:b.maxY,maxLen:b.maxY*.78,density:1.8}));
      }else{
        emitFlora(vineCurtain(floraRng,{x0:side>0?b.maxX:b.minX,z0:b.minZ+.25,x1:side>0?b.maxX:b.minX,z1:b.maxZ-.25,nx:side,nz:0,top:b.maxY,maxLen:b.maxY*.78,density:1.8}));
      }
    }
    if(roofTrees<8&&w>=2.2&&d>=2.2&&random()<.35){
      roofTrees++;
      emit(tree(roofTrees%2?'birch':'cedar',floraRng,cx,cz,{y:b.maxY,height:3.2+floraRng()*1.8}));
    }
    if(random()<.4){
      const mx=cx+(random()-.5)*(w+.8), mz=cz+(random()-.5)*(d+.8);
      emitFlora(meadow(floraRng,mx,mz,{radius:.95,flowers:.7}));
    }
  }

  // Asphalt cracks with sprouting grass & wildflowers along open streets + lush frontier meadow tufts.
  for(let i=0;i<18;i++){
    const cx=(floraRng()*2-1)*(half-6), cz=(floraRng()*2-1)*(half-6);
    if(isInReservedRect(cx,cz,reserved))continue;
    emitFlora(crack(floraRng,cx,cz,floraRng()*TAU));
  }
  const frontierHills = half > 60 ? (map?.hills ?? DEFAULT_FRONTIER_HILLS) : [];
  const frontierPond = half > 60 ? (map?.pond ?? DEFAULT_FRONTIER_POND) : null;
  if (half > 60) {
    // 池のエリアには野草を散布しないよう予約矩形へ追加
    const meadowReserved = frontierPond
      ? [...reserved, { minX: frontierPond.x - frontierPond.rx - 1, maxX: frontierPond.x + frontierPond.rx + 1, minZ: frontierPond.z - frontierPond.rz - 1, maxZ: frontierPond.z + frontierPond.rz + 1 }]
      : reserved;
    // 散布「範囲」は half に連動する（scatterFrontierMeadows が half-10 の箱へ散らす）が、
    // インスタンス総数は据え置き＝広い世界ほど草は自然にまばらになる（予算を増やさない）。
    emit(scatterFrontierMeadows(floraRng, half, meadowReserved, 160));
    // 崩れた高架ハイウェイの縁に繊細な垂れツタと立体低木（追加ドロー 0）
    emit(vineCurtain(floraRng, { x0: -56.0, z0: -44.65, x1: -46.5, z1: -44.65, nx: 0, nz: -1, top: 7.75, maxLen: 3.2, density: 1.4 }));
    emit(vineCurtain(floraRng, { x0: -44.0, z0: -44.65, x1: -34.0, z1: -44.65, nx: 0, nz: -1, top: 7.75, maxLen: 3.4, density: 1.5 }));
    emit(vineCurtain(floraRng, { x0: -25.0, z0: -44.65, x1: -15.0, z1: -44.65, nx: 0, nz: -1, top: 7.75, maxLen: 3.1, density: 1.4 }));
    emit(vineCurtain(floraRng, { x0: -10.0, z0: -35.35, x1: 2.0, z1: -35.35, nx: 0, nz: 1, top: 7.75, maxLen: 2.9, density: 1.3 }));
    for (const sx of [-52.0, -44.5, -39.0, -24.0, -18.0, -4.0]) emit(shrub(floraRng, sx, 7.8, -44.0, 0.72));
    // 廃墟4棟の上縁からも繊細な垂れツタを垂らす（新配置に自動追従・追加ドロー 0）
    const ruinList = Array.isArray(map?.ruins) && map.ruins.length ? map.ruins : [];
    for (const r of ruinList) {
      if (r.height < 4.5) continue; // 低い建物には旧ビル用の垂れツタを掛けない
      const top = Math.max(4.5, (r.height || 7) - 0.35);
      const zFront = r.z + r.d * 0.5 + 0.12;
      const hw = r.w * 0.45;
      // 手作りファサードの看板に旧ツタを重ねない。周囲の景観の乱数列はそのまま。
      const left=vineCurtain(floraRng, { x0: r.x - hw, z0: zFront, x1: r.x - 1.8, z1: zFront, nx: 0, nz: 1, top, maxLen: 2.6, density: 1.3 });
      const right=vineCurtain(floraRng, { x0: r.x + 1.8, z0: zFront, x1: r.x + hw, z1: zFront, nx: 0, nz: 1, top, maxLen: 2.6, density: 1.3 });
      if(!hasRuinFacade?.(r)) { emit(left); emit(right); }
    }
    // 2つの芝生丘の頂上縁・斜面に草束と小低木を添える
    for (const h of frontierHills) {
      for (let i = 0; i < 14; i++) {
        const a = (i * TAU) / 14 + floraRng() * 0.3;
        const r = h.rTop + 1.2 + floraRng() * 4.5;
        const t = Math.min(1, Math.max(0, (r - h.rTop) / Math.max(1, h.rBase - h.rTop)));
        const y = h.height * (0.5 + 0.5 * Math.cos(Math.PI * t));
        part('tuft', h.x + Math.cos(a) * r, y, h.z + Math.sin(a) * r, 0.42, 0.36, 0.42, 0x769952, 0, a, 0);
      }
    }
    // 南東の池：岸辺の石・葦の群生・水面の睡蓮・北岸の朽ちた木の桟橋（追加ドロー 0）
    if (frontierPond) {
      const { x: px, z: pz, rx, rz } = frontierPond;
      // 岸辺の石と背の高い葦（北岸の桟橋口だけ空ける）
      for (let i = 0; i < 28; i++) {
        const a = (i * TAU) / 28;
        const sx = px + Math.cos(a) * (rx + 0.55 + (i % 3) * 0.25);
        const sz = pz + Math.sin(a) * (rz + 0.55 + ((i + 1) % 3) * 0.25);
        if (Math.abs(sx - px) < 2.2 && sz < pz) continue; // 桟橋の入口を空ける
        part('box', sx, 0.14, sz, 0.75 + (i % 3) * 0.3, 0.30 + (i % 2) * 0.14, 0.65 + ((i + 1) % 3) * 0.25, i % 2 ? 0x7b7d75 : 0x8d887a, 0.05 * Math.sin(i), a, 0);
        if (i % 2 === 0) {
          part('tuft', sx * 0.96 + px * 0.04, 0.02, sz * 0.96 + pz * 0.04, 0.48, 0.95 + (i % 3) * 0.22, 0.48, 0x5d8247, 0, a + 0.5, 0);
        }
      }
      // 水面に浮かぶ睡蓮の葉
      for (const [dx, dz, s] of [[-5.2, 2.4, 0.55], [-4.3, 3.1, 0.42], [6.4, -1.8, 0.52], [5.5, -2.5, 0.38], [2.2, 4.6, 0.48]]) {
        part('leaf', px + dx, 0.055, pz + dz, s, 0.02, s, 0x4f7842, 0, dx, 0);
      }
      // 北岸から池へ突き出す朽ちた木の桟橋（杭6本＋木板10枚）
      const pierZ0 = pz - rz - 1.2, pierLen = 5.4;
      for (const dx of [-1.05, 1.05]) {
        for (let k = 0; k < 3; k++) {
          const kz = pierZ0 + 0.6 + k * 2.1;
          part('tank', px + dx, 0.28, kz, 0.18, 0.76, 0.18, 0x5c4632);
        }
        part('box', px + dx, 0.22, pierZ0 + pierLen * 0.5, 0.14, 0.12, pierLen, 0x634b35);
      }
      for (let k = 0; k < 10; k++) {
        const kz = pierZ0 + 0.25 + k * 0.52;
        part('box', px, 0.31, kz, 2.35, 0.06, 0.38, k % 3 === 0 ? 0x6e563e : 0x7e6448, (k % 2 ? 1 : -1) * 0.015, (k === 7 ? 0.08 : 0), 0);
      }
    }
  }

  // Sagging festival remnants between original lamp posts (above head height).
  const lamps=map?.lamps??[];
  for(const l of lamps.filter(l=>l.x===5.5&&(l.z===-6||l.z===18))){const end=lamps.find(p=>p.x===-18.5&&p.z===l.z);if(!end)continue;
    const width=l.x-end.x,n=15,curve=t=>l.h+.1-.53*Math.sin(Math.PI*t);
    for(let j=0;j<n;j++){const t=(j+.5)/n,x=end.x+width*t,y=curve(t),tilt=Math.atan2(curve((j+1)/n)-curve(j/n),width/n);
      part('box',x,y,l.z,width/n+.02,.035,.035,steel,tilt);
      part('peak',x,y-.22,l.z,.42,.44,.07,[0xa85b40,cream,0x288b84][j%3],Math.PI+.13*Math.sin(j),j*.17);}}
  for(const [i,l] of lamps.entries()) if(i%2===0){const y=l.h-.65;
    part('box',l.x+.46,y,l.z,1.14,.065,.08,steel);part('box',l.x+.47,y-.52,l.z,.72,.98,.05,0x227570);
    part('box',l.x+.47,y-.71,l.z,.74,.14,.06,cream);part('box',l.x+.47,y-.93,l.z,.74,.15,.06,oxide);}

  // Broken elevated highway overpass silhouette along northern edge (outside play bounds) with shrubs & vines.
  const ovZ=-half-8;
  for(const px of [-24,-10,12,26]) part('box',px,4.2,ovZ,1.4,8.4,1.6,0x8f928c);
  part('box',-17,8.7,ovZ,19,1.1,4.4,0x9fa199,-.04);
  part('box',19,8.5,ovZ,18,1.1,4.4,0x9fa199,.05);
  part('box',-8,8.1,ovZ,4.2,.8,4.1,0x878b85,-.18);
  part('box',10,7.9,ovZ,3.8,.8,4.0,0x878b85,.2);
  emit(vineCurtain(floraRng,{x0:-22,z0:ovZ+2.2,x1:-10,z1:ovZ+2.2,nx:0,nz:1,top:8.9,maxLen:4.2,density:1.2}));
  emit(vineCurtain(floraRng,{x0:12,z0:ovZ+2.2,x1:25,z1:ovZ+2.2,nx:0,nz:1,top:8.7,maxLen:4.0,density:1.2}));
  for(const sx of [-21,-13,15,23]) emit(shrub(floraRng,sx,9.2,ovZ+1.2,.85));

  // Abandoned cars, tilted street relics, puddles & sunlit drifting spores from env_overgrown.mjs.
  const overgrown=generateOvergrownCity(map||{half});
  for(const p of overgrown.parts) {
    if((!surfaces&&p.layer==='cars')||p.layer==='relics') part(p.shape,p.x,p.y,p.z,p.w,p.h,p.d,p.color,p.rz,p.ry,p.rx);
  }

  // Final InstancedMesh bake (at most 6 instanced meshes + 1 sky = 7 meshes total <= 8 budget).
  for(const [key,items] of batches){
    const matForKey = key === 'leaf' ? leafPaint : (key === 'peak' || key === 'tuft') ? smoothPaint : paint;
    const batch=new T.InstancedMesh(geos[key],matForKey,items.length);
    items.forEach(([matrix,tint],i)=>{batch.setMatrixAt(i,matrix);batch.setColorAt(i,color.set(tint));});batch.computeBoundingSphere();root.add(batch);
  }

  // 歩ける芝生の丘の滑らかな視覚メッシュ（1ドローコール）
  let hillsGeo = null, hillsMat = null;
  if (frontierHills.length) {
    hillsGeo = makeHillsGeo(T, frontierHills);
    hillsMat = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.94, envMapIntensity: 0.45 });
    applyHeightFog(hillsMat);
    const hillsMesh = new T.Mesh(hillsGeo, hillsMat);
    hillsMesh.name = 'Boundary City grassy hills';
    root.add(hillsMesh);
  }

  const biomeGround = makeBiomeGround(T, half);
  if (biomeGround) root.add(biomeGround.mesh);

  const wetGeo=makePuddleGeo(T);
  const wetMat=new T.MeshStandardMaterial({color:0x53727c,roughness:.24,metalness:.38,envMapIntensity:1.09});
  applyHeightFog(wetMat);
  const puddles=overgrown.parts.filter(p=>p.layer==='puddles');
  // 池＋外周の大湖を 1 つの反射水面 InstancedMesh へ統合（追加ドロー 0）
  const frontierLakes = half > 60 ? (map?.lakes ?? DEFAULT_FRONTIER_LAKES) : [];
  const waters = frontierPond ? [frontierPond, ...frontierLakes] : frontierLakes;
  const pondExtra = waters.length;
  if(puddles.length + pondExtra){
    const wet=new T.InstancedMesh(wetGeo,wetMat,puddles.length + pondExtra);
    puddles.forEach((p,i)=>{
      const pavement=(map?.boxes??[]).find(b=>b.maxY<.15&&p.x>b.minX&&p.x<b.maxX&&p.z>b.minZ&&p.z<b.maxZ);
      tmp.position.set(p.x,(pavement?.maxY??0)+.005,p.z);
      tmp.scale.set(p.w,1,p.d);tmp.rotation.set(0,p.ry,0);tmp.updateMatrix();
      wet.setMatrixAt(i,tmp.matrix);wet.setColorAt(i,color.set(p.color));
    });
    waters.forEach((w, i) => {
      tmp.position.set(w.x, 0.042, w.z);
      tmp.scale.set(w.rx * 2.05, 1, w.rz * 2.05);
      // 外周の大きな湖はわずかに回し、単調な楕円の繰り返しを避ける
      tmp.rotation.set(0, i === 0 ? 0.15 : 0.15 + i * 0.9, 0);
      tmp.updateMatrix();
      wet.setMatrixAt(puddles.length + i, tmp.matrix);
      wet.setColorAt(puddles.length + i, color.set(i === 0 ? 0x4b7480 : 0x446d7a));
    });
    wet.computeBoundingSphere();wet.name='Sky-reflecting puddles and pond';root.add(wet);
  }

  // Sunlit drifting spores / pollen motes (single Points draw call).
  const sporeCount=overgrown.spores.length;
  const sporePos=new Float32Array(sporeCount*3), sporeCol=new Float32Array(sporeCount*3);
  for(let i=0;i<sporeCount;i++){
    const sp=overgrown.spores[i];
    sporePos[i*3]=sp.x;sporePos[i*3+1]=sp.y;sporePos[i*3+2]=sp.z;
    color.set(sp.color);sporeCol[i*3]=color.r;sporeCol[i*3+1]=color.g;sporeCol[i*3+2]=color.b;
  }
  const sporeGeo=new T.BufferGeometry();
  sporeGeo.setAttribute('position',new T.BufferAttribute(sporePos,3));
  sporeGeo.setAttribute('color',new T.BufferAttribute(sporeCol,3));
  const sporeMat=new T.PointsMaterial({size:.24,vertexColors:true,transparent:true,opacity:.82,depthWrite:false});
  const sporePts=new T.Points(sporeGeo,sporeMat);
  sporePts.frustumCulled=false;
  root.add(sporePts);

  // 外周の大湖の岸辺：石と背の高い葦を池と同じ仕組みで回す（追加ドロー 0）
  if (half > 60) {
    for (const lake of frontierLakes) {
      const count = 22;
      for (let i = 0; i < count; i++) {
        const a = (i * TAU) / count;
        const wob = 1 + 0.05 * Math.sin(a * 2.7 + lake.x);
        const sx = lake.x + Math.cos(a) * lake.rx * wob;
        const sz = lake.z + Math.sin(a) * lake.rz * wob;
        if (i % 2 === 0) {
          part('tuft', sx, 0.02, sz, 0.46, 0.82 + (i % 3) * 0.2, 0.46, 0x5d8247, 0, a + 0.4, 0);
        } else {
          part('box', sx, 0.13, sz, 0.7 + (i % 3) * 0.28, 0.26 + (i % 2) * 0.12, 0.6 + ((i + 1) % 3) * 0.22, 0x7b7d75, 0.04 * Math.sin(i), a, 0);
        }
      }
      // 湖岸の平板な砂州（水面の縁を隠し、単調な楕円を崩す）
      part('leaf', lake.x, 0.02, lake.z, lake.rx * 1.06, 0.02, lake.rz * 1.06, 0x6d6a55, 0, 0.4, 0);
    }
  }

  scene.add(root); let alive=true, sporeTime=0;
  function update(dt=0,todP){if(!alive)return;const f=scene.fog?.color;
    const {uDay,uSunset}=sky.material.uniforms;
    uDay.value=todP?1-todP.night:f?Math.min(1,Math.max(0,(.25*f.r+.55*f.g+.2*f.b-.006)*8.8)):1;
    uSunset.value=todP?.sunset??0;
    sporeMat.opacity=.82*(.15+.85*uDay.value);
    if(dt>0&&sporeCount>0){
      sporeTime+=dt;
      const pts=stepSpores(overgrown.spores,sporeTime);
      const attr=sporeGeo.getAttribute('position');
      for(let i=0;i<pts.length;i++) attr.setXYZ(i,pts[i].x,pts[i].y,pts[i].z);
      attr.needsUpdate=true;
    }
  }
  update();return {update,dispose(){if(!alive)return;alive=false;scene.remove(root);for(const m of root.children)if(m.isInstancedMesh)m.dispose();
    for(const g of Object.values(geos))g.dispose();biomeGround?.dispose();hillsGeo?.dispose();hillsMat?.dispose();paint.dispose();leafPaint.dispose();smoothPaint.dispose();foliageTex?.dispose();wetGeo.dispose();wetMat.dispose();sporeGeo.dispose();sporeMat.dispose();sky.geometry.dispose();sky.material.dispose();}};
}
