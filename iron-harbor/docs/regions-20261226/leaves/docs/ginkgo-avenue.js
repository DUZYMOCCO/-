import {installFieldView,installDistrictDrive} from '../../../../integration/field-view.js?v=20270101.07';
import {leafArmorFromSearch} from './leaf-armor.js';
import {attachLeafForward} from './leaf-forward.js';
// 非公開・独立試作「黄金のイチョウ並木」の本体。docs/ginkgo-avenue.html からの独立入口だけが読む。
// 既存本編・既存の空・湖・地図・セーブ・固定敵・設定・音・公開データには接続しない。
// 新規の美術素材（画像・音・フォント）は持たず、空のグラデーション・並木・扇形の葉・
// 落ち葉の筋・霞はこのファイルの手続き（固定 seed）だけで描く。
//
// - 車は既存 salt-lookout.js の初号車「鴎」（createSaltLookoutCar）をそのまま使う。
//   カメラも既存の通常運転視点（lookoutCameraPose の progress=0）で、車の後方 10.5m・
//   高さ 4.8m・俯角 -10°・画角 52°。見上げ・別視点は持たない。
// - 道は +Z へ 1260m 続く直線。左右 2 列のイチョウを 7.6m 間隔で 630m 先まで置き、
//   樹冠は車道へはみ出さない。近景 20 本は扇形の葉 180 枚（冠 150 + 枝の粒 30、右手前の
//   2 本は +54）を 9〜12 の小さい房へまとめ、房の間に空の抜けと枝の見える隙間を残す。
//   芯は 2 個の角塊・琥珀の影へ縮め、葉は葉の面ごとに 琥珀 → 陽の黄金 → 淡い金。
//   落ち葉の道には、両側の近景の冠の下から斜めに横切る 10 本の光の筋を置く。
//   中景 50 本は低ポリの塊、遠景 94 本はさらに簡略な紡錘（LOD、淡い金へ重ねる）。
//   すべて InstancedMesh（幹・影・低木・枝・近景の葉・中景・遠景・落ち葉・舞う葉）で束ねる。
// - 遠方は指数の霞（FogExp2、空の地平線と同じ金）へ溶かす。終端の壁・平面は置かない。
// - 葉の舞いは 8 枚の固定プール。常時 3〜4 枚（最大 5 枚）だけがゆっくり回りながら落ち、
//   並木の奥は隠さない。live（既定）の間だけ時計が進み、?t=・?still=1・減モーションでは
//   静止 1 枚。停止中は要求時だけ描く。
// - 操作：WASD / 矢印で運転（前進・ブレーキ・車線内の横移動）、画面ドラッグでも同じ。
//   停止中は右下の小ボタン（Space / R も同じ）で「少し走る」自動走行（26m 進んで惰性停止）。
//   手動のブレーキ・ハンドルでいつでも降りられる。自動発車はこのボタン・?run=1 だけ。
import * as T from '../03_field/vendor/three.module.min.js';
import {
  GINKGO_AVENUE, GINKGO_ART, ginkgoRandom, ginkgoMixSeed, ginkgoTrees, ginkgoClusters, ginkgoFanBudget, ginkgoFanOutline,
  ginkgoBranchSpecs, ginkgoBranchGrains, ginkgoGroundHeight, ginkgoPickLeafColor, ginkgoPickTone, ginkgoLeafFall, ginkgoLeafPose,
  ginkgoLayout, ginkgoCameraPose, ginkgoQueryPlan, GINKGO_WIDE_LANE, createGinkgoLoop, lookoutInputFromKeys, lookoutInputFromStick,
} from './ginkgo-avenue-core.js';
import {makeTreeProxy} from './ginkgo-tree-proxy.js';
import {SALT_LOOKOUT, SALT_LOOKOUT_DRIVE_KEYS} from './salt-lookout-core.js';
import {createSaltLookoutCar} from './salt-lookout.js';

export {GINKGO_AVENUE, GINKGO_ART, ginkgoQueryPlan, ginkgoLayout, ginkgoCameraPose};

const clamp01 = v => (v < 0 ? 0 : v > 1 ? 1 : v);
const smoothRange = (a, b, v) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const hash2 = (x, y) => { const s = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453; return s - Math.floor(s); };

// ---------------------------------------------------------------------------
// 空：暖かい金の地平線から薄い青へ。進行方向の左手前に柔らかい低い太陽。
// 霞（FogExp2）と同じ色を地平線に置くので、遠い並木は空へ途切れず溶ける。
// ---------------------------------------------------------------------------
export const GINKGO_SKY_VERTEX = `
varying vec3 vSkyDir;
void main(){
  vSkyDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
export const GINKGO_SKY_FRAGMENT = `
varying vec3 vSkyDir;
uniform vec3 uHorizon, uMid, uZenith, uGlow, uSunDir;
void main(){
  vec3 d = normalize(vSkyDir);
  float hh = clamp(d.y, 0.0, 1.0);
  vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.11, hh));
  col = mix(col, uZenith, smoothstep(0.08, 0.4, hh));
  float s = clamp(dot(d, uSunDir), 0.0, 1.0);
  float glow = pow(s, 5.0) * 0.28 + pow(s, 36.0) * 0.42 + pow(s, 420.0) * 0.85;
  col = mix(col, uGlow, clamp(glow, 0.0, 0.82));
  // 消失点の低い位置に薄い金の帯。壁ではなく、地平に溶ける光の層。
  float band = exp(-pow((hh - 0.015) * 14.0, 2.0)) * (0.45 + 0.55 * max(d.z, 0.0));
  col = mix(col, uGlow, band * 0.16);
  // 高い空に薄い絹雲の筋を 2 層だけ。地平の金は変えない。
  float w1 = sin(d.x * 7.0 + d.z * 3.0 + 1.7) * 0.5 + 0.5;
  float w2 = sin(d.x * 13.0 - d.z * 5.0 + d.y * 4.0) * 0.5 + 0.5;
  float veil = smoothstep(0.5, 0.95, w1 * 0.62 + w2 * 0.5) * smoothstep(0.05, 0.16, hh) * (1.0 - smoothstep(0.24, 0.5, hh));
  col = mix(col, uGlow, veil * 0.22);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

function buildSky() {
  const S = GINKGO_ART.sky;
  const material = new T.ShaderMaterial({
    uniforms: {
      uHorizon: {value: new T.Color(S.horizon)}, uMid: {value: new T.Color(S.mid)},
      uZenith: {value: new T.Color(S.zenith)}, uGlow: {value: new T.Color(S.glow)},
      uSunDir: {value: new T.Vector3(S.sun[0], S.sun[1], S.sun[2]).normalize()},
    },
    vertexShader: GINKGO_SKY_VERTEX, fragmentShader: GINKGO_SKY_FRAGMENT,
    depthWrite: false, side: T.BackSide,
  });
  const mesh = new T.Mesh(new T.SphereGeometry(GINKGO_AVENUE.render.skyRadius, 28, 16), material);
  mesh.name = '黄金の霞の空';
  mesh.renderOrder = -500;
  mesh.frustumCulled = false;
  return mesh;
}

