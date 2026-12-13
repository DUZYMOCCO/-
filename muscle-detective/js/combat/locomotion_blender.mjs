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
/**
 * 微小段差（縁石等）での誤発火を防ぎ、本物のジャンプ・高所落下のみ着地モーションを発火するか判定する。
 */
export function shouldTriggerJumpLand(airTimeSec, peakFallSpeedMps) {
  return (Number(airTimeSec) || 0) >= 0.18 || (Number(peakFallSpeedMps) || 0) >= 3.2;
}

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
  // Preserve the last raw Sprint sample, not the IK/lean/inertialized result:
  // Three.PropertyMixer skips redundant writes on held keys.
  const rawSprint = bones.map(b => ({p:b.position.clone(), q:b.quaternion.clone()}));
  function saveSprint() {
    for (let i=0; i<bones.length; i++) {
      rawSprint[i].p.copy(bones[i].position);
      rawSprint[i].q.copy(bones[i].quaternion);
    }
  }
  function restoreSprint() {
    for (let i=0; i<bones.length; i++) {
      bones[i].position.copy(rawSprint[i].p);
      bones[i].quaternion.copy(rawSprint[i].q);
    }
  }
  function resetBonesToRest() {
    for (let i = 0; i < bones.length; i++) {
      bones[i].position.copy(restPositions[i]);
      bones[i].quaternion.copy(restQuaternions[i]);
    }
  }

  // 各ボーンの慣性ブレンド元姿勢（切替直前の実姿勢）と目標姿勢（新クリップ評価姿勢）
  // 旧実装は「offsets（差分クォータニオン）を姿勢に乗算」していたため、クリップが進むほど
  // 目標姿勢が変化し、合成結果が目標を追い越してオーバーシュートしていた（着地後に傾き 35°）。
  // ここでは pose-to-pose で q = slerp(prevPose, targetPose, 1 - alpha) と減衰させる。
  const prevQuats = bones.map((b) => b.quaternion.clone());   // ブレンド元（切替直前の実姿勢）
  // 直近の「正しい」描画姿勢（外部 stop() で T ポーズが一瞬混入しても汚染されない控え）
  const lastValidQuats = bones.map((b) => b.quaternion.clone());
  const inertAlpha = { x: 0, v: 0 };
  // 停止・着地遷移で生じる残留前傾（Idle の目標傾き超過分）の補正角（ラジアン）と減衰スプリング
  const trunkCorrection = { x: 0, v: 0 };
  const trunkRestTiltRad = 0.10; // 定常 Idle の骨盤→頭の傾き目安（実測 5.7° ≒ 0.10 rad）
  const tmpQ = new T.Quaternion();
  const tmpEuler = new T.Euler(0, 0, 0, 'YXZ');
  const trunkTmpA = new T.Vector3();
  const trunkTmpB = new T.Vector3();

  // セカンダリ躍動感スプリング状態
  const leanSpring = { x: 0, v: 0 };
  const pitchSpring = { x: 0, v: 0 };
  const landDipSpring = { x: 0, v: 0 };

  let currentClipName = null;
  let currentAction = null;
  let prevSpeed = 0;
  let wasOnGround = true;
  let airTime = 0;
  let peakFallSpeed = 0;
  let landTimer = 0;
  // Loco_JumpLand は「深く沈み込む着地クッション」を約 1.27 秒かけて戻すアセット
  // （実測: t=0.4s で最大 46°、t=1.0s で 13.7°、t=1.25s で 5.2° まで起き上がる）。
  // 旧実装は固定 0.24 秒で打ち切っていたため、46° のクッションの途中から Idle へ飛び、
  // 減衰が終わる前に Idle へ着地して 1〜2 フレーム 10〜35° の残留傾きが出ていた。
  // 立ち上がりきる直前（クリップの 90% ＝ 実測 8.8°）まで再生してから Idle へ渡す。
  const landClipForTiming = clipMap.get('Loco_JumpLand');
  const LAND_HOLD_SECONDS = Number.isFinite(landClipForTiming?.duration)
    ? Math.max(0.24, Math.min(landClipForTiming.duration, landClipForTiming.duration * 0.9))
    : 0.24;

  function captureInertialSnapshot() {
    for (let i = 0; i < bones.length; i++) {
      prevQuats[i].copy(bones[i].quaternion);
    }
    // 切替前の実姿勢の傾きを測っておく（残留前傾補正の仕込み量）。
    // getWorldPosition は親行列を更新するため、外部 stop() 前のこの時点で読むのが正しい。
    pendingTiltRad = measureTrunkTiltRad();
  }
  let pendingTiltRad = null;

  /** 破綻の無い最終描画姿勢を控える（外部 stop() の T ポーズで汚染させない）。 */
  function rememberValidPose() {
    for (let i = 0; i < bones.length; i++) {
      lastValidQuats[i].copy(bones[i].quaternion);
    }
  }

  /**
   * 骨盤→頭のワールド傾き（+Y からの角度、ラジアン）を実測する。
   * mixer 評価直後の姿勢に対して呼ぶ（Foot IK より前なので、骨格そのものの傾き）。
   */
  function measureTrunkTiltRad() {
    const pv = boneByName.get('pelvis');
    const hd = boneByName.get('Head');
    if (!pv || !hd) return null;
    if (typeof pv.getWorldPosition !== 'function') return null;
    pv.getWorldPosition(trunkTmpA);
    hd.getWorldPosition(trunkTmpB);
    const vx = trunkTmpB.x - trunkTmpA.x;
    const vy = trunkTmpB.y - trunkTmpA.y;
    const vz = trunkTmpB.z - trunkTmpA.z;
    const len = Math.hypot(vx, vy, vz);
    if (len < 1e-6) return null;
    const cosT = Math.max(-1, Math.min(1, vy / len));
    return Math.acos(cosT);
  }

  /**
   * 停止・着地遷移の残留前傾補正。切替フレームで「旧姿勢の傾き − Idle の目標傾き」を
   * 補正角として仕込み、臨界減衰スプリングで 0 へ戻す（0.16s でほぼ解消）。
   * 脊骨 3 本に分散して加算するため、1 本あたりの角度は小さく、見た目は自然な起き上がり。
   */
  function updateResidualTrunkCorrection(step) {
    const tc = springDamperScalar(trunkCorrection.x, trunkCorrection.v, 0, 0.08, step);
    trunkCorrection.x = tc.x;
    trunkCorrection.v = tc.v;
    return Math.max(0, Math.min(0.45, trunkCorrection.x));
  }

  /** クリップ切替時に残留前傾を測って補正角を仕込む（Idle 系のクリップのみ）。 */
  function armResidualTrunkCorrection(nextClipName, prevTiltRad) {
    const isStillClip = nextClipName === 'Loco_Idle' || nextClipName === 'Loco_JumpLand';
    if (!isStillClip || !Number.isFinite(prevTiltRad)) return;
    const excess = prevTiltRad - trunkRestTiltRad;
    // 5° 未満の差は自然な揺れの範囲なので補正しない（通常の Idle 出入りで発動させない）
    if (excess < 0.09) return;
    trunkCorrection.x = Math.max(trunkCorrection.x, Math.min(0.45, excess));
    trunkCorrection.v = 0;
  }

  // 外部（プロレス技など）のアクションを stop() した瞬間、three.js は
  // PropertyMixer.restoreOriginalState() でバインド（＝T ポーズ）姿勢へ戻す。
  // stop() より後で姿勢を読むと T ポーズを「直前の姿勢」として記録してしまい、
  // 復帰フレームに手スパン 1.4m の T ポーズが 1 フレームだけ描画される。
  // そのため「stop() する直前」の実姿勢を呼び出し側から予約取得できるようにする。
  let snapshotDirty = false;

  function switchClip(name, loopOnce = false, halflife = 0.085, force = false) {
    const clip = clipMap.get(name) || clipMap.get('Walk');
    if (!clip) return;
    if (!force && currentClipName === name) {
      // 同クリップの再選択。以前はワンショット（JumpStart / JumpLand）でも毎フレーム
      // reset() していたため、再生時刻が t=0 に固定され、かつ慣性オフセットが
      // 毎フレーム再生成されて alpha が減衰せず、着地直後の傾きが残り続けていた。
      // 再生中／終了後（clampWhenFinished）はそのまま維持する。
      return;
    }

    // 1. 切替直前のボーン姿勢をスナップショット
    //    （外部アクションの stop() 直前に呼び出し側が取得済みならそれを使う。
    //      同一フレーム内で 2 回切替が起きても、最初の「実姿勢」を保持する）
    if (!snapshotDirty) {
      captureInertialSnapshot();
      snapshotDirty = true;
    }

    // 2. 新クリップを即時セット＆Restリセット後に1フレーム分評価
    if (currentAction) currentAction.stop();
    const act = mixer.clipAction(clip);
    act.reset();
    act.setLoop(loopOnce ? T.LoopOnce : T.LoopRepeat, loopOnce ? 1 : Infinity);
    act.clampWhenFinished = loopOnce;
    act.play();
    resetBonesToRest();
    mixer.update(0.0001);
    if (name === 'Loco_Sprint') saveSprint();

    // 3. ブレンド元は prevQuats に保持済み。目標姿勢は毎フレーム mixer 評価で再計算される。
    inertAlpha.x = 1.0;
    inertAlpha.v = 0.0;
    inertAlpha.halflife = halflife;

    // 3b. 停止系クリップ（Idle / JumpLand）へ入る時だけ、旧姿勢の残留前傾を仕込む
    armResidualTrunkCorrection(name, pendingTiltRad);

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
     * 外部アクション（プロレス技・打撃コンボ）を stop() する「直前」に呼ぶ。
     * stop() はバインド（T ポーズ）姿勢を復元するため、必ずこの順序で呼ぶこと:
     *   locoBlender.beginExternalTransition();  // ← 実姿勢をここで固定
     *   tankMoveAct.stop();
     *   locoBlender.resumeFromExternalPose(0.12);
     */
    beginExternalTransition() {
      captureInertialSnapshot();
      snapshotDirty = true;
    },
    /**
     * 外部（プロレス技解放など）からロコモーションへ復帰する際、滑らかに慣性ブレンドさせる。
     */
    resumeFromExternalPose(halflife = 0.12) {
      // beginExternalTransition() を呼び忘れても T ポーズを拾わないよう、
      // 直前の有効姿勢（前フレーム終了時の姿勢）へフォールバックする。
      if (!snapshotDirty) {
        for (let i = 0; i < bones.length; i++) prevQuats[i].copy(lastValidQuats[i]);
        snapshotDirty = true;
      }
      currentClipName = null;
      currentAction = null;
      airTime = 0;
      peakFallSpeed = 0;
      landTimer = 0;
      wasOnGround = true;
      switchClip('Loco_Idle', false, halflife, true);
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

      // 着地検出 → 本物のジャンプ／高所落下（滞空 >= 0.18s または 落下速度 >= 3.2m/s）のみ
      // Loco_JumpLand ＋ 着地クッションを発火（縁石等の微小段差での誤発火を防止）
      const wasOnGroundBeforeUpdate = wasOnGround;
      if (!onGround) {
        airTime += step;
        if (vy < 0 && -vy > peakFallSpeed) peakFallSpeed = -vy;
      }
      if (!wasOnGround && onGround) {
        if (shouldTriggerJumpLand(airTime, peakFallSpeed)) {
          landTimer = speed < 0.25 ? LAND_HOLD_SECONDS : 0.24;
          landDipSpring.v = -2.4;
        }
        airTime = 0;
        peakFallSpeed = 0;
      } else if (onGround) {
        airTime = 0;
        peakFallSpeed = 0;
      }
      wasOnGround = onGround;
      if (landTimer > 0) landTimer = Math.max(0, landTimer - step);

      const targetClip = selectLocomotionState({ speed, onGround, vy, landTimer });
      // Loco_JumpLand は深いクッションから約 1.27 秒かけて立ち上がるアセット。
      // 走行中に着地してそのまま走り続ける場合は素早く Walk へ戻す（テンポ優先）が、
      // 途中で停止した場合は JumpLand を立ち上がりきる直前まで再生しないと、
      // 46° のクッションの途中で Idle へ飛んで 1〜2 フレーム 15〜20° の残留傾きが出る。
      if (currentClipName === 'Loco_JumpLand' && speed < 0.25 && landTimer <= 0) {
        const clip = clipMap.get('Loco_JumpLand');
        const t = currentAction ? currentAction.time : Infinity;
        const holdTo = Number.isFinite(clip?.duration) ? clip.duration * 0.9 : Infinity;
        if (t < holdTo) landTimer = 1e-6;
      }
      if (clipMap.has(targetClip)) {
        const isOneShot = targetClip === 'Loco_JumpStart' || targetClip === 'Loco_JumpLand';
        // 空中 → 着地の瞬間は JumpLand を必ず先頭から（クッションを飛ばさない）
        const inAirToGround = onGround && !wasOnGroundBeforeUpdate && targetClip === 'Loco_JumpLand';
        switchClip(targetClip, isOneShot, targetClip === 'Loco_JumpLand' ? 0.06 : 0.09,
          Boolean(inAirToGround || targetClip === 'Loco_JumpStart'));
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
      const isSprint = currentClipName === 'Loco_Sprint';
      if (isSprint) restoreSprint();
      else resetBonesToRest();
      mixer.update(step);
      if (isSprint) saveSprint();

      // 1. Inertialization（旧姿勢→新クリップ姿勢を alpha で減衰ブレンド）
      //    alpha=1 の切替フレームでも「直前の描画姿勢」をそのまま出せるため、
      //    Rest/T ポーズや不連続ワープが 1 フレームも描画されない。
      if (inertAlpha.x > 0.002) {
        const nextA = springDamperScalar(inertAlpha.x, inertAlpha.v, 0, inertAlpha.halflife || 0.09, step);
        inertAlpha.x = Math.max(0, nextA.x);
        inertAlpha.v = nextA.v;
        const w = Math.min(1, inertAlpha.x);
        for (let i = 0; i < bones.length; i++) {
          bones[i].quaternion.slerp(prevQuats[i], w);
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

      // 2a'. 深い着地クッションから Idle へ入る際の閉ループ補正。
      // 計測した骨盤→頭のワールド傾きが目標（約 6°）を大きく超えている間だけ、
      // 超過分に比例した起こし補正を脊骨へ足す（上限 0.3 rad、通常の Idle 揺れ
      // 4〜9° では発動しない）。跳ね返り防止のため、補正は「その場で減らす」方向に限定。
      if (currentClipName === 'Loco_Idle' || currentClipName === 'Loco_JumpLand') {
        const tiltNow = measureTrunkTiltRad();
        if (Number.isFinite(tiltNow)) {
          const excess = tiltNow - trunkRestTiltRad;
          if (excess > 0.13) {
            trunkCorrection.x = Math.min(0.32, trunkCorrection.x + excess * 0.45);
          }
        }
      }

      // 2b. 停止・着地直後の残留前傾の減衰
      // Walk/Sprint の前傾（実測 tilt 13〜15°）から Idle（同 5〜6°）へ切り替わる際、
      // 慣性ブレンドの助走として旧姿勢の前傾が残り、Idle の最初の 1〜2 フレームだけ
      // 10〜15° になる（定常 Idle は 5〜8°）。切替時に実測した超過分を脊骨 3 本へ
      // 分散して起こし、臨界減衰で 0 に戻す（1 本あたり SPINE_MAX_RAD で厳格クランプ）。
      const torsoAdd = clampAbs(pitchSpring.x * 0.35 - trunkCorrection.x * 0.85, SPINE_MAX_RAD);
      updateResidualTrunkCorrection(step);

      for (const sName of ['spine_01', 'spine_02', 'spine_03']) {
        const b = boneByName.get(sName);
        if (!b) continue;
        // ボーンごとに ±0.08 rad で厳格クランプ（前傾・横倒れ防止）
        tmpEuler.set(
          torsoAdd,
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

      // 破綻なく描画できた最終姿勢を控える（次に外部技が stop() しても T ポーズで汚さない）
      rememberValidPose();
      // 1 フレーム分の遷移が終わったので、次フレームは新しい実姿勢からスナップショットする
      snapshotDirty = false;
    },
  };
}
