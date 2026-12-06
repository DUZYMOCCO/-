import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  buildVisionConeTopology, updateVisionConePositions,
  VISION_RINGS, VISION_SEGS, VISION_HALF_ANGLE, VISION_LIFT,
  EYE_HEIGHT, VISION_UP_ANGLE, VISION_DOWN_ANGLE,
} from '../js/props3d.mjs';
import { STEALTH_CFG, canSeePlayer, effectiveVisionLength } from '../js/stealth.mjs';
import { computeStealthLightRig } from '../js/render_profile.mjs';

// 起伏のある合成地形（傾斜＋丘＋谷）。位相をずらして平面の偶然一致も避ける。
const terrain = (x, z) =>
  0.55 * x + 0.35 * z
  + 3.1 * Math.sin(x * 0.31 + 0.7) * Math.cos(z * 0.27 - 1.1)
  + 1.4 * Math.sin(x * 0.83 - z * 0.61)
  - 2.2 * Math.exp(-((x - 3) ** 2 + (z + 2) ** 2) * 0.2);

const flat = () => 0;

test('buildVisionConeTopology は目を頂点とする放射コーンを事前確保する（GCゼロ更新用）', () => {
  const topo = buildVisionConeTopology(VISION_RINGS, VISION_SEGS);
  assert.equal(topo.rings, VISION_RINGS);
  assert.equal(topo.segs, VISION_SEGS);
  assert.equal(topo.vertexCount, 1 + VISION_RINGS * (VISION_SEGS + 1));
  assert.ok(topo.positions instanceof Float32Array);
  assert.equal(topo.positions.length, topo.vertexCount * 3);
  assert.ok(topo.colors instanceof Float32Array);
  assert.equal(topo.colors.length, topo.vertexCount * 3);
  assert.equal(topo.indices.length % 3, 0);
  // 全インデックスが頂点範囲内（範囲外参照でワイヤーフレームが飛ばない）
  for (const idx of topo.indices) assert.ok(idx >= 0 && idx < topo.vertexCount);
  // 頂点カラーは目元（頂点0）から先端へフェードアウトする
  assert.equal(topo.colors[0], 1);
  const farShade = topo.colors[(topo.vertexCount - 1) * 3];
  assert.ok(farShade > 0 && farShade < topo.colors[0], `far shade ${farShade}`);
  const midShade = topo.colors[1 * 3];
  assert.ok(midShade < 1 && midShade > farShade, 'リングが進むほど暗くなる');
  // 2×2 の最小構成でも壊れない
  const tiny = buildVisionConeTopology(2, 2);
  assert.equal(tiny.vertexCount, 1 + 2 * 3);
});

test('updateVisionConePositions は傾斜・丘・谷でも地形より必ず上に乗り NaN を出さない', () => {
  const topo = buildVisionConeTopology(VISION_RINGS, VISION_SEGS);
  const cases = [
    { x: 0, y: terrain(0, 0), z: 0, yaw: 0, len: 7 },
    { x: -12.5, y: terrain(-12.5, 8.25), z: 8.25, yaw: Math.PI * 0.5, len: 12 },
    { x: 6.2, y: terrain(6.2, -4.4), z: -4.4, yaw: -2.3, len: 2.6 },
    { x: 30, y: terrain(30, 30) + 1.6, z: 30, yaw: 1.1, len: 9 }, // 建物の床の上
  ];
  for (const c of cases) {
    const out = updateVisionConePositions(topo.positions, c, c.len, terrain, VISION_RINGS, VISION_SEGS);
    assert.equal(out, topo.positions, '事前確保した配列をそのまま使い回す');
    const floor = (x, z) => terrain(x, z) + 0.04;
    // 頂点（apex）は敵の目 origin.y + EYE_HEIGHT
    assert.ok(Math.abs(topo.positions[0] - c.x) < 1e-4);
    assert.ok(Math.abs(topo.positions[2] - c.z) < 1e-4);
    assert.ok(Math.abs(topo.positions[1] - (c.y + EYE_HEIGHT)) < 1e-4, `apex y=${topo.positions[1]} eye=${c.y + EYE_HEIGHT}`);
    for (let v = 0; v < topo.vertexCount; v++) {
      const x = topo.positions[v * 3], y = topo.positions[v * 3 + 1], z = topo.positions[v * 3 + 2];
      for (const n of [x, y, z]) assert.ok(Number.isFinite(n), `NaN vertex ${v}`);
      assert.ok(y >= floor(x, z) - 1e-4, `vertex ${v} が地形に埋まる: y=${y} floor=${floor(x, z)}`);
    }
  }
});

