import { loadSurvivorVisuals, meleeClipName } from './survivor_visuals.mjs?v=128';
import { reactionClip, playerReactionClip } from './hit_reaction.mjs?v=86';
import { buildMeleeVisuals, createMeleeTrail } from './melee_visuals.mjs?v=85';
import { loadBanditGirlLibrary } from './anime_girl.mjs?v=102';
import { indoorFactor } from './interior_light.mjs?v=1';
import { SAFEHOUSE_ACTOR_LIGHT } from './safehouse_sunset.mjs?v=116';
import { pickHumanWeapon } from './humans.mjs?v=57';
import { createPipeGunSupport, loadPipeGunVisuals } from './pipe_gun_visuals.mjs?v=74';

// 死亡時に新スキンが Knockdown を演じきるまでの秒数（0 → 1 の進行）。
const DEATH_KNOCKDOWN_SEC = 0.55;
// 新スキンが自分で倒れるので、旧ブロック人形の板倒れ・空中回転はこの角度以内に抑える。
const DEATH_INNER_ROT_KEEP = 0.2;
function clampAngle(value, limit) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.max(-limit, Math.min(limit, n));
}

const BADGE_COLORS = {
  bomber: 0xa04d40, juggernaut: 0x617583, stalker: 0x5c4d65, spitter: 0x657e46, runner: 0x78674d,
};

const LONG_GUNS = new Set(['pipe_shotgun', 'shotgun', 'rifle', 'smg', 'sniper']);
const AIM_MOVE_THRESHOLD = .08;

// 隠密レベル連動スニーク進化（B案：低重心・無音滑走のシノビ進化）
//   Tier 0 (Lv  1- 9 / E 素人): SneakIdle_0 / SneakMove_0（接地区間の足裏速度 1.79 m/s）
//   Tier 1 (Lv 10-24 / D 見習い): SneakIdle_1 / SneakMove_1（接地区間の足裏速度 2.64 m/s）
//   Tier 2 (Lv 25+   / C 熟練〜): SneakIdle_2 / SneakMove_2（接地区間の足裏速度 3.61 m/s）
export const SNEAK_TIER_LEVELS = Object.freeze([1, 10, 25]);
const SNEAK_REF_SPEED = Object.freeze([1.79, 2.64, 3.61]);

export function sneakTier(stealthLv = 1) {
  const lv = Number.isFinite(stealthLv) ? stealthLv : 1;
  if (lv >= 25) return 2;
  if (lv >= 10) return 1;
  return 0;
}

export function sneakClipName(stealthLv = 1, moving = false) {
  const tier = sneakTier(stealthLv);
  return moving ? `SneakMove_${tier}` : `SneakIdle_${tier}`;
}

export function playerSneakPlaybackSpeed(moveAmount, stealthLv = 1) {
  const tier = sneakTier(stealthLv);
  const ref = SNEAK_REF_SPEED[tier] || 2.0;
  return Math.max(.75, Math.min(1.50, moveAmount * 4.7 / ref));
}

// Run の接地区間で測ったモデル内の足裏速度。moveAmt はホスト側の水平移動速度 / 4.7。
// 歩調が速くなりすぎないよう、見た目だけを調整して上限を設ける。
export function playerRunPlaybackSpeed(moveAmount) {
  return Math.max(.85, Math.min(1.42, moveAmount * 4.7 / 3.10));
}

// 減速〜停止時に上体へ小さく体重を受け止めさせる見た目補正（rad）。
// 純関数：位置・速度・当たり判定へは一切戻さない。加速度から目標角を作り、
// 立ち上がり約45ms / 戻り約100ms の指数追従で滑らかに上下させる。
const STOP_PITCH_CEILING = .10;
const STOP_PITCH_RISE_SEC = .045;
const STOP_PITCH_FALL_SEC = .10;
const STOP_PITCH_PER_BRAKE = .018;

export function stopPosturePitch(previousPitch, previousMove, move, dt, enabled) {
  const pitch = Number.isFinite(previousPitch) ? Math.max(0, previousPitch) : 0;
  const step = Number(dt);
  if (!enabled || !Number.isFinite(step) || step <= 0) return 0;
  const before = Number(previousMove);
  const after = Number(move);
  if (!Number.isFinite(before) || !Number.isFinite(after)) return 0;
  // 再加速では即座に補正を捨てる（前の減速の残留が構え直しに乗らない）
  // 0.5→0.5005 程度の僅かな増加も再加速として扱う（float 誤差のみ許容）
  if (after > before + 1e-6) return 0;
  const sdt = Math.min(step, .1);
  const brake = Math.max(0, (before - after) / Math.max(sdt, 1 / 120));
  const target = Math.min(STOP_PITCH_CEILING, STOP_PITCH_PER_BRAKE * brake);
  const tau = target >= pitch ? STOP_PITCH_RISE_SEC : STOP_PITCH_FALL_SEC;
  const alpha = 1 - Math.exp(-sdt / tau);
  const next = pitch + (target - pitch) * alpha;
  return Math.max(0, Math.min(STOP_PITCH_CEILING, next));
}

export function playerClip(stance, armed, combo, moveAmount, prevClip = null, finish = null, rangedId = null, stealthLv = null) {
  // 暗殺モーション（ステルスフィニッシュ）は他の何より優先して再生する
  if (finish?.active && finish.clip) return finish.clip;
  if (stance === 'prone') return 'Prone';
  if (combo?.swinging) return meleeClipName(combo.weaponId, combo.step);
  if (stance === 'crouch') {
    if (Number.isFinite(stealthLv)) {
      const wasSneakMove = typeof prevClip === 'string' && prevClip.startsWith('SneakMove_');
      const crouchThreshold = wasSneakMove ? .04 : .08;
      return sneakClipName(stealthLv, moveAmount > crouchThreshold);
    }
    return 'Crouch';
  }
  if (armed) {
    if (LONG_GUNS.has(rangedId)) return moveAmount > AIM_MOVE_THRESHOLD ? 'RifleAimMove' : 'RifleAim';
    return 'GunAim';
  }
  // Walk / Run / Idle の境界でパチパチ切り替わらないようヒステリシスを入れる
  const runThreshold = prevClip === 'Run' ? .58 : .72;
  const walkThreshold = prevClip === 'Walk' || prevClip === 'Run' ? .06 : .10;
  if (moveAmount > runThreshold) return 'Run';
  return moveAmount > walkThreshold ? 'Walk' : 'Idle';
}

// Baked melee clips all reach contact halfway through the move. Retain the host's hit instant.
export function meleeVisualProgress(phase, hitAt) {
  const t = Math.max(0, Math.min(1, phase));
  if (!(hitAt > 0 && hitAt < 1)) return t;
  return t < hitAt ? .5 * t / hitAt : .5 + .5 * (t - hitAt) / (1 - hitAt);
}

/**
 * 別リグの女性盗賊がジャーマンスープレックスを受ける際の局所姿勢・進行率。
 * survivor.glb の StealthVictim_GermanRelease / Hold の骨盤軌道に合わせ、
 *  - 0.00..0.38: プレイヤー前方（z≈-0.40/-0.50）で腰を掴まれて立つ
 *  - 0.38..0.66: 頭上後方へ孤を描いて反り投げ（HurtHeavy のまま回転、二重回転なし）
 *  - 0.66..1.00: 着地しつつ inner.rotation.x を 0 へ戻しながら Knockdown(0→1) へ
 *    滑らかに引き継ぎ、fin.done 時の pairedPose 着地座標と完全一致させる（テレポート0）。
 */
