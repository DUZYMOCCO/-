import test from 'node:test';
import assert from 'node:assert/strict';

import {
  TRAFFIC_CFG,
  VEHICLE_COLORS,
  createTrafficState,
  stepTraffic,
  vehicleKnockback,
  checkVehicleHit,
  ROPE_CFG,
  createRopeSpring,
  applyRopeImpulse,
  stepRopeBounce,
  ropeHitAt,
  computeRopeRebound,
  SIGNAL_CFG,
  signalPhaseAt,
  createSignalState,
  stepSignal,
  intersectionPhasesAt,
  NEON_SIGNS,
  neonGlowTarget,
  CITY_LIFE_DRAW_CALL_BUDGET,
  CITY_LIFE_DRAW_CALLS,
} from '../js/scene/city_life.mjs';

const EPS = 1e-9;

test('車線定義: 西行き z=1.0 / 東行き z=5.4、巡回範囲と車両寸法', () => {
  const west = TRAFFIC_CFG.lanes.find((l) => l.id === 'westbound');
  const east = TRAFFIC_CFG.lanes.find((l) => l.id === 'eastbound');
  assert.equal(west.z, 1.0);
  assert.equal(west.dir, -1);
  assert.equal(east.z, 5.4);
  assert.equal(east.dir, 1);
  assert.equal(TRAFFIC_CFG.span, TRAFFIC_CFG.x1 - TRAFFIC_CFG.x0);
  assert.ok(TRAFFIC_CFG.carHalfLength > 2);
  assert.ok(TRAFFIC_CFG.carHalfWidth > 1);
  // 両レーンとも車道 z: -1.3..7.7 の内側
  for (const lane of TRAFFIC_CFG.lanes) {
    assert.ok(lane.z > -1.3 && lane.z < 7.7, `${lane.id} z=${lane.z}`);
  }
});

test('既定フリート: セダン2台＋タクシー2台が各レーン2台ずつ・有限座標', () => {
  const state = createTrafficState();
  assert.equal(state.time, 0);
  assert.equal(state.vehicles.length, 4);
  assert.equal(state.vehicles.filter((v) => v.kind === 'taxi').length, 2);
  assert.equal(state.vehicles.filter((v) => v.kind === 'sedan').length, 2);
  for (const laneId of ['westbound', 'eastbound']) {
    assert.equal(state.vehicles.filter((v) => v.laneId === laneId).length, 2);
  }
  for (const v of state.vehicles) {
    assert.ok(Number.isFinite(v.x) && Number.isFinite(v.z));
    assert.ok(v.x >= TRAFFIC_CFG.x0 && v.x < TRAFFIC_CFG.x1, `${v.id} x=${v.x} は巡回範囲内`);
    assert.equal(v.z, TRAFFIC_CFG.lanes.find((l) => l.id === v.laneId).z);
    assert.ok(v.speed > 0);
  }
  const taxis = state.vehicles.filter((v) => v.kind === 'taxi');
  for (const t of taxis) assert.equal(t.color, VEHICLE_COLORS.taxi);
});

test('stepTraffic: 東行きは +x、西行きは -x へ進み、速度と進行方向が一致する', () => {
  const state = createTrafficState({
    vehicles: [
      { id: 'e1', kind: 'sedan', laneId: 'eastbound', x: 0, speed: 10 },
      { id: 'w1', kind: 'sedan', laneId: 'westbound', x: 0, speed: 6 },
    ],
  });
  stepTraffic(state, 0.5);
  const east = state.vehicles.find((v) => v.id === 'e1');
  const west = state.vehicles.find((v) => v.id === 'w1');
  assert.ok(Math.abs(east.x - 5) < 1e-6, `east x=${east.x}`);
  assert.ok(Math.abs(west.x - (-3)) < 1e-6, `west x=${west.x}`);
  assert.ok(east.wheelAngle < 0 && west.wheelAngle < 0, '車輪は転がり方向へ回転する');
  assert.ok(Math.abs(state.time - 0.5) < EPS);
});

