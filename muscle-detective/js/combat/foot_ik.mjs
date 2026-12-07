// muscle-detective/js/combat/foot_ik.mjs
// 移動（カプセル座標）とは完全分離した、見た目専用の軽量 Two-Bone Foot IK（ポストプロセス）。
//
// 方針:
// - カプセル座標・物理には一切触らない。アニメーション再生後（mixer.update の後）に
//   1フレーム1回だけ呼ばれる想定で、pelvis をわずかに下げ、thigh / calf の回転を
//   解析解（余弦定理）で微調整し、階段・縁石の段差に足裏を接地して見せるだけ。
// - プロレス技再生中（enabled = false）・空中（!onGround）・高速移動（speed >= 5.5）では
//   ウェイトを臨界減衰スプリングで滑らかに 0 へ落とすため、受け手バウンドや技ポーズに干渉しない。
// - レイキャストは不要。接地高さは呼び出し側が渡す sampleHeightFn（既存の
//   sampleWalkableHeight(x, z, currentY) をそのまま渡せる）で左右2回だけサンプルする。
// - 純関数（solveTwoBoneIKAngles / computeFootIKTargets）は Three.js 非依存で Node テスト可能。
//   ランタイム側も T（THREE 名前空間）を引数で受け取るだけで import しない
//   （js/combat/locomotion_blender.mjs と同じ方式）。
//
// 呼び出し契約:
//   createPostProcessFootIK(THREE, root, sampleWalkableHeight) で生成し、
//   mixer.update(dt) の直後（アニメーションがボーン姿勢を再設定した後）に
//   apply(dt, { actorY, onGround, speed, enabled }) をフレームごとに1回呼ぶ。
//   pelvis.position.y への加算は mixer が毎フレーム姿勢を上書きする前提
//   （locomotion_blender の着地クッションと同じ約束事）。
//
// 回転軸について:
//   膝の屈曲軸は決め打ちせず、現在の thigh -> calf 方向の外積から毎フレーム導出する
//   （キャラクターの向きや脚の左右に依存しない）。脚がほぼ真っ直ぐで軸が定まらないときは
//   ball ボーン（爪先）の方向から前方向を求めて軸を決める最終フォールバックを持つ。
//   hip 側の正負は options.hipAngleSign / kneeAngleSign（既定 -1 / +1）で反転可能。

const LN2 = 0.69314718056;
const DEFAULT_UPPER_LEN = 0.42;
const DEFAULT_LOWER_LEN = 0.42;
const DEFAULT_MIN_KNEE_BEND_RAD = 0.05;
const DEFAULT_MAX_PELVIS_DROP = 0.22;
const DEFAULT_WEIGHT_HALFLIFE = 0.09;
const DEFAULT_MAX_KNEE_DELTA_RAD = 0.9;
const DEFAULT_MAX_HIP_DELTA_RAD = 0.35;
const WEIGHT_EPSILON = 0.001;

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function finiteOr(value, fallback) {
  return Number.isFinite(value) ? value : fallback;
}

// -0 を +0 に正規化する（平坦地で pelvisDrop === 0 を Object.is でも満たすため）。
function normalizeZero(value) {
  return value === 0 ? 0 : value;
}

