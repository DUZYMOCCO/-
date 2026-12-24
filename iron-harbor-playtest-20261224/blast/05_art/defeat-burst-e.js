// 非公開試作（架空ゲーム・中型1例だけのE案・独立・本編未接続・公開不可）
//
// D（05_art/defeat-burst-d.js / defeat-burst-d-preview.html / defeat-burst-d.test.mjs）と
// C・Bのファイルは変更せず、そのまま保全する。ここは独立した新規ファイル。
// EはDの見た目を一段だけ仕上げる案で、次だけをDから変える。
//   (1) 火球の放射状の筋を目立たなくする（角度の波を淡くし、輪郭と明るさのむらをfbmで崩す）
//   (2) 煙の不均等な塊の内縁（縁のすぐ内側・爆発中心に向いた側）に橙を留め、短く煤へ移す
//   (3) 芯が引いたあとの残煙が見えている間に本体表示を消し、その回は見え直さない
// 粒の配置・大きさ・遅れ・寿命はDと同じシード・同じ値を使い、同一画角・同一入力で
// 見た目の差だけを比べられるようにする（比較切替は defeat-burst-e-preview.html）。
//
// 独自の抽象エフェクト（参考画像なし・テクスチャなし・追加ライトなし・音なし）。
// 現実の爆発や兵器とは無関係の、架空ゲームの破壊演出の試遊。
// 1体1サイズ（中型1例のみ）、同時粒子上限は既存の28枠を超えない（1回9粒）。
// 粒子・破片の形状は仮の手続き表現で、本番の新規美術は Astra の担当。
import {
  C_EXAMPLE, C_CRACK_BEAT, C_DEBRIS_COUNT, C_DEBRIS_COLORS, C_STAGES,
} from './defeat-burst-c.js';
import {OLD_DEBRIS} from './defeat-burst-compare.js';

const TAU = Math.PI * 2;

function clamp(value, lo, hi) {
  return Math.min(hi, Math.max(lo, value));
}
function finiteOr(value, fallback) {
  return Number.isFinite(value) ? value : fallback;
}
function mix(a, b, t) {
  return a + (b - a) * t;
}
function smoothstep(e0, e1, x) {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}
function randIn(rng, range) {
  return range[0] + rng() * (range[1] - range[0]);
}
function seedFrom(key) {
  let h = 2166136261;
  const text = String(key);
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619) >>> 0;
  return () => {
    h = (Math.imul(h, 1664525) + 1013904223) >>> 0;
    return h / 4294967296;
  };
}

// 中型の1例だけ（C・Dと同じ個体・同じ大きさ）。
export const E_EXAMPLE = Object.freeze({...C_EXAMPLE});
export const E_STAGES = C_STAGES;

// 順序と時間: C・Dと同じ殻割れ一拍のあと、短い爆発、そして残存。
export const E_CRACK_BEAT = C_CRACK_BEAT; // 0.30秒（C・Dと同じ一拍）
export const E_BURST_BEAT = 0.90; // 短い爆発（芯→縁→煙→煤が収まる長さ）
export const E_TOTAL_BEAT = E_CRACK_BEAT + E_BURST_BEAT;
export const E_DEBRIS_COUNT = C_DEBRIS_COUNT; // 9個（C・Dと同じ）

// 残煙が見えている間に本体表示を消す時刻（爆発開始からの秒）。
// 芯は0.55秒で消えるため、その手前0.50秒で本体を消す。この時点で煙8個はまだ全部見えている
// （最も早く消える煙でも 遅れ0.00＋寿命0.58＝0.58秒）。以後、残存へ移っても見え直さない。
export const E_BODY_HIDE_BEAT = 0.50;

// 粒子上限: 既存の表示上限28枠をそのまま使い、1回の撃破は9粒（芯1＋煙8）だけ。
export const E_CAP = 28;
export const E_COUNTS = Object.freeze({core: 1, smoke: 8});
export const E_PER_BURST = E_COUNTS.core + E_COUNTS.smoke; // 9
export const E_KINDS = Object.freeze(['core', 'smoke']);

// 爆発の配置（本体の artScale に対する相対値。Dと同じ画角・同じ位置）。
export const E_CENTER_Y = 0.72; // 爆発の中心高さ（相対）
export const E_PUSH_FACTOR = 0.85; // 本体表示中に手前へ寄せる距離（artScale比例）
export const E_ANCHOR_Y = 0.70; // 手前へ寄せる基準の高さ（相対）

