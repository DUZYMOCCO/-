// muscle-detective/js/combat/wrestle_moves.mjs
// 筋肉探偵 プロレス技カタログ・ダウン4ポジション自動判定・ペア同期＆即解放ステートマシン（純JS・Node テスト可能）。

export const WRESTLE_GUARDRAILS = Object.freeze({
  PAIN_LINGER_SECONDS: 12.0,
  MAX_PAIN_BODIES: 6,
  MAX_GRAPPLE_SCALE: 1.05,
  RIG_BONE_COUNT: 25,
  SOURCE_FPS: 30,
});

export const WRESTLE_MOVES = Object.freeze([
  { id: 'PowerbombSlam', label: 'パワーボム（叩きつけ）', category: 'throw', duration: 7.267, playerFreeAt: 3.197, cameraAngle: 'side_high' },
  { id: 'PowerbombRelease', label: '投げっぱなしパワーボム', category: 'throw', duration: 7.267, playerFreeAt: 2.761, cameraAngle: 'diag_high' },
  { id: 'GermanSuplex', label: 'ジャーマンスープレックス', category: 'throw', duration: 6.000, playerFreeAt: 3.360, cameraAngle: 'rear_diag' },
  { id: 'Chokeslam', label: 'チョークスラム', category: 'throw', duration: 4.000, playerFreeAt: 2.480, cameraAngle: 'front_high' },
  { id: 'ChokeslamRagdoll', label: 'チョークスラム（ラグドール）', category: 'throw', duration: 4.000, playerFreeAt: 2.480, cameraAngle: 'front_high' },
  { id: 'BackdropBridge', label: 'バックドロップ', category: 'throw', duration: 3.867, playerFreeAt: 2.629, cameraAngle: 'rear_diag' },
  { id: 'SchmidtBackbreaker', label: 'シュミット式バックブリーカー', category: 'throw', duration: 4.000, playerFreeAt: 2.720, cameraAngle: 'side_high' },
  { id: 'ArmBreaker', label: 'アームブリーカー', category: 'submission', duration: 3.833, playerFreeAt: 2.990, cameraAngle: 'close_high' },
  { id: 'PiledriverProne', label: 'パイルドライバー（うつ伏せ）', category: 'throw', duration: 3.200, playerFreeAt: 1.856, cameraAngle: 'front_high' },
  { id: 'PiledriverPronePain', label: 'パイルドライバー（うつ伏せ悶絶）', category: 'throw', duration: 4.900, playerFreeAt: 2.254, cameraAngle: 'front_high' },
  { id: 'PiledriverSupine', label: 'パイルドライバー（仰向け大の字）', category: 'throw', duration: 3.600, playerFreeAt: 2.088, cameraAngle: 'diag_high' },
  { id: 'PiledriverSupinePain', label: 'パイルドライバー（仰向け悶絶）', category: 'throw', duration: 5.300, playerFreeAt: 2.438, cameraAngle: 'diag_high' },
  { id: 'DownStomp', label: 'ストンピング', category: 'down_strike', duration: 2.000, playerFreeAt: 1.600, cameraAngle: 'top_down' },
  { id: 'DownKneeDrop', label: 'ニードロップ', category: 'down_strike', duration: 2.333, playerFreeAt: 1.867, cameraAngle: 'top_down' },
  { id: 'DownElbowDrop', label: 'エルボードロップ', category: 'down_strike', duration: 2.467, playerFreeAt: 1.973, cameraAngle: 'top_down' },
  { id: 'DownCamelClutch', label: 'キャメルクラッチ', category: 'down_submission', duration: 3.800, playerFreeAt: 3.116, cameraAngle: 'close_high' },
  { id: 'DownBostonCrab', label: '逆エビ固め', category: 'down_submission', duration: 3.800, playerFreeAt: 3.116, cameraAngle: 'close_high' },
  { id: 'DownAchillesLock', label: 'アキレス腱固め', category: 'down_submission', duration: 3.800, playerFreeAt: 3.116, cameraAngle: 'close_high' },
  { id: 'DownSleeperHold', label: 'スリーパーホールド', category: 'down_submission', duration: 3.800, playerFreeAt: 3.116, cameraAngle: 'close_high' },
]);

export const PAIN_TEMPLATE_CLIPS = Object.freeze([
  'Pain_HeadHoldProne',
  'Pain_HeadHoldSupine',
  'Pain_HeadHoldRapidSupine',
  'Pain_HeadHoldRollProne',
  'Pain_HeadHoldRollSupine',
  'Pain_HeadHoldRollAfterRapid',
]);

export function getMoveDef(moveId) {
  return WRESTLE_MOVES.find((m) => m.id === moveId) || WRESTLE_MOVES[0];
}

