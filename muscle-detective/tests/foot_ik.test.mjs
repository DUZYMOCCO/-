import test from 'node:test';
import assert from 'node:assert/strict';

import {
  solveTwoBoneIKAngles,
  computeFootIKTargets,
  createPostProcessFootIK,
} from '../js/combat/foot_ik.mjs';

function approx(actual, expected, tol = 1e-9) {
  assert.ok(Number.isFinite(actual), `expected finite, got ${actual}`);
  assert.ok(Math.abs(actual - expected) <= tol, `expected ${actual} ≈ ${expected} (tol ${tol})`);
}

// ---------------------------------------------------------------------------
// solveTwoBoneIKAngles
// ---------------------------------------------------------------------------

test('solveTwoBoneIKAngles が余弦定理の解析解を返す', () => {
  const l1 = 0.42;
  const l2 = 0.42;
  const d = 0.6;
  const sol = solveTwoBoneIKAngles(d, l1, l2);
  approx(sol.clampedDist, d);
  assert.equal(sol.isClamped, false);
  // 膝の曲げ角から距離を復元できる: d^2 = l1^2 + l2^2 + 2*l1*l2*cos(kneeBend)
  approx(d * d, l1 * l1 + l2 * l2 + 2 * l1 * l2 * Math.cos(sol.kneeBendRad), 1e-12);
  // 腰角からもう一辺を復元できる: l2^2 = l1^2 + d^2 - 2*l1*d*cos(hipAngle)
  approx(l2 * l2, l1 * l1 + d * d - 2 * l1 * d * Math.cos(sol.hipAngleRad), 1e-12);
  assert.ok(sol.kneeBendRad >= 0.05);
  assert.ok(sol.hipAngleRad > 0 && sol.hipAngleRad < Math.PI);
  approx(sol.kneeInteriorRad, Math.PI - sol.kneeBendRad, 1e-12);
});

test('solveTwoBoneIKAngles は膝逆折れゼロ・距離クランプ安全・NaN ゼロ', () => {
  const combos = [[0.42, 0.42], [0.45, 0.4], [0.3, 0.5], [0.5, 0.3]];
  for (const [l1, l2] of combos) {
    for (let i = 0; i <= 200; i++) {
      const d = -0.5 + i * 0.015;
      const sol = solveTwoBoneIKAngles(d, l1, l2);
      assert.ok(Number.isFinite(sol.hipAngleRad), `hipAngle finite d=${d}`);
      assert.ok(Number.isFinite(sol.kneeBendRad), `kneeBend finite d=${d}`);
      assert.ok(Number.isFinite(sol.kneeInteriorRad), `kneeInterior finite d=${d}`);
      assert.ok(Number.isFinite(sol.clampedDist), `clampedDist finite d=${d}`);
      assert.ok(!Number.isNaN(sol.hipAngleRad) && !Number.isNaN(sol.kneeBendRad));
      // 絶対条件: 膝の逆折れなし
      assert.ok(sol.kneeBendRad >= 0.05 - 1e-12, `knee hyperextension d=${d}: ${sol.kneeBendRad}`);
      assert.ok(sol.kneeBendRad <= Math.PI + 1e-12);
      assert.ok(sol.clampedDist <= l1 + l2 + 1e-12, '脚が伸びきりを超えない');
      assert.ok(sol.hipAngleRad >= 0 && sol.hipAngleRad <= Math.PI);
    }
  }
  // 遠すぎるターゲットは minKneeBend ちょうどの距離へクランプされる
  const far = solveTwoBoneIKAngles(10, 0.42, 0.42);
  assert.equal(far.isClamped, true);
  approx(far.kneeBendRad, 0.05, 1e-9);
  assert.ok(far.clampedDist < 0.84);
  // 直線距離そのものも minKneeBend へ寄せられる
  approx(solveTwoBoneIKAngles(0.84, 0.42, 0.42).kneeBendRad, 0.05, 1e-9);
  // カスタム最小曲げ角
  approx(solveTwoBoneIKAngles(0.84, 0.42, 0.42, 0.25).kneeBendRad, 0.25, 1e-9);
  approx(solveTwoBoneIKAngles(10, 0.42, 0.42, 0.25).kneeBendRad, 0.25, 1e-9);
});