export const E_CORE_LIFE = 0.55;
export const E_CORE_SIZE = Object.freeze({start: 0.82, end: 1.06}); // 板の半径（相対）
export const E_SMOKE_DELAY = Object.freeze([0.0, 0.08]);
export const E_SMOKE_LIFE = Object.freeze([0.58, 0.78]);
export const E_SMOKE_BIRTH = Object.freeze([0.15, 0.28]); // 小さく生まれる
export const E_SMOKE_FULL = Object.freeze([0.34, 0.62]); // 最大時の大きさ（相対）
export const E_SMOKE_RING = Object.freeze([0.18, 0.46]);
export const E_SMOKE_DRIFT = Object.freeze([0.10, 0.26]);
export const E_SMOKE_RISE = Object.freeze([0.06, 0.20]);
// 内縁の橙を長めに留め（Dの0.20〜0.34より後）、短い区間で煤へ移す（Dの0.28→0.14）。
export const E_SOOT_START = Object.freeze([0.36, 0.46]);
export const E_SOOT_SPAN = 0.14;

// 独自パレット（火の芯・縁・煤）。値はDと同じで、シェーダへもこの値がそのまま入る。
export const E_COLORS = Object.freeze({
  coreHot: Object.freeze([1.0, 0.985, 0.72]), // 明るい黄の芯（中心）
  coreYellow: Object.freeze([1.0, 0.84, 0.22]),
  rimOrange: Object.freeze([1.0, 0.50, 0.11]), // オレンジの縁
  rimDeep: Object.freeze([0.84, 0.24, 0.07]),
  rimEmber: Object.freeze([0.30, 0.12, 0.08]), // 終盤の暗い残火
  smokeLitDeep: Object.freeze([0.66, 0.20, 0.06]), // 内縁に残る橙（暗い側）
  smokeLitOrange: Object.freeze([1.0, 0.60, 0.16]),
  smokeLitHot: Object.freeze([1.0, 0.86, 0.38]),
  sootDark: Object.freeze([0.085, 0.08, 0.085]), // 暗い煤
  sootAsh: Object.freeze([0.19, 0.18, 0.18]),
});

function glVec3(color) {
  return `vec3(${color.map((v) => v.toFixed(3)).join(', ')})`;
}

export const E_VERTEX_SHADER = `
uniform float uSize;
varying vec2 vLocal;
void main() {
  vLocal = position.xy * 2.0;
  vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  mv.xy += position.xy * (2.0 * uSize);
  gl_Position = projectionMatrix * mv;
}
`;

const GLSL_NOISE = `
float dHash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float dNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = dHash(i);
  float b = dHash(i + vec2(1.0, 0.0));
  float c = dHash(i + vec2(0.0, 1.0));
  float d = dHash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float dFbm(vec2 p) {
  float s = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    s += a * dNoise(p);
    p = p * 2.03 + vec2(17.1, 9.3);
    a *= 0.5;
  }
  return s;
}
`;

