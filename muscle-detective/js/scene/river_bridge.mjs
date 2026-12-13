// muscle-detective/js/scene/river_bridge.mjs
// 夜間依頼1: 川・石積み護岸・人道橋・軽量水面モジュール（純データ/純関数 ＋ Three.js 生成）。
//
// 寸法基準（viz/town-block DIMENSIONS_ja.md「人道橋」準拠）:
// - 都市河川: 東公園のさらに東 x: 25.5..31.7（川幅 6.2m）、南北 z: -32..+32（長さ 64m）
// - 石積み護岸: 左右両岸、水面 y = -1.25m、護岸天端 y = 0.12m、岸辺ガード柵（一部切れ目あり）
// - 人道橋: 幅 3.5m、z: -7.5..-4.0、歩行面 y = 0.31m、アーチ桁＋コンクリート床＋
//   欄干高さ 0.78m＋親柱＆橋上ランタン、東西アプローチスロープ（長さ 3.0m、0.12..0.31m）付き
//
// iPhone Safari WebGL 厳守:
// - 水面は事前ベイク CanvasTexture（256×256）の UV スクロール＋時間帯ティントのみ。
//   全画面透過シェーダー・多段 sin/atan/pow・discard は書かない。
// - renderer.shadowMap.enabled は触らない（生成側のトグル禁止）。
// - ドローコール見積もり 9（<= 16）: 水面1＋護岸斜面2＋天端コーピング2＋
//   金属部品 InstancedMesh 1（柵・欄干・アーチ桁・ハンガー）＋
//   コンクリート部品 InstancedMesh 1（床・スロープ・橋台・遊歩道）＋
//   親柱 InstancedMesh 1＋ランタンガラス InstancedMesh 1。
// - 不透明構造物へ applyWorldV2Painterly（world_v2 の水彩ガッシュ調）を適用する。

import { applyWorldV2Painterly, evaluateClockWeights } from '../world_v2/palette.mjs?v=32';

export const RIVER_CFG = Object.freeze({
  x0: 25.5,
  x1: 31.7,
  width: 6.2,
  z0: -32,
  z1: 32,
  length: 64,
  waterY: -1.25,
  bankTopY: 0.12,
  riverbedY: -1.85,
  slopeRun: 0.6, // 天端から河床までの水平方向の張り出し
  fenceSetback: 0.45, // 護岸天端縁からのガード柵の後退距離
  fenceHeight: 0.85,
});

export const BRIDGE_CFG = Object.freeze({
  width: 3.5,
  z0: -7.5,
  z1: -4.0,
  centerZ: -5.75,
  halfWidth: 1.75,
  deckY: 0.31,
  deckX0: 25.5, // = RIVER_CFG.x0
  deckX1: 31.7, // = RIVER_CFG.x1
  approachLength: 3.0,
  approachWestX0: 22.5,
  approachEastX1: 34.7,
  bankTopY: 0.12,
  railingHeight: 0.78,
  railingInset: 0.09,
  deckThickness: 0.18,
  archSpringY: -0.55,
  archCrownY: 0.0,
  archSegments: 17,
});

/** 橋の占有範囲（床＋東西アプローチ）内かどうか。 */
function isInBridgeFootprint(x, z) {
  return (
    x >= BRIDGE_CFG.approachWestX0 &&
    x <= BRIDGE_CFG.approachEastX1 &&
    z >= BRIDGE_CFG.z0 &&
    z <= BRIDGE_CFG.z1
  );
}

/**
 * 橋上・アプローチスロープ上の歩行高さ（m）を返す純関数。
 * 橋床上は 0.31m、スロープ上は 0.12..0.31m を線形補間する。
 * 川の中（橋の領域外）および橋の範囲外では null（通行不可／呼び出し側で通常の地面へ委ねる）。
 */
export function sampleRiverBridgeHeight(x, z) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
  if (!isInBridgeFootprint(x, z)) return null;

  const { deckX0, deckX1, deckY, bankTopY, approachWestX0, approachEastX1 } = BRIDGE_CFG;
  if (x >= deckX0 && x <= deckX1) return deckY;
  if (x < deckX0) {
    const t = (x - approachWestX0) / (deckX0 - approachWestX0);
    return bankTopY + Math.max(0, Math.min(1, t)) * (deckY - bankTopY);
  }
  const t = (x - deckX1) / (approachEastX1 - deckX1);
  return deckY - Math.max(0, Math.min(1, t)) * (deckY - bankTopY);
}