test('updateVisionConePositions は目から前方 (-sin,-cos) へ放射状に広がり水平±55°・垂直+14°/-22°', () => {
  const topo = buildVisionConeTopology(VISION_RINGS, VISION_SEGS);
  for (const yaw of [0, 0.7, Math.PI / 2, -2.1, Math.PI]) {
    const origin = { x: 4, y: 0, z: -3, yaw };
    const len = 8;
    updateVisionConePositions(topo.positions, origin, len, flat, VISION_RINGS, VISION_SEGS);
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    const eyeY = origin.y + EYE_HEIGHT;
    assert.ok(Math.abs(topo.positions[1] - eyeY) < 1e-4, 'apex は目の高さ');
    let maxDist3D = 0;
    for (let v = 1; v < topo.vertexCount; v++) {
      const dx = topo.positions[v * 3] - origin.x;
      const dy = topo.positions[v * 3 + 1] - eyeY;
      const dz = topo.positions[v * 3 + 2] - origin.z;
      const rH = Math.hypot(dx, dz);
      if (rH < 1e-6) continue;
      // 全頂点が前方から 55° 以内（水平成分）
      const dot = (dx * fx + dz * fz) / rH;
      assert.ok(dot >= Math.cos(VISION_HALF_ANGLE) - 1e-6, `yaw=${yaw} dot=${dot}`);
      assert.ok(dot > 0, '全頂点が前方半空間にある');
      // 水平半径は len を超えない
      assert.ok(rH <= len + 1e-4);
      maxDist3D = Math.max(maxDist3D, Math.hypot(dx, dy, dz));
    }
    // 放射コーンの外周（最外リング）は目から len まで届く
    assert.ok(Math.abs(maxDist3D - len) < 1e-3, `最大放射距離 ${maxDist3D} != ${len}`);
    // 左右端（最外リングの seg = SEGS/4, 3SEGS/4）は水平±55°ちょうど
    const ringStartLast = 1 + (VISION_RINGS - 1) * (VISION_SEGS + 1);
    const azim = (v) => {
      const dx = topo.positions[v * 3] - origin.x;
      const dz = topo.positions[v * 3 + 2] - origin.z;
      return Math.atan2(dx * -fz + dz * fx, dx * fx + dz * fz);
    };
    for (const seg of [VISION_SEGS / 4, (3 * VISION_SEGS) / 4]) {
      assert.ok(Math.abs(Math.abs(azim(ringStartLast + seg)) - VISION_HALF_ANGLE) < 1e-5, `edge seg ${seg}`);
    }
  }
  // 垂直広がり：短いコーン（地面クランプなし）で上端 +14°・下端 -22°、暗闇では下端が絞られる
  const origin = { x: 0, y: 0, z: 0, yaw: 0 };
  const elevations = (dark) => {
    updateVisionConePositions(topo.positions, origin, 2, flat, VISION_RINGS, VISION_SEGS, dark);
    let lo = Infinity, hi = -Infinity;
    for (let v = 1; v < topo.vertexCount; v++) {
      const dx = topo.positions[v * 3] - origin.x;
      const dy = topo.positions[v * 3 + 1] - EYE_HEIGHT;
      const dz = topo.positions[v * 3 + 2] - origin.z;
      const e = Math.atan2(dy, Math.hypot(dx, dz));
      lo = Math.min(lo, e); hi = Math.max(hi, e);
    }
    return [lo, hi];
  };
  const [dayLo, dayHi] = elevations(0);
  assert.ok(Math.abs(dayHi - VISION_UP_ANGLE) < 1e-4, `up ${dayHi}`);
  assert.ok(Math.abs(dayLo + VISION_DOWN_ANGLE) < 1e-4, `down ${dayLo}`);
  const [darkLo] = elevations(1);
  const darkDown = VISION_DOWN_ANGLE * (1 - 0.22);
  assert.ok(Math.abs(darkLo + darkDown) < 1e-4, `dark down ${darkLo} vs ${darkDown}`);
  assert.ok(darkLo > dayLo, '暗闇ではコーン下端が目線寄り（死角が広がる）');
});

