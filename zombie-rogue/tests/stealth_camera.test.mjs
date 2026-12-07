import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import {
  STEALTH_CAMERA_ANGLES, STEALTH_CAMERA_ANGLE_IDS, STEALTH_CAMERA_BLEND_OUT,
  pickStealthCameraAngle, createStealthCameraState, beginStealthCamera,
  stepStealthCamera, clampStealthCamera,
} from '../js/stealth_camera.mjs';

const EXPECTED_IDS = [
  'low_side_orbit', 'front_diagonal_close', 'right_sweep',
  'high_diagonal', 'over_shoulder_tight', 'low_front_angle',
];
const ANCHOR = { x: 0, y: 1.05, z: 0 };

// 決定論的な xorshift32。抽選の多様性を実測するために使う。
const seeded = (seed = 0x9e3779b9) => {
  let x = seed >>> 0;
  return () => {
    x ^= x << 13; x >>>= 0;
    x ^= x >>> 17;
    x ^= x << 5; x >>>= 0;
    return x / 4294967296;
  };
};

test('6種の映画的アングルプリセットが定義され、全フィールドが有限値', () => {
  assert.ok(STEALTH_CAMERA_ANGLES.length >= 5 && STEALTH_CAMERA_ANGLES.length <= 6);
  assert.deepEqual([...STEALTH_CAMERA_ANGLE_IDS], EXPECTED_IDS);
  assert.ok(Object.isFrozen(STEALTH_CAMERA_ANGLES));
  assert.ok(Object.isFrozen(STEALTH_CAMERA_ANGLE_IDS));
  assert.equal(new Set(STEALTH_CAMERA_ANGLE_IDS).size, STEALTH_CAMERA_ANGLE_IDS.length);
  for (const def of STEALTH_CAMERA_ANGLES) {
    assert.ok(Object.isFrozen(def), def.id);
    for (const k of ['azStart', 'azEnd', 'distStart', 'distEnd', 'heightStart', 'heightEnd', 'lookHeight', 'hitDolly', 'hitDip']) {
      assert.ok(Number.isFinite(def[k]), `${def.id}.${k}`);
    }
    assert.ok(def.distStart > 0.8 && def.distEnd > 0.8, def.id);
    assert.ok(def.hitDolly >= 0 && def.hitDolly <= 0.5, def.id);
    // 開始と終了でカメラが動き回る（静止プリセットではない）
    assert.ok(Math.abs(def.azEnd - def.azStart) > 0.2, def.id);
    // 草むら（ススキ高 1.2m）で視界が塞がれないよう全アングルが高め・俯瞰になっていること
    assert.ok(def.heightStart >= 0.9 && def.heightEnd >= 0.9, `${def.id}: height above grass`);
  }
});

test('pickStealthCameraAngle は直前と同じアングルを連続させず、全種が出る', () => {
  const seen = new Set();
  let last = null;
  const rng = seeded(12345);
  for (let i = 0; i < 600; i++) {
    const def = pickStealthCameraAngle(last, rng);
    assert.ok(def && STEALTH_CAMERA_ANGLES.includes(def));
    assert.notEqual(def.id, last, '連続で同じアングル');
    seen.add(def.id);
    last = def.id;
  }
  assert.deepEqual([...seen].sort(), [...EXPECTED_IDS].sort());
  // rng の端でも直前除外が効く
  assert.notEqual(pickStealthCameraAngle('low_side_orbit', () => 0).id, 'low_side_orbit');
  assert.equal(pickStealthCameraAngle('low_side_orbit', () => 0).id, 'front_diagonal_close');
  // 未知の lastId でも壊れない
  assert.ok(pickStealthCameraAngle('no_such_id', () => 0.5));
  assert.ok(pickStealthCameraAngle(null, () => 1));
});