test('stepTraffic: 両端でラップアラウンドし、範囲外へ出ない', () => {
  const state = createTrafficState({
    vehicles: [
      { id: 'e1', kind: 'sedan', laneId: 'eastbound', x: TRAFFIC_CFG.x1 - 1, speed: 10 },
      { id: 'w1', kind: 'sedan', laneId: 'westbound', x: TRAFFIC_CFG.x0 + 1, speed: 10 },
    ],
  });
  stepTraffic(state, 0.5); // 各 5m 進んで端を越える
  const east = state.vehicles.find((v) => v.id === 'e1');
  const west = state.vehicles.find((v) => v.id === 'w1');
  assert.ok(Math.abs(east.x - (TRAFFIC_CFG.x0 + 4)) < 1e-6, `east wrapped x=${east.x}`);
  assert.ok(Math.abs(west.x - (TRAFFIC_CFG.x1 - 4)) < 1e-6, `west wrapped x=${west.x}`);

  // 長時間回し続けても常に範囲内・非重なり（同レーン先行車への追随）
  const long = createTrafficState();
  for (let i = 0; i < 600; i++) stepTraffic(long, 0.1);
  for (const v of long.vehicles) {
    assert.ok(v.x >= TRAFFIC_CFG.x0 && v.x < TRAFFIC_CFG.x1, `${v.id} x=${v.x}`);
  }
  for (const laneId of ['westbound', 'eastbound']) {
    const laneCars = long.vehicles.filter((v) => v.laneId === laneId).slice().sort((a, b) => a.x - b.x);
    let minGap = Infinity;
    for (let i = 0; i < laneCars.length; i++) {
      const a = laneCars[i];
      const b = laneCars[(i + 1) % laneCars.length];
      let gap = b.x - a.x;
      if (gap <= 0) gap += TRAFFIC_CFG.span;
      minGap = Math.min(minGap, gap);
    }
    // 中心間距離が車両長（2 * halfLength = 5.5）より大きく、重ならない
    assert.ok(minGap > TRAFFIC_CFG.carHalfLength * 2, `${laneId} minGap=${minGap}`);
  }
});

test('stepTraffic: 同一レーンで後続車は先行車へ追いついて重ならない', () => {
  const state = createTrafficState({
    vehicles: [
      { id: 'fast', kind: 'sedan', laneId: 'eastbound', x: 0, speed: 14 },
      { id: 'slow', kind: 'sedan', laneId: 'eastbound', x: 12, speed: 6 },
    ],
  });
  for (let i = 0; i < 200; i++) {
    stepTraffic(state, 0.05);
    const [a, b] = state.vehicles;
    const gap = ((b.x - a.x) % TRAFFIC_CFG.span + TRAFFIC_CFG.span) % TRAFFIC_CFG.span;
    assert.ok(gap > TRAFFIC_CFG.carHalfLength * 2 - 1e-6, `step=${i} gap=${gap}`);
  }
});

test('checkVehicleHit: 車体と重なるキャラには進行方向へ吹き飛びベクトルとダメージを返す', () => {
  const state = createTrafficState({
    vehicles: [{ id: 'east1', kind: 'taxi', laneId: 'eastbound', x: 0, speed: 10 }],
  });
  // 車の北側（z が小さい側）にいるキャラ
  const hit = checkVehicleHit(state, { x: 1.0, z: 4.8 });
  assert.ok(hit);
  assert.equal(hit.vehicleId, 'east1');
  assert.equal(hit.kind, 'taxi');
  assert.equal(hit.dir, 1);
  assert.equal(hit.impactSpeed, 10);
  // knockback = vehicleKnockback の純関数式
  const expected = vehicleKnockback(state.vehicles[0], 4.8 - 5.4);
  assert.ok(Math.abs(hit.knockback.x - expected.x) < EPS);
  assert.ok(Math.abs(hit.knockback.y - expected.y) < EPS);
  assert.ok(Math.abs(hit.knockback.z - expected.z) < EPS);
  assert.equal(hit.damage, 30); // round(10 + 10*2)
  assert.ok(hit.knockback.x > 0, '東行き車はキャラを +x へ弾く');
  assert.ok(hit.knockback.z < 0, 'キャラがいた北側へ横にも放り出す');
  assert.ok(hit.knockback.y > 7, '跳ね上がり速度がある');
});