test('solveTwoBoneIKAngles は不正入力でも有限の安全な解を返す', () => {
  const cases = [
    [NaN, 0.42, 0.42, 0.05],
    [Infinity, 0.42, 0.42, 0.05],
    [0, 0.42, 0.42, 0.05],
    [-1, 0.42, 0.42, 0.05],
    [0.5, NaN, NaN, NaN],
    [0.5, 0, -1, -3],
    [undefined, undefined, undefined, undefined],
  ];
  for (const [d, l1, l2, m] of cases) {
    const sol = solveTwoBoneIKAngles(d, l1, l2, m);
    assert.ok(Number.isFinite(sol.hipAngleRad), `hipAngle finite for ${[d, l1, l2, m]}`);
    assert.ok(Number.isFinite(sol.kneeBendRad), `kneeBend finite for ${[d, l1, l2, m]}`);
    assert.ok(Number.isFinite(sol.clampedDist), `clampedDist finite for ${[d, l1, l2, m]}`);
    assert.ok(sol.kneeBendRad >= -1e-12);
  }
});

// ---------------------------------------------------------------------------
// computeFootIKTargets
// ---------------------------------------------------------------------------

test('computeFootIKTargets は平坦地で pelvisDrop === 0', () => {
  const flat = computeFootIKTargets(0.16, 0.16, 0.16);
  assert.strictEqual(flat.pelvisDrop, 0);
  assert.strictEqual(flat.leftOffsetY, 0);
  assert.strictEqual(flat.rightOffsetY, 0);
  assert.strictEqual(flat.leftEffectiveOffsetY, 0);
  assert.strictEqual(flat.rightEffectiveOffsetY, 0);
  assert.strictEqual(flat.heightDiffY, 0);
  // 別の絶対高さの平坦地でも 0
  assert.strictEqual(computeFootIKTargets(1.2, 1.2, 1.2).pelvisDrop, 0);
});

test('computeFootIKTargets は階段段差で骨盤を下げ高い側の足を上げる', () => {
  // actorY = 上段の地面（カプセル中心が上段にある典型ケース）、段差 0.18m
  const t = computeFootIKTargets(0.34, 0.16, 0.34);
  approx(t.heightDiffY, 0.18);
  // 低い側の足に合わせて骨盤を下げる
  approx(t.pelvisDrop, -0.18);
  // 生オフセット: actorY 基準
  approx(t.leftOffsetY, 0);
  approx(t.rightOffsetY, -0.18);
  // 有効オフセット（下げた骨盤基準）: 高い側の足は上げられ、低い側は 0
  approx(t.leftEffectiveOffsetY, 0.18);
  approx(t.rightEffectiveOffsetY, 0);
  approx(t.leftTargetY, 0.34);
  approx(t.rightTargetY, 0.16);

  // 左右を入れ替えても対称
  const swapped = computeFootIKTargets(0.16, 0.34, 0.34);
  approx(swapped.pelvisDrop, -0.18);
  approx(swapped.rightEffectiveOffsetY, 0.18);
  approx(swapped.leftEffectiveOffsetY, 0);

  // actorY が中間高さなら骨盤は段差の半分だけ下がる。
  // 生オフセットは ±0.09、有効オフセット（下げた骨盤基準）は低い側 0 / 高い側 +0.18。
  const mid = computeFootIKTargets(0.34, 0.16, 0.25);
  approx(mid.pelvisDrop, -0.09);
  approx(mid.leftOffsetY, 0.09);
  approx(mid.rightOffsetY, -0.09);
  approx(mid.leftEffectiveOffsetY, 0.18);
  approx(mid.rightEffectiveOffsetY, 0);

  // actorY = 下段でも骨盤は半分下がる（高い側の生オフセットは +0.18）
  const low = computeFootIKTargets(0.34, 0.16, 0.16);
  approx(low.pelvisDrop, -0.09);
  approx(low.leftOffsetY, 0.18);
  approx(low.rightOffsetY, 0);
});

test('computeFootIKTargets は極端な段差でも -maxPelvisDrop でクランプされる', () => {
  const extreme = computeFootIKTargets(1.16, 0.16, 0.16);
  assert.strictEqual(extreme.pelvisDrop, -0.22);
  approx(extreme.heightDiffY, 1.0);
  // actorY が上段でも同じ上限
  assert.strictEqual(computeFootIKTargets(1.16, 0.16, 1.16).pelvisDrop, -0.22);
  // カスタム上限
  assert.strictEqual(computeFootIKTargets(1.16, 0.16, 0.16, 0.1).pelvisDrop, -0.1);
  // 両足とも基準より深く低い場合も上限で止まる（脚が千切れない）
  assert.strictEqual(computeFootIKTargets(0, 0, 0.5).pelvisDrop, -0.22);
  // 有効オフセットも有限で、差は地面高低差と一致する
  approx(extreme.leftEffectiveOffsetY - extreme.rightEffectiveOffsetY, 1.0);
  assert.ok(Number.isFinite(extreme.leftEffectiveOffsetY));
  assert.ok(Number.isFinite(extreme.rightEffectiveOffsetY));
});