test('progress 0 → hitAt → 1 の軌道は滑らかで、hitAt 付近で寄る', () => {
  for (const id of EXPECTED_IDS) {
    const state = createStealthCameraState();
    const def = beginStealthCamera(state, {
      anchor: ANCHOR, yaw: 0.5, hitAt: 0.6, duration: 1.6, angleId: id,
    });
    assert.equal(def.id, id);
    assert.equal(state.lastId, id);
    let prev = null;
    let maxStep = 0;
    for (let i = 0; i <= 20; i++) {
      const progress = i / 20;
      const r = stepStealthCamera(state, 0.05, { active: true, progress, anchor: ANCHOR, yaw: 0.5 });
      assert.ok(r.pos && r.lookAt, `${id} @${progress}`);
      for (const v of [r.pos.x, r.pos.y, r.pos.z, r.lookAt.x, r.lookAt.y, r.lookAt.z]) {
        assert.ok(Number.isFinite(v), `${id} @${progress}`);
      }
      // 注視点はアンカー上に留まる
      assert.ok(Math.hypot(r.lookAt.x - ANCHOR.x, r.lookAt.z - ANCHOR.z) < 0.05, `${id} lookAt`);
      if (prev) {
        const d = Math.hypot(r.pos.x - prev.x, r.pos.y - prev.y, r.pos.z - prev.z);
        maxStep = Math.max(maxStep, d);
      }
      prev = r.pos;
    }
    assert.ok(maxStep < 1.0, `${id}: テレポート級の跳び ${maxStep}`);
    assert.equal(state.progress, 1);
  }

  // ヒット確定点で寄る（low_side_orbit: hitAt の距離が両隣より小さい）
  const distAt = (p) => {
    const state = createStealthCameraState();
    beginStealthCamera(state, { anchor: ANCHOR, yaw: 0, hitAt: 0.6, duration: 1.6, angleId: 'low_side_orbit' });
    const r = stepStealthCamera(state, 0.05, { active: true, progress: p, anchor: ANCHOR, yaw: 0 });
    return Math.hypot(r.pos.x - ANCHOR.x, r.pos.z - ANCHOR.z);
  };
  assert.ok(distAt(0.6) < distAt(0.53), 'hitAt で寄る');
  assert.ok(distAt(0.6) < distAt(0.67), 'hitAt で寄る');

  // yaw=0 の low_side_orbit は左側（-x）から始まる
  const state = createStealthCameraState();
  beginStealthCamera(state, { anchor: ANCHOR, yaw: 0, hitAt: 0.6, duration: 1.6, angleId: 'low_side_orbit' });
  const start = stepStealthCamera(state, 0.05, { active: true, progress: 0, anchor: ANCHOR, yaw: 0 });
  assert.ok(start.pos.x < ANCHOR.x, '左横からの開始');

  // アンカーが動けばカメラも同じだけ追従する
  const moved = { x: ANCHOR.x + 10, y: ANCHOR.y, z: ANCHOR.z + 4 };
  const s2 = createStealthCameraState();
  beginStealthCamera(s2, { anchor: ANCHOR, yaw: 0.3, hitAt: 0.6, duration: 1.6, angleId: 'right_sweep' });
  const a = stepStealthCamera(s2, 0.05, { active: true, progress: 0.4, anchor: ANCHOR, yaw: 0.3 });
  const b = stepStealthCamera(s2, 0.05, { active: true, progress: 0.4, anchor: moved, yaw: 0.3 });
  assert.ok(Math.abs((b.pos.x - a.pos.x) - 10) < 1e-6);
  assert.ok(Math.abs((b.pos.z - a.pos.z) - 4) < 1e-6);
});

test('blend は開始時に寄り、終了後は 0.30 秒で 1 → 0 へ滑らかに減衰する', () => {
  const state = createStealthCameraState();
  assert.deepEqual(stepStealthCamera(state, 0.05, { active: true, progress: 0.5 }),
    { active: false, blend: 0, progress: 0, angleId: null, pos: null, lookAt: null });
  beginStealthCamera(state, { anchor: ANCHOR, yaw: 0, hitAt: 0.6, duration: 1.6, angleId: 'high_diagonal' });
  assert.equal(state.blend, 0);
  let r = stepStealthCamera(state, 0.05, { active: true, progress: 0.1, anchor: ANCHOR, yaw: 0 });
  assert.ok(r.blend > 0 && r.blend < 1, `blend-in ${r.blend}`);
  for (let i = 0; i < 4; i++) r = stepStealthCamera(state, 0.05, { active: true, progress: 0.2 + i * 0.1, anchor: ANCHOR, yaw: 0 });
  assert.equal(r.blend, 1);
  assert.equal(r.active, true);
  const frozen = r.pos;
  let prevBlend = 1;
  let steps = 0;
  for (let i = 0; i < 10; i++) {
    r = stepStealthCamera(state, 0.1, { active: false, progress: 0, anchor: ANCHOR, yaw: 0 });
    steps++;
    assert.equal(r.active, false);
    assert.ok(r.blend < prevBlend, `blend 単調減少 ${prevBlend} → ${r.blend}`);
    assert.ok(r.blend >= 0);
    assert.deepEqual(r.pos, frozen, '復帰中は最後の姿勢を保持');
    prevBlend = r.blend;
    if (r.blend === 0) break;
  }
  assert.equal(prevBlend, 0, 'blend は 0 まで減衰');
  assert.ok(steps * 0.1 <= STEALTH_CAMERA_BLEND_OUT + 0.1, `復帰は約0.30秒 (${steps} step)`);
});