// ---------------------------------------------------------------------------
// 地面と並木道（どちらも頂点色）。地面は道の両脇だけ落ち葉の金色を強め、
// 遠くへ行くほど乾いた金の草色へ戻す。
// ---------------------------------------------------------------------------
function buildGround() {
  const X0 = -240, X1 = 240, Z0 = -90, Z1 = 1300, NX = 48, NZ = 112;
  const H = GINKGO_AVENUE.road.halfWidth;
  const pos = [], col = [], idx = [];
  const c = new T.Color(), t1 = new T.Color(), t2 = new T.Color();
  for (let j = 0; j <= NZ; j++) {
    const z = Z0 + (Z1 - Z0) * j / NZ;
    for (let i = 0; i <= NX; i++) {
      const x = X0 + (X1 - X0) * i / NX;
      pos.push(x, ginkgoGroundHeight(x, z), z);
      const n1 = hash2(x * 0.11, z * 0.13), n2 = hash2(x * 0.031 + 5.3, z * 0.043 + 2.1);
      c.setHex(GINKGO_ART.ground).lerp(t1.setHex(GINKGO_ART.groundDry), n1 * 0.62).lerp(t2.setHex(GINKGO_ART.groundOlive), n2 * 0.55);
      const d = Math.abs(x);
      const leaf = 1 - smoothRange(H + 0.2, H + 10.5, d);          // 道の両脇だけ落ち葉の金を強める
      c.lerp(t1.setHex(0xf0c356), leaf * (0.58 + 0.28 * n1));
      const hill = smoothRange(14, 80, d);                           // 丘の上は乾いた金の草色へ
      c.lerp(t2.setHex(0xc09a45), hill * (0.25 + 0.3 * n2));
      col.push(c.r, c.g, c.b);
    }
  }
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
    const a = j * (NX + 1) + i, b = a + 1, e = a + NX + 1, f = e + 1;
    idx.push(a, e, b, b, e, f);
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('color', new T.Float32BufferAttribute(col, 3));
  geometry.setIndex(idx);
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  const mesh = new T.Mesh(geometry, new T.MeshLambertMaterial({vertexColors: true}));
  mesh.name = '落ち葉の土手（地面）';
  return mesh;
}

function buildRoad() {
  const R = GINKGO_AVENUE.road, NX = 5, NZ = 160;
  const pos = [], col = [], idx = [];
  const c = new T.Color(), t = new T.Color();
  for (let j = 0; j <= NZ; j++) {
    const z = R.z0 + (R.z1 - R.z0) * j / NZ;
    for (let i = 0; i <= NX; i++) {
      const x = -R.halfWidth + 2 * R.halfWidth * i / NX;
      pos.push(x, R.top, z);
      const n = hash2(x * 0.37 + 3.1, z * 0.09 + 1.7);
      c.setHex(GINKGO_ART.road);
      c.lerp(t.setHex(GINKGO_ART.roadEdge), smoothRange(R.halfWidth - 1.6, R.halfWidth, Math.abs(x)) * 0.55);
      const wear = Math.exp(-Math.pow((Math.abs(x) - 2.15) / 0.85, 2));   // 二本のわだちだけわずかに暗い
      c.multiplyScalar(0.9 + 0.18 * n - 0.07 * wear);
      col.push(c.r, c.g, c.b);
    }
  }
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
    const a = j * (NX + 1) + i, b = a + 1, e = a + NX + 1, f = e + 1;
    idx.push(a, e, b, b, e, f);
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('color', new T.Float32BufferAttribute(col, 3));
  geometry.setIndex(idx);
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  const mesh = new T.Mesh(geometry, new T.MeshLambertMaterial({vertexColors: true}));
  mesh.name = '並木道';
  mesh.renderOrder = 1;
  return mesh;
}

// ---------------------------------------------------------------------------
// 落ち葉の筋（路面の溝・車道へ斜めに流れる筋・中央の細い筋・歩道側の裾・細かい溜まり）を
// 1 つの頂点色つきメッシュへ束ねる。すべて固定 seed から決まる。
// ---------------------------------------------------------------------------
function buildLitter(seed) {
  const H = GINKGO_AVENUE.road.halfWidth;
  const R = ginkgoRandom(ginkgoMixSeed(seed, 0x1a77e2a1));
  const pos = [], col = [], idx = [];
  const palette = GINKGO_ART.litter.map(h => new T.Color(h));
  const tmp = new T.Color();
  const pick = () => palette[Math.min(palette.length - 1, Math.floor(R() * palette.length))];
  const ribbons = [];
  function ribbon(spec) {
    const {x0, x1, z0, z1, width, waveAmp = 0, waveLen = 8, wave2 = 0, wave2Len = 5, phase = 0, y = 0.036, gradient = null} = spec;
    const len = z1 - z0, steps = Math.max(4, Math.ceil(len / 1.1));
    const a = pick(), b = pick(), base = pos.length / 3;
    const stops = gradient ? gradient.map(h => new T.Color(h)) : null;
    for (let i = 0; i <= steps; i++) {
      const u = i / steps, s = len * u, z = z0 + s;
      const xc = x0 + (x1 - x0) * u + waveAmp * Math.sin(s * Math.PI * 2 / waveLen + phase) + wave2 * Math.sin(s * Math.PI * 2 / wave2Len + phase * 1.7);
      const taper = Math.min(1, Math.min(i, steps - i) / 2 + 0.35);
      const hw = 0.5 * width * taper * (0.62 + 0.38 * Math.sin(s * Math.PI * 2 / (waveLen * 0.7) + phase * 2.3 + 0.6));
      const yy = y + 0.004 * Math.sin(s * 1.7 + phase);
      pos.push(xc - hw, yy, z, xc + hw, yy, z);
      const k = clamp01(u * 0.8 + 0.2 + 0.18 * Math.sin(s * 0.9 + phase));
      if (stops) {
        if (k < 0.5) tmp.copy(stops[0]).lerp(stops[1], k * 2);
        else tmp.copy(stops[1]).lerp(stops[2], (k - 0.5) * 2);
      } else tmp.copy(a).lerp(b, k);
      tmp.multiplyScalar(0.92 + 0.12 * Math.sin(s * 1.9 + phase * 3));
      col.push(tmp.r, tmp.g, tmp.b, tmp.r * 0.96, tmp.g * 0.96, tmp.b * 0.94);
      if (i < steps) { const p = base + i * 2; idx.push(p, p + 2, p + 1, p + 1, p + 2, p + 3); }
    }
    ribbons.push(spec);
  }
  // 1) 両脇の溝に沿う落ち葉の筋（路面の端、長く途切れず続く）
  for (const side of [-1, 1]) {
    for (let k = 0; k < 17; k++) {
      const z0 = -8 + k * 9.4 + R() * 4.0, len = 6.0 + R() * 10.0;
      ribbon({
        kind: 'gutter', side, z0, z1: z0 + len,
        x0: side * (H - 0.55 - R() * 0.45), x1: side * (H - 0.6 - R() * 0.5),
        width: 0.36 + R() * 0.5, waveAmp: 0.22 + R() * 0.18, waveLen: 5 + R() * 5, wave2: 0.1, wave2Len: 1.7 + R(),
        phase: R() * Math.PI * 2, y: 0.036,
      });
    }
  }
  // 2) 冠から車道へ落ちる光の筋（10 本）。両側の近景の木の根元から斜めに車道を横切り、
  //    琥珀の縁 → 陽の黄金 → 淡い金へ。落ち葉の光が冠から来る筋として読めるようにする。
  const nearTrees = ginkgoTrees(seed).filter(t => t.lod === 'near').sort((a, b) => a.z - b.z);
  for (const side of [-1, 1]) {
    const list = nearTrees.filter(t => t.side === side);
    const count = side < 0 ? 6 : 4;
    for (let k = 0; k < count; k++) {
      const tree = list[Math.min(list.length - 1, Math.floor(k * list.length / count))];
      const z0 = tree.z - 1.0 + R() * 2.0, len = 3.8 + R() * 2.4;
      ribbon({
        kind: 'ray', side, z0, z1: z0 + len,
        x0: side * (H + 0.95 + R() * 0.55), x1: -side * (H - 0.35 - R() * 0.55),
        width: 0.18 + R() * 0.22, waveAmp: 0.24 + R() * 0.12, waveLen: 4 + R() * 2.4,
        phase: R() * Math.PI * 2, y: 0.043,
        gradient: [GINKGO_ART.litterTone.amber, GINKGO_ART.litterTone.gold, GINKGO_ART.litterTone.pale],
      });
    }
  }
  // 3) 車道の中央に薄く走る細い筋（見通しを保つため細く短く、数も絞る）
  for (let k = 0; k < 9; k++) {
    const z0 = 3 + k * 13 + R() * 6, len = 4 + R() * 6.5, xb = -2.0 + R() * 4.0;
    ribbon({
      kind: 'lane', z0, z1: z0 + len,
      x0: xb, x1: xb + (R() - 0.5) * 0.5,
      width: 0.1 + R() * 0.16, waveAmp: 0.14, waveLen: 3 + R() * 3, phase: R() * Math.PI * 2, y: 0.039,
    });
  }
  // 4) 歩道側（地面）の落ち葉の裾。木の根元から車道端まで続く幅広の帯
  for (const side of [-1, 1]) {
    for (let k = 0; k < 12; k++) {
      const z0 = -12 + k * 12.6 + R() * 5, len = 14 + R() * 18;
      ribbon({
        kind: 'verge', side, z0, z1: z0 + len,
        x0: side * (H + 0.85 + R() * 0.5), x1: side * (H + 1.0 + R() * 0.6),
        width: 1.5 + R() * 1.1, waveAmp: 0.4 + R() * 0.22, waveLen: 7 + R() * 6, wave2: 0.25, wave2Len: 2.4 + R() * 2,
        phase: R() * Math.PI * 2, y: 0.012,
      });
    }
  }
  // 5) 細かい落ち葉の溜まり：溝と土手に短い楕円の塊を散らす（筋の単調さを崩す）
  for (let k = 0; k < 44; k++) {
    const side = R() < 0.5 ? -1 : 1;
    const onRoad = R() < 0.45;
    const xb = side * (onRoad ? H - 0.5 - R() * 2.6 : H + 0.6 + R() * 3.4);
    const z0 = -4 + R() * 150, len = 0.9 + R() * 1.6;
    ribbon({
      kind: 'patch', side, z0, z1: z0 + len, x0: xb, x1: xb + (R() - 0.5) * 0.4,
      width: 0.5 + R() * 0.7, waveAmp: 0.08, waveLen: 2 + R(), phase: R() * Math.PI * 2, y: onRoad ? 0.041 : 0.016,
    });
  }
  const normals = new Float32Array(pos.length);
  for (let i = 0; i < normals.length; i += 3) normals[i + 1] = 1;
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('color', new T.Float32BufferAttribute(col, 3));
  geometry.setAttribute('normal', new T.BufferAttribute(normals, 3));
  geometry.setIndex(idx);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  const mesh = new T.Mesh(geometry, new T.MeshLambertMaterial({vertexColors: true, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1}));
  mesh.name = '落ち葉の筋と裾';
  mesh.renderOrder = 2;
  mesh.userData.ribbons = ribbons;
  return mesh;
}

