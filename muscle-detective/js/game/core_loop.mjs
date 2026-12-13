// muscle-detective/js/game/core_loop.mjs
// 筋肉探偵 Phase 3 コアゲームループ（純JS・Node テスト可能）。
//
// 仕様準拠:
// - 設定/ストーリー設定.md:
//   - 闘魂列伝式三すくみ（打撃 > 投げ > 関節 > 打撃）
//   - 床硬度（hard / soft）によるバンプダメージ補正
//   - 探偵事務所（ワトソン依頼）→ 街（第1戦：チンピラ「ナックル・ボビー」）
//   - 決着ルート分岐：即死級投げ技でトドメ → knockout、関節技/安全技でトドメ → interrogation（尋問）
//   - 下部ログ会話UI（発話中も行動・攻撃可能）
// - 設定/ダウン技仕様.md:
//   - ダウン中は打撃3種／4ポジション自動判定関節4種へ自動ルーティング

import {
  getMoveDef,
  selectDownSubmission,
  createGrappleState,
  beginGrapple,
  stepGrapple,
} from '../combat/wrestle_moves.mjs?v=1';
import { queryGroundSurface } from '../scene/town_district.mjs?v=32';
import { isInsideOffice } from '../scene/office_sunset.mjs?v=1';

// 三すくみ判定: strike > throw > submission > strike
export function resolveTriangleAdvantage(attackerType, defenderType) {
  if (attackerType === defenderType) return 1.0;
  if (
    (attackerType === 'strike' && defenderType === 'throw') ||
    (attackerType === 'throw' && defenderType === 'submission') ||
    (attackerType === 'submission' && defenderType === 'strike')
  ) {
    return 1.35; // 有利
  }
  return 0.78; // 不利
}

// 即死級（ノックアウト側）と安全級（尋問側）の技分類
const LETHAL_KO_MOVES = new Set([
  'PowerbombSlam',
  'PowerbombRelease',
  'PiledriverProne',
  'PiledriverPronePain',
  'PiledriverSupine',
  'PiledriverSupinePain',
  'GermanSuplex',
  'Chokeslam',
  'ChokeslamRagdoll',
  'BackdropBridge',
]);

const INTERROGATION_MOVES = new Set([
  'ArmBreaker',
  'DownCamelClutch',
  'DownBostonCrab',
  'DownAchillesLock',
  'DownSleeperHold',
]);

/**
 * プレイヤーの意図・相対位置・相手の体勢から実行するプロレス技を決定する純関数。
 * @param {'strike'|'throw'|'submission'} intent
 * @param {object} ctx
 */
export function selectIntentionalMove(intent, ctx = {}) {
  const {
    enemyDown = false,
    isBehind = false,
    forwardInput = 0, // > 0.3 前入力, < -0.3 後入力
    sideInput = 0,    // Math.abs > 0.3 横入力
    chestUpVec = { x: 0, y: 1, z: 0 },
    headDirXZ = { x: 0, z: 1 },
    attackerDirXZ = { x: 0, z: 1 },
  } = ctx;

  // 相手ダウン中
  if (enemyDown) {
    if (intent === 'submission' || intent === 'throw') {
      return selectDownSubmission(chestUpVec, headDirXZ, attackerDirXZ);
    }
    // ダウン打撃3種を方向入力で出し分け
    if (forwardInput > 0.3) return 'DownElbowDrop';
    if (Math.abs(sideInput) > 0.3) return 'DownKneeDrop';
    return 'DownStomp';
  }

  // 立ち状態・関節意図
  if (intent === 'submission') {
    return 'ArmBreaker';
  }

  // 立ち状態・投げ意図（背後 vs 正面＋方向入力で意図的に出し分け）
  if (intent === 'throw') {
    if (isBehind) {
      return forwardInput > 0.3 ? 'BackdropBridge' : 'GermanSuplex';
    }
    if (forwardInput > 0.3) return 'PiledriverSupinePain';
    if (forwardInput < -0.3) return 'PowerbombRelease';
    if (sideInput > 0.3) return 'Chokeslam';
    if (sideInput < -0.3) return 'SchmidtBackbreaker';
    return 'PowerbombSlam';
  }

  // 通常打撃（立ち打撃は軽量ヒット処理＋コンボでダウン奪取）
  return 'StandingStrike';
}

/**
 * 床硬度・三すくみ・受け身成否を加味したダメージ計算純関数。
 */
export function computeMoveDamage(moveId, opts = {}) {
  const {
    groundHardness = 'hard',
    triangleMul = 1.0,
    ukemiSuccess = false,
  } = opts;

  let base = 18;
  if (moveId === 'StandingStrike') base = 14;
  else if (moveId.startsWith('Piledriver')) base = 42;
  else if (moveId.startsWith('Powerbomb')) base = 36;
  else if (moveId === 'GermanSuplex' || moveId === 'BackdropBridge') base = 34;
  else if (moveId.startsWith('Chokeslam')) base = 30;
  else if (moveId === 'SchmidtBackbreaker') base = 28;
  else if (INTERROGATION_MOVES.has(moveId)) base = 26;
  else if (moveId.startsWith('Down')) base = 16;

  // 投げ技・落下技は硬い床で +25%、柔らかい床で -25%
  const isImpactThrow = LETHAL_KO_MOVES.has(moveId) || moveId === 'SchmidtBackbreaker';
  const floorMul = isImpactThrow ? (groundHardness === 'hard' ? 1.25 : 0.75) : 1.0;
  const ukemiMul = ukemiSuccess ? 0.55 : 1.0;

  return Math.max(4, Math.round(base * triangleMul * floorMul * ukemiMul));
}