test('updateVisionConePositions は建物上の目線高さを維持し、地中apexは地面直上へクランプする', () => {
  const topo = buildVisionConeTopology(VISION_RINGS, VISION_SEGS);
  // 平らな地面に立つ足元1.6m（建物床）の敵：apex は床 + 目線高さ
  updateVisionConePositions(topo.positions, { x: 0, y: 1.6, z: 0, yaw: 0 }, 2, flat, VISION_RINGS, VISION_SEGS);
  assert.ok(Math.abs(topo.positions[1] - (1.6 + EYE_HEIGHT)) < 1e-4, `apex ${topo.positions[1]}`);
  for (let v = 0; v < topo.vertexCount; v++) {
    const x = topo.positions[v * 3], y = topo.positions[v * 3 + 1], z = topo.positions[v * 3 + 2];
    assert.ok(Number.isFinite(y) && y >= 0.04, `v${v} y=${y} が地面に埋まる`);
    assert.ok(Number.isFinite(x) && Number.isFinite(z), `v${v} NaN`);
  }
  // 地形より下の y は apex も含め地面直上（VISION_LIFT）へクランプされ、コーンが地中へ潜らない
  updateVisionConePositions(topo.positions, { x: 0, y: -5, z: 0, yaw: 0 }, 5, flat, VISION_RINGS, VISION_SEGS);
  for (let v = 0; v < topo.vertexCount; v++) {
    const y = topo.positions[v * 3 + 1];
    assert.ok(Math.abs(y - VISION_LIFT) < 1e-4 || y > VISION_LIFT, `負の段差 v${v} y=${y}`);
    assert.ok(y >= VISION_LIFT - 1e-4, `v${v} が地面に潜る`);
  }
  // 十分な大きさの配列でない場合は何も書かずに返す
  const small = new Float32Array(6);
  assert.equal(updateVisionConePositions(small, { x: 1, y: 0, z: 1, yaw: 0 }, 5, flat, VISION_RINGS, VISION_SEGS), small);
  assert.deepEqual([...small], [0, 0, 0, 0, 0, 0]);
});

test('3D目線コーン: apexは敵の目にあり、全頂点が地面+0.04以上・NaNゼロ', () => {
  const topo = buildVisionConeTopology(VISION_RINGS, VISION_SEGS);
  const origin = { x: 2, y: 0, z: 3, yaw: 0.6 };
  updateVisionConePositions(topo.positions, origin, 6, flat, VISION_RINGS, VISION_SEGS, 1);
  assert.ok(Math.abs(topo.positions[0] - origin.x) < 1e-4);
  assert.ok(Math.abs(topo.positions[1] - (origin.y + EYE_HEIGHT)) < 1e-4);
  assert.ok(Math.abs(topo.positions[2] - origin.z) < 1e-4);
  for (let v = 0; v < topo.vertexCount; v++) {
    const x = topo.positions[v * 3], y = topo.positions[v * 3 + 1], z = topo.positions[v * 3 + 2];
    assert.ok(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z), `NaN vertex ${v}`);
    assert.ok(y >= flat(x, z) + 0.04 - 1e-4, `vertex ${v} y=${y}`);
  }
  assert.equal(EYE_HEIGHT, STEALTH_CFG.eyeHeight);
  assert.equal(EYE_HEIGHT, 1.52);
});

test('canSeePlayer: 昼間は正面5mしゃがみが見え、1.4mしゃがみは目線コーン下の死角で見えない', () => {
  const z = { x: 0, z: 0, yaw: 0, alive: true }; // yaw=0 は -z 方向を向く
  const at = (d, o = {}) => ({ x: 0, z: -d, ...o });
  assert.equal(canSeePlayer(z, at(5, { sneaking: true })), true);
  // 昼の極近接察知 1.25m の外側だが、目(1.52m)−しゃがみ頭頂(0.85m)=0.67m の高低差で
  // 仰角 atan2(-0.67, 1.4) ≈ -25.6° が下向き視野 -22° より下 → 死角
  assert.equal(canSeePlayer(z, at(1.4, { sneaking: true })), false);
  // 同じ1.4mでも立ち上がれば頭頂1.45mでコーン内に入り見える
  assert.equal(canSeePlayer(z, at(1.4, { sneaking: false })), true);
  assert.equal(STEALTH_CFG.playerHeightSneak, 0.85);
  assert.equal(STEALTH_CFG.playerHeightNormal, 1.45);
});