test('checkVehicleHit: 西行き車の吹き飛びは -x 方向で、ダメージは速度に比例する', () => {
  const state = createTrafficState({
    vehicles: [{ id: 'west1', kind: 'sedan', laneId: 'westbound', x: 0, speed: 8.5 }],
  });
  const hit = checkVehicleHit(state, { x: 0, z: 1.2 });
  assert.ok(hit);
  assert.ok(hit.knockback.x < 0);
  assert.equal(hit.damage, 27); // round(10 + 8.5*2)
  // 南北逆側（z が大きい側）のキャラは逆向きに放り出される
  const hitSouth = checkVehicleHit(state, { x: 0, z: 1.9 });
  assert.ok(hitSouth.knockback.z > 0);
});

test('checkVehicleHit: 離れたキャラ・高く飛んだキャラ・非重なりには null', () => {
  const state = createTrafficState({
    vehicles: [{ id: 'east1', kind: 'sedan', laneId: 'eastbound', x: 0, speed: 9.5 }],
  });
  assert.equal(checkVehicleHit(state, { x: 20, z: 5.4 }), null, 'x が離れている');
  assert.equal(checkVehicleHit(state, { x: 0, z: -10 }), null, '別レーンの歩道');
  assert.equal(checkVehicleHit(state, { x: 0, z: 5.4, y: 1.5 }), null, 'ジャンプで屋根を越えている');
  assert.equal(checkVehicleHit(state, { x: NaN, z: 5.4 }), null, '非数値は当たらない');
  assert.equal(checkVehicleHit(null, { x: 0, z: 5.4 }), null);
  // 半径ぶんの余裕: 車端から少し外側でも radius 内なら当たる
  const edge = checkVehicleHit(state, { x: TRAFFIC_CFG.carHalfLength + 0.3, z: 5.4 });
  assert.ok(edge, 'radius 0.45 の余裕で当たる');
  const farEdge = checkVehicleHit(state, { x: TRAFFIC_CFG.carHalfLength + 0.6, z: 5.4 });
  assert.equal(farEdge, null, 'radius の外側は当たらない');
});

test('vehicleKnockback: 速度 0 でも最小の吹き飛びとダメージ 10 を返す', () => {
  const kb = vehicleKnockback({ dir: 1, speed: 0 }, 0.3);
  assert.equal(kb.damage, 10);
  assert.ok(Math.abs(kb.x - 5) < EPS);
  assert.ok(Math.abs(kb.z - 5) < EPS);
  const kbW = vehicleKnockback({ dir: -1, speed: 0 }, -0.3);
  assert.ok(kbW.x < 0 && kbW.z < 0);
});

test('ロープ配置: ファイトサークル前 x=-1.8..6.2, z=-1.45 に3本、高さが等間隔', () => {
  assert.equal(ROPE_CFG.x0, -1.8);
  assert.equal(ROPE_CFG.x1, 6.2);
  assert.ok(Math.abs((ROPE_CFG.x1 - ROPE_CFG.x0) - ROPE_CFG.length) < EPS);
  assert.equal(ROPE_CFG.z, -1.45);
  assert.equal(ROPE_CFG.heights.length, 3);
  const [h0, h1, h2] = ROPE_CFG.heights;
  assert.ok(Math.abs((h1 - h0) - (h2 - h1)) < EPS, '高さ間隔が等しい');
  assert.ok(h0 > 0.8 && h2 < 1.85, '成人キャラの腰〜胸の高さ');
});

test('createRopeSpring: 臨界減衰係数 c = 2*sqrt(k*m) で作られる', () => {
  const s = createRopeSpring();
  assert.equal(s.displacement, 0);
  assert.equal(s.velocity, 0);
  assert.ok(Math.abs(s.damping - 2 * Math.sqrt(s.stiffness * s.mass)) < EPS);
  assert.equal(s.dampingRatio, 1.0);
  const custom = createRopeSpring({ stiffness: 50, mass: 2, dampingRatio: 1.0 });
  assert.ok(Math.abs(custom.damping - 2 * Math.sqrt(50 * 2)) < EPS);
});

