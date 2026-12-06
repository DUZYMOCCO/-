import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  buildVisionConeTopology, updateVisionConePositions,
  VISION_RINGS, VISION_SEGS, VISION_HALF_ANGLE, VISION_LIFT,
} from '../js/props3d.mjs';
import { computeStealthLightRig } from '../js/render_profile.mjs';

// 起伏のある合成地形（傾斜＋丘＋谷）。位相をずらして平面の偶然一致も避ける。
const terrain = (x, z) =>
  0.55 * x + 0.35 * z
  + 3.1 * Math.sin(x * 0.31 + 0.7) * Math.cos(z * 0.27 - 1.1)
  + 1.4 * Math.sin(x * 0.83 - z * 0.61)
  - 2.2 * Math.exp(-((x - 3) ** 2 + (z + 2) ** 2) * 0.2);

const flat = () => 0;

test('buildVisionConeTopology はリング×分割の扇形を事前確保する（GCゼロ更新用）', () => {
  const topo = buildVisionConeTopology(VISION_RINGS, VISION_SEGS);
  assert.equal(topo.rings, VISION_RINGS);
  assert.equal(topo.segs, VISION_SEGS);
  assert.equal(topo.vertexCount, 1 + VISION_RINGS * (VISION_SEGS + 1));
  assert.ok(topo.positions instanceof Float32Array);
  assert.equal(topo.positions.length, topo.vertexCount * 3);
  assert.equal(topo.indices.length % 3, 0);
  // 全インデックスが頂点範囲内（範囲外参照でワイヤーフレームが飛ばない）
  for (const idx of topo.indices) assert.ok(idx >= 0 && idx < topo.vertexCount);
  // 2×2 の最小構成でも壊れない
  const tiny = buildVisionConeTopology(2, 2);
  assert.equal(tiny.vertexCount, 1 + 2 * 3);
});

test('updateVisionConePositions は傾斜・丘・谷でも地形より必ず上に乗り NaN を出さない', () => {
  const topo = buildVisionConeTopology(VISION_RINGS, VISION_SEGS);
  const cases = [
    { x: 0, y: 0, z: 0, yaw: 0, len: 7 },
    { x: -12.5, y: 0, z: 8.25, yaw: Math.PI * 0.5, len: 12 },
    { x: 6.2, y: 0, z: -4.4, yaw: -2.3, len: 2.6 },
    { x: 30, y: terrain(30, 30) + 1.6, z: 30, yaw: 1.1, len: 9 }, // 建物の床の上
  ];
  for (const c of cases) {
    const out = updateVisionConePositions(topo.positions, c, c.len, terrain, VISION_RINGS, VISION_SEGS);
    assert.equal(out, topo.positions, '事前確保した配列をそのまま使い回す');
    const floor = (x, z) => terrain(x, z) + 0.05;
    // 中心
    assert.ok(Math.abs(topo.positions[0] - c.x) < 1e-4);
    assert.ok(Math.abs(topo.positions[2] - c.z) < 1e-4);
    assert.ok(topo.positions[1] >= floor(topo.positions[0], topo.positions[2]) - 1e-4);
    for (let v = 1; v < topo.vertexCount; v++) {
      const x = topo.positions[v * 3], y = topo.positions[v * 3 + 1], z = topo.positions[v * 3 + 2];
      for (const n of [x, y, z]) assert.ok(Number.isFinite(n), `NaN vertex ${v}`);
      assert.ok(y >= floor(x, z) - 1e-4, `vertex ${v} が地形に埋まる: y=${y} floor=${floor(x, z)}`);
    }
  }
});

test('updateVisionConePositions の向きは yaw 前方 (-sin,-cos) 中心・全角110°', () => {
  const topo = buildVisionConeTopology(VISION_RINGS, VISION_SEGS);
  for (const yaw of [0, 0.7, Math.PI / 2, -2.1, Math.PI]) {
    const origin = { x: 4, y: 0, z: -3, yaw };
    const len = 8;
    updateVisionConePositions(topo.positions, origin, len, flat, VISION_RINGS, VISION_SEGS);
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    let minDot = Infinity, maxDot = -Infinity;
    for (let v = 1; v < topo.vertexCount; v++) {
      const dx = topo.positions[v * 3] - origin.x;
      const dz = topo.positions[v * 3 + 2] - origin.z;
      const r = Math.hypot(dx, dz);
      if (r < 1e-6) continue;
      // 全頂点が前方から 55° 以内
      const dot = (dx * fx + dz * fz) / r;
      assert.ok(dot >= Math.cos(VISION_HALF_ANGLE) - 1e-6, `yaw=${yaw} dot=${dot}`);
      minDot = Math.min(minDot, dot);
      maxDot = Math.max(maxDot, dot);
      // 長さは len を超えない
      assert.ok(r <= len + 1e-4);
    }
    // 扇形の外周は最大半径 len まで届く
    let maxR = 0;
    for (let v = 1; v < topo.vertexCount; v++) {
      maxR = Math.max(maxR, Math.hypot(topo.positions[v * 3] - origin.x, topo.positions[v * 3 + 2] - origin.z));
    }
    assert.ok(Math.abs(maxR - len) < 1e-4, `外周 ${maxR} != ${len}`);
    // エッジの頂点（最初と最後）は ±55° ちょうど
    const first = 1, last = VISION_SEGS + 1;
    const angOf = (v) => {
      const dx = topo.positions[v * 3] - origin.x, dz = topo.positions[v * 3 + 2] - origin.z;
      return Math.abs(Math.atan2(dx * -fz + dz * fx, dx * fx + dz * fz));
    };
    for (const v of [first, last]) {
      assert.ok(Math.abs(angOf(v) - VISION_HALF_ANGLE) < 1e-5, `edge angle ${angOf(v)}`);
    }
    assert.ok(maxDot > 0.99 && minDot < 0.99);
  }
});

test('updateVisionConePositions は建物上の床高オフセットを維持し、負の段差は 0 に丸める', () => {
  const topo = buildVisionConeTopology(VISION_RINGS, VISION_SEGS);
  // 平らな地面に 1.6m の床がある想定：地上面 + 1.6m + 0.08
  updateVisionConePositions(topo.positions, { x: 0, y: 1.6, z: 0, yaw: 0 }, 5, flat, VISION_RINGS, VISION_SEGS);
  for (let v = 0; v < topo.vertexCount; v++) {
    assert.ok(Math.abs(topo.positions[v * 3 + 1] - (1.6 + VISION_LIFT)) < 1e-4, `床高維持 v${v}`);
  }
  // 地形より下の y は 0 扱い（コーンが地面に潜らない）
  updateVisionConePositions(topo.positions, { x: 0, y: -5, z: 0, yaw: 0 }, 5, flat, VISION_RINGS, VISION_SEGS);
  for (let v = 0; v < topo.vertexCount; v++) {
    assert.ok(Math.abs(topo.positions[v * 3 + 1] - VISION_LIFT) < 1e-4, `負の段差は0 v${v}`);
  }
  // 十分な大きさの配列でない場合は何も書かずに返す
  const small = new Float32Array(6);
  assert.equal(updateVisionConePositions(small, { x: 1, y: 0, z: 1, yaw: 0 }, 5, flat, VISION_RINGS, VISION_SEGS), small);
  assert.deepEqual([...small], [0, 0, 0, 0, 0, 0]);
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