/** 橋の領域外かつ川幅内（南北 z: -32..+32）なら水面として true を返す純関数。 */
export function isInRiverWater(x, z) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
  if (isInBridgeFootprint(x, z)) return false;
  return x >= RIVER_CFG.x0 && x <= RIVER_CFG.x1 && z >= RIVER_CFG.z0 && z <= RIVER_CFG.z1;
}

// ---------------------------------------------------------------------------
// 事前ベイク・テクスチャ（実行時シェーダー作業なし）
// ---------------------------------------------------------------------------

/** 石積み護岸テクスチャ（512×256）。決定的な疑似乱数で描くため再現性がある。 */
function createStoneTexture(T) {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#655d4f'; // 目地（モルタル）
  ctx.fillRect(0, 0, 512, 256);

  const grays = ['#9a937f', '#8b8474', '#a89f8b', '#7e7768', '#948c79', '#a29a86'];
  const rowH = 36;
  for (let row = 0; row * rowH < 256; row++) {
    let x = row % 2 === 0 ? -20 : -64;
    let col = row * 3;
    while (x < 512) {
      const w = 68 + ((col * 37) % 44);
      const c = grays[col % grays.length];
      ctx.fillStyle = c;
      if (typeof ctx.roundRect === 'function') {
        ctx.beginPath();
        ctx.roundRect(x + 3, row * rowH + 3, w - 6, rowH - 6, 7);
        ctx.fill();
      } else {
        ctx.fillRect(x + 3, row * rowH + 3, w - 6, rowH - 6);
      }
      ctx.fillStyle = 'rgba(255,250,235,0.16)';
      ctx.fillRect(x + 6, row * rowH + 5, w - 12, 3);
      ctx.fillStyle = 'rgba(20,24,32,0.14)';
      ctx.fillRect(x + 6, (row + 1) * rowH - 8, w - 12, 3);
      x += w;
      col++;
    }
  }

  const tex = new T.CanvasTexture(canvas);
  tex.wrapS = T.RepeatWrapping;
  tex.wrapT = T.RepeatWrapping;
  tex.repeat.set(2, 18);
  tex.colorSpace = T.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** 水面テクスチャ（256×256）。流れ方向（川の南北 = テクスチャ V 方向）に伸びる水彩の筋をベイクする。 */
function createWaterTexture(T) {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, 256, 0);
  grad.addColorStop(0, '#3d81a8');
  grad.addColorStop(0.5, '#63abc9');
  grad.addColorStop(1, '#3d81a8');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 170; i++) {
    const x = (i * 47 + 13) % 256;
    const y = (i * 91 + 7) % 256;
    const len = 20 + (i % 5) * 12;
    const wobble = ((i * 29) % 9) - 4;
    const light = i % 3 !== 2;
    ctx.strokeStyle = light
      ? `rgba(235,248,255,${0.05 + (i % 4) * 0.025})`
      : 'rgba(12,38,58,0.10)';
    ctx.lineWidth = 1.5 + (i % 3);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + wobble, y + len);
    ctx.stroke();
  }
  // 夕陽の反射を思わせる暖色のまばらなきらめき（ティント側でも暖色化する）
  ctx.strokeStyle = 'rgba(255,196,128,0.12)';
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 26; i++) {
    const x = (i * 61 + 31) % 256;
    const y = (i * 113 + 5) % 256;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 2, y + 12 + (i % 4) * 5);
    ctx.stroke();
  }

  const tex = new T.CanvasTexture(canvas);
  tex.wrapS = T.RepeatWrapping;
  tex.wrapT = T.RepeatWrapping;
  tex.repeat.set(1, 12);
  tex.colorSpace = T.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// ---------------------------------------------------------------------------
// 時間帯ティント（水面色のみ。構造物は world_v2 ユニフォーム側で連動する）
// ---------------------------------------------------------------------------

const WATER_TINTS = Object.freeze({
  morning: 0xcfe4ee,
  afternoon: 0xeaf6ff,
  evening: 0xf7d3ae,
  night: 0x5a6d8f,
});