function sanitizeLength(value, fallback) {
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

function sanitizeMinKneeBend(value) {
  if (!Number.isFinite(value)) return DEFAULT_MIN_KNEE_BEND_RAD;
  return clamp(value, 0, Math.PI - 1e-6);
}

/**
 * Two-Bone IK の解析解（余弦定理）。
 *
 * hipToTargetDist を [|upperLen-lowerLen|, minKneeBendRad を満たす最大距離] に
 * クランプしてから角度を求めるため、膝の逆折れ（kneeBendRad < minKneeBendRad）は
 * 絶対に起こらない。非有限・不正な入力でも必ず有限の解を返す（NaN を出さない）。
 *
 * @param {number} hipToTargetDist 腰から足ターゲットまでの距離
 * @param {number} upperLen 大腿（thigh）の長さ
 * @param {number} lowerLen 脛（calf）の長さ
 * @param {number} [minKneeBendRad=0.05] 最小の膝曲げ角。0 = 完全な直線が許され、
 *   正の値ではその分だけ常に曲がった状態を保つ（直線付近のフリップ・逆折れ防止）。
 * @returns {{
 *   hipAngleRad: number,      // 腰->ターゲット線と大腿のなす角
 *   kneeBendRad: number,      // 膝の曲げ角（0 = 直線、大きいほど曲がる。minKneeBendRad 以上）
 *   kneeInteriorRad: number,  // 膝の内角（直線で PI）
 *   clampedDist: number,      // クランプ後に実際に解いた距離
 *   isClamped: boolean,       // クランプが効いたか
 * }}
 */
export function solveTwoBoneIKAngles(
  hipToTargetDist,
  upperLen,
  lowerLen,
  minKneeBendRad = DEFAULT_MIN_KNEE_BEND_RAD,
) {
  const l1 = sanitizeLength(upperLen, DEFAULT_UPPER_LEN);
  const l2 = sanitizeLength(lowerLen, DEFAULT_LOWER_LEN);
  const minBend = sanitizeMinKneeBend(minKneeBendRad);
  // NaN の距離は「真っ直ぐ側」として扱い、下のクランプで必ず有限の解に落とす。
  const rawDist = Number.isFinite(hipToTargetDist) ? hipToTargetDist : l1 + l2;

  // kneeBend = minBend (PI - 内角) に対応する最大距離:
  //   d^2 = l1^2 + l2^2 - 2*l1*l2*cos(PI - minBend) = l1^2 + l2^2 + 2*l1*l2*cos(minBend)
  const maxDist = Math.sqrt(Math.max(0, l1 * l1 + l2 * l2 + 2 * l1 * l2 * Math.cos(minBend)));
  const minDist = Math.abs(l1 - l2);
  const clampedDist = clamp(rawDist, minDist, maxDist);

  let hipAngleRad = 0;
  let kneeInteriorRad = Math.PI - minBend;
  if (clampedDist > 1e-9) {
    kneeInteriorRad = Math.acos(clamp((l1 * l1 + l2 * l2 - clampedDist * clampedDist) / (2 * l1 * l2), -1, 1));
    hipAngleRad = Math.acos(clamp((l1 * l1 + clampedDist * clampedDist - l2 * l2) / (2 * l1 * clampedDist), -1, 1));
  }

  // クランプ後も浮動小数誤差で minBend を割らないよう最終保証する。
  let kneeBendRad = Math.PI - kneeInteriorRad;
  if (kneeBendRad < minBend) kneeBendRad = minBend;
  kneeInteriorRad = Math.PI - kneeBendRad;

  return {
    hipAngleRad: finiteOr(hipAngleRad, 0),
    kneeBendRad: finiteOr(kneeBendRad, minBend),
    kneeInteriorRad: finiteOr(kneeInteriorRad, Math.PI - minBend),
    clampedDist: finiteOr(clampedDist, maxDist),
    isClamped: clampedDist !== rawDist,
  };
}

/**
 * 左右の地面高さから骨盤の下げ量と足ターゲット高さを計算する純関数。
 *
 * actorY はカプセルの接地基準高さ（play_v2.html の player.y）。
 * - leftOffsetY / rightOffsetY: actorY 基準の生オフセット（地面高さ - actorY）。
 * - pelvisDrop: 骨盤の下げ量（<= 0、下限 -maxPelvisDrop）。下げ量は
 *   「段差の半分（低い足へ半分寄せる）」と「actorY 基準で低い足に届く量」のうち
 *   大きい方を取り、最大値でクランプする。平坦地では必ず 0。
 * - leftEffectiveOffsetY / rightEffectiveOffsetY: pelvisDrop 適用後の基準
 *   （actorY + pelvisDrop）から見た各足の接地高さ。高い側の足は正（上げて曲げる）、
 *   低い側に pelvis が寄った場合は 0 になる。ランタイムの脚ごとの伸縮量はこの値で決まる。
 *
 * @param {number} leftGroundY 左足下の地面高さ
 * @param {number} rightGroundY 右足下の地面高さ
 * @param {number} actorY カプセルの基準高さ
 * @param {number} [maxPelvisDrop=0.22] 骨盤下げ量の上限（m）
 * @returns {{
 *   pelvisDrop: number, leftOffsetY: number, rightOffsetY: number,
 *   leftEffectiveOffsetY: number, rightEffectiveOffsetY: number,
 *   leftTargetY: number, rightTargetY: number, heightDiffY: number,
 *   maxPelvisDrop: number,
 * }}
 */
export function computeFootIKTargets(leftGroundY, rightGroundY, actorY, maxPelvisDrop = DEFAULT_MAX_PELVIS_DROP) {
  const baseY = finiteOr(actorY, 0);
  const leftY = finiteOr(leftGroundY, baseY);
  const rightY = finiteOr(rightGroundY, baseY);
  const maxDrop = Number.isFinite(maxPelvisDrop) ? Math.max(0, maxPelvisDrop) : DEFAULT_MAX_PELVIS_DROP;

  const lowY = Math.min(leftY, rightY);
  const heightDiffY = Math.abs(leftY - rightY);

  // 下げ量候補: 低い足へ少なくとも段差の半分寄せ、かつ actorY 基準で低い足に届く量を確保。
  const dropCandidate = Math.min(0, lowY - baseY, -heightDiffY / 2);
  const pelvisDrop = normalizeZero(clamp(dropCandidate, -maxDrop, 0));

  return {
    pelvisDrop,
    leftOffsetY: normalizeZero(leftY - baseY),
    rightOffsetY: normalizeZero(rightY - baseY),
    leftEffectiveOffsetY: normalizeZero(leftY - (baseY + pelvisDrop)),
    rightEffectiveOffsetY: normalizeZero(rightY - (baseY + pelvisDrop)),
    leftTargetY: leftY,
    rightTargetY: rightY,
    heightDiffY: normalizeZero(heightDiffY),
    maxPelvisDrop: maxDrop,
  };
}

const LN2_LOCAL = LN2;

/**
 * Daniel Holden 式 臨界減衰スプリング（厳密解・フレームレート非依存）。
 * locomotion_blender.mjs の springDamperScalar と同じ式。ウェイト用に内部で使う。
 */
function springDamperScalar(x, v, goal, halflife, dt) {
  if (!Number.isFinite(dt) || dt <= 0) return { x, v };
  const hl = Math.max(1e-4, halflife);
  const y = (4.0 * LN2_LOCAL) / (hl * 2.0);
  const j0 = x - goal;
  const j1 = v + j0 * y;
  const eydt = Math.exp(-y * dt);
  return {
    x: eydt * (j0 + j1 * dt) + goal,
    v: eydt * (v - j1 * y * dt),
  };
}

export const FOOT_IK_BONE_NAMES = Object.freeze([
  'pelvis', 'thigh_l', 'calf_l', 'foot_l', 'ball_l', 'thigh_r', 'calf_r', 'foot_r', 'ball_r',
]);

/**
 * 見た目専用ポストプロセス Foot IK コントローラーを生成する。
 *
 * @param {object} T THREE 名前空間（Vector3 / Quaternion を使う）
 * @param {object} root スケルトンを含むルート（traverse で Manny-25 ボーンを自動取得する）
 * @param {(x:number, z:number, currentY:number)=>number} sampleHeightFn
 *   左右足位置の地面高さを返す関数。既存の sampleWalkableHeight をそのまま渡せる。
 * @param {object} [options]
 * @param {number} [options.maxPelvisDrop=0.22]
 * @param {number} [options.minKneeBendRad=0.05]
 * @param {number} [options.weightHalflife=0.09] ウェイトスプリングの半減期（秒）
 * @param {number} [options.upperLen] 大腿長の上書き（省略時は生成時の実測）
 * @param {number} [options.lowerLen] 脛長の上書き（省略時は生成時の実測）
 * @param {number} [options.maxKneeDeltaRad=0.9] 1フレームで加える膝曲げ変化の上限
 * @param {number} [options.maxHipDeltaRad=0.35] 1フレームで加える腰角変化の上限
 * @param {number} [options.hipAngleSign=-1] 腰角変化の符号（軸は外積から自動導出）
 * @param {number} [options.kneeAngleSign=1] 膝角変化の符号
 * @returns {{
 *   apply(dt:number, opts?:{actorY?:number,onGround?:boolean,speed?:number,enabled?:boolean}): object,
 *   getWeight(): number, getLastTargets(): object|null, getBones(): object, reset(): void,
 * }}
 */
export function createPostProcessFootIK(T, root, sampleHeightFn, options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  const maxPelvisDrop = Number.isFinite(opts.maxPelvisDrop) ? Math.max(0, opts.maxPelvisDrop) : DEFAULT_MAX_PELVIS_DROP;
  const minKneeBendRad = sanitizeMinKneeBend(opts.minKneeBendRad);
  const weightHalflife = Number.isFinite(opts.weightHalflife) && opts.weightHalflife > 0
    ? Math.max(1e-4, opts.weightHalflife) : DEFAULT_WEIGHT_HALFLIFE;
  const maxKneeDeltaRad = Number.isFinite(opts.maxKneeDeltaRad) && opts.maxKneeDeltaRad >= 0
    ? opts.maxKneeDeltaRad : DEFAULT_MAX_KNEE_DELTA_RAD;
  const maxHipDeltaRad = Number.isFinite(opts.maxHipDeltaRad) && opts.maxHipDeltaRad >= 0
    ? opts.maxHipDeltaRad : DEFAULT_MAX_HIP_DELTA_RAD;
  const hipAngleSign = Number.isFinite(opts.hipAngleSign) ? Math.sign(opts.hipAngleSign) : -1;
  const kneeAngleSign = Number.isFinite(opts.kneeAngleSign) ? Math.sign(opts.kneeAngleSign) : 1;
  const upperLenOverride = sanitizeLength(opts.upperLen, NaN);
  const lowerLenOverride = sanitizeLength(opts.lowerLen, NaN);

  const hasThree = Boolean(T && T.Vector3 && T.Quaternion);

  // Manny-25 ボーンを自動取得（traverse 優先、欠けたものは getObjectByName で補う）。
  const boneByName = new Map();
  if (root && typeof root.traverse === 'function') {
    root.traverse((o) => {
      if (o && o.isBone && o.name) boneByName.set(o.name, o);
    });
  }
  if (root && typeof root.getObjectByName === 'function') {
    for (const name of FOOT_IK_BONE_NAMES) {
      if (!boneByName.has(name)) {
        const found = root.getObjectByName(name);
        if (found) boneByName.set(name, found);
      }
    }
  }
  const getBone = (name) => boneByName.get(name) || null;

  // 計算用テンポラリ（毎フレームのアロケーションを避ける）。
  const tmpHipW = hasThree ? new T.Vector3() : null;
  const tmpKneeW = hasThree ? new T.Vector3() : null;
  const tmpFootW = hasThree ? new T.Vector3() : null;
  const tmpBallW = hasThree ? new T.Vector3() : null;
  const tmpThighDir = hasThree ? new T.Vector3() : null;
  const tmpCalfDir = hasThree ? new T.Vector3() : null;
  const tmpAxis = hasThree ? new T.Vector3() : null;
  const tmpFallback = hasThree ? new T.Vector3() : null;
  const tmpParentQ = hasThree ? new T.Quaternion() : null;
  const tmpRootQ = hasThree ? new T.Quaternion() : null;
  const tmpWorldQ = hasThree ? new T.Quaternion() : null;
  const tmpLocalQ = hasThree ? new T.Quaternion() : null;

  function measureLen(a, b, fallback) {
    if (!hasThree || !a || !b || typeof a.getWorldPosition !== 'function' || typeof b.getWorldPosition !== 'function') {
      return fallback;
    }
    a.getWorldPosition(tmpHipW);
    b.getWorldPosition(tmpKneeW);
    const d = tmpHipW.distanceTo(tmpKneeW);
    return Number.isFinite(d) && d > 0.01 ? d : fallback;
  }

  // 生成時の rest 姿勢で脚の長さを実測する（上書き指定があればそちらを優先）。
  if (hasThree && root && typeof root.updateMatrixWorld === 'function') {
    try { root.updateMatrixWorld(true); } catch { /* 実測失敗時はフォールバック長で続行 */ }
  }

  function makeLeg(side, thighName, calfName, footName, ballName) {
    const thigh = getBone(thighName);
    const calf = getBone(calfName);
    const foot = getBone(footName);
    return {
      side,
      thigh,
      calf,
      foot,
      ball: getBone(ballName),
      upperLen: Number.isFinite(upperLenOverride)
        ? upperLenOverride : measureLen(thigh, calf, DEFAULT_UPPER_LEN),
      lowerLen: Number.isFinite(lowerLenOverride)
        ? lowerLenOverride : measureLen(calf, foot, DEFAULT_LOWER_LEN),
    };
  }

  const leftLeg = makeLeg('left', 'thigh_l', 'calf_l', 'foot_l', 'ball_l');
  const rightLeg = makeLeg('right', 'thigh_r', 'calf_r', 'foot_r', 'ball_r');
  const pelvis = getBone('pelvis');

  const weightSpring = { x: 0, v: 0 };
  let lastTargets = null;

  /**
   * 膝の屈曲軸（単位ベクトル）を outAxis に書き、成功したら true。
   * thighDir × calfDir が屈曲方向の軸になる。通常はこれで足りる。
   * 脚がほぼ直線（外積 ≈ 0）のときだけ爪先方向 / ルート姿勢から軸を組み立てる。
   */
  function computeBendAxis(leg, outAxis) {
    tmpThighDir.subVectors(tmpKneeW, tmpHipW);
    tmpCalfDir.subVectors(tmpFootW, tmpKneeW);
    if (tmpThighDir.length() > 1e-9) tmpThighDir.normalize();
    if (tmpCalfDir.length() > 1e-9) tmpCalfDir.normalize();
    outAxis.crossVectors(tmpThighDir, tmpCalfDir);
    if (outAxis.length() > 1e-6) {
      outAxis.normalize();
      return true;
    }
    // フォールバック1: 爪先方向（ball - foot）の水平ベクトルから軸を作る。
    if (leg.ball && typeof leg.ball.getWorldPosition === 'function') {
      leg.ball.getWorldPosition(tmpBallW);
      tmpFallback.subVectors(tmpBallW, tmpFootW);
      tmpFallback.y = 0;
      if (tmpFallback.length() > 1e-6) {
        tmpFallback.normalize();
        // 軸 = 上 × 前方向
        outAxis.set(tmpFallback.z, 0, -tmpFallback.x);
        if (outAxis.length() > 1e-9) {
          outAxis.normalize();
          return true;
        }
      }
    }
    // フォールバック2: ルートのワールド姿勢で X 軸（横方向）を運ぶ。
    if (root && typeof root.getWorldQuaternion === 'function') {
      root.getWorldQuaternion(tmpRootQ);
      outAxis.set(1, 0, 0);
      if (typeof outAxis.applyQuaternion === 'function') outAxis.applyQuaternion(tmpRootQ);
      if (outAxis.length() > 1e-9) {
        outAxis.normalize();
        return true;
      }
    }
    outAxis.set(1, 0, 0);
    return true;
  }

  /** bone のワールド回転として axis / angle の回転を加える（親姿勢を補正する）。 */
  function rotateBoneInWorld(bone, axis, angle) {
    if (!bone || !bone.quaternion || angle === 0) return;
    tmpWorldQ.setFromAxisAngle(axis, angle);
    tmpParentQ.set(0, 0, 0, 1);
    if (bone.parent && typeof bone.parent.getWorldQuaternion === 'function') {
      bone.parent.getWorldQuaternion(tmpParentQ);
    }
    // local' = parent^-1 * worldDelta * parent * local
    tmpLocalQ.copy(tmpParentQ).invert().multiply(tmpWorldQ).multiply(tmpParentQ);
    bone.quaternion.premultiply(tmpLocalQ);
  }

  function applyLegDelta(leg, effectiveOffsetY, weight) {
    if (!hasThree || !leg.thigh || !leg.calf || !leg.foot) return;
    if (typeof leg.thigh.getWorldPosition !== 'function'
      || typeof leg.calf.getWorldPosition !== 'function'
      || typeof leg.foot.getWorldPosition !== 'function') return;

    leg.thigh.getWorldPosition(tmpHipW);
    leg.calf.getWorldPosition(tmpKneeW);
    leg.foot.getWorldPosition(tmpFootW);

    const currentDist = tmpHipW.distanceTo(tmpFootW);
    // 有効オフセットは pelvisDrop 適用後の基準から見た高さ差。
    // 高い地面（正のオフセット）ほど脚を短く（膝を曲げて）接地させ、低い地面ほど伸ばす。
    const desiredDist = currentDist - effectiveOffsetY * weight;

    const current = solveTwoBoneIKAngles(currentDist, leg.upperLen, leg.lowerLen, minKneeBendRad);
    const desired = solveTwoBoneIKAngles(desiredDist, leg.upperLen, leg.lowerLen, minKneeBendRad);
    const kneeDelta = clamp(desired.kneeBendRad - current.kneeBendRad, -maxKneeDeltaRad, maxKneeDeltaRad);
    const hipDelta = clamp(desired.hipAngleRad - current.hipAngleRad, -maxHipDeltaRad, maxHipDeltaRad);
    if (Math.abs(kneeDelta) < 1e-9 && Math.abs(hipDelta) < 1e-9) return;

    if (!computeBendAxis(leg, tmpAxis)) return;
    // 腰は膝と逆向きに回す（短縮時に大腿を前方へ振り、膝の前方突出を保つ）。
    rotateBoneInWorld(leg.thigh, tmpAxis, hipDelta * hipAngleSign);
    rotateBoneInWorld(leg.calf, tmpAxis, kneeDelta * kneeAngleSign);
  }

  function sampleGroundY(leg, actorY) {
    if (!leg.foot || typeof leg.foot.getWorldPosition !== 'function') return actorY;
    leg.foot.getWorldPosition(tmpFootW);
    const y = sampleHeightFn(tmpFootW.x, tmpFootW.z, actorY);
    return finiteOr(y, actorY);
  }

  return {
    /**
     * 1フレーム分のポストプロセス。mixer.update の後に呼ぶこと。
     * enabled && onGround && speed < 5.5 のときのみウェイトが 1 へ上がり、
     * それ以外（技再生中・空中・高速）は滑らかに 0 へ落ちて一切干渉しなくなる。
     */
    apply(dt, opts = {}) {
      const step = Number.isFinite(dt) && dt > 0 ? Math.min(0.05, dt) : 0;
      const o = opts && typeof opts === 'object' ? opts : {};
      const actorY = finiteOr(o.actorY, 0);
      const speed = Number.isFinite(o.speed) ? Math.max(0, o.speed) : 0;
      const onGround = o.onGround !== false;
      const enabled = o.enabled !== false;

      const target = enabled && onGround && speed < 5.5 ? 1 : 0;
      const next = springDamperScalar(weightSpring.x, weightSpring.v, target, weightHalflife, step);
      if (next.x <= 0) {
        weightSpring.x = 0;
        weightSpring.v = 0;
      } else if (next.x >= 1) {
        weightSpring.x = 1;
        weightSpring.v = 0;
      } else {
        weightSpring.x = next.x;
        weightSpring.v = next.v;
      }
      const weight = weightSpring.x;

      // ウェイトがほぼ 0 の間はサンプルも回転補正も行わない（干渉ゼロ・最速）。
      if (weight < WEIGHT_EPSILON || typeof sampleHeightFn !== 'function') {
        lastTargets = null;
        return { weight, targets: null, leftGroundY: null, rightGroundY: null };
      }

      const leftGroundY = sampleGroundY(leftLeg, actorY);
      const rightGroundY = sampleGroundY(rightLeg, actorY);
      const targets = computeFootIKTargets(leftGroundY, rightGroundY, actorY, maxPelvisDrop);
      lastTargets = targets;

      // 骨盤をわずかに下げる（mixer が毎フレーム姿勢を上書きする前提の加算）。
      if (pelvis && pelvis.position && Number.isFinite(pelvis.position.y)) {
        pelvis.position.y += targets.pelvisDrop * weight;
      }

      applyLegDelta(leftLeg, targets.leftEffectiveOffsetY, weight);
      applyLegDelta(rightLeg, targets.rightEffectiveOffsetY, weight);

      return {
        weight,
        targets,
        leftGroundY: targets.leftTargetY,
        rightGroundY: targets.rightTargetY,
      };
    },
    getWeight: () => weightSpring.x,
    getLastTargets: () => lastTargets,
    getBones: () => ({
      pelvis,
      thigh_l: leftLeg.thigh,
      calf_l: leftLeg.calf,
      foot_l: leftLeg.foot,
      ball_l: leftLeg.ball,
      thigh_r: rightLeg.thigh,
      calf_r: rightLeg.calf,
      foot_r: rightLeg.foot,
      ball_r: rightLeg.ball,
    }),
    reset() {
      weightSpring.x = 0;
      weightSpring.v = 0;
      lastTargets = null;
    },
  };
}