// ---------------------------------------------------------------------------
// 扇形の葉のジオメトリ。付け根が原点、上方 +Y へ 28°〜152° に開き、中央に切れ込み。
// 頂点色は明るさの勾配（根元 0.72 → 縁 1.0）、実際の色は instanceColor で掛ける。
// ---------------------------------------------------------------------------
export const GINKGO_FAN_SEGMENTS = 12;
export function ginkgoFanGeometry() {
  const outline = ginkgoFanOutline(GINKGO_FAN_SEGMENTS);
  const pos = [], col = [], nrm = [], idx = [];
  const push = (x, y, z, r, g, b) => { pos.push(x, y, z); col.push(r, g, b); nrm.push(0, 0, 1); return pos.length / 3 - 1; };
  // 葉柄（細い四角）y = -0.32 .. 0。付け根は琥珀の影、縁へ向かって淡い金へ明るくなる。
  const sw = 0.035, sy = -0.32;
  const s0 = push(-sw, sy, 0, 0.44, 0.32, 0.17), s1 = push(sw, sy, 0, 0.44, 0.32, 0.17);
  const s2 = push(sw, 0, 0, 0.70, 0.52, 0.27), s3 = push(-sw, 0, 0, 0.70, 0.52, 0.27);
  idx.push(s0, s1, s2, s0, s2, s3);
  // 扇：原点（琥珀の影）から縁（淡い金）へ放射状。縁の切れ込みと中央はやや落とす。
  const base = push(0, 0.02, 0, 0.64, 0.46, 0.25);
  const rim = outline.map((p, i) => {
    const notch = p[2] < 0.9;
    if (notch) return push(p[0], p[1], 0, 0.95, 0.84, 0.62);
    return push(p[0], p[1], 0, 1.0, 0.965 - (i % 2) * 0.02, 0.84 + (i % 2) * 0.03);
  });
  for (let i = 0; i < rim.length - 1; i++) idx.push(base, rim[i], rim[i + 1]);
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('color', new T.Float32BufferAttribute(col, 3));
  geometry.setAttribute('normal', new T.Float32BufferAttribute(nrm, 3));
  geometry.setIndex(idx);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

// 中景・遠景 LOD の樹冠。正規化した樹冠（高さ 0..1、最大半径 1）の低ポリ塊を継ぎ足す。
// mid: 二十面体（20 面）× 9 塊、far: 八面体（8 面）× 4 塊。頂点色は下 0.74 → 上 1.04 の明るさ勾配。
const BLOB_LOBES = Object.freeze({
  mid: Object.freeze([
    Object.freeze([0.09, 0.86, 0.0, 0.0, 0.14]), Object.freeze([0.26, 0.96, 0.18, 0.08, 0.15]),
    Object.freeze([0.44, 1.0, -0.14, -0.10, 0.15]), Object.freeze([0.60, 0.93, 0.20, 0.02, 0.14]),
    Object.freeze([0.76, 0.78, -0.18, 0.10, 0.13]), Object.freeze([0.91, 0.46, 0.0, 0.0, 0.11]),
    Object.freeze([0.34, 0.42, -0.62, 0.16, 0.10]), Object.freeze([0.52, 0.44, 0.60, -0.18, 0.10]),
    Object.freeze([0.70, 0.40, -0.36, -0.36, 0.09]),
  ]),
  far: Object.freeze([
    Object.freeze([0.22, 0.80, 0.0, 0.0, 0.24]), Object.freeze([0.50, 0.98, 0.06, -0.05, 0.26]),
    Object.freeze([0.76, 0.70, -0.06, 0.06, 0.22]), Object.freeze([0.92, 0.36, 0.0, 0.0, 0.14]),
  ]),
});
export function ginkgoBlobGeometry(level = 'mid') {
  const lobes = BLOB_LOBES[level] ?? BLOB_LOBES.mid;
  const src = (level === 'far' ? new T.OctahedronGeometry(1, 0) : new T.IcosahedronGeometry(1, 0)).getAttribute('position');
  const pos = [], col = [], nrm = [], idx = [];
  const push = (x, y, z) => {
    const lum = 0.74 + 0.30 * clamp01(y / 1.0) + (hash2(x * 7.1 + pos.length * 0.013, z * 5.3) - 0.5) * 0.07;
    pos.push(x, y, z); col.push(lum, lum * 0.985, lum * 0.92); nrm.push(0, 1, 0);
    return pos.length / 3 - 1;
  };
  for (let l = 0; l < lobes.length; l++) {
    const [cy, r, ox, oz, ry] = lobes[l];
    for (let i = 0; i < src.count; i += 3) {
      const tri = [];
      for (let k = 0; k < 3; k++) {
        const vx = src.getX(i + k), vy = src.getY(i + k), vz = src.getZ(i + k);
        tri.push(push(ox + vx * r, cy + vy * ry, oz + vz * r));
      }
      idx.push(tri[0], tri[1], tri[2]);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('color', new T.Float32BufferAttribute(col, 3));
  geometry.setAttribute('normal', new T.Float32BufferAttribute(nrm, 3));
  geometry.setIndex(idx);
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

// 近景の房の芯（低ポリの塊、二十面体 2 個 = 40 面）。正規化した半径 1 の球を少し潰した形。
// .153 では 3 つ目の外へ張り出す角塊を落とし、芯そのものを小さく丸くして扇の葉の奥へ隠す。
export function ginkgoCoreGeometry() {
  const src = new T.IcosahedronGeometry(1, 0).getAttribute('position');
  const lobes = [[0, 0.02, 0, 0.92], [0.12, -0.2, 0.08, 0.6]];
  const pos = [], col = [], nrm = [];
  for (const [ox, oy, oz, r] of lobes) for (let i = 0; i < src.count; i++) {
    const x = ox + src.getX(i) * r, y = oy + src.getY(i) * r * 0.95, z = oz + src.getZ(i) * r;
    const lum = 0.74 + 0.3 * clamp01((y + 1.05) / 2.1) + (hash2(x * 5.1 + pos.length * 0.011, z * 6.3) - 0.5) * 0.06;
    pos.push(x, y, z); col.push(lum, lum * 0.9, lum * 0.66); nrm.push(0, 1, 0);
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('color', new T.Float32BufferAttribute(col, 3));
  geometry.setAttribute('normal', new T.Float32BufferAttribute(nrm, 3));
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

// 葉の向き：葉面の法線を「外側＋やや上」へ向ける。fan の +Y は上、+Z が葉面の表。
function leafQuaternion(quat, euler, nx, ny, nz, tiltX, tiltZ) {
  // n = 葉面の法線（外側＋上）
  const nl = Math.hypot(nx, ny, nz) || 1;
  const N = [nx / nl, ny / nl, nz / nl];
  // Y 軸 = up を法線に直交化
  const dot = N[1];
  const Y = [-N[0] * dot, 1 - N[1] * dot, -N[2] * dot];
  const yl = Math.hypot(Y[0], Y[1], Y[2]) || 1;
  Y[0] /= yl; Y[1] /= yl; Y[2] /= yl;
  // X 軸 = Y × N（右手系）
  const X = [Y[1] * N[2] - Y[2] * N[1], Y[2] * N[0] - Y[0] * N[2], Y[0] * N[1] - Y[1] * N[0]];
  const basis = new T.Matrix4().makeBasis(
    new T.Vector3(X[0], X[1], X[2]), new T.Vector3(Y[0], Y[1], Y[2]), new T.Vector3(N[0], N[1], N[2]),
  );
  quat.setFromRotationMatrix(basis);
  euler.set(tiltX, 0, tiltZ, 'XYZ');
  quat.multiply(new T.Quaternion().setFromEuler(euler));
  return quat;
}

// 中景・遠景の木の色。中景は陽の黄金を主に琥珀の影と淡い金を混ぜ、遠景は淡い金へ寄せる。
// 緑の名残は入れない（遠い列が淡い金へ重なって見えるように）。
function treeTint(out, tree, seed, k, haze = 0) {
  const rand = ginkgoRandom(ginkgoMixSeed(seed, (tree.id * 733 + k) >>> 0));
  const r = rand();
  const list = k === 0x0fa2
    ? (r < 0.66 ? GINKGO_ART.pale : GINKGO_ART.warm)
    : (r < 0.2 ? GINKGO_ART.amber : r < 0.86 ? GINKGO_ART.warm : GINKGO_ART.pale);
  out.setHex(list[Math.min(list.length - 1, Math.floor(rand() * list.length))]);
  if (haze > 0) out.lerp(new T.Color(GINKGO_ART.sky.glow), haze);
  return out;
}

// ---------------------------------------------------------------------------
// シーン全体（Three.js のみ。WebGL は使わないので Node でも組み立てて検査できる）。
// ---------------------------------------------------------------------------
export function buildGinkgoAvenueScene(options = {}) {
  const seed = (options.seed ?? GINKGO_AVENUE.seed) >>> 0;
  const H = GINKGO_AVENUE.road.halfWidth, TREE = GINKGO_AVENUE.tree, Z = GINKGO_AVENUE.zones;
  const scene = new T.Scene();
  const sky = buildSky();
  scene.add(sky);

  const fog = new T.FogExp2(GINKGO_ART.fog, GINKGO_ART.fogDensity);
  scene.fog = fog;

  const hemi = new T.HemisphereLight(GINKGO_ART.lights.hemiSky, GINKGO_ART.lights.hemiGround, GINKGO_ART.lights.hemi);
  hemi.name = 'イチョウ並木の空光';
  const sun = new T.DirectionalLight(GINKGO_ART.lights.sun, GINKGO_ART.lights.sunPower);
  sun.name = 'イチョウ並木の低い日差し';
  sun.position.set(GINKGO_ART.sky.sun[0], GINKGO_ART.sky.sun[1], GINKGO_ART.sky.sun[2]).normalize().multiplyScalar(90);
  scene.add(hemi, sun);

  const ground = buildGround();
  const road = buildRoad();
  const litter = buildLitter(seed);
  scene.add(ground, road, litter);

  const trees = ginkgoTrees(seed);
  const near = trees.filter(t => t.lod === 'near'), mid = trees.filter(t => t.lod === 'mid'), far = trees.filter(t => t.lod === 'far');
  const matrix = new T.Matrix4(), quat = new T.Quaternion(), euler = new T.Euler(), pos = new T.Vector3(), scl = new T.Vector3(), col = new T.Color();

  // ---- 幹：全 164 本を 1 つの InstancedMesh に束ねる（LOD 共通） -------------------
  const trunkGeo = new T.CylinderGeometry(0.16, 0.30, 1, 7, 1, false);
  trunkGeo.translate(0, 0.5, 0);
  const trunks = new T.InstancedMesh(trunkGeo, new T.MeshLambertMaterial({color: 0xffffff}), trees.length);
  trunks.name = 'イチョウの幹（全部）';
  trees.forEach((tree, i) => {
    const rand = ginkgoRandom(ginkgoMixSeed(seed, (tree.id * 31 + 0x7a1c) >>> 0));
    const trunkH = tree.crownBase + tree.crownHeight * 0.42;
    const g = tree.girth * (0.86 + (tree.crownRadius - TREE.minCrownRadius) * 0.25);
    euler.set((rand() - 0.5) * 0.032, tree.yaw, (rand() - 0.5) * 0.032, 'YXZ');
    quat.setFromEuler(euler);
    pos.set(tree.x, 0, tree.z); scl.set(g, trunkH, g);
    if(options.treeProxyTexture&&tree.lod!=='near')scl.setScalar(0);
    trunks.setMatrixAt(i, matrix.compose(pos, quat, scl));
    col.setHex(GINKGO_ART.trunk[Math.floor(rand() * GINKGO_ART.trunk.length) % GINKGO_ART.trunk.length]);
    trunks.setColorAt(i, col);
  });
  trunks.instanceMatrix.needsUpdate = true;
  if (trunks.instanceColor) trunks.instanceColor.needsUpdate = true;
  trunks.computeBoundingSphere();
  trunks.frustumCulled = false;
  scene.add(trunks);

  // ---- 木の根元の柔らかい影：低い太陽と逆側へ少しずらした平たい円を 1 つの InstancedMesh に ----
  const shadowGeo = new T.CircleGeometry(1, 12);
  const shadowMat = new T.MeshBasicMaterial({color: GINKGO_ART.shadow, transparent: true, opacity: GINKGO_ART.shadowOpacity, depthWrite: false});
  const shadows = new T.InstancedMesh(shadowGeo, shadowMat, trees.length);
  shadows.name = 'イチョウの根元の影';
  const sunFlat = new T.Vector2(GINKGO_ART.sky.sun[0], GINKGO_ART.sky.sun[2]).normalize();
  euler.set(-Math.PI / 2, 0, 0, 'XYZ');
  quat.setFromEuler(euler);
  trees.forEach((tree, i) => {
    const off = tree.crownRadius * 0.42;
    pos.set(tree.x - sunFlat.x * off, 0.018, tree.z - sunFlat.y * off);
    scl.set(tree.crownRadius * 1.12, tree.crownRadius * 1.02, 1);
    shadows.setMatrixAt(i, matrix.compose(pos, quat, scl));
  });
  shadows.instanceMatrix.needsUpdate = true;
  shadows.frustumCulled = false;
  shadows.renderOrder = 1;
  scene.add(shadows);

  // ---- 車道を斜めに横切る幹の影：低い太陽の反対側（+X 側）の並木から、平たい帯を 1 束に ----
  const sunFlat2 = new T.Vector2(-GINKGO_ART.sky.sun[0], -GINKGO_ART.sky.sun[2]).normalize();
  const roadShadowTrees = trees.filter(t => t.x < 0 && t.z <= 140 && t.lod !== 'far');
  const roadShadows = new T.InstancedMesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({
    color: GINKGO_ART.roadShadow, transparent: true, opacity: GINKGO_ART.roadShadowOpacity, depthWrite: false,
  }), Math.max(1, roadShadowTrees.length));
  roadShadows.name = '幹の影（車道に落ちる斜めの帯）';
  const shadowYaw = Math.atan2(-sunFlat2.y, sunFlat2.x);
  roadShadowTrees.forEach((tree, i) => {
    const len = (2.2 - tree.x) / Math.max(0.2, sunFlat2.x);          // 車道の向こう側 x=+2.2 で切れる
    const width = 0.42 + (tree.crownRadius - TREE.minCrownRadius) * 0.22;
    euler.set(-Math.PI / 2, shadowYaw, 0, 'YXZ');
    quat.setFromEuler(euler);
    pos.set(tree.x + sunFlat2.x * (0.6 + len / 2), GINKGO_AVENUE.road.top + 0.006, tree.z + sunFlat2.y * (0.6 + len / 2));
    scl.set(len, width, 1);
    roadShadows.setMatrixAt(i, matrix.compose(pos, quat, scl));
  });
  roadShadows.count = roadShadowTrees.length;
  roadShadows.instanceMatrix.needsUpdate = true;
  roadShadows.frustumCulled = false;
  roadShadows.renderOrder = 1;
  scene.add(roadShadows);

  // ---- 並木の外の低木：丘の手前を小さく揺らす彩り（1 InstancedMesh、150 株） ----
  const BUSHES = 150;
  const bushGeo = new T.IcosahedronGeometry(1, 0);
  const bushes = new T.InstancedMesh(bushGeo, new T.MeshLambertMaterial({color: 0xffffff}), BUSHES);
  bushes.name = '並木の外の低木';
  const ur = ginkgoRandom(ginkgoMixSeed(seed, 0xb054e5));
  for (let i = 0; i < BUSHES; i++) {
    const side = ur() < 0.5 ? -1 : 1;
    const x = side * (13.5 + ur() * 32), z = -8 + Math.pow(ur(), 1.35) * 300;
    const sx = 1.0 + ur() * 1.6, sy = 0.6 + ur() * 0.7, sz = sx * (0.8 + ur() * 0.4);
    euler.set(0, ur() * Math.PI * 2, 0, 'YXZ');
    quat.setFromEuler(euler);
    pos.set(x, ginkgoGroundHeight(x, z) + sy * 0.55, z);
    scl.set(sx, sy, sz);
    bushes.setMatrixAt(i, matrix.compose(pos, quat, scl));
    const pal = GINKGO_ART.understory;
    col.setHex(pal[Math.min(pal.length - 1, Math.floor(ur() * pal.length))]);
    if (ur() < 0.18) col.lerp(new T.Color(GINKGO_ART.green[1]), 0.5);
    bushes.setColorAt(i, col);
  }
  bushes.instanceMatrix.needsUpdate = true;
  if (bushes.instanceColor) bushes.instanceColor.needsUpdate = true;
  bushes.frustumCulled = false;
  scene.add(bushes);

  // ---- 枝：近景 LOD の木だけ（1 本あたり 7 本）。明るい房と房の隙間の方位へ幹から斜めに伸ばす ----
  const branchCount = near.length * TREE.nearBranches;
  const branchGeo = new T.CylinderGeometry(0.04, 0.065, 1, 5, 1, false);
  branchGeo.translate(0, 0.5, 0);
  const branches = new T.InstancedMesh(branchGeo, new T.MeshLambertMaterial({color: 0xffffff}), branchCount);
  branches.name = 'イチョウの枝（近景）';
  const upAxis = new T.Vector3(0, 1, 0), branchDir = new T.Vector3();
  let bi = 0;
  for (const tree of near) {
    for (const spec of ginkgoBranchSpecs(tree, seed)) {
      branchDir.set(spec.dirX, spec.dirY, spec.dirZ).normalize();
      quat.setFromUnitVectors(upAxis, branchDir);
      pos.set(spec.startX, spec.baseY, spec.startZ);
      scl.set(1, Math.max(0.3, spec.len), 1);
      branches.setMatrixAt(bi, matrix.compose(pos, quat, scl));
      col.setHex(GINKGO_ART.branch).multiplyScalar(0.86 + 0.24 * ((spec.k * 3) % 5) / 4);
      branches.setColorAt(bi, col);
      bi++;
    }
  }
  branches.instanceMatrix.needsUpdate = true;
  if (branches.instanceColor) branches.instanceColor.needsUpdate = true;
  branches.computeBoundingSphere();
  branches.frustumCulled = false;
  scene.add(branches);

  // ---- 近景の樹冠：扇形の葉（冠の房 150 枚 + 枝に透ける粒 30 枚）× 20 本を 1 つの InstancedMesh に ------
  // .153 は芯を小さくして葉を外へ広げ、1 枚ごとに琥珀の影 → 陽の黄金 → 淡い金を葉の面で分ける。
  const fanGeo = ginkgoFanGeometry();
  const fanMat = new T.MeshLambertMaterial({vertexColors: true, side: T.DoubleSide});
  const fanCount = near.reduce((sum, tree) => sum + ginkgoFanBudget(tree), 0);
  const fans = new T.InstancedMesh(fanGeo, fanMat, fanCount);
  fans.name = 'イチョウの樹冠・扇形の葉（近景LOD）';
  const sunDir = new T.Vector3(GINKGO_ART.sky.sun[0], GINKGO_ART.sky.sun[1], GINKGO_ART.sky.sun[2]).normalize();
  let fi = 0, clusterTotal = 0;
  const cores = [];
  const minAbsX = H + 0.5;                                     // 葉の付け根は車道の外側に必ず置く（葉先まで車道に掛けない）
  for (const tree of near) {
    const clusters = ginkgoClusters(tree, seed);
    clusterTotal += clusters.length;
    for (const c of clusters) cores.push({tree, k: c.k, x: c.x, y: c.y, z: c.z, r: c.coreRadius, ry: c.spreadY});
    const lr = ginkgoRandom(ginkgoMixSeed(seed, (tree.id * 1009 + 0xf00d) >>> 0));
    for (const c of clusters) {
      const greenChance = clamp01(tree.greenBias * 0.35 + (c.t < 0.25 ? 0.015 : 0));
      for (let j = 0; j < c.leaves; j++) {
        const ang = lr() * Math.PI * 2;
        const rr = lr();
        const radial = 0.24 + 1.02 * Math.sqrt(rr);              // 芯の外側まで広げた扇の房
        const rad = c.spread * radial;
        const gauss = (lr() + lr() + lr() - 1.5) / 1.5;
        let px = c.x + Math.cos(ang) * rad, pz = c.z + Math.sin(ang) * rad;
        const py = c.y + gauss * c.spreadY * 1.02;
        const sgn = px < 0 ? -1 : 1;
        if (Math.abs(px) < minAbsX) px = sgn * minAbsX;
        const ox = px - tree.x, oz = pz - tree.z, ol = Math.hypot(ox, oz) || 1;
        // 6 割は外向き、4 割は上向きの葉面。上から見下ろすと後者の扇形がよく見える。
        const upFacing = lr() < 0.42;
        const side = upFacing ? 0.34 : 0.85, ny = upFacing ? 0.92 : 0.55;
        const nx = (ox / ol) * side, nz = (oz / ol) * side;
        leafQuaternion(quat, euler, nx, ny, nz, (lr() - 0.5) * 0.8, (lr() - 0.5) * 0.8);
        const sc = (0.25 + lr() * 0.19) * (radial > 0.98 ? 0.84 : 1);       // 外へ出た小さい房はやや小振り
        pos.set(px, py, pz); scl.set(sc, sc, sc);
        fans.setMatrixAt(fi, matrix.compose(pos, quat, scl));
        // 日差しの当たり具合（法線と太陽）＋冠の中の外側・高さで、葉の面の金を三段に分ける。
        const nl = Math.hypot(nx, ny, nz) || 1;
        const dotSun = (nx * sunDir.x + ny * sunDir.y + nz * sunDir.z) / nl;
        const heightFrac = clamp01((py - tree.crownBase) / tree.crownHeight);
        const outward = Math.min(1, radial);
        const exposure = 0.46 + 0.62 * (dotSun - 0.32) + (upFacing ? 0.14 : 0) + 0.22 * (heightFrac - 0.5) + 0.24 * (outward - 0.55);
        col.setHex(ginkgoPickTone(lr, exposure, greenChance));
        fans.setColorAt(fi, col);
        fi++;
      }
    }
    // 枝に透ける金色の小さい葉の粒。冠の外へ抜ける枝に寄せ、淡い金を主に少し琥珀を混ぜる。
    for (const g of ginkgoBranchGrains(tree, seed)) {
      const ga = lr() * Math.PI * 2;
      const sideA = 0.30 + lr() * 0.25, nyA = 0.84 + lr() * 0.1;
      leafQuaternion(quat, euler, Math.cos(ga) * sideA, nyA, Math.sin(ga) * sideA, (lr() - 0.5) * 0.6, (lr() - 0.5) * 0.6);
      pos.set(g.x, g.y, g.z); scl.set(g.scale, g.scale, g.scale);
      fans.setMatrixAt(fi, matrix.compose(pos, quat, scl));
      col.setHex(ginkgoPickTone(lr, 0.70 + 0.22 * lr(), 0.02));
      fans.setColorAt(fi, col);
      fi++;
    }
  }
  fans.count = fi;
  fans.instanceMatrix.needsUpdate = true;
  if (fans.instanceColor) fans.instanceColor.needsUpdate = true;
  fans.computeBoundingSphere();
  fans.frustumCulled = false;
  scene.add(fans);

  // ---- 近景の樹冠の芯：小さく丸めた琥珀の影。扇形の葉が芯の外側まで重なる ------
  const nearCores = new T.InstancedMesh(ginkgoCoreGeometry(), new T.MeshLambertMaterial({vertexColors: true}), cores.length);
  nearCores.name = 'イチョウの樹冠・塊（近景の芯）';
  const amberGold = new T.Color(GINKGO_ART.warm[2]), amberDark = new T.Color(GINKGO_ART.amber[0]);
  cores.forEach((core, i) => {
    const cr = ginkgoRandom(ginkgoMixSeed(seed, (core.tree.id * 149 + 0xc0e5 + core.k * 17) >>> 0));
    euler.set(0, cr() * Math.PI * 2, 0, 'YXZ'); quat.setFromEuler(euler);
    pos.set(core.x, core.y, core.z); scl.set(core.r, core.ry * 0.98, core.r * (0.9 + cr() * 0.18));
    nearCores.setMatrixAt(i, matrix.compose(pos, quat, scl));
    const shades = GINKGO_ART.amber;
    col.setHex(shades[Math.min(shades.length - 1, Math.floor(cr() * shades.length))]);
    col.lerp(amberDark, 0.25 * cr()).lerp(amberGold, 0.12 + 0.1 * cr());
    nearCores.setColorAt(i, col);
  });
  nearCores.instanceMatrix.needsUpdate = true;
  if (nearCores.instanceColor) nearCores.instanceColor.needsUpdate = true;
  nearCores.computeBoundingSphere();
  nearCores.frustumCulled = false;
  scene.add(nearCores);

  // ---- 中景・遠景の樹冠（LOD）：低ポリの塊を InstancedMesh で束ねる -----------------
  function crownLodMesh(list, level, name, haze) {
    if(options.treeProxyTexture){
      const proxy=makeTreeProxy(options.treeProxyTexture,Math.max(1,list.length));
      proxy.mesh.name='イチョウ遠景・実物樹冠';
      list.forEach((tree,i)=>proxy.setAt(i,tree.x,tree.z,Math.min(.95,Math.max(.78,(tree.crownBase+tree.crownHeight)/13.92)),level==='far'?.94:.985));
      proxy.commit(list.length);
      return proxy.mesh;
    }
    const geo = ginkgoBlobGeometry(level);
    const mesh = new T.InstancedMesh(geo, new T.MeshLambertMaterial({vertexColors: true}), Math.max(1, list.length));
    mesh.name = name;
    list.forEach((tree, i) => {
      const rand = ginkgoRandom(ginkgoMixSeed(seed, (tree.id * 977 + (level === 'far' ? 0xfa4fa4 : 0x31d31d)) >>> 0));
      euler.set(0, tree.yaw + (rand() - 0.5) * 0.6, 0, 'YXZ');
      quat.setFromEuler(euler);
      pos.set(tree.x, tree.crownBase, tree.z); scl.set(tree.crownRadius, tree.crownHeight, tree.crownRadius);
      mesh.setMatrixAt(i, matrix.compose(pos, quat, scl));
      treeTint(col, tree, seed, level === 'far' ? 0x0fa2 : 0x31d, haze);
      mesh.setColorAt(i, col);
    });
    mesh.count = list.length;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
    mesh.frustumCulled = false;
    return mesh;
  }
  const midCrowns = crownLodMesh(mid, 'mid', 'イチョウの樹冠・塊（中景LOD）', 0.16);
  const farCrowns = crownLodMesh(far, 'far', 'イチョウの樹冠・紡錘（遠景LOD）', 0.38);
  scene.add(midCrowns, farCrowns);

  // ---- 落ちた扇形の葉：路面と土手に 1100 枚を平置きで散らす（1 InstancedMesh） ------
  const FALLEN = 1100;
  const fallenMat = new T.MeshLambertMaterial({vertexColors: true, side: T.DoubleSide});
  const fallen = new T.InstancedMesh(ginkgoFanGeometry(), fallenMat, FALLEN);
  fallen.name = '落ち葉・路面と裾';
  const fr = ginkgoRandom(ginkgoMixSeed(seed, 0xf411e4));
  for (let i = 0; i < FALLEN; i++) {
    const r = fr();
    let x, y;
    if (r < 0.26) { x = (fr() * 2 - 1) * (H - 0.3); y = GINKGO_AVENUE.road.top + 0.05; }
    else if (r < 0.8) {
      const side = fr() < 0.5 ? -1 : 1;
      x = side * (H - 1.3 + fr() * 4.4);
      y = Math.abs(x) > H ? 0.032 : GINKGO_AVENUE.road.top + 0.05;
    } else {
      const side = fr() < 0.5 ? -1 : 1;
      x = side * (H + 3.0 + fr() * 5.0);
      y = 0.032;
    }
    const z = -2 + Math.pow(fr(), 1.3) * 155;           // 手前に多め、遠くへ薄く
    const sc = 0.15 + fr() * 0.1;
    euler.set(-Math.PI / 2 + (fr() - 0.5) * 0.5, fr() * Math.PI * 2, 0, 'YXZ');
    quat.setFromEuler(euler);
    pos.set(x, y, z); scl.set(sc, sc, sc);
    fallen.setMatrixAt(i, matrix.compose(pos, quat, scl));
    col.setHex(ginkgoPickTone(fr, 0.34 + 0.48 * fr(), 0.03));
    fallen.setColorAt(i, col);
  }
  fallen.instanceMatrix.needsUpdate = true;
  if (fallen.instanceColor) fallen.instanceColor.needsUpdate = true;
  fallen.computeBoundingSphere();
  fallen.frustumCulled = false;
  scene.add(fallen);

  // ---- 舞い落ちる葉：8 枚の固定プール。色は生まれつき、位置と回転は毎回の時刻から ---
  const leaves = ginkgoLeafFall(seed);
  const falling = new T.InstancedMesh(fanGeo, new T.MeshBasicMaterial({vertexColors: true, side: T.DoubleSide}), leaves.length);
  falling.name = '舞い落ちる葉（8枚プール）';
  leaves.forEach((leaf, i) => { col.setHex(leaf.color); falling.setColorAt(i, col); });
  if (falling.instanceColor) falling.instanceColor.needsUpdate = true;
  const identity = new T.Quaternion();
  for (let i = 0; i < leaves.length; i++) {
    pos.set(0, -50, 0); scl.set(0.0001, 0.0001, 0.0001);
    falling.setMatrixAt(i, matrix.compose(pos, identity, scl));
  }
  falling.instanceMatrix.setUsage(T.DynamicDrawUsage);
  falling.computeBoundingSphere();
  falling.frustumCulled = false;
  scene.add(falling);

  const parts = {sky, ground, road, litter, trunks, shadows, roadShadows, bushes, branches, fans, nearCores, midCrowns, farCrowns, fallen, falling};
  const built = {
    scene, seed, sky, fog, lights: {hemi, sun}, trees, leaves, parts,
    clusters: clusterTotal,
    counts: {
      trees: trees.length, near: near.length, mid: mid.length, far: far.length,
      branches: branchCount, fans: fanCount, clusters: clusterTotal,
      midCrowns: midCrowns.count, farCrowns: farCrowns.count, fallen: FALLEN, falling: leaves.length,
    },
  };
  return built;
}

// 舞い落ちる葉 8 枚の行列を時刻から書き込む（描画側と Node 検査で同じ関数）。
// 戻り値は空中にある枚数。落下中でない葉は遠く・極小へ退避して見えなくする。
export function applyGinkgoFalling(mesh, leaves, time) {
  const matrix = new T.Matrix4(), quat = new T.Quaternion(), euler = new T.Euler(), pos = new T.Vector3(), scl = new T.Vector3();
  let active = 0;
  for (let i = 0; i < leaves.length; i++) {
    const p = ginkgoLeafPose(leaves[i], time);
    if (p.active) {
      euler.set(p.tiltX, p.yaw, p.tiltZ, 'YXZ'); quat.setFromEuler(euler);
      pos.set(p.x, p.y, p.z); scl.set(p.scale, p.scale, p.scale);
      active++;
    } else {
      quat.identity(); pos.set(0, -50, 0); scl.set(0.0001, 0.0001, 0.0001);
    }
    mesh.setMatrixAt(i, matrix.compose(pos, quat, scl));
  }
  mesh.instanceMatrix.needsUpdate = true;
  return active;
}

// シーン検算用の見取り図（描画コール数と三角形数）。
export function ginkgoSceneStats(built) {
  const meshes = Object.values(built.parts);
  let triangles = 0, instances = 0;
  for (const mesh of meshes) {
    const geo = mesh.geometry, per = geo.index ? geo.index.count / 3 : geo.getAttribute('position').count / 3;
    const n = mesh.isInstancedMesh ? mesh.count : 1;
    triangles += per * n; instances += mesh.isInstancedMesh ? mesh.count : 0;
  }
  return {meshes: meshes.length, instances, triangles, counts: built.counts};
}

// ---------------------------------------------------------------------------
// 独立入口の起動。WebGL 描画・入力・サイズ・可視状態・減モーションを結ぶ。
// ---------------------------------------------------------------------------
const DRIVE_KEY_SET = new Set(SALT_LOOKOUT_DRIVE_KEYS);
const RUN_KEYS = new Set(['Space', 'KeyR']);

export function startGinkgoAvenue(canvas, options = {}) {
  if (!canvas) throw new Error('表示先の canvas が必要です');
  const button = options.button ?? document.querySelector('#ginkgo-run');
  const search = globalThis.location?.search ?? '';
  const plan = ginkgoQueryPlan(search, options.plan ?? {});

  const renderer = new T.WebGLRenderer({
    canvas, antialias: GINKGO_AVENUE.render.antialias, powerPreference: 'high-performance', alpha: false,
  });
  renderer.outputColorSpace = T.SRGBColorSpace;
  const camera = new T.PerspectiveCamera(SALT_LOOKOUT.look.fov, 16 / 9, 0.2, GINKGO_AVENUE.render.far);

  const built = buildGinkgoAvenueScene({seed: options.seed ?? GINKGO_AVENUE.seed,treeProxyTexture:options.treeProxyTexture});
  const {scene, sky, parts, trees, leaves} = built;
  const carArt = createSaltLookoutCar();
  scene.add(carArt.car);
  const carState = {time: 0, distance: 0, speed: 0, steering: 0, light: 1, armor: leafArmorFromSearch(), chassis: 'cart', front: '', alert: false, thermal: false};

  const motion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)') ?? null;
  let reduced = !!motion?.matches || options.reduced === true;
  let sizeKey = '', disposed = false, buttonHidden = true;
  const keys = new Set();
  let leafForward;
  let stick = null;
  const camTarget = new T.Vector3();

  // ---- 画面サイズ -----------------------------------------------------------------
  function measure() {
    const w = Math.max(1, canvas.clientWidth || globalThis.innerWidth || 1);
    const h = Math.max(1, canvas.clientHeight || globalThis.innerHeight || 1);
    const dpr = Math.min(globalThis.devicePixelRatio || 1, GINKGO_AVENUE.render.pixelRatioCap,
      Math.sqrt(GINKGO_AVENUE.render.maxPixels / (w * h)));
    return {w, h, dpr, layout: ginkgoLayout(w, h)};
  }
  function resizeIfNeeded() {
    const {w, h, dpr, layout} = measure();
    const key = `${w}x${h}@${dpr}|${layout.fov}|${layout.run.size}`;
    if (key === sizeKey) return false;
    sizeKey = key;
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    camera.aspect = layout.aspect;
    camera.fov = layout.fov;
    camera.updateProjectionMatrix();
    const root = globalThis.document?.documentElement;
    if (root) {
      root.style.setProperty('--ginkgo-run-size', `${layout.run.size}px`);
      root.style.setProperty('--ginkgo-run-margin', `${layout.run.margin}px`);
    }
    return true;
  }

  // ---- 1 枚描く -------------------------------------------------------------------
  function draw(state) {
    if (resizeIfNeeded()) state = loop.snapshot();
    if(Math.abs(state.drive.speed)>.35)leafForward?.used();
    const pose = ginkgoCameraPose(state.drive, camera.aspect);
    camera.position.set(pose.position[0], pose.position[1], pose.position[2]);
    camTarget.set(pose.target[0], pose.target[1], pose.target[2]);
    camera.lookAt(camTarget);
    fieldView.apply(camera,state.drive);
    camera.updateMatrixWorld();
    sky.position.copy(camera.position);

    const d = state.drive;districtDrive?.speed(d.speed);
    carArt.car.position.set(d.x, d.y, d.z);
    carArt.car.rotation.set(0, -d.heading, 0, 'YXZ');
    carState.time = state.time; carState.distance = d.odometer; carState.speed = d.speed; carState.steering = d.steer;
    carArt.update(carState);

    applyGinkgoFalling(parts.falling, leaves, state.time);
    renderer.render(scene, camera);

    // 「少し走る」ボタンは停止中・自動走行なし・減モーションでないときだけ。
    if (button) {
      const show = d.speed === 0 && !d.auto && !state.reduced;
      if (buttonHidden === show) { buttonHidden = !show; button.hidden = buttonHidden; }
    }
    options.onRender?.(state);
  }

  const loop = createGinkgoLoop({
    plan, reduced, lane:options.wideRoute?GINKGO_WIDE_LANE:GINKGO_AVENUE.lane, visible: !globalThis.document?.hidden,
    requestFrame: fn => requestAnimationFrame(fn),
    cancelFrame: fn => cancelAnimationFrame(fn),
    onRender: state => { draw(state); },
  });

  // ---- 入力 -----------------------------------------------------------------------
  function syncInput() {
    if(fieldView.blocked){loop.setInput({});return;}
    const fromKeys = lookoutInputFromKeys(keys);
    if(districtDrive){const t=districtDrive.input();fromKeys.throttle||=t.throttle;fromKeys.steer||=t.steer;}
    else if(!fromKeys.throttle&&leafForward?.held)fromKeys.throttle=1;
    if (!stick) { loop.setInput(fromKeys); return; }
    const fromStick = lookoutInputFromStick(stick.dx, stick.dy);
    loop.setInput({
      throttle: fromStick.throttle !== 0 ? fromStick.throttle : fromKeys.throttle,
      steer: fromStick.steer !== 0 ? fromStick.steer : fromKeys.steer,
    });
  }
  function onKeyDown(event) {
    if (event.repeat||fieldView.blocked) return;
    if (button && event.target === button && (event.code === 'Space' || event.code === 'Enter')) return;
    if (!districtDrive && RUN_KEYS.has(event.code)) {
      event.preventDefault();
      loop.pressRun();
      return;
    }
    if (!DRIVE_KEY_SET.has(event.code)) return;
    event.preventDefault();
    keys.add(event.code);
    syncInput();
  }
  function onKeyUp(event) {
    if (!DRIVE_KEY_SET.has(event.code)) return;
    keys.delete(event.code);
    syncInput();
  }
  function onPointerDown(event) {
    if(districtDrive)return;
    if(fieldView.blocked)return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.preventDefault();
    stick = {id: event.pointerId, x: event.clientX, y: event.clientY, dx: 0, dy: 0};
    try { canvas.setPointerCapture(event.pointerId); } catch {}
    syncInput();
  }
  function onPointerMove(event) {
    if (!stick || event.pointerId !== stick.id) return;
    stick.dx = event.clientX - stick.x;
    stick.dy = event.clientY - stick.y;
    syncInput();
  }
  function onPointerEnd(event) {
    if (!stick || event.pointerId !== stick.id) return;
    stick = null;
    syncInput();
  }
  function onButtonClick(event) {
    event.preventDefault();
    if(!fieldView.blocked)loop.pressRun();
  }
  function onMotionChange(event) {
    reduced = !!event.matches;
    loop.setReduced(reduced);
  }
  function onVisibility() {
    if (globalThis.document?.hidden) {
      keys.clear(); stick = null; syncInput();
      loop.setVisible(false);
    } else {
      loop.setVisible(true);
      loop.request();
    }
  }
  function onResize() { resizeIfNeeded(); loop.request(); }
  function onContextLost(event) { event.preventDefault(); }
  function onContextRestored() { loop.request(); }
  const onContextMenu = event => event.preventDefault();

  let districtDrive=null;
  const fieldView=installFieldView(canvas,{
    request:()=>loop.redraw(),onChange:()=>{districtDrive?.clear();keys.clear();stick=null;loop.cancelRun();syncInput();loop.redraw();}
  });
  districtDrive=installDistrictDrive(canvas,{blocked:()=>fieldView.blocked,change:syncInput});
  globalThis.addEventListener('resize', onResize);
  leafForward=attachLeafForward(options.forwardButton,syncInput);
  globalThis.addEventListener('keydown', onKeyDown);
  globalThis.addEventListener('keyup', onKeyUp);
  document.addEventListener('visibilitychange', onVisibility);
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerEnd);
  canvas.addEventListener('pointercancel', onPointerEnd);
  canvas.addEventListener('lostpointercapture', onPointerEnd);
  canvas.addEventListener('webglcontextlost', onContextLost);
  canvas.addEventListener('webglcontextrestored', onContextRestored);
  button?.addEventListener('click', onButtonClick);
  button?.addEventListener('contextmenu', onContextMenu);
  if (motion) {
    if (typeof motion.addEventListener === 'function') motion.addEventListener('change', onMotionChange);
    else if (typeof motion.addListener === 'function') motion.addListener(onMotionChange);
  }

  resizeIfNeeded();
  loop.request();          // 最初の 1 枚。live なら葉の舞いが続く間だけ次を予約する。

  const api = {
    plan, scene, camera, renderer, car: carArt, parts, trees, leaves, loop,
    draw: () => loop.request(),
    dispose() {
      if (disposed) return;
      disposed = true;
      loop.dispose();
      globalThis.removeEventListener('resize', onResize);
      districtDrive?.dispose();fieldView.dispose();
      leafForward.dispose();
      globalThis.removeEventListener('keydown', onKeyDown);
      globalThis.removeEventListener('keyup', onKeyUp);
      document.removeEventListener('visibilitychange', onVisibility);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerEnd);
      canvas.removeEventListener('pointercancel', onPointerEnd);
      canvas.removeEventListener('lostpointercapture', onPointerEnd);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      canvas.removeEventListener('webglcontextrestored', onContextRestored);
      button?.removeEventListener('click', onButtonClick);
      button?.removeEventListener('contextmenu', onContextMenu);
      if (motion) {
        if (typeof motion.removeEventListener === 'function') motion.removeEventListener('change', onMotionChange);
        else if (typeof motion.removeListener === 'function') motion.removeListener(onMotionChange);
      }
      const geos = new Set(), mats = new Set();
      scene.traverse(o => { if(o.isInstancedMesh)o.dispose(); if (o.geometry) geos.add(o.geometry); if (o.material) mats.add(o.material); });
      for (const g of geos) g.dispose?.();
      for (const m of mats) m.dispose?.();
      carArt.dispose();
      renderer.dispose();
    },
    get frames() { return loop.frames; },
    get pending() { return loop.pending; },
    get reduced() { return loop.reduced; },
    get time() { return loop.time; },
    get drive() { return loop.drive; },
    snapshot() { return {...loop.snapshot(), frames: loop.frames, pending: loop.pending}; },
  };
  if (options.expose !== false) globalThis.__ginkgoAvenue = api;
  return api;
}