// 火球の芯。Dの角度の波（3・5・8・13のsinと、角度4×7の明るさの縞）を淡く2波に減らし、
// 輪郭と明るさのむらはfbmで崩す。等間隔の花びら状の筋を出さない。
export const E_CORE_FRAGMENT = `
uniform float uAge;
uniform float uSeed;
varying vec2 vLocal;
${GLSL_NOISE}
void main() {
  vec2 p = vLocal;
  float t = clamp(uAge, 0.0, 1.0);
  float a = atan(p.y, p.x);
  float r = length(p) * 1.45;
  // 輪郭の揺らぎは淡い2波だけ（等間隔の花びら状にしない）
  float wob = 0.030 * sin(a * 2.0 + uSeed * 6.3 + t * 1.1)
            + 0.020 * sin(a * 3.0 - uSeed * 3.1 - t * 1.4);
  float turb = dFbm(p * 2.6 + vec2(uSeed * 7.0, -t * 1.6));
  float turb2 = dFbm(p * 4.3 + vec2(uSeed * 3.7 + 5.7, t * 0.9));
  float grow = mix(0.62, 1.0, smoothstep(0.0, 0.38, t));
  float edge = (0.80 + 0.26 * (turb - 0.5) + 0.12 * (turb2 - 0.5) + wob) * grow;
  float coreR = (0.52 + 0.10 * wob + 0.14 * (turb - 0.5)) * mix(0.84, 1.0, smoothstep(0.0, 0.2, t));
  float rim = (1.0 - smoothstep(edge * 0.62, edge, r)) * smoothstep(0.0, 0.05, t);
  float core = 1.0 - smoothstep(coreR * 0.42, coreR, r + 0.10 * (turb - 0.5) * coreR);
  float coreFade = 1.0 - smoothstep(0.16, 0.46, t);
  float ember = smoothstep(0.30, 0.72, t);
  vec3 yellow = mix(${glVec3(E_COLORS.coreHot)}, ${glVec3(E_COLORS.coreYellow)}, clamp(smoothstep(0.0, coreR, r) * 0.55 + 0.45 * turb, 0.0, 1.0));
  vec3 orange = mix(${glVec3(E_COLORS.rimOrange)}, ${glVec3(E_COLORS.rimDeep)}, smoothstep(0.35, 1.0, r / max(edge, 0.001)));
  orange = mix(orange, ${glVec3(E_COLORS.rimEmber)}, ember * 0.72);
  // 明るさのむらは角度の縞ではなくfbm（放射状の筋を目立たせない）
  float uneven = clamp(0.74 + 0.40 * (turb2 - 0.5) + 0.16 * (turb - 0.5), 0.55, 1.0);
  vec3 col = mix(orange * uneven, yellow, clamp(core * coreFade * 1.2, 0.0, 1.0));
  float alpha = clamp(rim * 0.94 + core * coreFade, 0.0, 1.0);
  alpha *= (1.0 - smoothstep(0.78, 1.0, t)) * smoothstep(0.0, 0.03, t);
  gl_FragColor = vec4(col, alpha);
}
`;

// 煙の塊。輪郭はfbmで崩した不均等な塊にし、塊の内縁（縁のすぐ内側・爆発中心に向いた側
// uInward）に橙を残す。橙は煤への変化の終わり際まで留まり、短い区間で煤へ移る。
export const E_SMOKE_FRAGMENT = `
uniform float uAge;
uniform float uSeed;
uniform float uSoot;
uniform vec2 uInward;
varying vec2 vLocal;
${GLSL_NOISE}
void main() {
  vec2 p = vLocal;
  float t = clamp(uAge, 0.0, 1.0);
  float a = atan(p.y, p.x);
  float r = length(p) * 1.5;
  float n = dFbm(p * 1.9 + vec2(uSeed * 7.3, uSeed * 3.1) + vec2(0.0, -t * 0.55));
  float n2 = dFbm(p * 3.6 + vec2(-uSeed * 4.7, t * 0.4) + vec2(9.1, 5.2));
  // 不均等な塊: 輪郭はfbmで崩し、角度の波は淡く2つだけ
  float lumps = 0.62 + 0.28 * n + 0.10 * (n2 - 0.5)
              + 0.035 * sin(a * 2.0 + uSeed * 5.0 + t * 0.9)
              + 0.020 * sin(a * 3.0 - uSeed * 2.0 - t * 0.6);
  float mask = 1.0 - smoothstep(lumps * 0.72, lumps * 1.02, r);
  mask *= smoothstep(0.0, 0.07, t);
  mask *= 1.0 - smoothstep(0.74, 1.0, t);
  float rr = clamp(r / max(lumps, 0.05), 0.0, 1.4);
  // 内縁: 塊の縁のすぐ内側の帯。爆発中心に向いた側を強め、fbmでむらを付ける
  float side = clamp(dot(normalize(p + vec2(1e-5, 1e-5)), uInward), -1.0, 1.0);
  float innerSide = 0.35 + 0.65 * smoothstep(-0.25, 0.80, side);
  float band = smoothstep(0.50, 0.82, rr) * (1.0 - smoothstep(0.86, 1.0, rr));
  float emberEdge = clamp(band * innerSide * (0.55 + 0.65 * n2), 0.0, 1.0);
  // 内側の淡い発光（短く引く）と、内縁に残る橙
  float bodyLit = (1.0 - smoothstep(0.0, 0.62, rr)) * (0.45 + 0.55 * n2);
  float litAmt = clamp(emberEdge * 1.25 + bodyLit * 0.50, 0.0, 1.0);
  vec3 litCol = mix(${glVec3(E_COLORS.smokeLitDeep)}, ${glVec3(E_COLORS.smokeLitOrange)}, smoothstep(0.15, 0.80, litAmt));
  litCol = mix(litCol, ${glVec3(E_COLORS.smokeLitHot)}, smoothstep(0.84, 1.0, litAmt) * (1.0 - smoothstep(0.22, 0.46, t)));
  vec3 sootCol = mix(${glVec3(E_COLORS.sootDark)}, ${glVec3(E_COLORS.sootAsh)}, 0.35 + 0.65 * n2);
  float toSoot = clamp(uSoot, 0.0, 1.0);
  vec3 base = mix(sootCol, litCol, litAmt * (1.0 - smoothstep(0.0, 0.62, toSoot)));
  // 内縁の橙は煤への変化の終わり際まで残し、短く煤へ移る
  float emberHold = emberEdge * (1.0 - smoothstep(0.80, 1.0, toSoot));
  vec3 col = mix(base, sootCol, toSoot * (1.0 - emberHold));
  col = mix(col, litCol, emberHold * 0.90);
  float alpha = mask * mix(0.86, 0.93, toSoot);
  gl_FragColor = vec4(col, alpha);
}
`;