test('canSeePlayer: 暗闇しゃがみは直近でも気づかれず、立ち上がるかライトONで発見される', () => {
  const z = { x: 0, z: 0, yaw: 0, alive: true };
  const at = (d, o = {}) => ({ x: 0, z: -d, ...o });
  // ゲーム内では stealthMul に nightStealthMul（暗闇ライトOFF=0.65）が掛かる前提
  const darkSneak = { sneaking: true, night: 1, lightOn: false, stealthMul: 0.65 };
  for (const d of [0.6, 1.2, 1.8, 2.5]) {
    assert.equal(canSeePlayer(z, at(d, darkSneak)), false, `暗闇しゃがみ ${d}m は気づかれない`);
  }
  // stealthMul なし（1.0）でも死角内（〜2.0m）は見えない
  for (const d of [0.6, 1.2, 1.8]) {
    assert.equal(canSeePlayer(z, at(d, { sneaking: true, night: 1, lightOn: false })), false, `暗闇しゃがみ(mul1) ${d}m`);
  }
  // 立ち上がれば暗闇でも即座に視界に入る
  assert.equal(canSeePlayer(z, at(1.2, { sneaking: false, night: 1, lightOn: false, stealthMul: 0.65 })), true, '暗闇で立ち上がれば発見');
  // ライトON（dark=0、ゲーム内の nightStealthMul=1.38 相当）でも発見される
  assert.equal(canSeePlayer(z, at(2.0, { sneaking: true, night: 1, lightOn: true, stealthMul: 1.38 })), true, 'ライトONで発見');
  // 接触距離なら暗闇しゃがみでも察知される（senseDistDarkSneak=0.35m）
  assert.equal(canSeePlayer(z, at(0.25, darkSneak)), true, '0.25m接触は察知');
  assert.equal(STEALTH_CFG.senseDistDarkSneak, 0.35);
  assert.equal(STEALTH_CFG.senseDistDarkProne, 0.25);
});

test('effectiveVisionLength はゲーム判定の視認距離と一致し暗闇しゃがみで縮む', () => {
  const z = { visionMul: 1 };
  assert.equal(effectiveVisionLength(z, { sneaking: true }), STEALTH_CFG.visionDistSneak);
  assert.ok(Math.abs(effectiveVisionLength(z, { sneaking: true, night: 1, lightOn: false, stealthMul: 0.65 }) - 7 * 0.65 * 0.45) < 1e-9);
  assert.equal(effectiveVisionLength(z, { sneaking: false, night: 1, lightOn: false, stealthMul: 0.65 }), 15 * 0.65);
  assert.ok(Math.abs(effectiveVisionLength(z, { sneaking: true, night: 1, lightOn: true, stealthMul: 1.38 }) - 7 * 1.38) < 1e-9);
  assert.equal(effectiveVisionLength({ visionMul: 2 }, { sneaking: false }), 30);
  assert.ok(Math.abs(effectiveVisionLength(null, { sneaking: true, night: 1, lightOn: false }) - 7 * 0.45) < 1e-9);
});

test('computeStealthLightRig: ライトOFF・シネマ無しなら照明 0', () => {
  const rig = computeStealthLightRig({ lightOn: false, night: 1 });
  assert.equal(rig.active, false);
  assert.equal(rig.blend, 0);
  assert.equal(rig.torchLightIntensity, 0);
  assert.equal(rig.torchFillIntensity, 0);
  assert.equal(rig.torchLightPos, null);
  assert.equal(rig.torchTarget, null);
  assert.equal(rig.torchFillPos, null);
});

test('computeStealthLightRig: 夜間にシネマ中なら既存ライトを十分点灯し、被写体を照らす', () => {
  const target = { x: 2, y: 1.1, z: -3 };
  const pos = { x: 0, y: 1.4, z: 0 };
  const rig = computeStealthLightRig({ lightOn: false, night: 1, stealthLight: { blend: 1, pos, target } });
  assert.equal(rig.active, true);
  assert.equal(rig.blend, 1);
  // lightOn=false でもシネマ中は点灯する
  assert.ok(rig.torchLightIntensity >= 100, `spot ${rig.torchLightIntensity}`);
  assert.ok(rig.torchFillIntensity >= 15, `fill ${rig.torchFillIntensity}`);
  // 照射位置はシネマカメラの少し上、ターゲットは注視点
  assert.deepEqual(rig.torchTarget, target);
  assert.ok(Math.abs(rig.torchLightPos.y - (pos.y + 0.35)) < 1e-9);
  assert.ok(Math.abs(rig.torchLightPos.x - pos.x) < 1e-9);
  // フィルは注視点の少し上から当てる
  assert.ok(Math.abs(rig.torchFillPos.y - (target.y + 0.95)) < 1e-9);
  // 夜霧もライトON相当まで寄る（暗殺が霧で潰れない）
  assert.ok(rig.fog.far >= 54, `fog.far ${rig.fog.far}`);
  assert.ok(rig.fog.near >= 12, `fog.near ${rig.fog.near}`);
});

