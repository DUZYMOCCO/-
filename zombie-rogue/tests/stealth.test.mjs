import test from 'node:test';
import assert from 'node:assert/strict';
import {
  STEALTH_CFG,
  PATROL_CFG,
  canSeePlayer,
  alertNoise,
  stepStealth,
  findStealthTarget,
  tryStealthKill,
} from '../js/stealth.mjs';

const angDiff = (a, b) => {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
};

const makeZ = (over = {}) => ({ x: 0, z: 0, yaw: 0, alive: true, alerted: false, aware: 0, smokeT: 0, state: 'walk', ...over });

// 決定的な乱数（0..1）
function lcg(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

test('vision cone detects standing player in front but misses behind or outside sneak range', () => {
  // yaw = 0 -> facing -z
  const z = { x: 0, z: 0, yaw: 0, alive: true };
  assert.equal(canSeePlayer(z, { x: 0, z: -10, sneaking: false }), true);
  assert.equal(canSeePlayer(z, { x: 0, z: -10, sneaking: true }), false); // > 7m while sneaking
  assert.equal(canSeePlayer(z, { x: 0, z: -5, sneaking: true }), true);
  assert.equal(canSeePlayer(z, { x: 0, z: 6, sneaking: false }), false); // behind > senseDist
  assert.equal(canSeePlayer(z, { x: 0, z: 2.5, sneaking: false }), true); // running close behind
  assert.equal(canSeePlayer(z, { x: 0, z: 2.5, sneaking: true }), false); // sneaking behind stays hidden
  // Blocked by wall
  assert.equal(canSeePlayer(z, { x: 0, z: -5, sneaking: false }, () => false), false);
});

test('stepStealth keeps unaware zombies wandering and alerts them on sight or noise', () => {
  const z1 = { x: 0, z: 0, yaw: 0, alive: true, alerted: false, aware: 0, smokeT: 0 };
  const z2 = { x: 20, z: 0, yaw: 0, alive: true, alerted: false, aware: 0, smokeT: 0 };

  const s1 = stepStealth([z1, z2], { x: 0, z: 10, sneaking: true }, 0.5);
  assert.equal(s1.alerted, 0);
  assert.equal(s1.unaware, 2);
  assert.ok(z1.smokeT > 0);

  // Move into z1's frontal vision
  const s2 = stepStealth([z1, z2], { x: 0, z: -6, sneaking: false }, 0.5);
  assert.equal(z1.alerted, true);
  assert.equal(s2.newlyAlerted.length, 1);
  assert.equal(z2.alerted, false);

  // Noise alerts z2 within radius
  const n = alertNoise([z1, z2], { x: 10, z: 0 }, 15);
  assert.equal(n, 1);
  assert.equal(z2.alerted, true);

  // Moving far away out of sight eventually drops alert
  stepStealth([z1], { x: 0, z: 40, sneaking: true }, STEALTH_CFG.loseDelay + 0.5);
  assert.equal(z1.alerted, false);
});

test('hiding behind cover at close range drops alert after loseDelay', () => {
  const z = makeZ({ alerted: true, aware: 1 });
  const hidden = { x: 0, z: -3, sneaking: true }; // 3m 先で視線が遮断されている
  const blocked = () => false;
  stepStealth([z], hidden, STEALTH_CFG.loseDelay - 0.5, { lineClear: blocked });
  assert.equal(z.alerted, true, 'まだ隠れ切れていない間は警戒が続く');
  stepStealth([z], hidden, 0.6, { lineClear: blocked });
  assert.equal(z.alerted, false, '一定時間隠れ切れたら距離によらず警戒が解ける');
});

test('stealth kill targets unaware zombie from behind and skips alerted ones', () => {
  const unawareZ = { x: 0, z: 0, yaw: 0, alive: true, alerted: false };
  const alertedZ = { x: 0, z: 1, yaw: 0, alive: true, alerted: true };

  // Behind unawareZ (+z side when yaw=0 faces -z)
  const target = findStealthTarget([alertedZ, unawareZ], { x: 0, z: 2.0, sneaking: true });
  assert.equal(target, unawareZ);

  const kill = tryStealthKill([alertedZ, unawareZ], { x: 0, z: 2.0, sneaking: true });
  assert.ok(kill);
  assert.equal(kill.target, unawareZ);
  assert.equal(kill.quiet, true);
  assert.ok(kill.damage >= 999);

  // Cannot stealth-kill when all nearby enemies are alerted
  assert.equal(tryStealthKill([alertedZ], { x: 0, z: 1.5, sneaking: true }), null);
});

// --- 巡回（パトロール）移動 -------------------------------------------------

const FAR_PLAYER = { x: 0, z: 400, sneaking: true };

// 原作の smokeT 徘徊と同じく「必ず前進する」動きを模す
function walkFrames(z, frames, { dt = 1 / 30, speed = 1.8, player = FAR_PLAYER, rng } = {}) {
  for (let i = 0; i < frames; i++) {
    z.yaw += Math.sin((z.t = (z.t || 0) + dt) * 1.3) * dt * 1.6; // 原作の蛇行
    z.x += -Math.sin(z.yaw) * speed * dt;
    z.z += -Math.cos(z.yaw) * speed * dt;
    stepStealth([z], player, dt, rng ? { rng } : {});
  }
}

test('unaware enemy patrols toward a waypoint with a stable heading (no drunken wobble)', () => {
  const z = makeZ({ yaw: 0 });
  const rng = lcg(42);
  stepStealth([z], FAR_PLAYER, 1 / 30, { rng });

  const p = z.patrol;
  assert.ok(p, 'patrol state should be created');
  for (const k of ['anchorX', 'anchorZ', 'tx', 'tz', 'pauseT', 'stuckT']) {
    assert.ok(Number.isFinite(p[k]), `patrol.${k} should be a finite number`);
  }
  const firstDist = Math.hypot(p.tx - z.x, p.tz - z.z);
  assert.ok(firstDist >= 1.5 && firstDist <= PATROL_CFG.maxDist + 0.5, `first waypoint ${firstDist}`);

  // 初回の目標点は現在の向きの前方 ±35° 以内（その場で 180° 反転しない）
  const firstWant = Math.atan2(-(p.tx - z.x), -(p.tz - z.z));
  assert.ok(Math.abs(angDiff(firstWant, 0)) <= PATROL_CFG.firstSpread + 1e-6, `first heading ${firstWant}`);

  // フレームを進めて、向きが目標方向へ滑らかに収束し続けるか（原作の sin 蛇行で振り回されない）
  const dt = 1 / 30;
  const maxStep = PATROL_CFG.turnSpeed * dt + 1e-9;
  let maxYawStep = 0;
  let prevYaw = z.yaw;
  let prevOff = Infinity;
  let movingFrames = 0;
  for (let i = 0; i < 200; i++) {
    walkFrames(z, 1, { dt, speed: 1.8, rng });
    const dy = Math.abs(angDiff(z.yaw, prevYaw));
    maxYawStep = Math.max(maxYawStep, dy);
    prevYaw = z.yaw;
    const p2 = z.patrol;
    if (p2.pauseT > 0 || Math.hypot(p2.tx - z.x, p2.tz - z.z) <= PATROL_CFG.arriveDist) continue;
    const want = Math.atan2(-(p2.tx - z.x), -(p2.tz - z.z));
    const off = Math.abs(angDiff(z.yaw, want));
    // 目標方向からは絶対に振れていかない（蛇行なら符号が交互に反転する）
    assert.ok(off <= prevOff + 1e-9, `frame ${i}: heading drifted away from the waypoint (${off} > ${prevOff})`);
    prevOff = off;
    if (movingFrames > 15) assert.ok(off < 1e-6, `frame ${i}: heading should settle on the waypoint, off by ${off}`);
    movingFrames++;
  }
  assert.ok(movingFrames > 60, `should have walked for a while, got ${movingFrames} moving frames`);
  // 毎フレームの向き変動は旋回上限内。蛇行していれば正弦波が積み上がって大きく振れる。
  assert.ok(maxYawStep <= maxStep, `yaw must not jump beyond the turn rate, got ${maxYawStep}`);
  const travelled = Math.hypot(z.x, z.z);
  assert.ok(travelled > 3, `enemy should actually walk, travelled ${travelled}`);
});

test('patrol holds still at the waypoint, then picks a new one', () => {
  const z = makeZ({ yaw: 0 });
  const rng = lcg(7);
  const dt = 1 / 30;
  stepStealth([z], FAR_PLAYER, dt, { rng });

  let arrivedAt = -1;
  for (let i = 0; i < 900; i++) {
    walkFrames(z, 1, { dt, speed: 2.4, rng });
    if (z.patrol.pauseT > 0) { arrivedAt = i; break; }
  }
  assert.ok(arrivedAt >= 0, 'enemy should reach its waypoint and pause');
  assert.ok(z.patrol.pauseT >= PATROL_CFG.pauseMin - 1e-9, `pauseT ${z.patrol.pauseT}`);
  assert.equal(z.state, 'idle');

  // 立ち止まり中は位置が保たれる（原作の強制前進を打ち消す）
  const holdX = z.patrol.holdX, holdZ = z.patrol.holdZ;
  assert.ok(Math.hypot(z.x - holdX, z.z - holdZ) < 0.5);
  const yaw0 = z.yaw;
  for (let i = 0; i < 30; i++) walkFrames(z, 1, { dt, speed: 1.8, rng });
  assert.ok(Math.hypot(z.x - holdX, z.z - holdZ) < 0.12, `should stay put, drifted ${Math.hypot(z.x - holdX, z.z - holdZ)}`);
  assert.ok(Math.abs(angDiff(z.yaw, yaw0)) < 0.25, 'should keep a steady gaze while stopped');
  assert.equal(z.state, 'idle');

  // 立ち止まりが明けたら次の目標点へ歩き出す
  const oldTx = z.patrol.tx, oldTz = z.patrol.tz;
  let resumed = false;
  for (let i = 0; i < 300; i++) {
    walkFrames(z, 1, { dt, speed: 2.4, rng });
    if (z.patrol.pauseT <= 0) { resumed = true; break; }
  }
  assert.ok(resumed, 'pause should expire');
  assert.ok(Math.hypot(z.patrol.tx - oldTx, z.patrol.tz - oldTz) > 0.5, 'a new waypoint should be chosen');
});

test('enemy stuck on an obstacle for 1.2s picks a different waypoint', () => {
  const z = makeZ({ yaw: 0 });
  const rng = lcg(11);
  const dt = 1 / 30;
  stepStealth([z], FAR_PLAYER, dt, { rng });
  const p = z.patrol;
  const tx0 = p.tx, tz0 = p.tz;
  // 初期目標点は遠いので「到着」判定には入らない
  assert.ok(Math.hypot(tx0 - z.x, tz0 - z.z) > PATROL_CFG.arriveDist);

  // まったく動けない状態を 1.2s 以上続ける
  const frames = Math.ceil((PATROL_CFG.stuckLimit + 0.5) / dt);
  for (let i = 0; i < frames; i++) stepStealth([z], FAR_PLAYER, dt, { rng });

  assert.ok(Math.hypot(p.tx - tx0, p.tz - tz0) > 0.5, 'waypoint should be rerolled when stuck');
  assert.ok(p.stuckT < PATROL_CFG.stuckLimit, `stuckT should reset, got ${p.stuckT}`);
  assert.ok(Math.hypot(p.tx - z.x, p.tz - z.z) > PATROL_CFG.arriveDist);
});

test('alerting an enemy cancels its patrol pause and hands it to normal pursuit', () => {
  const z = makeZ({ yaw: 0 });
  const rng = lcg(3);
  const dt = 1 / 30;
  stepStealth([z], FAR_PLAYER, dt, { rng });
  z.patrol.pauseT = 2;

  alertNoise([z], { x: 0, z: 0 }, 5);
  stepStealth([z], { x: 0, z: 30, sneaking: true }, dt, { rng });
  assert.equal(z.alerted, true);
  assert.equal(z.patrol.pauseT, 0);
});

test('stepStealth tolerates a lightweight mock with only x/z/yaw', () => {
  const mock = { x: 3, z: -4, yaw: 1.1 };
  const res = stepStealth([mock], { x: 0, z: 0, sneaking: true }, 0.2);
  assert.equal(res.unaware, 1);
  assert.ok(mock.smokeT > 0);
  assert.ok(Number.isFinite(mock.yaw));
  assert.ok(Number.isFinite(mock.x) && Number.isFinite(mock.z));
  assert.ok(mock.patrol && Number.isFinite(mock.patrol.tx));

  // 壊れた値でも落ちない
  const bad = { x: NaN, z: 0, yaw: NaN };
  assert.equal(stepStealth([bad], null, 0.2).unaware, 1);
  assert.equal(stepStealth([null, undefined, { alive: false }], null, 0.2).unaware, 0);
});

test('patrol never turns the enemy around in the first frame (stealth kill stays possible)', () => {
  // 背後から近づいても、初回フレームで 180° 反転して発見しないこと
  for (let seed = 1; seed <= 24; seed++) {
    const z = makeZ({ yaw: 0 });
    stepStealth([z], { x: 0, z: 2.0, sneaking: true }, 0.3, { rng: lcg(seed) });
    assert.ok(Math.abs(angDiff(z.yaw, 0)) <= PATROL_CFG.firstSpread + 1e-6, `seed ${seed}: yaw ${z.yaw}`);
    assert.equal(z.alerted, false, `seed ${seed} should stay unaware`);
  }
});