// 静止した装甲色の破片。C・Dと同じシード・同じ配置（見た目の一貫性のため）。
function buildStaticDebris(example, ground) {
  const rng = seedFrom(`c-static:${example.enemyId}:${example.size}`);
  const out = [];
  for (let i = 0; i < E_DEBRIS_COUNT; i++) {
    const angle = i * 2.399963229728653 + rng() * 0.35;
    const distance = 0.62 + rng() * 0.72;
    const radius = 0.075 + rng() * 0.075;
    out.push(Object.freeze({
      index: i,
      x: example.x + Math.cos(angle) * distance,
      y: ground + radius * 0.42,
      z: example.z + Math.sin(angle) * distance,
      radius,
      rx: (rng() - 0.5) * 0.7,
      ry: rng() * TAU,
      rz: (rng() - 0.5) * 0.7,
      tint: C_DEBRIS_COLORS[i % C_DEBRIS_COLORS.length],
    }));
  }
  return out;
}

// 1回の爆発で出す粒子（芯1＋煙8）。すべて爆発中心からの相対座標（artScale前）。
// 配置・大きさ・遅れ・寿命はDと同じシード・同じ値。煤の開始と幅だけがEの値。
function buildBlast(example, eventId) {
  const rng = seedFrom(`d-blast:${example.enemyId}:${eventId}`);
  const out = [];
  out.push(Object.freeze({
    kind: 'core',
    seed: Math.round(rng() * 9999) / 10000,
    delay: 0,
    life: E_CORE_LIFE,
    x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 0,
    birthSize: E_CORE_SIZE.start,
    fullSize: E_CORE_SIZE.end,
    sootStart: 1,
    sootSpan: 0,
  }));
  // 大きさを意図的にばらけさせる（大4・小4、乱数で少し揺らす。Dと同じ並び）。
  const sizePattern = [0.58, 1.0, 0.70, 0.88, 0.52, 0.80, 0.64, 0.95];
  for (let i = 0; i < E_COUNTS.smoke; i++) {
    const a = (i / E_COUNTS.smoke + 0.08 + rng() * 0.30) * TAU;
    const ring = randIn(rng, E_SMOKE_RING);
    const full = E_SMOKE_FULL[1] * sizePattern[i] * (0.92 + rng() * 0.16);
    const birth = clamp(full * (0.42 + rng() * 0.10), E_SMOKE_BIRTH[0], E_SMOKE_BIRTH[1] * 1.3);
    const drift = randIn(rng, E_SMOKE_DRIFT);
    const rise = randIn(rng, E_SMOKE_RISE);
    out.push(Object.freeze({
      kind: 'smoke',
      seed: Math.round(rng() * 9999) / 10000,
      delay: randIn(rng, E_SMOKE_DELAY),
      life: randIn(rng, E_SMOKE_LIFE),
      x: Math.cos(a) * ring,
      y: 0.04 + rng() * 0.26,
      z: Math.sin(a) * ring,
      dx: Math.cos(a) * (drift + 0.06),
      dy: rise,
      dz: Math.sin(a) * drift - 0.04,
      birthSize: birth,
      fullSize: full,
      sootStart: randIn(rng, E_SOOT_START),
      sootSpan: E_SOOT_SPAN,
    }));
  }
  return out;
}

