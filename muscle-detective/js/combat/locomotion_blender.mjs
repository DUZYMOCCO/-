// muscle-detective/js/combat/locomotion_blender.mjs
// UE5 / Daniel Holden 式 Inertialization（慣性ブレンド）＋ 臨界減衰スプリング躍動感レイヤー。
//
// 特徴:
// - 移動（カプセル座標）とは完全分離した、見た目・アニメーション専用の軽量ランタイム。
// - クリップ切替時（Idle/Walk/Sprint/Jump/Land/プロレス技解放）のボーン姿勢差を
//   臨界減衰スプリング（Critically Damped Spring）で滑らかに減衰させ、パッと飛ぶ不自然さをゼロにする。
// - Manny-25 の多段背骨（spine_01..03）と頭部（Head）を活かし、旋回内傾・加速前傾・着地クッションを付与。
// - プロレス技再生中は自動でセカンダリ重みを 0 にし、30fps 生バウンドを一切妨げない。

const LN2 = 0.69314718056;

// --- 安全クランプ値 ---
// Manny-25 のローカル軸（Y=上, X=前）前提。背骨1本あたりのピッチ/リーンは ±0.08 rad まで。
// これを超えると前傾・横倒れが「倒れた」ように見えるため、出力段で必ず切り詰める。
const SPINE_MAX_RAD = 0.08;
// 着地クッションの骨盤沈み込みは ±0.08m まで（Manny-25 の pelvis.position.y = 上下方向）。
const PELVIS_DIP_MAX_M = 0.08;

/** NaN/Infinity を 0 に落とし、-limit..+limit へ切り詰める。 */
function clampAbs(value, limit) {
  const v = Number.isFinite(value) ? value : 0;
  return v > limit ? limit : (v < -limit ? -limit : v);
}

/**
 * Daniel Holden 式 臨界減衰スプリング（厳密解・フレームレート非依存）。
 * @returns {{ x: number, v: number }}
 */
export function springDamperScalar(x, v, goal, halflife, dt) {
  if (!Number.isFinite(dt) || dt <= 0) return { x, v };
  const hl = Math.max(1e-4, halflife);
  const y = (4.0 * LN2) / (hl * 2.0);
  const j0 = x - goal;
  const j1 = v + j0 * y;
  const eydt = Math.exp(-y * dt);
  return {
    x: eydt * (j0 + j1 * dt) + goal,
    v: eydt * (v - j1 * y * dt),
  };
}

/**
 * 移動速度・接地状態・ジャンプ状態から最適なロコモーションクリップ名を選ぶ純関数。
 */
export function selectLocomotionState({ speed = 0, onGround = true, vy = 0, landTimer = 0 } = {}) {
  if (!onGround) {
    return vy > 1.8 ? 'Loco_JumpStart' : 'Loco_JumpLoop';
  }
  if (landTimer > 0) {
    return 'Loco_JumpLand';
  }
  if (speed >= 5.0) return 'Loco_Sprint';
  if (speed >= 0.25) return 'Loco_Walk';
  return 'Loco_Idle';
}

/**
 * スケルトン上のボーン配列に対して、Inertialization（慣性ブレンド）＋ スプリング躍動感を提供するコントローラー。
 */