test('clampStealthCamera は壁の手前へ引き寄せ、地面より上へクランプする', () => {
  const look = { x: 0, y: 1, z: 0 };
  const wall = [{ minX: -2, maxX: 2, minY: 0, maxY: 3, minZ: 2.5, maxZ: 3.5 }];
  const hit = clampStealthCamera({ x: 0, y: 1, z: 6 }, look, { walls: wall, groundAt: () => 0 });
  assert.ok(hit.z < 2.5, `壁の向こうへ行かない (${hit.z})`);
  assert.ok(hit.z > 2.0, `壁面ちょうどではなく手前で止まる (${hit.z})`);
  assert.equal(hit.x, 0);

  // castShot 優先：ヒット距離 2 から wallMargin 0.28 を引いて止まる
  const viaCast = clampStealthCamera({ x: 0, y: 1, z: 6 }, look, {
    walls: wall,
    castShot: () => ({ kind: 'wall', t: 2 }),
    groundAt: () => 0,
  });
  assert.ok(Math.abs(viaCast.z - 1.72) < 1e-9, `castShot クランプ (${viaCast.z})`);

  // 障害物なしならそのまま（地形だけ効く）
  const free = clampStealthCamera({ x: 3, y: 2, z: 4 }, look, { walls: [], groundAt: () => 0 });
  assert.deepEqual(free, { x: 3, y: 2, z: 4 });

  // 地形最低高度：groundAt=2.5 なら 2.5+0.48 以上
  const buried = clampStealthCamera({ x: 1, y: -5, z: 2 }, look, { groundAt: () => 2.5 });
  assert.ok(Math.abs(buried.y - 2.98) < 1e-9, `地面クランプ (${buried.y})`);
  const custom = clampStealthCamera({ x: 1, y: -5, z: 2 }, look, { groundAt: () => 2.5, minHeight: 1.0 });
  assert.ok(Math.abs(custom.y - 3.5) < 1e-9);
  const above = clampStealthCamera({ x: 1, y: 9, z: 2 }, look, { groundAt: () => 2.5 });
  assert.equal(above.y, 9);

  // 入力は変更しない
  const desired = { x: 0, y: 1, z: 6 };
  const out = clampStealthCamera(desired, look, { walls: wall, groundAt: () => 0 });
  assert.deepEqual(desired, { x: 0, y: 1, z: 6 });
  assert.notEqual(out, desired);
});

test('index.js にステルス技名テロップが残っておらず、シネマカメラが統合されている', () => {
  const src = readFileSync(new URL('../js/index.js', import.meta.url), 'utf8');
  assert.ok(!src.includes('STEALTH KILL'), 'STEALTH KILL バナーが残っている');
  assert.ok(!src.includes('暗殺：'), '暗殺の技名テロップが残っている');
  assert.match(src, /from '\.\/stealth_camera\.mjs\?v=\d+'/);
  for (const name of ['createStealthCameraState', 'beginStealthCamera', 'stepStealthCamera', 'clampStealthCamera']) {
    assert.ok(src.includes(name), `${name} が index.js に無い`);
  }
  const sw = readFileSync(new URL('../sw-assets.js', import.meta.url), 'utf8');
  const verMatch = sw.match(/version:'v(\d+)'/);
  assert.ok(verMatch && Number(verMatch[1]) >= 101, 'sw-assets.js version >= v101');
  assert.ok(sw.includes("'js/stealth_camera.mjs'"));
});
