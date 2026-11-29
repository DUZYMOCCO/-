/**
 * ABYSS DIVE — 大型ボス（H5 `boss_geocrab.glb`）行動＆予告攻撃の純粋状態機械
 *
 * DOM / Three.js 非依存の純粋 ES モジュール。Web Worker 分離可能。
 * 公開 API は**不変**: `stepBoss(boss, input)` は新しい boss を返し、引数も入力も書き換えない
 * （凍結オブジェクトをそのまま渡せる）。同じ入力列からは常に同じ結果（決定的）。
 *
 * 状態遷移:
 *   dormant（岩・無害） → patrol（索敵・無害） → windup（大鋏振り上げ・弱点露出・無害）
 *   → strike（振り下ろし。有効時間かつ攻撃範囲内だけ一撃） → recover（無害） → patrol …
 *   HP 0 で defeated（終端。以後 step はイベントを出さない）
 *
 * 時間の扱い:
 *   1 フレームの dt は「各状態が実際に消費した時間」で区切り、余剰は次の状態へ**正の残時間**として
 *   持ち越す（1 回の呼び出しで複数遷移してよい）。イベント時刻 `t` はフレーム開始 + 実消費で
 *   求めた遷移境界そのもの。フレーム分割を変えても状態の残時間とイベント時刻は一致する。
 *
 * ダメージ原則（HERMES_3D_SPEC.md §3）:
 *   通常移動・待機・予告・回復・体接触では一切ダメージを出さない。
 *   strike の有効時間中、ボス前方のアーク（距離＋角度＋高さ）内に居る時だけ
 *   `boss_strike_damage` を 1 攻撃 1 回発行する。自艇が barrier モードなら同条件を
 *   `boss_strike_guard` へ変換し、HP は減らさない。strike の残時間があれば、そのフレームで
 *   recover へ抜ける場合も判定してから遷移する。
 *
 * H5 GLB との対応（姿勢は値だけを返す。ノードへの代入は統合側の責務）:
 *   `bossPose()` の `clawL` / `clawR` は左右それぞれ `ClawL` / `ClawR` の rotation.x [rad]。
 *   休息 0、振り上げ +0.95（H5 実測）、振り下ろし -0.18。`weakExposed` は windup 中のみ true
 *   （H5 実測: 静止 0 px / 振り上げ時のみ WeakCore 露出）。
 *
 * 利用例:
 *   let boss = createBoss({ x: 0, y: -2200, z: 0, yaw: 0 });
 *   const r = stepBoss(boss, { dt, playerPos, playerMode, playerAlive });
 *   boss = r.boss;
 *   const pose = bossPose(boss);           // 純粋。値のみ
 *   // 統合側（repo 外の例）で: ClawL.rotation.x = pose.clawL; ClawR.rotation.x = pose.clawR;
 *   //                        WeakCore.visible = pose.weakExposed;
 *   for (const e of r.events) {
 *     if (e.type === 'boss_strike_damage') ship.hp -= e.damage;
 *     if (e.type === 'boss_strike_guard')  sfx.guard();          // barrier はダメージ 0
 *   }
 *   // 撃破: const killed = damageBoss(boss, dmg); boss = killed.boss; // state 'defeated'（終端）
 */
export const BOSS = Object.freeze({
  WAKE_R: 46,          // dormant → patrol にする検知半径 m
  ATTACK_R: 14,        // strike が届く最大水平距離 m（蟹の全幅 14 m 相当）
  ARC_HALF: 0.65,      // 攻撃アークの半角 rad（前方 -Z 基準。yaw で回る）
  HEIGHT: 9.0,         // 上下の許容 m（接地ボス。潜航・浮上で回避できる）
  WINDUP: 1.25,        // 予告（大鋏振り上げ・無害）s
  STRIKE: 0.38,        // 振り下ろしの有効時間 s
  RECOVER: 1.4,        // 回復（無害）s
  PATROL: 2.2,         // 次の攻撃判断までの間隔 s
  DAMAGE: 24,          // 1 撃のダメージ
  MAX_HP: 900,
  CLAW_RAISE: 0.95,    // H5 実測: ClawL/ClawR の振り上げ rotation.x（rad）
  CLAW_SWING: -0.18,   // 振り下ろしで休息を越えて振り切る角度（rad）
  TURN_RATE: 1.6,      // patrol 中の旋回 rad/s
});