function lerpHex(a, b, t) {
  const k = Math.max(0, Math.min(1, t));
  const ar = (a >> 16) & 255, ag = (a >> 8) & 255, ab = a & 255;
  const br = (b >> 16) & 255, bg = (b >> 8) & 255, bb = b & 255;
  const r = Math.round(ar + (br - ar) * k);
  const g = Math.round(ag + (bg - ag) * k);
  const bl = Math.round(ab + (bb - ab) * k);
  return (r << 16) | (g << 8) | bl;
}

/** clock（{hour, sunset, night} または hour 数値）から水面ティント色（hex）を求める純関数。 */
export function riverWaterTintHex(clock) {
  const obj = typeof clock === 'number' ? { hour: clock } : clock || {};
  const { night, afternoonW, eveningW } = evaluateClockWeights(obj);
  let hex = WATER_TINTS.morning;
  if (afternoonW > 0.001) hex = lerpHex(hex, WATER_TINTS.afternoon, afternoonW);
  if (eveningW > 0.001) hex = lerpHex(hex, WATER_TINTS.evening, eveningW);
  if (night > 0.001) hex = lerpHex(hex, WATER_TINTS.night, night);
  return hex;
}

// ---------------------------------------------------------------------------
// メッシュ生成
// ---------------------------------------------------------------------------

/**
 * 川・石積み護岸・人道橋の一式を生成して parent へ追加する。
 * 戻り値: { group, drawCallEstimate, update(dt, clock), dispose(), instanceCounts }
 */
