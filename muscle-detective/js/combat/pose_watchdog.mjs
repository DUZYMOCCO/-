// muscle-detective/js/combat/pose_watchdog.mjs
// 動的ランタイム体勢ゲート（ワールド空間 Pose Watchdog）
//
// 方針:
// - これは「センサー」であり、姿勢を隠す・押し戻す・矯正するためのものではない。
//   通常プレイ（?audit=1 なし）では一切呼ばれない。?audit=1 のときだけ、毎フレームの
//   最終描画姿勢（mixer → locomotion → Foot IK → updateMatrixWorld 後）を観測し、
//   違反を { frame, state, rule, measured, limit, detail } として記録する。
// - 判定ロジック（createPoseWatchdog / evaluatePoseFrame / evaluateConvergence）は
//   Three.js 非依存の純 JS。Node の単体テストで合成破綻データを検出できる。
// - Three.js 依存は sampleWorldPoseTelemetry(T, root, meta) の 1 関数だけ。
//   T（THREE 名前空間）は引数で受け取り、import しない（locomotion_blender / foot_ik と同方式）。
//
// 5 つのワールド空間不変条件:
//   1. uprightness                 … Pelvis→Head と +Y のなす角（Idle 10° / Walk 18° / Sprint・急旋回 28°）
//   2. state_pose_contract         … Pelvis.y - groundY の帯域（0.75..1.15m）と Head.y > Pelvis.y + 0.45m
//   3. heading_and_crossover       … 骨盤・胸のワールド前方と player.yaw の乖離（45° 継続）、
//                                    直進歩行中の左右足の体軸またぎ反転（継続）
//   4. contact_and_transition_flash … 足の地面潜り込み（< groundY - 0.06m）と、
//                                    ステート境界 1 フレームの T ポーズ瞬間ワープ（hand 急変＋水平開き）
//   5. multi_cycle_convergence     … 反復シナリオ後の待機で Pelvis 高 ±0.015m / 体幹傾き ±1.5° へ収束

const DEG_PER_RAD = 180 / Math.PI;

const TRACKED_STATES = Object.freeze(['Idle', 'Walk', 'Sprint']);

export const DEFAULT_WATCHDOG_THRESHOLDS = Object.freeze({
  // 1. 体幹鉛直度（度）
  uprightnessDeg: Object.freeze({ Idle: 10, Walk: 18, Sprint: 28, rapidTurn: 28 }),
  // 2. 状態×体勢契約
  pelvisHeightM: Object.freeze({ min: 0.75, max: 1.15 }),
  headAbovePelvisM: 0.45,
  // 3. 向き整合性＆脚クロスオーバー
  headingMismatchDeg: 45,
  headingPersistFrames: 5,
  crossoverDeadbandM: 0.03,
  crossoverPersistFrames: 5,
  crossoverMinSpeed: 0.3,
  // 4. 接地＆T ポーズ遷移
  groundPenetrationM: 0.06,
  transitionHandSpanJumpM: 0.3,
  transitionHandSpanMinM: 1.1,
  // 5. 多周期ドリフト収束
  convergenceHeightM: 0.015,
  convergenceTiltDeg: 1.5,
  // Three.js 側の「前方」軸（rig 実測で確定する。既定は root の +Z）
  forwardAxis: 'z',
});

function num(value) {
  return Number.isFinite(value) ? value : null;
}

/** {x,y,z} / [x,y,z] / null を [x,y,z] に正規化する。 */
function xyz(v) {
  if (!v) return null;
  if (Array.isArray(v)) {
    if (v.length < 3) return null;
    const a = num(v[0]);
    const b = num(v[1]);
    const c = num(v[2]);
    return a === null || b === null || c === null ? null : [a, b, c];
  }
  const a = num(v.x);
  const b = num(v.y);
  const c = num(v.z);
  return a === null || b === null || c === null ? null : [a, b, c];
}