const num = (v) => (Number.isFinite(v) ? v : 0);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const clamp01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);
const lerp = (a, b, t) => a + (b - a) * t;
const EPS = 1e-12;

/** 角度を (-π, π] へ定数時間で正規化する（大きな yaw でも while 反復しない）。 */
export function normalizeAngle(a) {
  const x = num(a);
  const r = Math.atan2(Math.sin(x), Math.cos(x));
  return r === -Math.PI ? Math.PI : r;
}

/** 前方ベクトル（Three.js 規約: yaw=0 で -Z、+Y 上、+X 右舷）。 */
export function bossForward(yaw) {
  const a = num(yaw);
  return { x: -Math.sin(a), y: 0, z: -Math.cos(a) };
}

/** dt を常識的な範囲に丸める（0 以下・NaN は 0、暴走 dt は 0.1 s で頭打ち）。 */
function saneDt(dt) {
  const d = num(dt);
  return d <= 0 ? 0 : d > 0.1 ? 0.1 : d;
}

/**
 * ボスを生成する。原点は接地底面中心（H5 規格）。
 * @param {{x?:number,y?:number,z?:number,yaw?:number,hp?:number}} [opts]
 */
export function createBoss(opts = {}) {
  const o = opts || {};
  const hp = Number.isFinite(o.hp) ? Math.max(1, o.hp) : BOSS.MAX_HP;
  return {
    kind: 'geo_crab_boss',
    x: num(o.x), y: num(o.y), z: num(o.z),
    yaw: normalizeAngle(num(o.yaw)),
    hp, maxHp: hp,
    state: 'dormant',
    st: 0,            // 現在状態の残り時間
    t: 0,             // 経過時間（フレーム終了時の時計）
    attackId: 0,      // strike ごとに増える攻撃 ID
    hitAttack: -1,    // 既に当てた攻撃 ID（二重発火防止）
    dead: false,
  };
}

/** 姿勢（H5 ノードへそのまま流せる値。左右それぞれの角を返す）。 */
export function bossPose(boss) {
  const st = num(boss && boss.st);
  switch (boss && boss.state) {
    case 'windup': {
      const p = 1 - clamp01(st / BOSS.WINDUP);
      const claw = lerp(0, BOSS.CLAW_RAISE, p);
      return { clawL: claw, clawR: claw, weakExposed: true, coreGlow: clamp01(p * 1.6), lean: 0 };
    }
    case 'strike': {
      const p = 1 - clamp01(st / BOSS.STRIKE);
      const claw = lerp(BOSS.CLAW_RAISE, BOSS.CLAW_SWING, p);
      return { clawL: claw, clawR: claw, weakExposed: false, coreGlow: 0, lean: -0.12 * p };
    }
    case 'recover': {
      const p = 1 - clamp01(st / BOSS.RECOVER);
      const claw = lerp(BOSS.CLAW_SWING, 0, p);
      return { clawL: claw, clawR: claw, weakExposed: false, coreGlow: 0, lean: 0 };
    }
    default:
      return { clawL: 0, clawR: 0, weakExposed: false, coreGlow: 0, lean: 0 };
  }
}

/** プレイヤーが strike の当たり判定内か（水平距離・前方アーク・高さ）。 */
export function inStrikeRange(boss, playerPos) {
  if (!boss || !playerPos) return false;
  const dx = num(playerPos.x) - boss.x;
  const dz = num(playerPos.z) - boss.z;
  const dy = num(playerPos.y) - boss.y;
  if (Math.abs(dy) > BOSS.HEIGHT) return false;
  const dist = Math.hypot(dx, dz);
  if (dist > BOSS.ATTACK_R) return false;
  if (dist < 1e-9) return true;
  const f = bossForward(boss.yaw);
  const cos = (dx * f.x + dz * f.z) / dist;
  return cos >= Math.cos(BOSS.ARC_HALF);
}

/**
 * 撃破割り込み。どの状態からでも defeated（終端）へ落とした**新しい boss** を返す。
 * @returns {{boss: object, applied: number, hp: number, defeated: boolean}}
 */