test('stepRopeBounce: インパルスでたわみ、臨界減衰でオーバーシュートなく 0 へ戻る', () => {
  const s = createRopeSpring();
  applyRopeImpulse(s, 4.0);
  let maxDisp = 0;
  let crossedZero = false;
  let prev = 0;
  for (let i = 0; i < 300; i++) {
    const r = stepRopeBounce(s, 1 / 60);
    maxDisp = Math.max(maxDisp, r.displacement);
    if (i > 5 && prev > 0 && r.displacement < 0) crossedZero = true;
    prev = r.displacement;
  }
  assert.ok(maxDisp > 0.1, `たわみ maxDisp=${maxDisp}`);
  assert.ok(maxDisp <= ROPE_CFG.spring.maxDeflection + EPS, '最大たわみ上限内');
  assert.equal(crossedZero, false, '臨界減衰なので逆側へ振り切らない');
  const end = stepRopeBounce(s, 1 / 60);
  assert.equal(end.settled, true);
  assert.equal(s.displacement, 0);
  assert.equal(s.velocity, 0);
});

test('stepRopeBounce: 第3引数のインパルスでも同じくたわみ、逆方向インパルスは逆へたわむ', () => {
  const s = createRopeSpring();
  stepRopeBounce(s, 0.05, 1.8);
  assert.ok(s.displacement > 0, `displacement=${s.displacement}`);
  const s2 = createRopeSpring();
  stepRopeBounce(s2, 0.05, -1.8);
  assert.ok(s2.displacement < 0, `displacement=${s2.displacement}`);
  // 巨大インパルスでも clamped される
  const s3 = createRopeSpring();
  let peak = 0;
  for (let i = 0; i < 60; i++) {
    const r = stepRopeBounce(s3, 1 / 60, i === 0 ? 60 : 0);
    peak = Math.max(peak, Math.abs(r.displacement));
  }
  assert.ok(peak <= ROPE_CFG.spring.maxDeflection + EPS, `peak=${peak}`);
});

test('applyRopeImpulse / computeRopeRebound: 反発速度は衝突方向の逆・restitution 倍', () => {
  const s = createRopeSpring();
  applyRopeImpulse(s, 3);
  applyRopeImpulse(s, -1);
  assert.equal(s.velocity, 2);
  assert.ok(Math.abs(computeRopeRebound(5) - (-5 * ROPE_CFG.spring.restitution)) < EPS);
  assert.ok(Math.abs(computeRopeRebound(-4) - (4 * ROPE_CFG.spring.restitution)) < EPS);
  assert.equal(computeRopeRebound(0), 0);
  assert.equal(computeRopeRebound(NaN), 0);
});

test('ropeHitAt: ロープ線上のキャラには近いロープを返し、範囲外は null', () => {
  const mid = ropeHitAt(2.0, -1.45, 0.4); // 胴体中心 y+0.9=1.3 = 中央ロープ
  assert.ok(mid);
  assert.equal(mid.ropeIndex, 1);
  const low = ropeHitAt(2.0, -1.45, 0.05); // 0.95 ≒ 下ロープ 0.96
  assert.ok(low);
  assert.equal(low.ropeIndex, 0);
  const high = ropeHitAt(2.0, -1.45, 0.8); // 1.7 ≒ 上ロープ 1.66
  assert.ok(high);
  assert.equal(high.ropeIndex, 2);
  // 範囲の端（柱のすぐ外）からは radius 分だけ外側まで当たる
  assert.ok(ropeHitAt(ROPE_CFG.x1 + 0.3, -1.45, 0.4));
  assert.equal(ropeHitAt(ROPE_CFG.x1 + 0.8, -1.45, 0.4), null);
  assert.equal(ropeHitAt(2.0, -0.2, 0.4), null, 'ロープから離れている');
  assert.equal(ropeHitAt(NaN, -1.45, 0.4), null);
});