test('computeStealthLightRig: blend 0.5 は滑らかに中間強度、lightOn=true は自然に維持', () => {
  const stealthLight = { blend: 0.5, pos: { x: 1, y: 1, z: 1 }, target: { x: 0, y: 1, z: 0 } };
  const mid = computeStealthLightRig({ lightOn: false, night: 1, stealthLight });
  const full = computeStealthLightRig({ lightOn: false, night: 1, stealthLight: { ...stealthLight, blend: 1 } });
  const off = computeStealthLightRig({ lightOn: false, night: 1 });
  assert.ok(mid.torchLightIntensity > off.torchLightIntensity);
  assert.ok(mid.torchLightIntensity < full.torchLightIntensity);
  assert.ok(Math.abs(mid.torchLightIntensity - full.torchLightIntensity * 0.5) < 1e-9);
  assert.ok(Math.abs(mid.torchFillIntensity - full.torchFillIntensity * 0.5) < 1e-9);
  // 霧も中間
  const litFog = computeStealthLightRig({ lightOn: true, night: 1 }).fog;
  assert.ok(mid.fog.far > off.fog.far && mid.fog.far < litFog.far);

  // プレイヤーのライトON時はプレイヤー値と演出値の大きい方をとる（落ちない）
  const on = computeStealthLightRig({ lightOn: true, night: 1, stealthLight });
  const onNoCinema = computeStealthLightRig({ lightOn: true, night: 1 });
  assert.ok(on.torchLightIntensity >= onNoCinema.torchLightIntensity);
  assert.ok(on.torchFillIntensity >= onNoCinema.torchFillIntensity);
  assert.equal(onNoCinema.torchLightIntensity, 108);
  assert.equal(onNoCinema.torchFillIntensity, 9);

  // 昼（night=0）でもシネマ中は最低限の光量が出る
  const day = computeStealthLightRig({ lightOn: false, night: 0, stealthLight: { ...stealthLight, blend: 1 } });
  assert.ok(day.torchLightIntensity >= 18);
  assert.ok(day.torchFillIntensity >= 3);
});

test('index.js: this.lightOn はステルス暗殺処理で書き換えられず、stealthLight が renderProfile へ渡る', () => {
  const src = readFileSync(new URL('../js/index.js', import.meta.url), 'utf8');
  // トグル箇所（this.lightOn=!this.lightOn）以外に lightOn への代入が無い
  const assigns = [...src.matchAll(/this\.lightOn\s*=(?!=)([^;]{0,40})/g)].map((m) => m[1].trim());
  assert.ok(assigns.includes('!this.lightOn'), 'トグル代入が見つからない');
  for (const a of assigns) {
    assert.ok(a === '!this.lightOn' || a === 'false', `想定外の lightOn 代入: ${a}`);
  }
  // ステルス暗殺（doStealthKill）周辺でも lightOn を true にしていない
  const kill = src.slice(Math.max(0, src.indexOf('doStealthKill(')), src.indexOf('doStealthKill(') + 2200);
  assert.ok(!/this\.lightOn\s*=\s*true/.test(kill), '暗殺処理で lightOn を true にしている');
  assert.ok(!/this\.lightOn\s*=\s*!/.test(kill), '暗殺処理で lightOn をトグルしている');

  // ステルス演出ライトが renderProfile.update に渡されている
  assert.match(src, /renderProfile\.update\(\{[^}]*stealthLight[^}]*\}\)/s);
  assert.match(src, /stealthLight=\{active:true,blend:/);
  assert.match(src, /lightOn:this\.lightOn/);
  // 評価順：stepStealthCamera が renderProfile.update より前
  const stepIdx = src.indexOf('stepStealthCamera(');
  const updIdx = src.indexOf('renderProfile.update({clock:dn');
  assert.ok(stepIdx > 0 && updIdx > stepIdx, 'stepStealthCamera が renderProfile.update より後ろ');
});