test('computeFootIKTargets は NaN 入力でも有限値を返す', () => {
  const t = computeFootIKTargets(NaN, 0.16, 0.16);
  assert.ok(Number.isFinite(t.pelvisDrop));
  assert.ok(Number.isFinite(t.leftOffsetY));
  assert.strictEqual(t.pelvisDrop, 0);
  const t2 = computeFootIKTargets(NaN, NaN, NaN);
  assert.ok(Number.isFinite(t2.pelvisDrop) && Number.isFinite(t2.leftEffectiveOffsetY));
});

// ---------------------------------------------------------------------------
// createPostProcessFootIK（最小 Fake THREE でランタイム配線を検証）
// ---------------------------------------------------------------------------

class FakeVector3 {
  constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
  set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
  copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; }
  subVectors(a, b) { this.x = a.x - b.x; this.y = a.y - b.y; this.z = a.z - b.z; return this; }
  crossVectors(a, b) {
    this.x = a.y * b.z - a.z * b.y;
    this.y = a.z * b.x - a.x * b.z;
    this.z = a.x * b.y - a.y * b.x;
    return this;
  }
  length() { return Math.hypot(this.x, this.y, this.z); }
  normalize() {
    const len = this.length();
    if (len > 0) { this.x /= len; this.y /= len; this.z /= len; }
    return this;
  }
  distanceTo(v) { return Math.hypot(this.x - v.x, this.y - v.y, this.z - v.z); }
  applyQuaternion(q) {
    const tx = 2 * (q.y * this.z - q.z * this.y);
    const ty = 2 * (q.z * this.x - q.x * this.z);
    const tz = 2 * (q.x * this.y - q.y * this.x);
    this.x += q.w * tx + (q.y * tz - q.z * ty);
    this.y += q.w * ty + (q.z * tx - q.x * tz);
    this.z += q.w * tz + (q.x * ty - q.y * tx);
    return this;
  }
}

class FakeQuaternion {
  constructor(x = 0, y = 0, z = 0, w = 1) { this.x = x; this.y = y; this.z = z; this.w = w; }
  set(x, y, z, w) { this.x = x; this.y = y; this.z = z; this.w = w; return this; }
  copy(q) { this.x = q.x; this.y = q.y; this.z = q.z; this.w = q.w; return this; }
  multiply(q) {
    const ax = this.x; const ay = this.y; const az = this.z; const aw = this.w;
    this.x = aw * q.x + ax * q.w + ay * q.z - az * q.y;
    this.y = aw * q.y - ax * q.z + ay * q.w + az * q.x;
    this.z = aw * q.z + ax * q.y - ay * q.x + az * q.w;
    this.w = aw * q.w - ax * q.x - ay * q.y - az * q.z;
    return this;
  }
  premultiply(q) {
    const ax = this.x; const ay = this.y; const az = this.z; const aw = this.w;
    this.x = q.w * ax + q.x * aw + q.y * az - q.z * ay;
    this.y = q.w * ay - q.x * az + q.y * aw + q.z * ax;
    this.z = q.w * az + q.x * ay - q.y * ax + q.z * aw;
    this.w = q.w * aw - q.x * ax - q.y * ay - q.z * az;
    return this;
  }
  invert() {
    const n = this.x * this.x + this.y * this.y + this.z * this.z + this.w * this.w;
    if (n > 0) { this.x /= -n; this.y /= -n; this.z /= -n; this.w /= n; }
    return this;
  }
  setFromAxisAngle(axis, angle) {
    const half = angle / 2;
    const s = Math.sin(half);
    this.x = axis.x * s; this.y = axis.y * s; this.z = axis.z * s; this.w = Math.cos(half);
    return this;
  }
}

const FakeT = { Vector3: FakeVector3, Quaternion: FakeQuaternion };

function quatAngle(q) {
  return 2 * Math.acos(Math.min(1, Math.abs(q.w)));
}

const RIG_POS = {
  pelvis: [0, 0.95, 0],
  thigh_l: [-0.11, 0.95, 0], calf_l: [-0.11, 0.52, 0.06], foot_l: [-0.11, 0.09, 0], ball_l: [-0.11, 0.07, 0.16],
  thigh_r: [0.11, 0.95, 0], calf_r: [0.11, 0.52, 0.06], foot_r: [0.11, 0.09, 0], ball_r: [0.11, 0.07, 0.16],
};