export function evalFemaleGermanPose(progress, isHold = false, pairedPose = null) {
  const p = Math.min(1, Math.max(0, Number.isFinite(progress) ? progress : 0));
  const startX = isHold ? 0.08 : 0.02;
  const startZ = isHold ? -0.50 : -0.40;
  const endX = Number.isFinite(pairedPose?.x) ? pairedPose.x : (isHold ? 0.1312 : 0.0196);
  const endZ = Number.isFinite(pairedPose?.z) ? pairedPose.z : (isHold ? 0.6916 : 0.7353);
  const peakZ = isHold ? 0.85 : 0.92;
  const peakY = isHold ? 0.55 : 0.78;
  const archRot = -Math.PI * 0.85;

  if (p < 0.38) {
    const t = p / 0.38;
    return {
      x: startX, y: 0, z: startZ, rotX: 0,
      clip: 'HurtHeavy', clipProgress: t * 0.45, ground: false,
    };
  }
  if (p < 0.66) {
    const u = (p - 0.38) / 0.28;
    const su = u * u * (3 - 2 * u);
    return {
      x: startX + (endX - startX) * su,
      y: Math.sin(u * Math.PI) * peakY,
      z: startZ + (peakZ - startZ) * su,
      rotX: archRot * su,
      clip: 'HurtHeavy', clipProgress: 0.45 + 0.50 * u, ground: false,
    };
  }
  const s = Math.min(1, (p - 0.66) / 0.18);
  const ss = s * s * (3 - 2 * s);
  return {
    x: endX,
    y: (1 - ss) * 0.14,
    z: peakZ + (endZ - peakZ) * ss,
    // Knockdown(ss) 自体が Hips.x を 0→-1.49 rad 倒すため、inner.rotX を 0 へ戻して二重回転を根絶
    rotX: archRot * (1 - ss) + 0,
    clip: 'Knockdown', clipProgress: ss, ground: true,
  };
}

/**
 * 別リグの女性盗賊がチョークスラムを受ける際の局所姿勢・進行率。
 * survivor.glb の StealthVictim_Chokeslam の骨盤軌道に合わせ、
 *  - 0.00..0.32: プレイヤー前方（z=-0.44）で喉を掴まれて立つ
 *  - 0.32..0.56: 右上方（x=+0.48, y=+0.50, z=-0.02）へ片手リフト
 *  - 0.56..0.64: 真下前方（x=+0.55, y=0, z=-0.49）へ一気に叩きつけ
 *  - 0.64..1.00: 着地バウンドしつつ inner.rotX を 0 へ戻しながら Knockdown(0→1) へ移行し
 *    pairedPose（0.4358, -0.4596）に一致させる（二重回転0・テレポート0）。
 */
export function evalFemaleChokeslamPose(progress, pairedPose = null) {
  const p = Math.min(1, Math.max(0, Number.isFinite(progress) ? progress : 0));
  const endX = Number.isFinite(pairedPose?.x) ? pairedPose.x : 0.4358;
  const endZ = Number.isFinite(pairedPose?.z) ? pairedPose.z : -0.4596;
  const startZ = -0.44;
  const apexX = 0.48, apexY = 0.50, apexZ = -0.02;
  const slamX = 0.55, slamZ = -0.49;

  if (p < 0.32) {
    return {
      x: 0, y: 0, z: startZ, rotX: 0,
      clip: 'HurtHeavy', clipProgress: (p / 0.32) * 0.40, ground: false,
    };
  }
  if (p < 0.56) {
    const u = (p - 0.32) / 0.24;
    const su = u * u * (3 - 2 * u);
    return {
      x: apexX * su,
      y: apexY * su,
      z: startZ + (apexZ - startZ) * su,
      rotX: -0.35 * su,
      clip: 'HurtHeavy', clipProgress: 0.40 + 0.45 * u, ground: false,
    };
  }
  if (p < 0.64) {
    const u = (p - 0.56) / 0.08;
    const su = u * u;
    return {
      x: apexX + (slamX - apexX) * su,
      y: apexY * (1 - su),
      z: apexZ + (slamZ - apexZ) * su,
      rotX: -0.35 - 0.85 * su,
      clip: 'HurtHeavy', clipProgress: 0.85 + 0.15 * u, ground: false,
    };
  }
  const s = Math.min(1, (p - 0.64) / 0.22);
  const ss = s * s * (3 - 2 * s);
  const bounce = Math.sin(s * Math.PI) * 0.12 * (1 - s);
  return {
    x: slamX + (endX - slamX) * ss,
    y: bounce,
    z: slamZ + (endZ - slamZ) * ss,
    rotX: -1.20 * (1 - ss) + 0,
    clip: 'Knockdown', clipProgress: ss, ground: true,
  };
}

/**
 * 別リグの女性盗賊がパワーボム（叩きつけ／投げっぱなし）を受ける際の局所姿勢・進行率。
 * survivor.glb の StealthVictim_PowerbombSlam / Release の骨盤軌道に合わせ、
 *  - 0.00..0.18: プレイヤー前方（z=-0.72）で腰を掴まれる
 *  - 0.18..0.50: 肩上最高点（y=+0.58, z=-0.27）へリフト＆反転
 *  - 0.50..0.59: 真下前方（z=-0.85, y=0）へ一気に叩きつけ／投げ落とし
 *  - 0.59..1.00: 着地バウンド（投げっぱなしは大きくバウンド＆前方滑走）しつつ
 *    inner.rotX を 0 へ戻しながら Knockdown(0→1) で pairedPose に一致させる。
 */
export function evalFemalePowerbombPose(progress, pairedPose = null, isRelease = false) {
  const p = Math.min(1, Math.max(0, Number.isFinite(progress) ? progress : 0));
  const endX = Number.isFinite(pairedPose?.x) ? pairedPose.x : (isRelease ? -0.0269 : 0);
  const endZ = Number.isFinite(pairedPose?.z) ? pairedPose.z : (isRelease ? -1.4536 : -1.0891);
  const startZ = -0.68;
  // プレイヤー胴体にめり込まない前方位置(-0.46)で持ち上げ、控えめな後傾(-0.32)に留める
  const apexY = 0.50, apexZ = -0.46;
  const slamZ = -0.88;

  if (p < 0.18) {
    return {
      x: 0, y: 0, z: startZ, rotX: 0,
      clip: 'HurtHeavy', clipProgress: (p / 0.18) * 0.25, ground: false,
    };
  }
  if (p < 0.50) {
    const u = (p - 0.18) / 0.32;
    const su = u * u * (3 - 2 * u);
    return {
      x: 0,
      y: apexY * su,
      z: startZ + (apexZ - startZ) * su,
      rotX: -0.32 * su,
      clip: 'HurtHeavy', clipProgress: 0.25 + 0.55 * u, ground: false,
    };
  }
  if (p < 0.59) {
    const u = (p - 0.50) / 0.09;
    const su = u * u;
    return {
      x: 0,
      y: apexY * (1 - su),
      z: apexZ + (slamZ - apexZ) * su,
      rotX: -0.32 - 0.63 * su,
      clip: 'HurtHeavy', clipProgress: 0.80 + 0.20 * u, ground: false,
    };
  }
  const s = Math.min(1, (p - 0.59) / (isRelease ? 0.27 : 0.22));
  const ss = s * s * (3 - 2 * s);
  const bounce = Math.sin(s * Math.PI) * (isRelease ? 0.18 : 0.08) * (1 - s);
  return {
    x: endX * ss,
    y: bounce,
    z: slamZ + (endZ - slamZ) * ss,
    rotX: -0.95 * (1 - ss) + 0,
    clip: 'Knockdown', clipProgress: ss, ground: true,
  };
}