// 粒子1個の見える状態（純粋計算・Three非依存）。
export function particleView(p, ageInBurst) {
  const t = ageInBurst - p.delay;
  if (!(t >= 0 && t < p.life)) {
    return {...p, visible: false, t: 0, progress: 0, remaining: 0, size: 0, soot: 0, lit: 0, coreYellow: 0, rimOrange: 0};
  }
  const progress = clamp(t / p.life, 0, 1);
  const remaining = 1 - progress;
  if (p.kind === 'core') {
    const grow = 1 - Math.pow(1 - Math.min(1, progress * 1.4), 2.5);
    const size = mix(p.birthSize, p.fullSize, grow);
    const coreYellow = 1 - smoothstep(0.16, 0.46, progress);
    const rimOrange = smoothstep(0.0, 0.06, progress) * (1 - smoothstep(0.72, 1.0, progress));
    return {...p, visible: true, t, progress, remaining, x: p.x, y: p.y, z: p.z, size,
      soot: 0, lit: clamp(coreYellow, 0, 1), coreYellow: clamp(coreYellow, 0, 1), rimOrange: clamp(rimOrange, 0, 1)};
  }
  const ease = 1 - Math.pow(1 - progress, 2.4);
  const size = mix(p.birthSize, p.fullSize, ease);
  const soot = smoothstep(p.sootStart, p.sootStart + p.sootSpan, progress);
  // lit は内縁に残る橙の量。煤へ移る短い区間で落ちる。
  const lit = clamp((1 - soot) * (1 - smoothstep(0.82, 1.0, progress)), 0, 1);
  return {...p, visible: true, t, progress, remaining,
    x: p.x + p.dx * ease, y: p.y + p.dy * ease, z: p.z + p.dz * ease,
    size, soot, lit, coreYellow: 0, rimOrange: 0};
}