function dist3(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

function makeRig() {
  const parentFake = {
    getWorldQuaternion(q) { q.set(0, 0, 0, 1); return q; },
  };
  const bones = new Map();
  for (const [name, p] of Object.entries(RIG_POS)) {
    bones.set(name, {
      name,
      isBone: true,
      position: { x: 0, y: 0, z: 0 },
      quaternion: new FakeQuaternion(),
      world: new FakeVector3(p[0], p[1], p[2]),
      parent: parentFake,
      getWorldPosition(t) { t.copy(this.world); return t; },
      getWorldQuaternion(q) { q.set(0, 0, 0, 1); return q; },
    });
  }
  const root = {
    traverse(cb) { for (const b of bones.values()) cb(b); },
    updateMatrixWorld() {},
    getWorldQuaternion(q) { q.set(0, 0, 0, 1); return q; },
    getObjectByName(name) { return bones.get(name) || undefined; },
  };
  // mixer が毎フレーム姿勢を再設定する様子を模す
  function resetPose() {
    bones.get('pelvis').position.y = 0;
    for (const b of bones.values()) b.quaternion.set(0, 0, 0, 1);
  }
  return { bones, root, resetPose };
}

function runFrames(controller, rig, frames, opts) {
  let result = null;
  for (let i = 0; i < frames; i++) {
    rig.resetPose();
    result = controller.apply(1 / 60, opts);
  }
  return result;
}

test('createPostProcessFootIK が段差で骨盤を下げ高い側の脚だけを曲げる', () => {
  const rig = makeRig();
  let sampleCalls = 0;
  const sampleHeightFn = (x) => { sampleCalls++; return x < 0 ? 0.34 : 0.16; };
  const controller = createPostProcessFootIK(FakeT, rig.root, sampleHeightFn, {
    maxKneeDeltaRad: 2,
    maxHipDeltaRad: 1,
  });

  const bones = controller.getBones();
  for (const name of ['pelvis', 'thigh_l', 'calf_l', 'foot_l', 'thigh_r', 'calf_r', 'foot_r']) {
    assert.ok(bones[name], `bone ${name} auto-found`);
  }

  const result = runFrames(controller, rig, 180, {
    actorY: 0.34, onGround: true, speed: 1, enabled: true,
  });
  assert.ok(result.weight > 0.999, `weight converged: ${result.weight}`);
  approx(result.targets.pelvisDrop, -0.18);
  approx(rig.bones.get('pelvis').position.y, -0.18, 0.002);
  assert.equal(sampleCalls, 180 * 2);

  // 期待する解析解の差分（実測した脚長・現在距離から独立に計算）
  const l1 = dist3(RIG_POS.thigh_l, RIG_POS.calf_l);
  const l2 = dist3(RIG_POS.calf_l, RIG_POS.foot_l);
  const currentDist = dist3(RIG_POS.thigh_l, RIG_POS.foot_l);
  const cur = solveTwoBoneIKAngles(currentDist, l1, l2);
  const des = solveTwoBoneIKAngles(currentDist - 0.18, l1, l2);
  const expectedKneeDelta = des.kneeBendRad - cur.kneeBendRad;
  const expectedHipDelta = des.hipAngleRad - cur.hipAngleRad;

  const leftCalfAngle = quatAngle(rig.bones.get('calf_l').quaternion);
  const leftThighAngle = quatAngle(rig.bones.get('thigh_l').quaternion);
  approx(leftCalfAngle, expectedKneeDelta, 1e-6);
  approx(leftThighAngle, expectedHipDelta, 1e-6);

  // 低い側の脚は有効オフセット 0 なので無回転
  approx(quatAngle(rig.bones.get('calf_r').quaternion), 0, 1e-9);
  approx(quatAngle(rig.bones.get('thigh_r').quaternion), 0, 1e-9);

  for (const b of rig.bones.values()) {
    assert.ok(Number.isFinite(b.quaternion.x) && Number.isFinite(b.quaternion.w));
  }
});

test('createPostProcessFootIK は既定の回転変化上限でクランプする', () => {
  const rig = makeRig();
  const controller = createPostProcessFootIK(FakeT, rig.root, (x) => (x < 0 ? 0.34 : 0.16));
  runFrames(controller, rig, 180, { actorY: 0.34, onGround: true, speed: 1, enabled: true });
  approx(quatAngle(rig.bones.get('calf_l').quaternion), 0.9, 1e-6);
  approx(quatAngle(rig.bones.get('thigh_l').quaternion), 0.35, 1e-6);
  approx(rig.bones.get('pelvis').position.y, -0.18, 0.002);
});

test('createPostProcessFootIK は技中・空中・高速でウェイトが 0 へ落ちて干渉しない', () => {
  const rig = makeRig();
  let sampleCalls = 0;
  const controller = createPostProcessFootIK(FakeT, rig.root, (x) => {
    sampleCalls++;
    return x < 0 ? 0.34 : 0.16;
  });
  const onOpts = { actorY: 0.34, onGround: true, speed: 1, enabled: true };

  // 最初から無効: ウェイト 0、サンプルも回転も骨盤下げもなし
  runFrames(controller, rig, 60, { ...onOpts, enabled: false });
  assert.strictEqual(controller.getWeight(), 0);
  assert.equal(sampleCalls, 0);
  assert.strictEqual(rig.bones.get('pelvis').position.y, 0);
  approx(quatAngle(rig.bones.get('calf_l').quaternion), 0, 1e-12);

  // 有効化されればウェイトが上がる
  runFrames(controller, rig, 180, onOpts);
  assert.ok(controller.getWeight() > 0.999);

  // プロレス技再生中（enabled = false）へ移行すると滑らかに 0 へ落ちる
  runFrames(controller, rig, 180, { ...onOpts, enabled: false });
  assert.ok(controller.getWeight() < 0.001, `weight fell: ${controller.getWeight()}`);
  assert.strictEqual(rig.bones.get('pelvis').position.y, 0);
  approx(quatAngle(rig.bones.get('calf_l').quaternion), 0, 1e-12);

  // 空中 (!onGround) でも同様
  runFrames(controller, rig, 180, onOpts);
  assert.ok(controller.getWeight() > 0.999);
  runFrames(controller, rig, 180, { ...onOpts, onGround: false });
  assert.ok(controller.getWeight() < 0.001, `airborne weight fell: ${controller.getWeight()}`);
  approx(quatAngle(rig.bones.get('calf_l').quaternion), 0, 1e-12);

  // 高速移動 (speed >= 5.5) でも同様
  runFrames(controller, rig, 180, onOpts);
  assert.ok(controller.getWeight() > 0.999);
  runFrames(controller, rig, 180, { ...onOpts, speed: 6 });
  assert.ok(controller.getWeight() < 0.001, `fast weight fell: ${controller.getWeight()}`);
});

test('createPostProcessFootIK の速度境界は speed < 5.5 のみ有効', () => {
  const rig = makeRig();
  const controller = createPostProcessFootIK(FakeT, rig.root, (x) => (x < 0 ? 0.34 : 0.16));
  runFrames(controller, rig, 60, { actorY: 0.34, onGround: true, speed: 5.5, enabled: true });
  assert.strictEqual(controller.getWeight(), 0);
  runFrames(controller, rig, 180, { actorY: 0.34, onGround: true, speed: 5.49, enabled: true });
  assert.ok(controller.getWeight() > 0.999);
});

test('createPostProcessFootIK はボーン不足・NaN サンプルでも安全', () => {
  // ボーンのないルートでも例外を出さない
  const emptyRoot = {
    traverse() {},
    getObjectByName() { return undefined; },
  };
  const empty = createPostProcessFootIK(FakeT, emptyRoot, () => { throw new Error('must not sample'); });
  assert.strictEqual(empty.getBones().pelvis, null);
  for (let i = 0; i < 120; i++) {
    empty.apply(1 / 60, { actorY: 0.16, onGround: true, speed: 0, enabled: true });
  }
  assert.ok(empty.getWeight() > 0.99);

  // 地面サンプルが NaN でも骨盤・回転とも有限で、平坦扱いになる
  const rig = makeRig();
  const controller = createPostProcessFootIK(FakeT, rig.root, () => NaN);
  runFrames(controller, rig, 120, { actorY: 0.34, onGround: true, speed: 0, enabled: true });
  assert.strictEqual(rig.bones.get('pelvis').position.y, 0);
  approx(quatAngle(rig.bones.get('calf_l').quaternion), 0, 1e-9);
  for (const b of rig.bones.values()) {
    assert.ok(Number.isFinite(b.quaternion.x) && Number.isFinite(b.quaternion.y)
      && Number.isFinite(b.quaternion.z) && Number.isFinite(b.quaternion.w));
  }
});