export function damageBoss(boss, amount) {
  if (!boss) return { boss, applied: 0, hp: 0, defeated: false };
  if (boss.dead) return { boss, applied: 0, hp: boss.hp, defeated: false };
  const d = Math.max(0, num(amount));
  if (d <= 0) return { boss, applied: 0, hp: boss.hp, defeated: false };
  const applied = Math.min(boss.hp, d);
  const hp = Math.max(0, boss.hp - applied);
  if (hp <= 0) {
    return { boss: { ...boss, hp: 0, state: 'defeated', st: 0, dead: true }, applied, hp: 0, defeated: true };
  }
  return { boss: { ...boss, hp }, applied, hp, defeated: false };
}

/** patrol 中に自艇の方向へ旋回する（slice 秒ぶん）。差分は定数時間で最短角へ。 */
function turnToward(s, pos, slice) {
  if (!pos) return;
  const dx = num(pos.x) - s.x;
  const dz = num(pos.z) - s.z;
  if (Math.hypot(dx, dz) <= 1e-9) return;
  const want = Math.atan2(-dx, -dz);
  const diff = normalizeAngle(want - s.yaw);
  const max = BOSS.TURN_RATE * slice;
  s.yaw = normalizeAngle(s.yaw + clamp(diff, -max, max));
}

/** 残時間 0 の境界で次状態へ。イベント時刻はその境界そのもの。 */
function transition(s, events, now, ctx) {
  switch (s.state) {
    case 'patrol': {
      if (ctx.alive && ctx.pos && inStrikeRange(s, ctx.pos)) {
        s.state = 'windup';
        s.st = BOSS.WINDUP;
        events.push({ type: 'boss_windup', t: now });
      } else {
        s.st = BOSS.PATROL;
      }
      break;
    }
    case 'windup':
      s.state = 'strike';
      s.st = BOSS.STRIKE;
      s.attackId += 1;
      events.push({ type: 'boss_strike', t: now, attack: s.attackId });
      break;
    case 'strike':
      s.state = 'recover';
      s.st = BOSS.RECOVER;
      events.push({ type: 'boss_recover', t: now });
      break;
    case 'recover':
      s.state = 'patrol';
      s.st = BOSS.PATROL;
      break;
  }
}

/**
 * 1 フレーム進める。input は { dt, playerPos:{x,y,z}, playerMode, playerAlive }。
 * boss も input / playerPos も書き換えない。
 * @returns {{boss: object, events: Array<object>}}
 */
export function stepBoss(boss, input) {
  if (!boss || boss.dead) return { boss, events: [] };
  const dt = saneDt(input && input.dt);
  if (dt <= 0) return { boss, events: [] };

  const events = [];
  const mode = (input && input.playerMode) || 'normal';
  const pos = input && input.playerPos;
  const ctx = { alive: !(input && input.playerAlive === false), pos };

  const t0 = num(boss.t);
  const s = { ...boss };
  let remain = dt;
  let consumed = 0;

  for (let guard = 0; guard < 64; guard++) {
    if (remain <= EPS) break;
    const now = t0 + consumed;

    if (s.state === 'dormant') {
      if (ctx.alive && pos) {
        const d = Math.hypot(num(pos.x) - s.x, num(pos.y) - s.y, num(pos.z) - s.z);
        if (d <= BOSS.WAKE_R) {
          s.state = 'patrol';
          s.st = BOSS.PATROL;
          events.push({ type: 'boss_wake', t: now }); // 0 秒で起床、残り dt は patrol が消費
          continue;
        }
      }
      remain = 0;
      break;
    }

    /* strike の判定は消費より先（recover へ抜けるフレームでも strike 中なら当てる）。 */
    if (s.state === 'strike' && s.hitAttack !== s.attackId &&
        ctx.alive && pos && inStrikeRange(s, pos)) {
      s.hitAttack = s.attackId;
      if (mode === 'barrier') {
        events.push({ type: 'boss_strike_guard', t: now, attack: s.attackId, damage: 0 });
      } else {
        events.push({ type: 'boss_strike_damage', t: now, attack: s.attackId, damage: BOSS.DAMAGE });
      }
    }

    const dur = s.st;
    if (!(dur > EPS)) { transition(s, events, now, ctx); continue; }

    const use = Math.min(remain, dur);
    if (s.state === 'patrol') turnToward(s, pos, use);
    remain -= use;
    consumed += use;
    s.st = dur - use;
    if (s.st <= EPS) {
      s.st = 0;
      transition(s, events, t0 + consumed, ctx);
    }
  }

  s.t = t0 + dt;
  return { boss: s, events };
}