// 純粋モデル（Three非依存・Nodeで検証する本体）。
export function createEDefeatModel(options = {}) {
  const example = options.example ?? E_EXAMPLE;
  const heightAt = options.heightAt ?? (() => 0);
  const cap = options.cap ?? E_CAP;
  const seen = new Set();

  let stage = 'idle';
  let elapsed = 0;
  let runs = 0;
  let runSerial = 0;
  let debris = [];
  let transitions = [];
  let burstTriggered = 0;
  let pool = [];
  let emitted = 0;
  let peak = 0;
  let trims = 0;

  function enterStage(next) {
    stage = next;
    transitions.push({stage: next, at: elapsed});
    if (next === 'burst') {
      // 粒子はここで1回だけ生成する（同じイベント・再更新で増やさない）。
      const eventId = [...seen].pop() ?? '';
      for (const particle of buildBlast(example, eventId)) {
        if (pool.length >= cap) {
          pool.shift();
          trims += 1;
        }
        pool.push(particle);
        emitted += 1;
      }
      peak = Math.max(peak, pool.length);
    } else if (next === 'remains') {
      pool = [];
      const ground = finiteOr(heightAt(example.x, example.z), 0);
      debris = buildStaticDebris(example, ground);
    }
  }

  function trigger(spec = {}) {
    const eventId = spec.eventId ?? null;
    if (!eventId) return {triggered: false, reason: 'missing-event'};
    if (seen.has(eventId)) return {triggered: false, reason: 'duplicate'};
    if (stage !== 'idle') return {triggered: false, reason: 'busy'};
    const size = spec.size ?? example.size;
    if (size !== example.size) return {triggered: false, reason: 'not-medium'};

    seen.add(eventId);
    runs += 1;
    runSerial += 1;
    elapsed = 0;
    debris = [];
    transitions = [];
    pool = [];
    burstTriggered = 0;
    emitted = 0;
    peak = 0;
    trims = 0;
    enterStage('crack');
    return {triggered: true, eventId, serial: runSerial};
  }

  function update(rawDt) {
    if (stage === 'idle' || stage === 'remains') return state();
    const dt = clamp(finiteOr(rawDt, 0), 0, 0.17);
    if (!(dt > 0)) return state();

    elapsed += dt;
    if (stage === 'crack' && elapsed >= E_CRACK_BEAT) {
      enterStage('burst');
      burstTriggered += 1;
    }
    if (stage === 'burst' && elapsed >= E_TOTAL_BEAT) {
      elapsed = E_TOTAL_BEAT;
      enterStage('remains');
    }
    return state();
  }

  function currentParticles() {
    const ageInBurst = stage === 'burst' ? elapsed - E_CRACK_BEAT : -1;
    const out = [];
    const counts = {core: 0, smoke: 0, total: 0};
    for (const p of pool) {
      const view = particleView(p, ageInBurst);
      out.push(view);
      if (view.visible) {
        counts[p.kind] += 1;
        counts.total += 1;
      }
    }
    return {particles: out, counts};
  }

  function shellOf(stageName) {
    if (stageName === 'idle') return 'intact';
    if (stageName === 'remains') return 'removed';
    return 'cracked';
  }

  // 爆発開始からの経過（秒）。crack中とidleは0、残存は爆発の終わり。
  function burstTimeNow() {
    if (stage === 'burst') return Math.max(0, elapsed - E_CRACK_BEAT);
    if (stage === 'remains') return E_BURST_BEAT;
    return 0;
  }

  // 本体表示: 待機・殻割れ・爆発の前半は表示、残煙が見えている間（E_BODY_HIDE_BEAT）に消し、
  // 残存へ移っても見え直さない（待機へ戻すresetのときだけ表示へ戻る）。
  function bodyHiddenNow() {
    if (stage === 'remains') return true;
    return stage === 'burst' && burstTimeNow() >= E_BODY_HIDE_BEAT - 1e-9;
  }

  function state() {
    const {particles, counts} = currentParticles();
    const burstTime = burstTimeNow();
    const bodyHidden = bodyHiddenNow();
    return {
      stage,
      shell: shellOf(stage),
      elapsed,
      burstTime,
      bodyVisible: !bodyHidden,
      bodyHidden,
      explosionActive: stage === 'burst',
      // 芯が消えたあとにまだ煙が見えている「残煙」の区間。
      residualSmokeVisible: stage === 'burst' && counts.core === 0 && counts.smoke > 0,
      burstTriggered,
      debrisVisible: stage === 'remains',
      debris: debris.map((d) => ({...d})),
      debrisCount: debris.length,
      transitions: transitions.map((t) => ({...t})),
      runs,
      runSerial,
      seenEventIds: [...seen],
      particles,
      particleCount: counts.total,
      particleCounts: counts,
      particleCap: cap,
      particlesEmitted: emitted,
      particlePeak: peak,
      particleTrims: trims,
    };
  }

  function reset() {
    const cleared = debris.length;
    const from = stage;
    stage = 'idle';
    elapsed = 0;
    debris = [];
    transitions = [];
    pool = [];
    burstTriggered = 0;
    emitted = 0;
    peak = 0;
    trims = 0;
    seen.clear();
    return {reset: true, from, cleared};
  }

  return {example, trigger, update, state, reset};
}

// プレビューの固定画角（D_PREVIEW_CAMERA と同じ値。同一画角で比較するため）。
export const E_PREVIEW_CAMERA = Object.freeze({
  fov: 38,
  aspect: 16 / 10,
  position: Object.freeze([4.8, 3.4, -8.1]),
  lookAt: Object.freeze([0.2, 0.8, -0.45]),
});

// 固定画角のまま、縦長の画面でも横方向の収まりを保つ（16:10より細い時だけ視野を広げる）。
export function frameEPresentationCamera(camera, width, height) {
  const aspect = Math.max(1e-3, width / height);
  const base = E_PREVIEW_CAMERA.aspect;
  const halfTan = Math.tan((E_PREVIEW_CAMERA.fov * Math.PI / 180) / 2);
  camera.aspect = aspect;
  camera.fov = aspect < base
    ? (2 * Math.atan((halfTan * base) / aspect)) * 180 / Math.PI
    : E_PREVIEW_CAMERA.fov;
  camera.updateProjectionMatrix();
}