test('信号サイクル: 青8秒→黄2秒→赤6秒の順で遷移し、境界とラップが正しい', () => {
  assert.equal(SIGNAL_CFG.totalDuration, 16);
  assert.deepEqual(SIGNAL_CFG.phases.map((p) => p.phase), ['green', 'amber', 'red']);
  assert.equal(signalPhaseAt(0).phase, 'green');
  assert.equal(signalPhaseAt(7.99).phase, 'green');
  assert.equal(signalPhaseAt(8).phase, 'amber');
  assert.equal(signalPhaseAt(9.99).phase, 'amber');
  assert.equal(signalPhaseAt(10).phase, 'red');
  assert.equal(signalPhaseAt(15.99).phase, 'red');
  assert.equal(signalPhaseAt(16).phase, 'green', '1周期でラップ');
  assert.equal(signalPhaseAt(16 + 8).phase, 'amber');
  assert.equal(signalPhaseAt(-1).phase, 'red', '負数も周期へ正規化');
  assert.equal(signalPhaseAt(1000).phase, signalPhaseAt(1000 % 16).phase);
  const detail = signalPhaseAt(9);
  assert.ok(Math.abs(detail.phaseTime - 1) < EPS);
  assert.ok(Math.abs(detail.remaining - 1) < EPS);
});

test('stepSignal: 状態を進めるとフェーズが時間通り遷移する', () => {
  const s = createSignalState(0);
  assert.equal(stepSignal(s, 4).phase, 'green');
  assert.equal(stepSignal(s, 5).phase, 'amber'); // t=9
  assert.equal(stepSignal(s, 3).phase, 'red'); // t=12
  assert.equal(stepSignal(s, 5).phase, 'green'); // t=17 = 1
  assert.ok(Math.abs(s.time - 17) < EPS);
  // 0 dt や非数値では進まない
  const before = s.time;
  stepSignal(s, 0);
  stepSignal(s, NaN);
  assert.equal(s.time, before);
});

test('intersectionPhasesAt: 東西と南北が同時に青にならない', () => {
  for (let t = 0; t < 64; t += 0.25) {
    const p = intersectionPhasesAt(t);
    assert.ok(['green', 'amber', 'red'].includes(p.eastWest));
    assert.ok(['green', 'amber', 'red'].includes(p.northSouth));
    assert.ok(!(p.eastWest === 'green' && p.northSouth === 'green'), `t=${t} 両方青: ${JSON.stringify(p)}`);
  }
  assert.equal(intersectionPhasesAt(0).eastWest, 'green');
  assert.equal(intersectionPhasesAt(0).northSouth, 'amber'); // +8s = 黄の終わり側
  assert.equal(intersectionPhasesAt(4).northSouth, 'red');
});

test('ネオン: 配置データが有限で北ファサード側に並び、輝度は夜間ほど高い', () => {
  assert.ok(NEON_SIGNS.length >= 4);
  for (const s of NEON_SIGNS) {
    assert.ok(Number.isFinite(s.x) && Number.isFinite(s.y) && Number.isFinite(s.z));
    assert.ok(s.w > 0 && s.h > 0);
    assert.ok(Number.isFinite(s.color));
  }
  const ids = new Set(NEON_SIGNS.map((s) => s.id));
  assert.equal(ids.size, NEON_SIGNS.length, 'id が重複しない');
  assert.ok(Math.abs(neonGlowTarget({ night: 1, hour: 22 }) - 1) < EPS);
  assert.ok(Math.abs(neonGlowTarget({ night: 0, hour: 12, sunset: 0 }) - 0) < EPS);
  const evening = neonGlowTarget({ night: 0, hour: 17.2, sunset: 0.85 });
  assert.ok(evening > 0.4 && evening < 0.7, `夕方の輝度=${evening}`);
  assert.ok(neonGlowTarget({ hour: 22, night: 0.95 }) > evening);
});

test('ドローコール予算 <= 14 を満たす', () => {
  assert.equal(CITY_LIFE_DRAW_CALL_BUDGET, 14);
  assert.ok(CITY_LIFE_DRAW_CALLS <= CITY_LIFE_DRAW_CALL_BUDGET, `drawCalls=${CITY_LIFE_DRAW_CALLS}`);
  assert.ok(CITY_LIFE_DRAW_CALLS >= 10, '車両・ロープ・信号・ネオンを描く分のコール数はある');
});