export function createLocomotionBlender(T, root, mixer, clipMap) {
  const bones = [];
  const boneByName = new Map();
  root.traverse((o) => {
    if (o.isBone) {
      bones.push(o);
      boneByName.set(o.name, o);
    }
  });

  // 各ボーンのバインド/Rest姿勢を保持（トラックが無いボーンへの回転・位置蓄積を構造的にゼロ化）
  const restPositions = bones.map((b) => b.position.clone());
  const restQuaternions = bones.map((b) => b.quaternion.clone());
  function resetBonesToRest() {
    for (let i = 0; i < bones.length; i++) {
      bones[i].position.copy(restPositions[i]);
      bones[i].quaternion.copy(restQuaternions[i]);
    }
  }

  // 各ボーンの慣性オフセット（角度差をクォータニオンで保持し、臨界減衰スプリングで 0 へ戻す）
  const prevQuats = bones.map((b) => b.quaternion.clone());
  const inertOffsets = bones.map(() => new T.Quaternion());
  const inertAlpha = { x: 0, v: 0 };
  const tmpQ = new T.Quaternion();
  const tmpEuler = new T.Euler(0, 0, 0, 'YXZ');
  const idQ = new T.Quaternion();

  // セカンダリ躍動感スプリング状態
  const leanSpring = { x: 0, v: 0 };
  const pitchSpring = { x: 0, v: 0 };
  const landDipSpring = { x: 0, v: 0 };

  let currentClipName = null;
  let currentAction = null;
  let prevSpeed = 0;
  let wasOnGround = true;
  let landTimer = 0;

  function captureInertialSnapshot() {
    for (let i = 0; i < bones.length; i++) {
      prevQuats[i].copy(bones[i].quaternion);
    }
  }

  function switchClip(name, loopOnce = false, halflife = 0.085) {
    const clip = clipMap.get(name) || clipMap.get('Walk');
    if (!clip) return;
    if (currentClipName === name && !loopOnce) return;

    // 1. 切替直前のボーン姿勢をスナップショット
    captureInertialSnapshot();

    // 2. 新クリップを即時セット＆Restリセット後に1フレーム分評価
    if (currentAction) currentAction.stop();
    const act = mixer.clipAction(clip);
    act.reset();
    act.setLoop(loopOnce ? T.LoopOnce : T.LoopRepeat, loopOnce ? 1 : Infinity);
    act.clampWhenFinished = loopOnce;
    act.play();
    resetBonesToRest();
    mixer.update(0.0001);

    // 3. 新姿勢と旧姿勢の差分クォータニオンを計算（q_offset = q_new^-1 * q_prev）
    for (let i = 0; i < bones.length; i++) {
      tmpQ.copy(bones[i].quaternion).invert();
      inertOffsets[i].copy(tmpQ).multiply(prevQuats[i]);
      if (inertOffsets[i].w < 0) {
        inertOffsets[i].set(-inertOffsets[i].x, -inertOffsets[i].y, -inertOffsets[i].z, -inertOffsets[i].w);
      }
    }
    inertAlpha.x = 1.0;
    inertAlpha.v = 0.0;
    inertAlpha.halflife = halflife;

    currentClipName = name;
    currentAction = act;
  }

  // 初期待機ポーズをセット
  if (clipMap.has('Loco_Idle')) {
    switchClip('Loco_Idle', false, 0.05);
  } else if (clipMap.has('Walk')) {
    switchClip('Walk', false, 0.05);
  }

  return {
    getCurrentClip: () => currentClipName,
    /**
     * 外部（プロレス技解放など）からロコモーションへ復帰する際、滑らかに慣性ブレンドさせる。
     */
    resumeFromExternalPose(halflife = 0.12) {
      captureInertialSnapshot();
      currentClipName = null;
      currentAction = null;
      switchClip('Loco_Idle', false, halflife);
    },
    /**
     * 通常移動中の1フレーム更新（mixer.update ＋ Inertialization ＋ 多段背骨スプリング躍動感）。
     */
    updateLocomotion(dt, motion = {}) {
      const step = Number.isFinite(dt) && dt > 0 ? Math.min(0.05, dt) : 0;
      const speed = Number(motion.speed) || 0;
      const onGround = motion.onGround !== false;
      const vy = Number(motion.vy) || 0;
      const turnLean = Number(motion.turnLean) || 0;

      // 着地検出 → 着地クッション（pelvis 沈み込みスプリング）＋ JumpLand クリップ
      if (!wasOnGround && onGround) {
        landTimer = 0.24;
        landDipSpring.v = -2.4;
      }
      wasOnGround = onGround;
      if (landTimer > 0) landTimer = Math.max(0, landTimer - step);

      const targetClip = selectLocomotionState({ speed, onGround, vy, landTimer });
      if (clipMap.has(targetClip)) {
        const isOneShot = targetClip === 'Loco_JumpStart' || targetClip === 'Loco_JumpLand';
        switchClip(targetClip, isOneShot, targetClip === 'Loco_JumpLand' ? 0.06 : 0.09);
      }

      // 歩行/走りの再生速度を移動速度に合わせて足滑りを抑える
      if (currentAction) {
        if (currentClipName === 'Loco_Walk') {
          currentAction.timeScale = Math.max(0.65, Math.min(1.5, speed / 3.2));
        } else if (currentClipName === 'Loco_Sprint') {
          currentAction.timeScale = Math.max(0.85, Math.min(1.4, speed / 5.8));
        } else {
          currentAction.timeScale = 1.0;
        }
      }

      // 毎フレーム Rest 姿勢へ戻してから mixer を評価（未トラックボーンの回転・沈み込み累積を防止）
      resetBonesToRest();
      mixer.update(step);

      // 1. Inertialization（慣性オフセットを臨界減衰スプリングで 0 へ戻す）
      if (inertAlpha.x > 0.002) {
        const nextA = springDamperScalar(inertAlpha.x, inertAlpha.v, 0, inertAlpha.halflife || 0.09, step);
        inertAlpha.x = Math.max(0, nextA.x);
        inertAlpha.v = nextA.v;
        for (let i = 0; i < bones.length; i++) {
          tmpQ.copy(idQ).slerp(inertOffsets[i], inertAlpha.x);
          bones[i].quaternion.multiply(tmpQ);
        }
      }

      // 2. 多段背骨（spine_01..03）＆頭部の躍動感スプリング
      const accel = (speed - prevSpeed) / Math.max(0.016, step);
      prevSpeed = speed;
      const targetPitch = Math.max(-0.14, Math.min(0.18, accel * 0.008 + (speed > 4.5 ? 0.08 : 0)));

      const ls = springDamperScalar(leanSpring.x, leanSpring.v, turnLean * 0.9, 0.09, step);
      leanSpring.x = ls.x; leanSpring.v = ls.v;

      const ps = springDamperScalar(pitchSpring.x, pitchSpring.v, targetPitch, 0.11, step);
      pitchSpring.x = ps.x; pitchSpring.v = ps.v;

      const ds = springDamperScalar(landDipSpring.x, landDipSpring.v, 0, 0.075, step);
      landDipSpring.x = ds.x; landDipSpring.v = ds.v;

      for (const sName of ['spine_01', 'spine_02', 'spine_03']) {
        const b = boneByName.get(sName);
        if (!b) continue;
        // ボーンごとに ±0.08 rad で厳格クランプ（前傾・横倒れ防止）
        tmpEuler.set(
          clampAbs(pitchSpring.x * 0.35, SPINE_MAX_RAD),
          0,
          clampAbs(leanSpring.x * 0.35, SPINE_MAX_RAD),
        );
        tmpQ.setFromEuler(tmpEuler);
        b.quaternion.multiply(tmpQ);
      }
      // 頭部の視線安定化（背骨の内傾を軽く打ち消して自然なバランスに）
      const head = boneByName.get('Head');
      if (head) {
        tmpEuler.set(
          clampAbs(-pitchSpring.x * 0.45, SPINE_MAX_RAD),
          0,
          clampAbs(-leanSpring.x * 0.55, SPINE_MAX_RAD),
        );
        tmpQ.setFromEuler(tmpEuler);
        head.quaternion.multiply(tmpQ);
      }
      // 着地クッション（pelvis をわずかに沈ませる。Manny-25 のローカル Y = 上下方向）
      const pelvis = boneByName.get('pelvis');
      if (pelvis) {
        const dip = clampAbs(landDipSpring.x * 0.25, PELVIS_DIP_MAX_M);
        if (Math.abs(dip) > 0.001) pelvis.position.y += dip;
      }
    },
  };
}