export function createRiverAndBridge(T, parent, worldV2Uniforms, options = {}) {
  if (!T || !parent) return null;
  const group = new T.Group();
  group.name = 'RiverBridge';
  const disposables = [];

  const mkMat = (params, tag, painterlyOpts = {}) => {
    const mat = new T.MeshStandardMaterial(params);
    applyWorldV2Painterly(mat, worldV2Uniforms, { tag, ...painterlyOpts });
    disposables.push(mat);
    return mat;
  };

  // 単位Boxをインスタンス化する汎用ヘルパー（同じマテリアルの部品を1ドローコールにまとめる）
  const makeInstancedBoxes = (instances, mat, { castShadow = true, receiveShadow = true } = {}) => {
    const geo = new T.BoxGeometry(1, 1, 1);
    const mesh = new T.InstancedMesh(geo, mat, instances.length);
    instances.forEach((inst, i) => {
      const e = new T.Euler(inst.rx || 0, inst.ry || 0, inst.rz || 0);
      const q = new T.Quaternion().setFromEuler(e);
      const m = new T.Matrix4().compose(
        new T.Vector3(inst.p[0], inst.p[1], inst.p[2]),
        q,
        new T.Vector3(inst.s[0], inst.s[1], inst.s[2]),
      );
      mesh.setMatrixAt(i, m);
    });
    if (mesh.instanceMatrix) mesh.instanceMatrix.needsUpdate = true;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    group.add(mesh);
    disposables.push(geo, mesh);
    return mesh;
  };

  const addBox = (w, h, d, x, y, z, mat, rz = 0, castShadow = false) => {
    const geo = new T.BoxGeometry(w, h, d);
    const mesh = new T.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    if (rz) mesh.rotation.z = rz;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    group.add(mesh);
    disposables.push(geo);
    return mesh;
  };

  // --- 1. 水面（ベイク済み CanvasTexture の UV スクロールのみ） -------------
  const customWater = typeof options.makeWater === "function" ? options.makeWater(RIVER_CFG) : null;
  const waterTex = customWater ? null : createWaterTexture(T);
  if (waterTex) disposables.push(waterTex);
  const waterParams = { color: 0xeaf4ff, roughness: 0.32, metalness: 0.05 };
  if (waterTex) waterParams.map = waterTex;
  const waterMat = customWater?.material ??
    mkMat(waterParams, 'river-water', { rimScale: 0.35, shadowLift: 0.25, sunWarm: 0.3 });
  const water = customWater || new T.Mesh(new T.PlaneGeometry(7.6, RIVER_CFG.length), waterMat);
  if (!customWater) {
    water.rotation.x = -Math.PI / 2;
    water.position.set((RIVER_CFG.x0 + RIVER_CFG.x1) / 2, RIVER_CFG.waterY, 0);
  }
  water.castShadow = false;
  water.receiveShadow = !customWater;
  group.add(water);
  disposables.push(water.geometry);

  // --- 2. 石積み護岸（斜面）＋天端コーピング ------------------------------
  const stoneTex = createStoneTexture(T);
  if (stoneTex) disposables.push(stoneTex);
  const stoneParams = { color: stoneTex ? 0xffffff : 0x8f897c, roughness: 0.94, metalness: 0.0 };
  if (stoneTex) stoneParams.map = stoneTex;
  const stoneMat = mkMat(stoneParams, 'river-stone');
  const copingMat = mkMat({ color: 0x99917f, roughness: 0.92, metalness: 0.0 }, 'river-coping');

  const slopeRise = RIVER_CFG.bankTopY - RIVER_CFG.riverbedY; // 1.97
  const slopeLen = Math.hypot(RIVER_CFG.slopeRun, slopeRise) + 0.35;
  const slopeAng = Math.atan2(slopeRise, RIVER_CFG.slopeRun);
  const slopeMidY = (RIVER_CFG.bankTopY + RIVER_CFG.riverbedY) / 2;
  // 西岸: 斜面は東（川側）へ下る。東岸: 西（川側）へ下る。厚み分だけ法線裏へ中心をずらす。
  addBox(slopeLen, 0.3, RIVER_CFG.length,
    RIVER_CFG.x0 + RIVER_CFG.slopeRun / 2 + Math.sin(slopeAng) * 0.15,
    slopeMidY - Math.cos(slopeAng) * 0.15, 0, stoneMat, -slopeAng);
  addBox(slopeLen, 0.3, RIVER_CFG.length,
    RIVER_CFG.x1 - RIVER_CFG.slopeRun / 2 - Math.sin(slopeAng) * 0.15,
    slopeMidY - Math.cos(slopeAng) * 0.15, 0, stoneMat, slopeAng);
  // 天端コーピング（縁石状の仕上げ、天端 y = 0.12 に揃える）
  addBox(0.72, 0.14, RIVER_CFG.length, RIVER_CFG.x0 - 0.14, RIVER_CFG.bankTopY - 0.07, 0, copingMat);
  addBox(0.72, 0.14, RIVER_CFG.length, RIVER_CFG.x1 + 0.14, RIVER_CFG.bankTopY - 0.07, 0, copingMat);

  // --- 3. コンクリート部品（橋床・アプローチ・橋台・川沿い遊歩道） ---------
  const body = [];
  const cz = BRIDGE_CFG.centerZ;
  const halfThick = BRIDGE_CFG.deckThickness / 2;
  const slopeAngBridge = Math.atan2(BRIDGE_CFG.deckY - BRIDGE_CFG.bankTopY, BRIDGE_CFG.approachLength);
  const approachLen = Math.hypot(BRIDGE_CFG.approachLength, BRIDGE_CFG.deckY - BRIDGE_CFG.bankTopY) + 0.04;
  body.push({ // 橋床（水面上で平坦、上面 y = 0.31）
    p: [(BRIDGE_CFG.deckX0 + BRIDGE_CFG.deckX1) / 2, BRIDGE_CFG.deckY - halfThick, cz],
    s: [BRIDGE_CFG.deckX1 - BRIDGE_CFG.deckX0, BRIDGE_CFG.deckThickness, BRIDGE_CFG.width],
  });
  for (const side of [-1, 1]) { // 西アプローチ（-1）／東アプローチ（+1）
    const xMid = side < 0
      ? (BRIDGE_CFG.approachWestX0 + BRIDGE_CFG.deckX0) / 2
      : (BRIDGE_CFG.deckX1 + BRIDGE_CFG.approachEastX1) / 2;
    const yMid = (BRIDGE_CFG.bankTopY + BRIDGE_CFG.deckY) / 2 - halfThick * Math.cos(slopeAngBridge);
    body.push({
      p: [xMid, yMid, cz],
      s: [approachLen, BRIDGE_CFG.deckThickness, BRIDGE_CFG.width],
      rz: side < 0 ? slopeAngBridge : -slopeAngBridge,
    });
    // 橋台（床直下、両岸寄り）
    const xAbut = side < 0 ? BRIDGE_CFG.deckX0 + 0.35 : BRIDGE_CFG.deckX1 - 0.35;
    body.push({
      p: [xAbut, (BRIDGE_CFG.deckY - BRIDGE_CFG.deckThickness) - 0.48, cz],
      s: [0.9, 0.96, BRIDGE_CFG.width],
    });
  }
  // 川沿い遊歩道（天端仕上げ、橋アプローチと接続する帯）
  body.push(
    { p: [RIVER_CFG.x0 - 0.6, RIVER_CFG.bankTopY - 0.045, 0], s: [1.2, 0.09, RIVER_CFG.length] },
    { p: [RIVER_CFG.x1 + 0.6, RIVER_CFG.bankTopY - 0.045, 0], s: [1.2, 0.09, RIVER_CFG.length] },
  );
  const bodyMat = mkMat({ color: 0xc9c2b2, roughness: 0.9, metalness: 0.02 }, 'bridge-concrete');
  makeInstancedBoxes(body, bodyMat);

  // --- 4. 金属部品（ガード柵・橋欄干・アーチ桁・ハンガー）を1回で描く -----
  const metal = [];
  // 岸辺ガード柵: 橋のアプローチ位置（z: -7.5..-4.0）に切れ目を空ける
  for (const fx of [RIVER_CFG.x0 - RIVER_CFG.fenceSetback, RIVER_CFG.x1 + RIVER_CFG.fenceSetback]) {
    const keptPosts = [];
    for (let z = RIVER_CFG.z0; z <= RIVER_CFG.z1 + 1e-6; z += 2.0) {
      if (z >= BRIDGE_CFG.z0 && z <= BRIDGE_CFG.z1) continue; // 切れ目
      keptPosts.push(z);
      metal.push({ p: [fx, RIVER_CFG.bankTopY + RIVER_CFG.fenceHeight / 2, z], s: [0.07, RIVER_CFG.fenceHeight, 0.07] });
    }
    for (let i = 0; i + 1 < keptPosts.length; i++) {
      const zA = keptPosts[i], zB = keptPosts[i + 1];
      if (zB - zA > 2.01) continue; // 切れ目を跨ぐスパンには柵を掛けない
      const zMid = (zA + zB) / 2;
      metal.push({ p: [fx, RIVER_CFG.bankTopY + 0.78, zMid], s: [0.05, 0.06, zB - zA + 0.07] });
      metal.push({ p: [fx, RIVER_CFG.bankTopY + 0.45, zMid], s: [0.04, 0.05, zB - zA + 0.07] });
    }
  }

  // アーチ桁（両側面）＋ハンガー
  const ribZInset = BRIDGE_CFG.halfWidth - 0.18;
  for (const sign of [-1, 1]) {
    const zRib = cz + sign * ribZInset;
    const pts = [];
    for (let i = 0; i <= BRIDGE_CFG.archSegments; i++) {
      const t = i / BRIDGE_CFG.archSegments;
      const x = BRIDGE_CFG.deckX0 + (BRIDGE_CFG.deckX1 - BRIDGE_CFG.deckX0) * t;
      const archY = BRIDGE_CFG.archSpringY
        + (BRIDGE_CFG.archCrownY - BRIDGE_CFG.archSpringY) * (1 - Math.pow(2 * t - 1, 2));
      pts.push([x, archY]);
    }
    for (let i = 0; i + 1 < pts.length; i++) {
      const [xA, yA] = pts[i], [xB, yB] = pts[i + 1];
      const len = Math.hypot(xB - xA, yB - yA) * 1.05;
      metal.push({
        p: [(xA + xB) / 2, (yA + yB) / 2, zRib],
        s: [len, 0.22, 0.18],
        rz: Math.atan2(yB - yA, xB - xA),
      });
      if (i % 2 === 0 && i > 0 && i < pts.length - 2) {
        const topY = BRIDGE_CFG.deckY - BRIDGE_CFG.deckThickness;
        const botY = yA + 0.11;
        const h = topY - botY;
        if (h > 0.06) metal.push({ p: [xA, botY + h / 2, zRib], s: [0.07, h, 0.07] });
      }
    }
  }

  // 橋欄干（高さ 0.78m）: アプローチから対岸スロープまで歩行高さに追従
  const railZ = BRIDGE_CFG.halfWidth - BRIDGE_CFG.railingInset;
  const railXs = [];
  const railSteps = 12;
  for (let i = 0; i <= railSteps; i++) {
    railXs.push(BRIDGE_CFG.approachWestX0
      + ((BRIDGE_CFG.approachEastX1 - BRIDGE_CFG.approachWestX0) * i) / railSteps);
  }
  for (const sign of [-1, 1]) {
    const zRail = cz + sign * railZ;
    for (const x of railXs) {
      const yBase = sampleRiverBridgeHeight(x, zRail);
      metal.push({
        p: [x, yBase + BRIDGE_CFG.railingHeight / 2, zRail],
        s: [0.07, BRIDGE_CFG.railingHeight, 0.07],
      });
    }
    for (const railH of [BRIDGE_CFG.railingHeight, 0.42]) {
      for (let i = 0; i + 1 < railXs.length; i++) {
        const xA = railXs[i], xB = railXs[i + 1];
        const yA = sampleRiverBridgeHeight(xA, zRail) + railH;
        const yB = sampleRiverBridgeHeight(xB, zRail) + railH;
        const len = Math.hypot(xB - xA, yB - yA) * 1.02;
        metal.push({
          p: [(xA + xB) / 2, (yA + yB) / 2, zRail],
          s: [len, 0.06, 0.05],
          rz: Math.atan2(yB - yA, xB - xA),
        });
      }
    }
  }
  const metalMat = mkMat({ color: 0x3a4354, roughness: 0.5, metalness: 0.6 }, 'river-metal');
  makeInstancedBoxes(metal, metalMat);

  // --- 5. 親柱（4隅）＋橋上ランタン -----------------------------------------
  const parentPosts = [];
  const lanternGlass = [];
  for (const px of [BRIDGE_CFG.deckX0, BRIDGE_CFG.deckX1]) {
    for (const sign of [-1, 1]) {
      const pz = cz + sign * railZ;
      const baseY = BRIDGE_CFG.deckY;
      parentPosts.push({ p: [px, baseY + 0.09, pz], s: [0.34, 0.18, 0.34] }); // 台座
      parentPosts.push({ p: [px, baseY + 0.64, pz], s: [0.24, 0.92, 0.24] }); // 柱身
      parentPosts.push({ p: [px, baseY + 1.42, pz], s: [0.44, 0.07, 0.44] }); // 笠
      lanternGlass.push({ p: [px, baseY + 1.24, pz], s: [0.27, 0.27, 0.27] }); // 灯火ガラス
    }
  }
  const parentMat = mkMat({ color: 0x746e60, roughness: 0.9, metalness: 0.02 }, 'bridge-parent-post');
  makeInstancedBoxes(parentPosts, parentMat);
  const lanternMat = mkMat(
    { color: 0xffd9a0, emissive: 0xffb45e, emissiveIntensity: 1.6, roughness: 0.4, metalness: 0.0 },
    'bridge-lantern',
  );
  makeInstancedBoxes(lanternGlass, lanternMat, { castShadow: false, receiveShadow: false });

  parent.add(group);

  // 水面1＋護岸斜面2＋コーピング2＋金属1＋コンクリート1＋親柱1＋ランタン1
  const drawCallEstimate = 9;
  let disposed = false;
  let elapsed = 0;

  return {
    group,
    drawCallEstimate,
    riverCfg: RIVER_CFG,
    bridgeCfg: BRIDGE_CFG,
    instanceCounts: {
      concreteBody: body.length,
      metalwork: metal.length,
      parentPosts: parentPosts.length,
      lanternGlass: lanternGlass.length,
    },
    update(dt, clock) {
      const step = Number.isFinite(dt) && dt > 0 ? Math.min(0.1, dt) : 0;
      elapsed += step;
      if (waterTex) {
        waterTex.offset.y = (((waterTex.offset.y - step * 0.05) % 1) + 1) % 1;
      }
      if (clock !== undefined && waterMat.color && typeof waterMat.color.setHex === 'function') {
        waterMat.color.setHex(riverWaterTintHex(clock));
      }
      if (lanternMat && typeof lanternMat.emissiveIntensity === 'number') {
        const obj = typeof clock === 'number' ? { hour: clock } : clock || {};
        const { night } = evaluateClockWeights(obj);
        lanternMat.emissiveIntensity = 1.6 + night * 1.8;
      }
      return { time: elapsed };
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      group.removeFromParent();
      for (const d of disposables) d?.dispose?.();
    },
  };
}