function sub(a, b) {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function dot(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function length(a) {
  return Math.hypot(a[0], a[1], a[2]);
}

function horizontalLength(a) {
  return Math.hypot(a[0], a[2]);
}

function round(value, digits = 4) {
  if (!Number.isFinite(value)) return value;
  const p = 10 ** digits;
  return Math.round(value * p) / p;
}

/**
 * Pelvis → Head ベクトルとワールド +Y 軸のなす角（度）。
 * 真上を向いていれば 0°。寝ていれば 90° に近づく。
 */
export function computeTiltDegrees(pelvis, head) {
  const p = xyz(pelvis);
  const h = xyz(head);
  if (!p || !h) return null;
  const v = sub(h, p);
  const len = length(v);
  if (len < 1e-6) return null;
  const cosT = Math.max(-1, Math.min(1, v[1] / len));
  return Math.acos(cosT) * DEG_PER_RAD;
}

/** Idle / Walk / Sprint で、その状態に許される体幹傾き上限（度）。 */
export function uprightnessLimitFor(state, thresholdSet = DEFAULT_WATCHDOG_THRESHOLDS) {
  const byState = thresholdSet.uprightnessDeg || DEFAULT_WATCHDOG_THRESHOLDS.uprightnessDeg;
  const limit = byState[state];
  return Number.isFinite(limit) ? limit : null;
}

function resolveForward(sample, forwardAxis) {
  if (!sample) return null;
  const axis = forwardAxis === 'x' ? sample.chestForwardX : sample.chestForward;
  const v = xyz(axis);
  if (!v) return null;
  const h = Math.hypot(v[0], v[2]);
  if (h < 1e-6) return null;
  return [v[0] / h, 0, v[2] / h];
}

function makeViolation(sample, rule, measured, limit, detail) {
  return {
    frame: Number.isFinite(sample?.frame) ? sample.frame : null,
    state: sample?.state ?? null,
    rule,
    measured: typeof measured === 'number' ? round(measured) : measured,
    limit: typeof limit === 'number' ? round(limit) : limit,
    detail,
  };
}

/**
 * 1 フレーム分の不変条件を判定する純関数。
 * 継続（N フレーム）で確定する heading / crossover は flags として返し、
 * 継続カウントの管理は createPoseWatchdog 側で行う。
 *
 * @returns {{ ok: boolean, violations: object[], flags: object }}
 */
export function evaluatePoseFrame(sample, prevSample = null, options = {}) {
  const th = options.thresholds || DEFAULT_WATCHDOG_THRESHOLDS;
  const violations = [];
  const flags = {
    headingMismatch: false,
    headingDeg: null,
    crossover: false,
    lateralL: null,
    lateralR: null,
    transitionSpikeM: 0,
  };
  if (!sample || !TRACKED_STATES.includes(sample.state)) {
    return { ok: true, violations, flags };
  }

  const joints = sample.joints || {};
  const pelvis = xyz(joints.pelvis);
  const head = xyz(joints.head);
  const groundY = num(sample.groundY);
  const gY = groundY === null ? 0 : groundY;

  // 1. 体幹鉛直度
  if (pelvis && head) {
    const tilt = computeTiltDegrees(pelvis, head);
    let limit = uprightnessLimitFor(sample.state, th);
    const rapidTurn = Math.abs(num(sample.turnLean) ?? 0) > 0.15;
    if (limit !== null && rapidTurn) limit = Math.max(limit, th.uprightnessDeg.rapidTurn);
    if (tilt !== null && limit !== null && tilt > limit) {
      violations.push(makeViolation(sample, 'uprightness', tilt, limit,
        `tilt:${sample.state}${rapidTurn ? ':rapid_turn' : ''}:pelvis_to_head_vs_+Y`));
    }
    flags.tiltDeg = tilt === null ? null : round(tilt);
  }

  // 2. 状態×体勢契約
  if (pelvis) {
    const pelvisHeight = pelvis[1] - gY;
    flags.pelvisHeightM = round(pelvisHeight);
    if (pelvisHeight < th.pelvisHeightM.min || pelvisHeight > th.pelvisHeightM.max) {
      violations.push(makeViolation(sample, 'state_pose_contract', pelvisHeight,
        pelvisHeight < th.pelvisHeightM.min ? th.pelvisHeightM.min : th.pelvisHeightM.max,
        'pelvis_height_above_ground'));
    }
    if (head) {
      const headAbove = head[1] - pelvis[1];
      flags.headAbovePelvisM = round(headAbove);
      if (headAbove <= th.headAbovePelvisM) {
        violations.push(makeViolation(sample, 'state_pose_contract', headAbove,
          th.headAbovePelvisM, 'head_above_pelvis'));
      }
    }
  }

  // 4a. 接地クリアランス（足の地面潜り込み）
  const footL = xyz(joints.foot_l);
  const footR = xyz(joints.foot_r);
  if (footL || footR) {
    const ys = [];
    if (footL) ys.push(footL[1]);
    if (footR) ys.push(footR[1]);
    const minFootY = Math.min(...ys);
    const clearance = minFootY - gY;
    flags.footClearanceM = round(clearance);
    if (clearance < -th.groundPenetrationM) {
      violations.push(makeViolation(sample, 'contact_and_transition_flash', clearance,
        -th.groundPenetrationM, 'foot_ground_penetration'));
    }
  }

  // 4b. ステート境界 1 フレームの T ポーズ瞬間ワープ
  if (prevSample && prevSample.state !== sample.state) {
    const handL = xyz(joints.hand_l);
    const handR = xyz(joints.hand_r);
    const prevL = xyz(prevSample.joints?.hand_l);
    const prevR = xyz(prevSample.joints?.hand_r);
    if (handL && handR && prevL && prevR) {
      const span = Math.hypot(handL[0] - handR[0], handL[2] - handR[2]);
      const jump = Math.max(horizontalLength(sub(handL, prevL)), horizontalLength(sub(handR, prevR)));
      flags.handSpanM = round(span);
      if (span > th.transitionHandSpanMinM && jump > th.transitionHandSpanJumpM) {
        flags.transitionSpikeM = round(jump);
        violations.push(makeViolation(sample, 'contact_and_transition_flash', jump,
          th.transitionHandSpanJumpM, `t_pose_flash:span=${round(span, 3)}m`));
      }
    }
  }

  // 3a. 向き整合性（胸のワールド前方 vs player.yaw）
  const fwd = resolveForward(sample, th.forwardAxis);
  const yaw = num(sample.playerYaw);
  if (fwd && yaw !== null) {
    const expectedX = Math.sin(yaw);
    const expectedZ = Math.cos(yaw);
    const d = Math.max(-1, Math.min(1, fwd[0] * expectedX + fwd[2] * expectedZ));
    const angleDeg = Math.acos(d) * DEG_PER_RAD;
    flags.headingDeg = round(angleDeg);
    if (angleDeg > th.headingMismatchDeg) flags.headingMismatch = true;

    // 3b. 脚クロスオーバー（直進歩行中に左右足が体軸の同じ側へ反転し続ける）
    const speed = num(sample.speed) ?? 0;
    if (speed >= th.crossoverMinSpeed && footL && footR && pelvis) {
      const right = [fwd[2], 0, -fwd[0]];
      const latL = dot(sub(footL, pelvis), right);
      const latR = dot(sub(footR, pelvis), right);
      flags.lateralL = round(latL);
      flags.lateralR = round(latR);
      const minAbs = Math.min(Math.abs(latL), Math.abs(latR));
      if (minAbs > th.crossoverDeadbandM && Math.sign(latL) === Math.sign(latR)) {
        flags.crossover = true;
      }
    }
  }

  return { ok: violations.length === 0, violations, flags };
}

/**
 * 反復シナリオ後の収束判定。開始前ベースラインからの Pelvis 高・体幹傾きの差を見る。
 */
export function evaluateConvergence(baseline, sample, thresholds = DEFAULT_WATCHDOG_THRESHOLDS) {
  const violations = [];
  if (!baseline || !sample) {
    violations.push({
      frame: Number.isFinite(sample?.frame) ? sample.frame : null,
      state: sample?.state ?? null,
      rule: 'multi_cycle_convergence',
      measured: null,
      limit: null,
      detail: 'missing_baseline_or_sample',
    });
    return { ok: false, violations, heightDriftM: null, tiltDriftDeg: null };
  }
  const joints = sample.joints || {};
  const pelvis = xyz(joints.pelvis);
  const head = xyz(joints.head);
  const gY = num(sample.groundY) ?? 0;
  const pelvisHeight = pelvis ? pelvis[1] - gY : null;
  const tilt = pelvis && head ? computeTiltDegrees(pelvis, head) : null;

  const heightDrift = pelvisHeight !== null && Number.isFinite(baseline.pelvisHeightM)
    ? pelvisHeight - baseline.pelvisHeightM : null;
  const tiltDrift = tilt !== null && Number.isFinite(baseline.tiltDeg)
    ? tilt - baseline.tiltDeg : null;

  if (heightDrift !== null && Math.abs(heightDrift) > thresholds.convergenceHeightM) {
    violations.push(makeViolation(sample, 'multi_cycle_convergence', heightDrift,
      thresholds.convergenceHeightM, 'pelvis_height_drift'));
  }
  if (tiltDrift !== null && Math.abs(tiltDrift) > thresholds.convergenceTiltDeg) {
    violations.push(makeViolation(sample, 'multi_cycle_convergence', tiltDrift,
      thresholds.convergenceTiltDeg, 'trunk_tilt_drift'));
  }
  return {
    ok: violations.length === 0,
    violations,
    heightDriftM: heightDrift === null ? null : round(heightDrift),
    tiltDriftDeg: tiltDrift === null ? null : round(tiltDrift),
  };
}

/**
 * フレームを順に受け取り、違反を構造化記録する Watchdog。
 * reset() はベースラインを保持する（収束判定はシナリオを跨ぐため）。
 */
export function createPoseWatchdog(options = {}) {
  const thresholds = options.thresholds || DEFAULT_WATCHDOG_THRESHOLDS;
  let lastSample = null;
  let baseline = null;
  let violations = [];
  let headingRun = 0;
  let crossoverRun = 0;

  function newStats() {
    return {
      frames: 0,
      framesByState: {},
      maxTiltDeg: 0,
      maxTiltByState: {},
      pelvisHeightMinM: null,
      pelvisHeightMaxM: null,
      minFootClearanceM: null,
      headingMaxDeg: 0,
      maxTransitionSpikeM: 0,
      violations: 0,
      violationsByRule: {},
      violationsByState: {},
    };
  }
  let stats = newStats();

  function trackStats(sample, flags, newViolations) {
    stats.frames += 1;
    const state = sample.state || 'Unknown';
    stats.framesByState[state] = (stats.framesByState[state] || 0) + 1;

    if (Number.isFinite(flags.tiltDeg)) {
      if (flags.tiltDeg > stats.maxTiltDeg) stats.maxTiltDeg = flags.tiltDeg;
      const prev = stats.maxTiltByState[state] || 0;
      if (flags.tiltDeg > prev) stats.maxTiltByState[state] = flags.tiltDeg;
    }
    if (Number.isFinite(flags.headingDeg) && flags.headingDeg > stats.headingMaxDeg) {
      stats.headingMaxDeg = flags.headingDeg;
    }
    if (Number.isFinite(flags.pelvisHeightM) && TRACKED_STATES.includes(state)) {
      if (stats.pelvisHeightMinM === null || flags.pelvisHeightM < stats.pelvisHeightMinM) {
        stats.pelvisHeightMinM = flags.pelvisHeightM;
      }
      if (stats.pelvisHeightMaxM === null || flags.pelvisHeightM > stats.pelvisHeightMaxM) {
        stats.pelvisHeightMaxM = flags.pelvisHeightM;
      }
    }
    if (Number.isFinite(flags.footClearanceM) && TRACKED_STATES.includes(state)) {
      if (stats.minFootClearanceM === null || flags.footClearanceM < stats.minFootClearanceM) {
        stats.minFootClearanceM = flags.footClearanceM;
      }
    }
    if (flags.transitionSpikeM > stats.maxTransitionSpikeM) {
      stats.maxTransitionSpikeM = flags.transitionSpikeM;
    }

    for (const v of newViolations) {
      stats.violations += 1;
      stats.violationsByRule[v.rule] = (stats.violationsByRule[v.rule] || 0) + 1;
      const vs = v.state || 'Unknown';
      stats.violationsByState[vs] = (stats.violationsByState[vs] || 0) + 1;
    }
  }

  return {
    thresholds,

    record(sample) {
      if (!sample) return { ok: true, violations: [], flags: {} };
      const result = evaluatePoseFrame(sample, lastSample, { thresholds });
      const out = [...result.violations];
      const state = sample.state;
      const tracked = TRACKED_STATES.includes(state);

      // 3a. 向き乖離の継続
      if (tracked && result.flags.headingMismatch) {
        headingRun += 1;
        if (headingRun >= thresholds.headingPersistFrames
          && (headingRun - thresholds.headingPersistFrames) % thresholds.headingPersistFrames === 0) {
          out.push(makeViolation(sample, 'heading_and_crossover', result.flags.headingDeg,
            thresholds.headingMismatchDeg,
            `heading_mismatch:chest_forward_vs_yaw:sustained=${headingRun}f`));
        }
      } else {
        headingRun = 0;
      }

      // 3b. 脚クロスオーバーの継続
      if (tracked && result.flags.crossover) {
        crossoverRun += 1;
        if (crossoverRun >= thresholds.crossoverPersistFrames
          && (crossoverRun - thresholds.crossoverPersistFrames) % thresholds.crossoverPersistFrames === 0) {
          out.push(makeViolation(sample, 'heading_and_crossover',
            Math.min(Math.abs(result.flags.lateralL ?? 0), Math.abs(result.flags.lateralR ?? 0)),
            thresholds.crossoverDeadbandM,
            `foot_crossover:both_feet_same_side_of_axis:sustained=${crossoverRun}f`));
        }
      } else {
        crossoverRun = 0;
      }

      trackStats(sample, result.flags, out);
      for (const v of out) violations.push(v);
      lastSample = sample;
      return { ok: out.length === 0, violations: out, flags: result.flags };
    },

    getViolations() {
      return violations.map((v) => ({ ...v }));
    },

    getSummary() {
      return {
        ...stats,
        framesByState: { ...stats.framesByState },
        maxTiltByState: { ...stats.maxTiltByState },
        violationsByRule: { ...stats.violationsByRule },
        violationsByState: { ...stats.violationsByState },
        baseline: baseline ? { ...baseline } : null,
        lastFrame: lastSample ? lastSample.frame : null,
        lastState: lastSample ? lastSample.state : null,
      };
    },

    getBaseline() {
      return baseline ? { ...baseline } : null;
    },

    setBaseline(sample = lastSample) {
      if (!sample) return null;
      const pelvis = xyz(sample.joints?.pelvis);
      const head = xyz(sample.joints?.head);
      const gY = num(sample.groundY) ?? 0;
      baseline = {
        frame: sample.frame ?? null,
        state: sample.state ?? null,
        pelvisHeightM: pelvis ? round(pelvis[1] - gY) : null,
        tiltDeg: pelvis && head ? round(computeTiltDegrees(pelvis, head)) : null,
      };
      return { ...baseline };
    },

    checkConvergence(sample = lastSample) {
      return evaluateConvergence(baseline, sample, thresholds);
    },

    reset() {
      lastSample = null;
      violations = [];
      headingRun = 0;
      crossoverRun = 0;
      stats = newStats();
    },

    resetAll() {
      this.reset();
      baseline = null;
    },
  };
}

/** ワールド座標のボーン名（Manny-25）。 */
export const WATCHDOG_BONE_NAMES = Object.freeze({
  pelvis: 'pelvis',
  head: 'Head',
  chest: 'spine_03',
  hand_l: 'hand_l',
  hand_r: 'hand_r',
  foot_l: 'foot_l',
  foot_r: 'foot_r',
});

/**
 * Three.js の現在の描画姿勢から、ワールド空間テレメトリを 1 サンプル抽出する。
 * 呼び出し側は「mixer.update → locomotion → Foot IK → root.updateMatrixWorld(true)」を
 * 済ませた最終姿勢で呼ぶこと（この関数も updateMatrixWorld(true) を実行する）。
 *
 * @param {object} T THREE 名前空間
 * @param {object} root tankRoot（GLB シーン）
 * @param {object} meta { frame, state, groundY, playerYaw, speed, onGround, turnLean }
 */
export function sampleWorldPoseTelemetry(T, root, meta = {}) {
  if (!root || typeof root.getObjectByName !== 'function') return null;
  if (typeof root.updateMatrixWorld === 'function') root.updateMatrixWorld(true);

  const joints = {};
  const scratch = new T.Vector3();
  for (const [key, boneName] of Object.entries(WATCHDOG_BONE_NAMES)) {
    const bone = root.getObjectByName(boneName);
    if (!bone) {
      joints[key] = null;
      continue;
    }
    bone.getWorldPosition(scratch);
    joints[key] = [scratch.x, scratch.y, scratch.z];
  }

  const chest = root.getObjectByName(WATCHDOG_BONE_NAMES.chest);
  let chestForward = null;
  let chestForwardX = null;
  if (chest) {
    const q = new T.Quaternion();
    chest.getWorldQuaternion(q);
    const zAxis = new T.Vector3(0, 0, 1).applyQuaternion(q);
    zAxis.y = 0;
    if (zAxis.lengthSq() > 1e-10) {
      zAxis.normalize();
      chestForward = { x: zAxis.x, y: 0, z: zAxis.z };
    }
    const xAxis = new T.Vector3(1, 0, 0).applyQuaternion(q);
    xAxis.y = 0;
    if (xAxis.lengthSq() > 1e-10) {
      xAxis.normalize();
      chestForwardX = { x: xAxis.x, y: 0, z: xAxis.z };
    }
  }

  let handSpanM = null;
  if (joints.hand_l && joints.hand_r) {
    handSpanM = Math.hypot(
      joints.hand_l[0] - joints.hand_r[0],
      joints.hand_l[2] - joints.hand_r[2],
    );
  }

  return {
    frame: Number.isFinite(meta.frame) ? meta.frame : null,
    time: Number.isFinite(meta.time) ? meta.time : null,
    state: meta.state ?? 'Idle',
    groundY: Number.isFinite(meta.groundY) ? meta.groundY : 0,
    playerYaw: Number.isFinite(meta.playerYaw) ? meta.playerYaw : 0,
    speed: Number.isFinite(meta.speed) ? meta.speed : 0,
    onGround: meta.onGround !== false,
    turnLean: Number.isFinite(meta.turnLean) ? meta.turnLean : 0,
    joints,
    chestForward,
    chestForwardX,
    handSpanM,
  };
}