/**
 * 別リグの女性盗賊がパイルドライバー全4種を受ける際の局所姿勢・進行率。
 *  - 0..hitAt*0.40: 前方抱え込み
 *  - hitAt*0.40..hitAt*0.86: 逆さま持ち上げ（rotX -> -PI * 0.92）
 *  - hitAt*0.86..hitAt: 垂直落下・頭頂突き刺し
 *  - hitAt..1.00: 前方へ倒れ／転がりつつ Knockdown(0→1) で pairedPose に完全一致
 */
export function evalFemalePiledriverPose(progress, pairedPose = null, hitAt = 0.56, isSupine = false) {
  const p = Math.min(1, Math.max(0, Number.isFinite(progress) ? progress : 0));
  const endX = Number.isFinite(pairedPose?.x) ? pairedPose.x : 0;
  const endZ = Number.isFinite(pairedPose?.z) ? pairedPose.z : (isSupine ? -1.4878 : -1.1783);
  const startZ = -0.72;
  const holdZ = -0.26;
  const spikeZ = -0.34;
  const liftStart = hitAt * 0.38;
  const dropStart = hitAt * 0.86;
  const invRot = -Math.PI * 0.92;

  if (p < liftStart) {
    return {
      x: 0, y: 0, z: startZ, rotX: 0,
      clip: 'HurtHeavy', clipProgress: (p / Math.max(1e-4, liftStart)) * 0.25, ground: false,
    };
  }
  if (p < dropStart) {
    const u = (p - liftStart) / Math.max(1e-4, dropStart - liftStart);
    const su = u * u * (3 - 2 * u);
    return {
      x: 0,
      y: 0.48 * su,
      z: startZ + (holdZ - startZ) * su,
      rotX: invRot * su,
      clip: 'HurtHeavy', clipProgress: 0.25 + 0.55 * u, ground: false,
    };
  }
  if (p < hitAt) {
    const u = (p - dropStart) / Math.max(1e-4, hitAt - dropStart);
    const su = u * u;
    return {
      x: 0,
      y: 0.48 * (1 - su * 0.72),
      z: holdZ + (spikeZ - holdZ) * su,
      rotX: invRot,
      clip: 'HurtHeavy', clipProgress: 0.80 + 0.20 * u, ground: false,
    };
  }
  const s = Math.min(1, (p - hitAt) / Math.max(0.18, (1 - hitAt) * 0.55));
  const ss = s * s * (3 - 2 * s);
  const bounce = Math.sin(s * Math.PI) * (isSupine ? 0.16 : 0.08) * (1 - s);
  return {
    x: endX * ss,
    y: bounce,
    z: spikeZ + (endZ - spikeZ) * ss,
    rotX: invRot * (1 - ss) + 0,
    clip: 'Knockdown', clipProgress: ss, ground: true,
  };
}

/**
 * 女性盗賊の体格スケール（old.root.scale）を考慮し、ワールド基準の pose(x,y,z,rotX) を
 * old.inner のローカル座標へ変換する。
 * evalFemaleGermanPose / Chokeslam / Powerbomb / Piledriver はすでに old.inner 原点前提で
 * 軌道・高さが組まれているため、純粋に old.root.scale で割るだけに留める（余分な高さ加算はしない）。
 */
export function femaleFinishLocalTransform(pose, scale = 1) {
  const sx = Math.max(0.25, Number.isFinite(scale?.x) ? scale.x : (Number.isFinite(scale) ? scale : 1));
  const sy = Math.max(0.25, Number.isFinite(scale?.y) ? scale.y : (Number.isFinite(scale) ? scale : 1));
  const sz = Math.max(0.25, Number.isFinite(scale?.z) ? scale.z : (Number.isFinite(scale) ? scale : 1));
  return {
    x: pose.x / sx,
    y: pose.y / sy,
    z: pose.z / sz,
    rotX: Number.isFinite(pose?.rotX) ? pose.rotX : 0,
  };
}

export const PAIN_TEMPLATE_CLIPS = Object.freeze([
  'Pain_HeadHoldProne',
  'Pain_HeadHoldSupine',
  'Pain_RapidSupine',
  'Pain_RollAfterRapid',
  'Pain_RollProne',
  'Pain_RollSupine',
]);

export function pickPainTemplateClip(seed = 0, includeClassic = true) {
  const pool = includeClassic ? ['PainHold', ...PAIN_TEMPLATE_CLIPS] : PAIN_TEMPLATE_CLIPS;
  const n = Math.abs(Math.trunc(Number(seed) || 0));
  return pool[n % pool.length];
}