export function classifyFinishRoute(moveId) {
  if (INTERROGATION_MOVES.has(moveId)) return 'interrogation';
  if (LETHAL_KO_MOVES.has(moveId)) return 'knockout';
  return 'interrogation';
}

/**
 * 第1戦「ナックル・ボビー」垂直スライスのゲーム状態を生成する。
 */
export function createCase1GameState() {
  return {
    phase: 'office_briefing', // office_briefing -> street_patrol -> boss_fight -> case_resolved
    routeCounts: { knockout: 0, interrogation: 0 },
    lastFinishRoute: null,
    lastFinishMove: null,
    player: {
      x: 2.2,
      y: 0.16,
      z: -8.6, // タンク探偵事務所内からスタート
      yaw: 0,
      hp: 120,
      maxHp: 120,
      intent: 'strike',
      ukemiWindow: 0,
      strikeCooldown: 0,
    },
    enemy: {
      name: 'ナックル・ボビー',
      x: 2.2,
      y: 0.16,
      z: -2.8, // ファイトサークル中央
      yaw: Math.PI,
      hp: 100,
      maxHp: 100,
      down: false,
      downTimer: 0,
      supine: true,
      aiIntent: 'strike',
      aiTimer: 1.4,
      scale: 1.0,
    },
    grapple: createGrappleState(),
    logs: [
      { speaker: 'ワトソン', text: 'タンク！市長の息子ケルビンがさらわれた！表のチンピラ「ナックル・ボビー」を締め上げて吐かせろ！' },
    ],
    totalTime: 0,
  };
}

export function pushLog(game, speaker, text) {
  game.logs.push({ speaker, text });
  if (game.logs.length > 6) game.logs.shift();
}

/**
 * プレイヤーが技（strike / throw / submission）を試行する。
 */
export function triggerPlayerAction(game, intent, inputDir = { forward: 0, side: 0 }) {
  if (!game || game.phase === 'case_resolved') return { executed: false };
  if (!game.grapple.playerFree) return { executed: false, reason: 'busy_in_grapple' };

  const p = game.player;
  const e = game.enemy;
  const dx = e.x - p.x;
  const dz = e.z - p.z;
  const dist = Math.hypot(dx, dz);

  // まだ事務所〜街移動中なら距離が近づいた時点で戦闘開始
  if (game.phase !== 'boss_fight' && dist <= 4.5) {
    game.phase = 'boss_fight';
    pushLog(game, 'ワトソン', 'カーン！ゴングだ！俺がレフェリーを務めるぞ！');
  }

  if (dist > 2.6) {
    return { executed: false, reason: 'too_far', dist };
  }

  // 背後判定（敵の正面ベクトルと敵→プレイヤー方向の内積 < -0.25）
  const eFwdX = Math.sin(e.yaw);
  const eFwdZ = Math.cos(e.yaw);
  const toPlayerDot = ((-dx) / (dist || 1)) * eFwdX + ((-dz) / (dist || 1)) * eFwdZ;
  const isBehind = toPlayerDot < -0.25;

  const moveId = selectIntentionalMove(intent, {
    enemyDown: e.down,
    isBehind,
    forwardInput: inputDir.forward || 0,
    sideInput: inputDir.side || 0,
    chestUpVec: { x: 0, y: e.supine ? 1 : -1, z: 0 },
    headDirXZ: { x: Math.sin(e.yaw), z: Math.cos(e.yaw) },
    attackerDirXZ: { x: -dx, z: -dz },
  });

  const surf = queryGroundSurface(e.x, e.z);
  const triMul = resolveTriangleAdvantage(intent, e.aiIntent);
  const dmg = computeMoveDamage(moveId, {
    groundHardness: surf.hardness,
    triangleMul: triMul,
    ukemiSuccess: false,
  });

  e.hp = Math.max(0, e.hp - dmg);
  p.intent = intent;

  if (moveId === 'StandingStrike') {
    p.strikeCooldown = 0.35;
    if (e.hp <= 45 || dmg >= 18) {
      e.down = true;
      e.downTimer = 5.5;
      e.supine = true;
      pushLog(game, 'タンク', `ナックル・ボビーがダウン！(${dmg}dmg / 関節で尋問か、追撃か！)`);
    } else {
      pushLog(game, 'タンク', `強烈な打撃ヒット！(${dmg}dmg / ${surf.hardness})`);
    }
    checkCaseResolution(game, moveId);
    return { executed: true, moveId, damage: dmg, surface: surf, isPaired: false };
  }

  // ペア技発動（Manny-25 同期再生へ接続）
  const moveDef = getMoveDef(moveId);
  const pairYaw = Math.atan2(dx, dz);
  beginGrapple(game.grapple, moveDef.id, { x: e.x, y: surf.y, z: e.z }, pairYaw, e.scale);

  // 投げ技後はダウン状態へ（受け手のバウンド→痛がり余韻）
  e.down = true;
  e.downTimer = 7.0;
  e.supine = !moveDef.id.includes('Prone') && moveDef.id !== 'DownCamelClutch' && moveDef.id !== 'DownBostonCrab';

  pushLog(
    game,
    'ワトソン',
    `${moveDef.label} 炸裂！ ${dmg}dmg（床:${surf.hardness === 'hard' ? '硬' : '柔'} / 三すくみx${triMul.toFixed(2)}）`,
  );

  checkCaseResolution(game, moveDef.id);
  return { executed: true, moveId: moveDef.id, damage: dmg, surface: surf, isPaired: true, moveDef };
}