/**
 * ダウン技仕様（設定/ダウン技仕様.md）に基づく 4ポジション自動判定純関数。
 * @param {{x:number,y:number,z:number}} chestUpVec 受け手 pelvis/spine の前面ベクトル（Yが上）
 * @param {{x:number,z:number}} headDirXZ 受け手 pelvis -> head の水平方向ベクトル
 * @param {{x:number,z:number}} attackerDirXZ 受け手 pelvis -> 攻め手 の水平方向ベクトル
 */
export function selectDownSubmission(chestUpVec, headDirXZ, attackerDirXZ) {
  const isSupine = (chestUpVec?.y ?? 1) > 0;
  const hLen = Math.hypot(headDirXZ?.x || 0, headDirXZ?.z || 0) || 1;
  const aLen = Math.hypot(attackerDirXZ?.x || 0, attackerDirXZ?.z || 0) || 1;
  const dot = ((headDirXZ?.x || 0) / hLen) * ((attackerDirXZ?.x || 0) / aLen)
    + ((headDirXZ?.z || 0) / hLen) * ((attackerDirXZ?.z || 0) / aLen);
  const isHeadSide = dot > 0;

  if (isSupine && isHeadSide) return 'DownSleeperHold';
  if (isSupine && !isHeadSide) return 'DownAchillesLock';
  if (!isSupine && isHeadSide) return 'DownCamelClutch';
  return 'DownBostonCrab';
}

/**
 * ペア技の対象スケールが等身大ガードレール内かを判定する。
 */
export function isValidGrappleTargetScale(scale = 1.0) {
  return Number.isFinite(scale) && scale > 0.5 && scale <= WRESTLE_GUARDRAILS.MAX_GRAPPLE_SCALE;
}

/**
 * ペア同期＆playerFreeAt即解放＆余韻管理ステートマシン。
 */
export function createGrappleState() {
  return {
    active: false,
    moveId: null,
    move: null,
    elapsed: 0,
    playerFree: true,
    victimInPainLinger: false,
    painLingerElapsed: 0,
    painClip: null,
    pairOrigin: { x: 0, y: 0.16, z: 0 },
    pairYaw: 0,
    lingerBodies: [], // 同時最大 MAX_PAIN_BODIES (6体) キャップ
  };
}

export function beginGrapple(state, moveId, origin = { x: 2.2, y: 0.16, z: -2.8 }, yaw = 0, targetScale = 1.0) {
  if (!state || !isValidGrappleTargetScale(targetScale)) return false;
  const move = getMoveDef(moveId);
  state.active = true;
  state.moveId = move.id;
  state.move = move;
  state.elapsed = 0;
  state.playerFree = false;
  state.victimInPainLinger = false;
  state.painLingerElapsed = 0;
  state.painClip = null;
  state.pairOrigin = { x: origin.x, y: origin.y, z: origin.z };
  state.pairYaw = yaw;
  return true;
}

export function stepGrapple(state, dt, rng = Math.random) {
  if (!state || !state.active || !state.move) return { playerJustFreed: false, painJustStarted: false, finished: false };
  const step = Number.isFinite(dt) && dt > 0 ? Math.min(0.05, dt) : 0;
  state.elapsed += step;

  let playerJustFreed = false;
  let painJustStarted = false;
  let finished = false;

  if (!state.playerFree && state.elapsed >= state.move.playerFreeAt) {
    state.playerFree = true;
    playerJustFreed = true;
  }

  if (!state.victimInPainLinger && state.elapsed >= state.move.duration) {
    state.victimInPainLinger = true;
    state.painLingerElapsed = 0;
    const idx = Math.floor(rng() * PAIN_TEMPLATE_CLIPS.length) % PAIN_TEMPLATE_CLIPS.length;
    state.painClip = PAIN_TEMPLATE_CLIPS[idx];
    painJustStarted = true;
    registerPainLingerBody(state, { id: `victim_${Date.now()}`, clip: state.painClip, ttl: WRESTLE_GUARDRAILS.PAIN_LINGER_SECONDS });
  } else if (state.victimInPainLinger) {
    state.painLingerElapsed += step;
    if (state.painLingerElapsed >= WRESTLE_GUARDRAILS.PAIN_LINGER_SECONDS) {
      state.active = false;
      finished = true;
    }
  }

  return { playerJustFreed, painJustStarted, finished };
}

/**
 * 死体・悶絶余韻の同時最大 6 体キャップを維持する。
 */
export function registerPainLingerBody(state, body) {
  if (!state) return;
  state.lingerBodies.push(body);
  while (state.lingerBodies.length > WRESTLE_GUARDRAILS.MAX_PAIN_BODIES) {
    state.lingerBodies.shift();
  }
}