// The host still owns positioning, damage, cooldowns, weapons and pooled model lifetimes.
export function installActors(THREE, game, fallback, options = {}) {
  let library, banditGirls, player, armor, melee, trail, gunRig, stockGunRig, pipeGuns, pipeGunSupport;
  const gripBasis = new THREE.Quaternion(), actorBasis = new THREE.Quaternion();
  const aimTilt = new THREE.Quaternion(), aimAxis = new THREE.Vector3(1, 0, 0);
  let alive = true;
  const enemies = new Map();
  const oldTrails = Object.values(game.mTrail);
  let meleeId = null;
  const ruins = Array.isArray(options.ruins) ? options.ruins : (Array.isArray(game.map?.ruins) ? game.map.ruins : []);
  const patched = new WeakSet();
  let playerIndoor = 0;
  let lastPlayerClip = 'Idle';
  let stopVisPitch = 0;
  let stopVisMove = null;
  let lastPlayerYaw = null;
  let turnVisLean = 0;
  let riflePose = false;
  let playerVisY = null;
  const releaseZombie = game.releaseZombie;
  const origCrowdUpdate = game.crowd?.update;
  if (game.crowd) {
    // 原作の遠距離マイクラ風ブロック群衆LODを無効化し、遠距離もsurvivor.glbの軽量SurvivorFarで統一する
    game.crowd.update = () => {};
    if (game.crowd.group) game.crowd.group.visible = false;
    if (game.crowd.inst) game.crowd.inst.visible = false;
  }

  loadBanditGirlLibrary(THREE).then((loaded) => {
    if (!loaded) return;
    if (!alive) { loaded.dispose(); return; }
    banditGirls = loaded;
  });

  // 屋内の人物：共有マテリアルは複製せず、onBeforeCompile のユニフォームだけを
  // onBeforeRender で差し替える（プログラム数・ドロー数は増えない）。
  // セーフハウス教室内では、家具と同じ「暗部の群青リフト＋西窓側の黄金フレネル
  // リム」を SAFEHOUSE_ACTOR_LIGHT 経由で共有する（屋外では blend=0 で無効）。
  function indoorMaterial(material) {
    if (!material || !(material.isMeshStandardMaterial || material.isMeshLambertMaterial) || patched.has(material)) return;
    patched.add(material);
    const uniform = { value: 0 };
    const compile = material.onBeforeCompile;
    material.onBeforeCompile = function (shader, renderer) {
      compile?.call(this, shader, renderer);
      shader.uniforms.zrActorIndoor = uniform;
      // セーフハウス共有ライト（safehouse.update が毎フレーム書き込む）。
      shader.uniforms.zrSafehouseBlend = SAFEHOUSE_ACTOR_LIGHT.blend;
      shader.uniforms.zrSafehouseRim = SAFEHOUSE_ACTOR_LIGHT.rimColor;
      shader.uniforms.zrSafehouseIndigo = SAFEHOUSE_ACTOR_LIGHT.indigoColor;
      shader.uniforms.zrSafehouseWindowDir = SAFEHOUSE_ACTOR_LIGHT.windowDir;
      shader.uniforms.zrSafehouseSunDir = SAFEHOUSE_ACTOR_LIGHT.sunDir;
      shader.uniforms.zrSafehouseWinX0 = SAFEHOUSE_ACTOR_LIGHT.winX0;
      shader.uniforms.zrSafehouseWinX1 = SAFEHOUSE_ACTOR_LIGHT.winX1;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 zrActorPos;\nvarying vec3 zrActorNormal;')
        .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
        zrActorPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        zrActorNormal = normalize(mat3(modelMatrix) * objectNormal);`);
      let frag = shader.fragmentShader
        .replace('#include <common>', `#include <common>
uniform float zrActorIndoor;
uniform float zrSafehouseBlend;
uniform vec3 zrSafehouseRim;
uniform vec3 zrSafehouseIndigo;
uniform vec3 zrSafehouseWindowDir;
uniform vec3 zrSafehouseSunDir;
uniform float zrSafehouseWinX0;
uniform float zrSafehouseWinX1;
varying vec3 zrActorPos;
varying vec3 zrActorNormal;`)
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        float zrActorDirect = mix(1.0, 0.30, zrActorIndoor);
        reflectedLight.directDiffuse *= zrActorDirect;
        reflectedLight.directSpecular *= zrActorDirect;`);
      const safehouse = `
        {
          vec3 zrN = normalize(zrActorNormal);
          vec3 zrV = normalize(cameraPosition - zrActorPos);
          float zrLuma = dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114));
          float zrFres = pow(1.0 - max(dot(zrN, zrV), 0.0), 2.8);
          // Concept Art ④準拠（屋外）：肌・衣服の影側を背景と同じ青紫へ馴染ませ、
          // 肩・髪・バックパック・武器の輪郭へ細い黄金リムライトを走らせる。
          float zrOut = (1.0 - clamp(zrSafehouseBlend, 0.0, 1.0)) * (1.0 - clamp(zrActorIndoor, 0.0, 1.0));
          if (zrOut > 0.001) {
            vec3 zrDaySun = normalize(vec3(0.58, 0.36, -0.73));
            float zrNdl = dot(zrN, zrDaySun);
            // リニア空間の澄んだ青紫影（sRGB #384a7c ≒ linear 0.035, 0.055, 0.145）
            float zrOutShad = clamp((1.0 - smoothstep(0.02, 0.18, zrLuma)) * 0.55 + (1.0 - smoothstep(-0.15, 0.25, zrNdl)) * 0.45, 0.0, 1.0);
            vec3 zrOutIndigo = vec3(0.032, 0.052, 0.135);
            gl_FragColor.rgb = mix(gl_FragColor.rgb, gl_FragColor.rgb * vec3(0.84, 0.88, 1.08) + zrOutIndigo, zrOutShad * 0.48 * zrOut);
            float zrRimSun = smoothstep(-0.15, 0.80, zrNdl * 0.55 + 0.45);
            gl_FragColor.rgb += vec3(0.95, 0.78, 0.36) * zrFres * zrRimSun * 0.36 * zrOut;
          }
          if (zrSafehouseBlend > 0.001) {
            // 室内セーフハウス：暗部（luma < 0.42）を深い群青（#272b6b）へ持ち上げ、西窓側へ黄金リム。
            float zrShadowMask = 1.0 - smoothstep(0.04, 0.42, zrLuma);
            gl_FragColor.rgb = mix(gl_FragColor.rgb,
              gl_FragColor.rgb + zrSafehouseIndigo * 0.26,
              zrShadowMask * 0.85 * zrSafehouseBlend);
            float zrWindowFacing = smoothstep(-0.35, 0.75, dot(zrN, normalize(zrSafehouseWindowDir)));
            float zrBackSun = pow(max(dot(-zrV, normalize(zrSafehouseSunDir)), 0.0), 1.8) * 0.55 + 0.45;
            float zrWindowProx = smoothstep(zrSafehouseWinX1, zrSafehouseWinX0, zrActorPos.x);
            gl_FragColor.rgb += zrSafehouseRim * zrFres * zrWindowFacing * zrBackSun
              * (0.45 + 0.75 * zrWindowProx) * 0.75 * zrSafehouseBlend;
          }
        }`;
      frag = frag.includes('#include <opaque_fragment>')
        ? frag.replace('#include <opaque_fragment>', `#include <opaque_fragment>${safehouse}`)
        : `${frag}${safehouse}`;
      shader.fragmentShader = frag;
    };
    const key = material.customProgramCacheKey?.() ?? '';
    material.customProgramCacheKey = () => `${key}:zr-actor-indoor-v2`;
    material.userData.zrIndoor = uniform;
    material.needsUpdate = true;
  }

  function bindIndoor(root, read) {
    const meshes = [];
    root.traverse((object) => { if (object.isMesh) meshes.push(object); });
    for (const mesh of meshes) {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const material of materials) indoorMaterial(material);
      mesh.onBeforeRender = function (renderer, scene, camera, geometry, material) {
        const target = material ?? mesh.material;
        for (const item of Array.isArray(target) ? target : [target]) {
          const uniform = item?.userData?.zrIndoor;
          if (uniform) uniform.value = read();
        }
      };
    }
  }

  /** 足元の屋内度を 0.35 秒で平滑化する。 */
  function stepIndoor(previous, x, y, z, dt) {
    const target = ruins.length ? indoorFactor(ruins, x, y + 0.6, z) : 0;
    const k = Math.min(1, Math.max(0, (dt || 0) / 0.35));
    return previous + (target - previous) * k;
  }

  // ── 女山賊のダウン姿勢を床へ接地させる ───────────────
  // girl_bandit の Hips は親の回転の都合で「local z が上下」。girl_pose は hipsY を返さないので、
  // 骨の最下点を測って腰を下げ、仰向けの体が宙に浮かないようにする。
  const LYING_JOINTS = ['Foot_L', 'Foot_R', 'LowerLeg_L', 'LowerLeg_R', 'Hand_L', 'Hand_R', 'Neck', 'Head'];
  const groundTmp = new THREE.Vector3();
  const groundScaleTmp = new THREE.Vector3();
  function groundLyingGirl(record, react, dt) {
    const hips = record.hips || (record.hips = record.actor.root.getObjectByName('Hips'));
    if (!hips) return;
    if (!record.hipBase) record.hipBase = { y: hips.position.y, z: hips.position.z };
    const clip = react?.clip;
    const p = Math.min(1, Math.max(0, react?.progress ?? 0));
    let lie = 0;
    if (clip === 'Knockdown') lie = p * p * (3 - 2 * p);
    else if (clip === 'PainHold') lie = 1;
    else if (clip === 'Getup') lie = 1 - p * p * (3 - 2 * p);
    const k = Math.min(1, Math.max(0, (dt || 0) * 10));
    record.lie = (record.lie ?? 0) + (lie - (record.lie ?? 0)) * k;
    if (record.lie < 0.01) {
      if (hips.position.z !== record.hipBase.z) hips.position.z = record.hipBase.z;
      return;
    }
    hips.position.y = record.hipBase.y;
    hips.position.z = record.hipBase.z;
    const root = record.actor.root;
    root.updateMatrixWorld(true);
    const baseY = root.getWorldPosition(groundTmp).y;
    const worldScaleY = Math.max(0.25, root.getWorldScale(groundScaleTmp).y || 1);
    let min = Infinity;
    for (const name of LYING_JOINTS) {
      const bone = root.getObjectByName(name);
      if (!bone) continue;
      bone.getWorldPosition(groundTmp);
      const local = groundTmp.y - baseY;
      if (local < min) min = local;
    }
    if (!Number.isFinite(min)) return;
    hips.position.z = record.hipBase.z - (Math.max(0, min - 0.09) / worldScaleY) * record.lie;
  }

  function hide(objects) {
    const saved = objects.map((object) => [object, object.visible]);
    for (const [object] of saved) object.visible = false;
    return saved;
  }

  function restore(entry) {
    if (!entry.hidden) return;
    for (const [object, visible] of entry.hidden) object.visible = visible;
    entry.hidden = null;
  }

  function dropEnemy(enemy) {
    const record = enemies.get(enemy);
    if (!record) return;
    restore(record);
    record.actor.dispose();
    enemies.delete(enemy);
  }

  game.releaseZombie = function (enemy) {
    dropEnemy(enemy);
    return releaseZombie.call(this, enemy);
  };

  const ready = loadSurvivorVisuals(THREE).then((loaded) => {
    if (!loaded) return false;
    if (!alive) { loaded.dispose(); return false; }
    player = loaded.create({ role: 'player' });
    if (!player) { loaded.dispose(); return false; }
    library = loaded;
    fallback.clearAttached(game.p);
    for (const mesh of game.p.roleMeshes) mesh.visible = false;
    game.p.root.add(player.root);
    bindIndoor(player.root, () => playerIndoor);
    melee = buildMeleeVisuals(THREE);
    trail = createMeleeTrail(THREE, game.scene);
    player.meleeSocket.add(...Object.values(melee.meshes));
    gunRig = new THREE.Group();
    gunRig.name = 'Ranged weapon rig';
    player.gunSocket.add(gunRig);
    pipeGunSupport = createPipeGunSupport(THREE, player.root);
    stockGunRig = new THREE.Group();
    gunRig.add(stockGunRig);
    for (const { group } of Object.values(game.weapons)) stockGunRig.add(group);
    loadPipeGunVisuals().then((loaded) => {
      if (!loaded) return;
      if (!alive) { loaded.dispose(); return; }
      pipeGuns = loaded;
      gunRig.add(pipeGuns.root);
      bindIndoor(pipeGuns.root, () => playerIndoor);
    });
    if (armor) player.setArmor(armor);
    return true;
  });

  function setPlayerRanged(rangedId, poseClip = null) {
    if (!gunRig) return;
    const { p, kick } = game;
    const pipeActive = pipeGuns?.sync(rangedId, game.cur, game.weapons[game.cur]) ?? false;
    stockGunRig.visible = !pipeActive;
    const shoulderMounted = pipeActive && riflePose && rangedId === 'pipe_shotgun';
    // Before the host step, keep the completed mount and its FX anchor from
    // the last frame. Re-solve only after sampling fresh animation bones.
    if (shoulderMounted && !poseClip) return;
    gunRig.position.set(0, 0, kick * .055);
    if (pipeActive || (riflePose && LONG_GUNS.has(rangedId))) {
      // Express the host's aim in socket space; both model and FX use this basis.
      const pitch = game.handgunPose?.t > 0 ? game.handgunPose.pitch : game.pitch;
      p.root.getWorldQuaternion(actorBasis);
      player.gunSocket.getWorldQuaternion(gripBasis).invert();
      gunRig.quaternion.copy(gripBasis).multiply(actorBasis)
        .multiply(aimTilt.setFromAxisAngle(aimAxis, pitch + kick * .05)).multiply(p.holder.quaternion);
      if (shoulderMounted) {
        pipeGunSupport?.update(gunRig, rangedId, actorBasis);
      } else {
        gunRig.position.applyQuaternion(gunRig.quaternion);
      }
    } else {
      gunRig.rotation.copy(p.holder.rotation);
    }
    if (poseClip === 'GunAim' && pipeActive && rangedId === 'pipe_pistol') {
      pipeGunSupport?.update(gunRig, rangedId);
    }
  }

  function updatePlayer(dt, { stance = 'stand', armed = false, rangedId = null, combo = null, meleeId: nextMelee = 'stick', finish = null, stealthLv = null } = {}) {
    if (!player) return;
    playerIndoor = stepIndoor(playerIndoor, game.pos.x, game.pos.y, game.pos.z, dt);
    // 暗殺モーション中は被弾リアクションより優先し、専用クリップを progress でスクラブ再生する
    const finishing = Boolean(finish?.active && !finish?.playerFree && finish.clip);
    const react = finishing || combo?.swinging ? null : playerReactionClip(game, dt);
    const clip = finishing ? finish.clip : react ? react.clip
      : playerClip(stance, armed, combo, game.moveAmt, lastPlayerClip, finish, rangedId, stealthLv);
    if (!react && !finishing && !combo?.swinging) lastPlayerClip = clip;
    riflePose = clip === 'RifleAim' || clip === 'RifleAimMove';
    const moving = game.moveAmt > AIM_MOVE_THRESHOLD;
    const progress = finishing ? finish.progress : react ? react.progress : clip.startsWith('Melee_') ? combo.progress
      : !moving && (stance === 'prone' || clip === 'Crouch') ? 0 : undefined;
    const moveSpeed = finishing ? .92 : clip === 'Run' ? playerRunPlaybackSpeed(game.moveAmt)
      : clip === 'Walk' ? .68 + game.moveAmt * .62
        : clip.startsWith('SneakMove_') ? playerSneakPlaybackSpeed(game.moveAmt, stealthLv)
          : clip === 'RifleAimMove' ? .80 + game.moveAmt * .35
            : clip === 'Crouch' && moving ? .75 + game.moveAmt * .45 : 1;
    // 階段・丘の 0.25m 段差で体全体がカクッと縦シフトしないよう視覚 Y を滑らかに追従させる
    const targetY = game.pos.y || 0;
    const stepDt = Math.max(0, Math.min(0.1, dt || 0));
    if (playerVisY === null || Math.abs(targetY - playerVisY) > 1.2 || stepDt <= 0) {
      playerVisY = targetY;
    } else {
      const air = Math.abs(game.vy || 0) > 1.5;
      const rate = air ? 30 : 14;
      playerVisY += (targetY - playerVisY) * (1 - Math.exp(-rate * stepDt));
    }
    player.root.position.y = playerVisY - game.p.root.position.y;
    const shoulderMounted = Boolean(pipeGuns && riflePose && rangedId === 'pipe_shotgun' && game.cur === 'shotgun');
    const pitch = shoulderMounted ? 0 : (game.handgunPose?.t > 0 ? game.handgunPose.pitch : game.pitch);
    pipeGunSupport?.reset();
    // 停止時の上体補正：減速量だけを描画側へ渡す。位置・速度・入力へは戻さない。
    const stopAllowed = stance === 'stand' && !armed && !react && !finishing && !combo?.swinging
      && game.state === 'play' && game.onGround !== false;
    const stopPitch = stopAllowed
      ? stopPosturePitch(stopVisPitch, stopVisMove ?? game.moveAmt, game.moveAmt, dt, true)
      : 0;
    stopVisPitch = stopPitch;
    stopVisMove = stopAllowed ? game.moveAmt : null;
    // 歩行・走行中の旋回角速度から背骨・胸の小さな内傾を算出（見た目のみ）
    const curYaw = game.p?.root?.rotation?.y ?? 0;
    const leanAllowed = stopAllowed && game.moveAmt > 0.12 && stepDt > 1e-4;
    let targetLean = 0;
    if (leanAllowed && lastPlayerYaw !== null) {
      let dyaw = curYaw - lastPlayerYaw;
      while (dyaw > Math.PI) dyaw -= Math.PI * 2;
      while (dyaw < -Math.PI) dyaw += Math.PI * 2;
      const yawVel = Math.max(-5, Math.min(5, dyaw / stepDt));
      targetLean = THREE.MathUtils.clamp(yawVel * 0.032 * Math.min(1, game.moveAmt), -0.13, 0.13);
    }
    lastPlayerYaw = curYaw;
    const leanRate = Math.abs(targetLean) > Math.abs(turnVisLean) ? 10 : 7;
    turnVisLean = stepDt > 0 ? turnVisLean + (targetLean - turnVisLean) * (1 - Math.exp(-leanRate * stepDt)) : 0;
    if (!stopAllowed) turnVisLean = 0;
    // Both performers must use the exact authored pose from the first key,
    // rather than blending from two unrelated previous animations.
    player.update(finishing && finish.pairedPose ? 0 : dt, {
      clip, progress, speed: moveSpeed, pitch, moving, stopPitch, turnLean: turnVisLean,
    });

    // 暗殺モーション中は銃を構えていても近接武器を手元に握ったまま演じる。
    // ただし hideWeapon 指定の技（ジャーマンスープレックス等）は素手で組み付くため武器を隠す。
    const held = finishing ? (finish.hideWeapon ? null : (melee.meshes[nextMelee] ? nextMelee : null))
      : (!armed || combo?.swinging) && game.state === 'play' ? nextMelee : null;
    if (held !== meleeId) {
      if (melee.meshes[meleeId]) melee.meshes[meleeId].visible = false;
      if (melee.meshes[held]) melee.meshes[held].visible = true;
      meleeId = held;
    }
    game.mHold.visible = false;
    for (const oldTrail of oldTrails) oldTrail.visible = false;
    trail.update(dt, melee.meshes[held], clip.startsWith('Melee_') && !(game.mW?.precision && game.mSt.hit && game.mLastHits) ? {...combo, trailFrom: game.mW?.precision ? .08 : undefined} : null);
    gunRig.visible = Boolean(armed && !combo?.swinging && !finishing);
    setPlayerRanged(gunRig.visible ? rangedId : null, clip);
  }

  function canSkin(enemy, distance, showing) {
    // 死亡ラグドール中（zrRagdoll / deadT）も新スキンを維持し、旧ブロックゾンビへ絶対に戻さない
    if (!enemy.alive) {
      return Boolean(showing) && !enemy.shattered && enemy.vis !== false && distance < 120;
    }
    return enemy.vis !== false && distance < 120
      && !enemy.climb && !enemy.fly && !enemy.shattered
      && !enemy.fuse && !enemy.slam && !enemy.chargeWind && !enemy.scream
      && enemy.kind !== 'boss' && enemy.kind !== 'fish';
  }

  function updateEnemies(dt, { finish = null } = {}) {
    if (!library) return;
    const compact = game.size?.[0] <= 1000 && game.size?.[1] <= 850;
    let closest, second;
    if (compact && game.zombies.length > 2) {
      let nearest = Infinity, nextNearest = Infinity;
      for (const enemy of game.zombies) {
        const distance = Math.hypot(enemy.x - game.pos.x, enemy.z - game.pos.z);
        if (!canSkin(enemy, distance, enemies.get(enemy)?.hidden)) continue;
        if (distance < nearest) {
          second = closest; nextNearest = nearest;
          closest = enemy; nearest = distance;
        } else if (distance < nextNearest) {
          second = enemy; nextNearest = distance;
        }
      }
    }
    for (const enemy of game.zombies) {
      const old = enemy.model;
      let record = enemies.get(enemy);
      const distance = Math.hypot(enemy.x - game.pos.x, enemy.z - game.pos.z);
      if (!canSkin(enemy, distance, record?.hidden)) {
        if (record) { record.actor.root.visible = false; restore(record); }
        continue;
      }
      const human = enemy.faction === 'human';
      const femaleBandit = Boolean(human && enemy.isFemaleBandit && banditGirls);
      if (!record) {
        const look = human ? enemy.look : { primaryColor: BADGE_COLORS[enemy.variant] };
        const seedNum = typeof enemy.id === 'string' ? Number(enemy.id.replace(/\D/g, '')) || 1 : (enemies.size + 1);
        const actor = femaleBandit
          ? banditGirls.create()
          : library.create({ role: human ? 'human' : 'zombie', look, seed: seedNum });
        if (!actor) continue;
        // 男性の人間敵には近接武器を持たせ、チャンバラの世界観を出す。
        // プレイヤー用に生成済みの武器メッシュをジオメトリ・マテリアル共有で clone する
        // （新規ジオメトリ/マテリアルは作らない。破棄は actor.dispose() が親ごと外す）。
        let weaponMesh = null;
        if (human && !femaleBandit && melee) {
          const source = melee.meshes[pickHumanWeapon(enemy.variant, seedNum)];
          if (source && actor.meleeSocket) {
            weaponMesh = source.clone();
            weaponMesh.visible = true;
            actor.meleeSocket.add(weaponMesh);
          }
        }
        old.inner.add(actor.root);
        record = { actor, hidden: null, femaleBandit, indoor: 0, prevX: enemy.x, prevZ: enemy.z, smoothSpeed: 0, visY: enemy.y || 0, weaponMesh };
        enemies.set(enemy, record);
        bindIndoor(actor.root, () => record.indoor);
      }
      if (!record.hidden) record.hidden = hide([...old.meshes, ...(old.zrCosmetics || []), old.eyes]);
      enemy.lodOn = false;
      const actor = record.actor;
      record.indoor = stepIndoor(record.indoor, enemy.x, enemy.y || 0, enemy.z, dt);
      // 敵の階段・丘の段差シフトを滑らかにし、原作ブロック用の二重上下ボブも打ち消す
      const enemyTargetY = enemy.y || 0;
      const enemyDt = Math.max(0, Math.min(0.1, dt || 0));
      if (!Number.isFinite(record.visY) || Math.abs(enemyTargetY - record.visY) > 1.2 || enemyDt <= 0) {
        record.visY = enemyTargetY;
      } else {
        record.visY += (enemyTargetY - record.visY) * (1 - Math.exp(-14 * enemyDt));
      }
      if (enemy.alive && old.root) {
        actor.root.position.y = record.visY - old.root.position.y;
      } else {
        actor.root.position.y = 0;
      }
      if (dt > 0.001) {
        const instSpeed = Math.hypot((enemy.x || 0) - record.prevX, (enemy.z || 0) - record.prevZ) / dt;
        const alpha = Math.min(1, dt * 8);
        record.smoothSpeed += (Math.min(12, instSpeed) - record.smoothSpeed) * alpha;
      }
      record.prevX = enemy.x || 0;
      record.prevZ = enemy.z || 0;
      actor.root.visible = true;
      const useFarSkin = Boolean(second && enemy !== closest && enemy !== second);
      actor.setDistance(useFarSkin ? Infinity : distance);
      actor.setHitFlash(enemy.flashOn);
      // 遠距離LOD（遠景スキン・20m以遠）では持ち物の近接武器を描かない。
      if (record.weaponMesh) record.weaponMesh.visible = !useFarSkin && distance <= 20;
      // ── ステルスフィニッシュの受け手同期（ペアクリップ技）─────────────
      const exactPair = finish?.pairedPose && finish.target === enemy ? finish : null;
      if (!record.femaleBandit && (exactPair || (!enemy.alive && record.pairedCorpse))) {
        if (exactPair && !record.pairOrigin) {
          record.pairOrigin = {
            x: game.p.root.position.x, y: playerVisY ?? game.p.root.position.y,
            z: game.p.root.position.z, yaw: game.p.root.rotation.y,
          };
        }
        const orig = record.pairOrigin || {
          x: game.p.root.position.x, y: playerVisY ?? game.p.root.position.y,
          z: game.p.root.position.z, yaw: game.p.root.rotation.y,
        };
        const pose = exactPair ? {
          x: orig.x, y: orig.y, z: orig.z, yaw: orig.yaw,
          clip: exactPair.victimClip, progress: exactPair.progress,
        } : record.pairedCorpse;
        old.root.position.set(pose.x, pose.y, pose.z);
        old.root.rotation.y = pose.yaw;
        old.root.scale.copy(game.p.root.scale);
        old.inner.position.set(0, 0, 0);
        old.inner.rotation.set(0, 0, 0);
        actor.root.position.set(0, 0, 0);
        if (record.weaponMesh) record.weaponMesh.visible = false;
        actor.update(0, { clip: pose.clip, progress: pose.progress, moving: false, speed: 1 });
        if (exactPair?.done && !enemy.alive) {
          record.pairedCorpse = pose;
          record.pairOrigin = null;
        }
        continue;
      }
      // 投げ手と同じ progress で受け手側クリップをスクラブし、二人の組み手を完全に同期させる。
      const isFinishVictim = Boolean(finish?.active && finish.victimClip && enemy === finish.target);
      if (!isFinishVictim && record.pairOrigin) record.pairOrigin = null;
      if (isFinishVictim) {
        if (!record.pairOrigin) {
          record.pairOrigin = {
            x: game.pos.x, y: playerVisY ?? (game.pos.y || 0),
            z: game.pos.z, yaw: game.yaw,
          };
        }
        if (old.root) {
          old.root.position.set(record.pairOrigin.x, record.pairOrigin.y, record.pairOrigin.z);
          old.root.rotation.y = record.pairOrigin.yaw;
        }
        actor.root.position.y = 0;
        if (old.inner) {
          old.inner.rotation.set(0, 0, 0);
          old.inner.position.y = 0;
        }
        if (!record.femaleBandit) {
          actor.update(dt, { clip: finish.victimClip, progress: finish.progress, moving: false, speed: 1 });
        } else {
          // 別リグの女性盗賊：ジャーマンは survivor.glb 準拠の3相軌道（掴み→反り投げ→接地）、
          // それ以外（首絞め・後頭部強打・首元一閃）は主人公の前方 0.58m で拘束→崩れ落ちを演じる。
          const p = finish.progress || 0;
          const isGerman = finish.id === 'german' || finish.id === 'german_hold';
          const isChokeslam = finish.id === 'chokeslam';
          const isPowerbomb = finish.id === 'powerbomb_slam' || finish.id === 'powerbomb_release';
          const isPiledriver = typeof finish.id === 'string' && finish.id.startsWith('piledriver_');
          if (isGerman || isChokeslam || isPowerbomb || isPiledriver) {
            const pose = isGerman
              ? evalFemaleGermanPose(p, finish.id === 'german_hold', finish.pairedPose)
              : isChokeslam
                ? evalFemaleChokeslamPose(p, finish.pairedPose)
                : isPowerbomb
                  ? evalFemalePowerbombPose(p, finish.pairedPose, finish.id === 'powerbomb_release')
                  : evalFemalePiledriverPose(p, finish.pairedPose, finish.hitAt, finish.id.includes('supine'));
            if (old.inner) {
              const local = femaleFinishLocalTransform(pose, old.root?.scale);
              old.inner.position.set(local.x, local.y, local.z);
              old.inner.rotation.set(local.rotX, 0, 0);
            }
            actor.update(dt, { clip: pose.clip, progress: pose.clipProgress, moving: false, speed: 1 });
            if (pose.ground) {
              groundLyingGirl(record, { clip: pose.clip, progress: pose.clipProgress }, dt);
            } else {
              record.lie = 0;
              const hips = record.hips || (record.hips = record.actor.root.getObjectByName('Hips'));
              if (hips && record.hipBase && hips.position.z !== record.hipBase.z) hips.position.z = record.hipBase.z;
            }
          } else {
            if (old.inner) {
              const sz = Math.max(0.25, old.root?.scale?.z || 1);
              old.inner.position.set(0, 0, -0.58 / sz);
              old.inner.rotation.set(0, 0, 0);
            }
            const hitP = finish.id === 'choke' ? 0.72 : finish.id === 'skull' ? 0.58 : 0.44;
            const fallen = p >= hitP;
            const kProg = fallen ? Math.min(1, (p - hitP) / Math.max(0.12, 1 - hitP)) : p / Math.max(0.1, hitP);
            const reactObj = { clip: fallen ? 'Knockdown' : 'HurtHeavy', progress: kProg };
            actor.update(dt, { clip: reactObj.clip, progress: reactObj.progress, moving: false, speed: 1 });
            groundLyingGirl(record, reactObj, dt);
          }
        }
        // 通常のペア技は Knockdown(1.0) の倒れきり姿勢へ移行する。
        record.deathT = DEATH_KNOCKDOWN_SEC;
        record.deathGirlT = 0.75;
        continue;
      }
      if (!enemy.alive) {
        // ── 死亡：新スキン自身に Knockdown を演じさせる ──────────────
        // 以前はここで continue してアニメーションを止めていたため、立ち姿のまま
        // 旧 inner.rotation の板倒れで倒れて見えていた。死亡からの 0.55s で
        // 0 → 1 に進行させ、体そのものが脱力して仰向けに崩れる。
        const step = Math.max(0, Math.min(0.1, dt || 0));
        if (record.deathT === undefined) {
          // 死の瞬間すでにダウン中だった敵は、倒れきった姿勢から始める
          record.deathT = enemy.painState ? DEATH_KNOCKDOWN_SEC : 0;
          record.deathPainT = 0;
          const seedHash = typeof enemy.id === 'string'
            ? [...enemy.id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7)
            : Math.round((enemy.x || 0) * 13 + (enemy.z || 0) * 17);
          record.deathPainClip = !record.femaleBandit ? pickPainTemplateClip(seedHash, false) : null;
          enemy.painState = null; // 死体にダウン判定を残さない
        }
        record.deathT = Math.min(DEATH_KNOCKDOWN_SEC, record.deathT + step);
        const progress = record.deathT / DEATH_KNOCKDOWN_SEC;
        if (old.inner) {
          // 原作の板倒れ（inner.rotation.x = π/2 まで倒す）と death_anim の回転は、
          // 新スキン自身が演じる Knockdown と二重になる。ここで毎フレーム
          // 上限内へクランプし、板のように倒れる・空中で回るのを打ち消す。
          old.inner.rotation.x = clampAngle(old.inner.rotation.x, DEATH_INNER_ROT_KEEP);
          old.inner.rotation.z = clampAngle(old.inner.rotation.z, DEATH_INNER_ROT_KEEP);
          // death_anim の沈み込み（innerOffsetY）は旧ブロックリグ専用の補正で、
          // そのまま残すと新スキンが地面下へ潜る。新スキン側で倒れるので 0 に戻す。
          if (old.inner.position.y !== 0) old.inner.position.y = 0;
          // 女山賊フォールバックの投げ演出でずらした前後オフセットも戻す
          if (old.inner.position.z !== 0) old.inner.position.z = 0;
        }
        if (progress >= 1 && record.deathPainClip) {
          // 倒れきり後に Muscle Detective 由来の6種痛がり・転がりテンプレを1周演じて静止する
          record.deathPainT = Math.min(2.6, (record.deathPainT || 0) + step);
          actor.update(dt, { clip: record.deathPainClip, progress: Math.min(1, record.deathPainT / 2.6), moving: false, speed: 1 });
        } else {
          actor.update(dt, { clip: 'Knockdown', progress, moving: false, speed: 1 });
        }
        // 女山賊は手続きポーズ（Knockdown 0.75s）。同じく自分の進行率で腰を床へ落とす。
        if (record.femaleBandit) {
          record.deathGirlT = Math.min(0.75, (record.deathGirlT ?? (progress >= 1 ? 0.75 : 0)) + step);
          groundLyingGirl(record, { clip: 'Knockdown', progress: record.deathGirlT / 0.75 }, dt);
        }
        continue;
      }
      record.deathT = undefined;
      record.deathPainT = undefined;
      record.deathPainClip = null;
      record.deathGirlT = undefined;
      // 原作 melee.js の板倒れ（z.down -> old.inner.rotation.x）と新スキンのダウンが二重回転して
      // 地面の下へ潜って消えるのを防ぐ。生存中は新スキン側のリアクションに一本化する。
      if (enemy.down > 0 || enemy.downT0 > 0) {
        enemy.down = 0;
        enemy.downT0 = 0;
        // 原作は down 時に z.vy = 2.2 で小さく跳ねる。新スキンのリアクションと二重になると
        // ブロック人形がピョンと浮くので、接地中なら足を地面へ戻す。
        if (enemy.vy > 0.5 && !enemy.leap && !enemy.climb) enemy.vy = 0;
        const gFloor = game.pCol?.groundAt ? game.pCol.groundAt(enemy.x, enemy.z) : 0;
        if (!enemy.leap && !enemy.climb && (enemy.y || 0) <= gFloor + 0.05) enemy.y = gFloor;
      }
      if (old.inner) {
        if (old.inner.rotation.x !== 0 || old.inner.rotation.z !== 0) old.inner.rotation.set(0, 0, 0);
        if (old.inner.position.y !== 0) old.inner.position.y = 0;
      }
      // 被弾のけぞり・ダウン中の痛がりを優先する
      const react = reactionClip(enemy, dt);
      if (enemy.painState) {
        // ダウン中はその場に留めて攻撃させない（座標ワープはさせない）。
        enemy.state = 'idle';
      }
      // 女山賊（手続きポーズ）は近接精密3段の新規クリップ名を持たないため既存の軽／重ひるみへ安全マップする。
      // 通常リグの PainHold は個体＋ダウン回数ごとに全7種の痛がり・転がりテンプレから選ぶ。
      let reactClip = record.femaleBandit && react
        && (react.clip === 'HurtHoriz' || react.clip === 'HurtDiag' || react.clip === 'HurtCrush')
        ? (react.clip === 'HurtCrush' ? 'HurtHeavy' : 'HurtLight')
        : react?.clip;
      if (!record.femaleBandit && reactClip === 'PainHold') {
        if (!record.activePainClip) {
          record.painCount = (record.painCount || 0) + 1;
          const seedNum = typeof enemy.id === 'string'
            ? [...enemy.id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, record.painCount)
            : record.painCount;
          record.activePainClip = pickPainTemplateClip(seedNum, true);
        }
        reactClip = record.activePainClip;
      } else if (reactClip !== 'PainHold') {
        record.activePainClip = null;
      }
      // 敵同士の抗争中（skirmishSwingT > 0）は攻撃モーションを確実に再生する
      const skirmishSwinging = enemy.skirmishSwingT > 0;
      if (skirmishSwinging) enemy.skirmishSwingT = Math.max(0, enemy.skirmishSwingT - Math.max(0, Math.min(0.1, dt || 0)));
      const skirmishSwingProg = skirmishSwinging
        ? Math.min(1, Math.max(0, 1 - enemy.skirmishSwingT / (enemy.skirmishSwingDur || 0.62)))
        : undefined;
      const walking = (enemy.state === 'walk' || enemy.inSkirmish) && (record.smoothSpeed > 0.14 || dt <= 0.001);
      const running = walking && (enemy.kind === 'runner' || record.smoothSpeed > 3.4);
      const clip = reactClip ? reactClip
        : skirmishSwinging ? (record.femaleBandit ? 'Attack' : (human ? 'HumanAttack' : 'ZombieAttack'))
        : record.femaleBandit
        ? (enemy.state === 'attack' ? 'Attack' : walking ? (running ? 'Run' : 'Walk') : 'Idle')
        : enemy.kind === 'crawler' ? 'Prone'
          : enemy.state === 'attack' ? (human ? 'HumanAttack' : 'ZombieAttack')
            : human ? (walking ? (running ? 'Run' : 'Walk') : 'Idle') : 'ZombieWalk';
      // 敵の実移動速度に合わせて歩調を同期し、足滑りを防ぐ
      const refSpeed = clip === 'Run' ? 4.4 : clip === 'ZombieWalk' ? 1.55 : 2.1;
      const animSpeed = (clip === 'Walk' || clip === 'Run' || clip === 'ZombieWalk') && record.smoothSpeed > 0.14
        ? Math.min(1.65, Math.max(0.55, record.smoothSpeed / refSpeed))
        : 1;
      const prog = react ? react.progress : skirmishSwingProg;
      actor.update(dt, { clip, moving: walking && !react && !skirmishSwinging, progress: prog, speed: animSpeed });
      if (record.femaleBandit) groundLyingGirl(record, react, dt);
    }
  }

  return {
    ready,
    get player() { return player; },
    supportsPairedFinish(enemy) {
      const record = enemies.get(enemy);
      return Boolean(player && record && !record.femaleBandit && canSkin(enemy, 0, false));
    },
    createResident(look) { return library?.create({ role: 'resident', look }); },
    updatePlayer,
    setPlayerRanged,
    updateEnemies,
    setPlayerArmor(equipped) {
      armor = equipped;
      if (player) player.setArmor(equipped);
      else fallback.applyPlayerRig(game.p, equipped);
    },
    dispose() {
      alive = false;
      game.releaseZombie = releaseZombie;
      if (game.crowd && origCrowdUpdate) {
        game.crowd.update = origCrowdUpdate;
        if (game.crowd.group) game.crowd.group.visible = true;
        if (game.crowd.inst) game.crowd.inst.visible = true;
      }
      for (const enemy of enemies.keys()) dropEnemy(enemy);
      banditGirls?.dispose();
      pipeGuns?.dispose();
      if (!library) return;
      for (const { group } of Object.values(game.weapons)) game.p.holder.add(group);
      melee.dispose();
      trail.dispose();
      player.dispose();
      library.dispose();
    },
  };
}