function checkCaseResolution(game, finishMoveId) {
  if (game.enemy.hp > 0 || game.phase === 'case_resolved') return;
  const route = classifyFinishRoute(finishMoveId);
  game.phase = 'case_resolved';
  game.lastFinishRoute = route;
  game.lastFinishMove = finishMoveId;
  game.routeCounts[route] += 1;

  if (route === 'interrogation') {
    pushLog(game, 'ナックル・ボビー', 'ギブ！ギブアップだ！言うから放してくれ…市長のガキは港の倉庫の連中が…！');
    pushLog(game, 'ワトソン', '【尋問ルート +1】上出来だタンク！有力な証言を引き出したぞ！');
  } else {
    pushLog(game, 'ナックル・ボビー', 'ぐふっ…（完全に気絶してピクリとも動かない）');
    pushLog(game, 'ワトソン', '【ノックアウトルート +1】やりすぎだタンク！だが街の平和は守られたな！');
  }
}

/**
 * 1フレーム分のゲーム状態更新（移動・事務所出入り・ダウンタイマー・ペア技進行）。
 */
export function stepCase1Game(game, dt, moveInput = { x: 0, z: 0 }) {
  if (!game) return { grappleEvent: null };
  const step = Number.isFinite(dt) && dt > 0 ? Math.min(0.05, dt) : 0;
  game.totalTime += step;

  const grappleEvent = stepGrapple(game.grapple, step);
  const p = game.player;
  const e = game.enemy;

  if (p.strikeCooldown > 0) p.strikeCooldown = Math.max(0, p.strikeCooldown - step);
  if (p.ukemiWindow > 0) p.ukemiWindow = Math.max(0, p.ukemiWindow - step);

  // プレイヤー移動（playerFree === true のとき即座に動ける！）
  if (game.grapple.playerFree) {
    const mx = Number(moveInput?.x) || 0;
    const mz = Number(moveInput?.z) || 0;
    const len = Math.hypot(mx, mz);
    if (len > 0.05) {
      const speed = 4.6;
      const nx = mx / Math.max(1, len);
      const nz = mz / Math.max(1, len);
      p.x = Math.max(-18, Math.min(22, p.x + nx * speed * step));
      p.z = Math.max(-12.2, Math.min(9.8, p.z + nz * speed * step));
      p.yaw = Math.atan2(nx, nz);
    }
    const surf = queryGroundSurface(p.x, p.z);
    p.y = isInsideOffice(p.x, p.z) ? 0.16 : surf.y;
  }

  // 事務所を出たら street_patrol → ファイトサークル接近で boss_fight
  if (game.phase === 'office_briefing' && !isInsideOffice(p.x, p.z)) {
    game.phase = 'street_patrol';
    pushLog(game, 'ナックル・ボビー', 'おい筋肉野郎！ここが俺のロープ通りだ、かかってこい！');
  }
  if (game.phase === 'street_patrol' && Math.hypot(e.x - p.x, e.z - p.z) < 4.2) {
    game.phase = 'boss_fight';
    pushLog(game, 'ワトソン', 'カーン！第1戦「ナックル・ボビー」開始！関節で吐かせるか、大技で沈めるかはお前次第だ！');
  }

  // 敵 AI（ダウン復帰・三すくみ構え切替・間合い詰め）
  if (game.phase === 'boss_fight' && e.hp > 0 && !game.grapple.active) {
    if (e.down) {
      e.downTimer -= step;
      if (e.downTimer <= 0) {
        e.down = false;
        pushLog(game, 'ナックル・ボビー', 'くそっ、まだまだやれるぜ！');
      }
    } else {
      e.aiTimer -= step;
      if (e.aiTimer <= 0) {
        e.aiTimer = 2.2;
        const intents = ['strike', 'throw', 'submission'];
        e.aiIntent = intents[Math.floor(game.totalTime * 3) % intents.length];
      }
      const dx = p.x - e.x;
      const dz = p.z - e.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 1.75 && dist < 10.0) {
        e.x += (dx / dist) * 1.8 * step;
        e.z += (dz / dist) * 1.8 * step;
        e.yaw = Math.atan2(dx, dz);
      }
    }
  }

  return { grappleEvent };
}