// 最小のThree表示（手続きシェーダの板・追加ライトなし・C/B/Dのファイルは触らない）。
export function createEDefeat(T, scene, options = {}) {
  const heightAt = options.heightAt ?? (() => 0);
  const model = createEDefeatModel({heightAt, example: options.example});
  const example = model.example;
  const body = options.body ?? null;
  const onShell = options.onShell ?? null;
  const scale = finiteOr(example.artScale, 1);
  const ground = finiteOr(heightAt(example.x, example.z), 0);

  const root = new T.Group();
  root.name = 'defeat-e';
  root.userData.defeatBurst = 'e';
  root.position.set(example.x, ground, example.z);
  root.visible = false;
  scene.add(root);

  // 爆発をカメラ側へ寄せる（C・Dと同じ考え方・同じ値）。
  let offsetX = 0;
  let offsetY = 0;
  let offsetZ = 0;
  const camPos = options.camera?.position ?? options.cameraPosition ?? null;
  if (camPos && [camPos.x, camPos.y, camPos.z].every(Number.isFinite)) {
    const ax = example.x;
    const ay = ground + scale * E_ANCHOR_Y;
    const az = example.z;
    const dx = camPos.x - ax;
    const dy = camPos.y - ay;
    const dz = camPos.z - az;
    const len = Math.hypot(dx, dy, dz);
    if (len > 1e-6) {
      const push = scale * E_PUSH_FACTOR;
      offsetX = (dx / len) * push;
      offsetY = (dy / len) * push;
      offsetZ = (dz / len) * push;
    }
  }
  const center = {x: offsetX, y: scale * E_CENTER_Y + offsetY, z: offsetZ};

  // 板の局所xy（＝カメラの右・上）へ爆発中心への向きを投影するための軸。
  const camRight = new T.Vector3(1, 0, 0);
  const camUp = new T.Vector3(0, 1, 0);
  if (options.camera) {
    options.camera.updateMatrixWorld(true);
    camRight.setFromMatrixColumn(options.camera.matrixWorld, 0).normalize();
    camUp.setFromMatrixColumn(options.camera.matrixWorld, 1).normalize();
  }

  const quad = new T.PlaneGeometry(1, 1);
  const makeMaterial = (fragmentShader, withSoot) => new T.ShaderMaterial({
    uniforms: withSoot
      ? {uSize: {value: 0.01}, uAge: {value: 0}, uSeed: {value: 0}, uSoot: {value: 0}, uInward: {value: new T.Vector2(0, 0)}}
      : {uSize: {value: 0.01}, uAge: {value: 0}, uSeed: {value: 0}},
    vertexShader: E_VERTEX_SHADER,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    // 爆発は本体の手前へ寄せて見せるため、本体の近い面による深度の切り取りを避ける。
    depthTest: false,
    side: T.DoubleSide,
  });

  const coreMat = makeMaterial(E_CORE_FRAGMENT, false);
  const coreMesh = new T.Mesh(quad, coreMat);
  coreMesh.name = 'defeat-e-core';
  coreMesh.count = 0;
  coreMesh.visible = false;
  coreMesh.frustumCulled = false;
  coreMesh.renderOrder = 2;
  coreMesh.userData.defeatBurst = 'e';
  root.add(coreMesh);

  const smokeMats = [];
  const smokeMeshes = [];
  for (let i = 0; i < E_COUNTS.smoke; i++) {
    const mat = makeMaterial(E_SMOKE_FRAGMENT, true);
    const mesh = new T.Mesh(quad, mat);
    mesh.name = `defeat-e-smoke-${i}`;
    mesh.count = 0;
    mesh.visible = false;
    mesh.frustumCulled = false;
    mesh.renderOrder = 1;
    mesh.userData.defeatBurst = 'e';
    root.add(mesh);
    smokeMats.push(mat);
    smokeMeshes.push(mesh);
  }

  // 静止した装甲色の破片（C・Dと同じ仮形状・本番の新規美術はAstra担当）。
  const debrisGeo = new T.TetrahedronGeometry(1, 0);
  const debrisMat = new T.MeshStandardMaterial({
    color: 0xffffff,
    roughness: OLD_DEBRIS.material.roughness,
    metalness: OLD_DEBRIS.material.metalness,
    emissive: OLD_DEBRIS.material.emissive,
    emissiveIntensity: OLD_DEBRIS.material.emissiveIntensity,
  });
  const debrisMesh = new T.InstancedMesh(debrisGeo, debrisMat, E_DEBRIS_COUNT);
  debrisMesh.name = 'defeat-e-static-debris';
  debrisMesh.count = 0;
  debrisMesh.visible = false;
  debrisMesh.frustumCulled = false;
  debrisMesh.userData.defeatBurst = 'e';
  root.add(debrisMesh);

  const dummy = new T.Object3D();
  const color = new T.Color();
  let prevShell = 'intact';

  function syncDebris(state) {
    if (!state.debrisVisible || !state.debris.length) {
      debrisMesh.count = 0;
      debrisMesh.visible = false;
      return;
    }
    for (let i = 0; i < state.debris.length; i++) {
      const d = state.debris[i];
      dummy.position.set(d.x - example.x, d.y - ground, d.z - example.z);
      dummy.rotation.set(d.rx, d.ry, d.rz);
      dummy.scale.set(d.radius * 1.35, d.radius * 0.5, d.radius * 1.05);
      dummy.updateMatrix();
      debrisMesh.setMatrixAt(i, dummy.matrix);
      debrisMesh.setColorAt(i, color.setHex(d.tint));
    }
    debrisMesh.count = state.debris.length;
    debrisMesh.visible = true;
    debrisMesh.instanceMatrix.needsUpdate = true;
    if (debrisMesh.instanceColor) debrisMesh.instanceColor.needsUpdate = true;
  }

  function syncFx(state) {
    if (state.stage !== 'burst') {
      coreMesh.visible = false;
      for (const mesh of smokeMeshes) mesh.visible = false;
      return;
    }
    let smokeIndex = 0;
    let coreShown = false;
    for (const p of state.particles) {
      if (!p.visible) continue;
      if (p.kind === 'core') {
        coreShown = true;
        coreMesh.visible = true;
        coreMesh.position.set(center.x + p.x * scale, center.y + p.y * scale, center.z + p.z * scale);
        coreMat.uniforms.uSize.value = p.size * scale;
        coreMat.uniforms.uAge.value = p.progress;
        coreMat.uniforms.uSeed.value = p.seed;
      } else if (p.kind === 'smoke' && smokeIndex < smokeMeshes.length) {
        const mesh = smokeMeshes[smokeIndex++];
        mesh.visible = true;
        mesh.position.set(center.x + p.x * scale, center.y + p.y * scale, center.z + p.z * scale);
        const u = mesh.material.uniforms;
        u.uSize.value = p.size * scale;
        u.uAge.value = p.progress;
        u.uSeed.value = p.seed;
        u.uSoot.value = p.soot;
        // 内縁の向き: 塊から爆発中心へ向かう向きを板の局所xy（カメラの右・上）へ投影する。
        const ix = -(p.x * camRight.x + p.y * camRight.y + p.z * camRight.z);
        const iy = -(p.x * camUp.x + p.y * camUp.y + p.z * camUp.z);
        const len = Math.hypot(ix, iy);
        if (len > 1e-6) u.uInward.value.set(ix / len, iy / len);
        else u.uInward.value.set(0, 0);
      }
    }
    if (!coreShown) coreMesh.visible = false;
    for (let i = smokeIndex; i < smokeMeshes.length; i++) smokeMeshes[i].visible = false;
  }

  function sync(state) {
    if (state.shell !== prevShell) {
      prevShell = state.shell;
      if (onShell) onShell(state.shell, state);
    }
    // 本体表示の反映は onShell のあとに置く（コールバックが表示を戻しても隠す）。
    if (body) body.visible = state.bodyVisible;
    syncDebris(state);
    syncFx(state);
    root.visible = state.stage === 'burst' || state.debrisVisible;
  }

  function trigger(spec) {
    const result = model.trigger(spec);
    if (result.triggered) sync(model.state());
    return result;
  }

  function update(rawDt) {
    const next = model.update(rawDt);
    sync(next);
    return state();
  }

  function reset() {
    const result = model.reset();
    sync(model.state());
    return result;
  }

  function state() {
    const base = model.state();
    const smokeDrawn = smokeMeshes.reduce((n, m) => n + (m.visible ? 1 : 0), 0);
    const coreDrawn = coreMesh.visible ? 1 : 0;
    return {
      ...base,
      rootName: root.name,
      debrisDrawn: debrisMesh.visible ? debrisMesh.count : 0,
      coreDrawn,
      smokeDrawn,
      fxDrawn: coreDrawn + smokeDrawn,
    };
  }

  function dispose() {
    scene.remove(root);
    quad.dispose();
    coreMat.dispose();
    for (const mat of smokeMats) mat.dispose();
    debrisGeo.dispose();
    debrisMat.dispose();
  }

  sync(model.state());

  return {root, coreMesh, smokeMeshes, debrisMesh, trigger, update, reset, state, dispose};
}
