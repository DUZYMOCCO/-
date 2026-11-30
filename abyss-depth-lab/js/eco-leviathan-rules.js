/**
 * ABYSS DIVE — 大型ボス第 2 号「深淵リヴァイアサン」（H11 `boss_leviathan.glb`）行動＆予告攻撃の
 * 純粋状態機械。H6 `eco-boss-rules.js`（巨蟹）と同等の設計品質で、DOM / Three.js 非依存の ES モジュール。
 *
 * 公開 API は**不変**: `stepBoss(boss, input)` は新しい boss を返し、引数も入力も書き換えない
 * （凍結オブジェクトをそのまま渡せる）。同じ seed・同じ入力列からは常に同じ結果（決定的）。
 *
 * 状態遷移:
 *   dormant（潜み・無害） → patrol（索敵・旋回・無害）
 *   → windup（予告。顎を開き WeakCore 露出。無害）
 *   → charge（突進）| beam（口腔ビーム）（有効時間かつ幾何範囲内だけ一撃）
 *   → recover（無害） → patrol …
 *   HP 0 で defeated（終端。以後 step はイベントを出さず同じ boss を返す）
 *
 * 攻撃の選択（seed）:
 *   `nextAttack(seed, attackId)` が charge / beam を決定的に選ぶ（乱数 API は使わない）。
 *   同じ seed と同じ攻撃番号なら常に同じ攻撃。状態には `attackMode` として保存される。
 *
 * 時間の扱い:
 *   1 フレームの dt は「各状態が実際に消費した時間」で区切り、余剰は次の状態へ**正の残時間**として
 *   持ち越す（1 回の呼び出しで複数遷移してよい）。イベント時刻 `t` はフレーム開始 + 実消費で
 *   求めた遷移境界そのもの。フレーム分割を変えても状態の残時間とイベント時刻は一致する。
 *
 * ダメージ原則（HERMES_3D_SPEC.md §3）:
 *   通常移動・待機・予告・回復・体接触では一切ダメージを出さない。charge / beam の有効時間中、
 *   それぞれの幾何範囲（距離＋前方アーク＋高さ）内に居る時だけ `boss_leviathan_damage` を
 *   1 攻撃 1 回発行する。自艇が barrier モードなら同条件を `boss_leviathan_guard` へ変換し、
 *   ダメージは 0。攻撃の残時間があれば、そのフレームで recover へ抜ける場合も判定してから遷移する。
 *   背後・横・上下の許容外・有効時間外は当たらない（false hit なし）。
 *
 * H11 GLB との対応（姿勢は値だけを返す。ノードへの代入は統合側の責務）:
 *   `leviathanPose()` は rest 相対の値。
 *     Jaw.rotation.x        = pose.jaw        （閉 0 / 全開 -0.75 rad。windup で開き、charge/beam は全開保持）
 *     Head.rotation.x       = pose.headPitch
 *     BodySeg1.rotation.x   = pose.seg1
 *     BodySeg2.rotation.x   = pose.seg2
 *     TailPivot.rotation.y  = pose.tail       （左右の遊泳ゆれ）
 *     WeakCore.visible      = pose.weakExposed（**windup 中のみ** true）
 *     WeakCore の発光       = pose.coreGlow   （0〜1）
 *
 * 利用例:
 *   let boss = createBoss({ x: 0, y: -1800, z: 0, yaw: 0, seed: 1 });
 *   const r = stepBoss(boss, { dt, playerPos, playerMode, playerAlive });
 *   boss = r.boss;
 *   const pose = leviathanPose(boss);       // 純粋。値のみ
 *   // 統合側（repo 外の例）:
 *   //   Jaw.rotation.x = pose.jaw; Head.rotation.x = pose.headPitch;
 *   //   BodySeg1.rotation.x = pose.seg1; BodySeg2.rotation.x = pose.seg2;
 *   //   TailPivot.rotation.y = pose.tail; WeakCore.visible = pose.weakExposed;
 *   for (const e of r.events) {
 *     if (e.type === 'boss_leviathan_damage') ship.hp -= e.damage;
 *     if (e.type === 'boss_leviathan_guard')  sfx.guard();   // barrier はダメージ 0
 *   }
 *   const killed = damageBoss(boss, dmg); boss = killed.boss; // state 'defeated'（終端）
 */
export const LEVIATHAN = Object.freeze({
  WAKE_R: 64,          // dormant → patrol にする検知半径 m
  ENGAGE_R: 30,        // patrol → windup を判断する水平距離 m
  TURN_RATE: 0.9,      // patrol 中の旋回 rad/s
  WINDUP: 1.35,        // 予告（顎開き・WeakCore 露出。無害）s
  CHARGE: 0.55,        // 突進の有効時間 s
  CHARGE_SPEED: 13,    // 突進の前進速度 m/s（この間だけ前進する）
  CHARGE_R: 22,        // 突進が届く最大水平距離 m
  CHARGE_ARC: 0.40,    // 突進の前方半角 rad（前方 -Z 基準。yaw で回る）
  CHARGE_HEIGHT: 9,    // 突進の上下許容 m
  BEAM: 0.85,          // ビーム照射の有効時間 s
  BEAM_R: 48,          // ビームの最大射程 m
  BEAM_ARC: 0.12,      // ビームの前方半角 rad（細い指向性）
  BEAM_HEIGHT: 6,      // ビームの上下許容 m
  RECOVER: 1.6,        // 回復（無害）s
  PATROL: 2.4,         // 次の攻撃判断までの間隔 s
  CHARGE_DAMAGE: 34,   // 突進 1 撃のダメージ
  BEAM_DAMAGE: 27,     // ビーム 1 撃のダメージ
  MAX_HP: 1800,        // H5 巨蟹 (900) の 2 倍。第 2 号ボスとしての耐久
  JAW_OPEN: -0.75,     // 顎の全開 rotation.x（rest 相対。閉 0）
});

const num = (v) => (Number.isFinite(v) ? v : 0);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const clamp01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);
const lerp = (a, b, t) => a + (b - a) * t;
const EPS = 1e-12;
const ATTACKS = Object.freeze(['charge', 'beam']);

/** 角度を (-π, π] へ定数時間で正規化する（大きな yaw でも while 反復しない）。 */
export function normalizeAngle(a) {
  const x = num(a);
  const twoPi = Math.PI * 2;
  let r = x % twoPi;
  if (r <= -Math.PI) r += twoPi;
  else if (r > Math.PI) r -= twoPi;
  return r;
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
 * seed と攻撃番号から攻撃を決定的に選ぶ（純粋。乱数 API 不使用）。
 * 同じ seed・同じ attackId なら常に同じ値を返す。
 * @returns {'charge'|'beam'}
 */
export function nextAttack(seed, attackId) {
  let x = (Math.imul(Math.trunc(num(seed)) | 0, 0x9e3779b1) ^
           Math.imul(Math.trunc(num(attackId)) | 0, 0x85ebca6b)) >>> 0;
  x ^= x >>> 16;
  x = Math.imul(x, 0x7feb352d) >>> 0;
  x ^= x >>> 15;
  x = Math.imul(x, 0x846ca68b) >>> 0;
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296 < 0.5 ? ATTACKS[0] : ATTACKS[1];
}

/**
 * ボスを生成する。原点は体軸中心（H11 規格。26 m 全長の中央）。
 * @param {{x?:number,y?:number,z?:number,yaw?:number,hp?:number,seed?:number}} [opts]
 */
export function createBoss(opts = {}) {
  const o = opts || {};
  const hp = Number.isFinite(o.hp) ? Math.max(1, o.hp) : LEVIATHAN.MAX_HP;
  return {
    kind: 'leviathan_boss',
    x: num(o.x), y: num(o.y), z: num(o.z),
    yaw: normalizeAngle(num(o.yaw)),
    hp, maxHp: hp,
    seed: Number.isFinite(o.seed) ? Math.trunc(o.seed) : 1,
    state: 'dormant',
    st: 0,            // 現在状態の残り時間
    t: 0,             // 経過時間（フレーム終了時の時計）
    attackId: 0,      // 予告ごとに増える攻撃 ID（windup で確定）
    attackMode: null, // 'charge' | 'beam'（windup で確定し、攻撃中は保持）
    hitAttack: -1,    // 既に当てた攻撃 ID（二重発火防止）
    dead: false,
  };
}

/**
 * 姿勢（H11 の必須ノードへそのまま流せる rest 相対の値）。純粋・決定的。
 * Jaw は閉 0 / 全開 -0.75 rad。WeakCore は windup 中のみ表示。
 */
export function leviathanPose(boss) {
  const b = boss || {};
  const st = num(b.st);
  const t = num(b.t);
  const wave = Math.sin(t * 2.0);
  switch (b.state) {
    case 'windup': {
      const p = 1 - clamp01(st / LEVIATHAN.WINDUP);
      return {
        jaw: lerp(0, LEVIATHAN.JAW_OPEN, p),
        headPitch: lerp(0, -0.16, p),
        seg1: lerp(0.05, -0.05, p),
        seg2: lerp(-0.04, 0.06, p),
        tail: lerp(0.10, -0.10, p),
        weakExposed: true,
        coreGlow: clamp01(p * 1.5),
      };
    }
    case 'charge': {
      const p = 1 - clamp01(st / LEVIATHAN.CHARGE);
      return {
        jaw: LEVIATHAN.JAW_OPEN,
        headPitch: lerp(-0.16, -0.24, p),
        seg1: 0.05,
        seg2: -0.03,
        tail: -0.05,
        weakExposed: false,
        coreGlow: 0,
      };
    }
    case 'beam': {
      const p = 1 - clamp01(st / LEVIATHAN.BEAM);
      return {
        jaw: LEVIATHAN.JAW_OPEN,
        headPitch: lerp(-0.16, 0.05, p),
        seg1: 0.02,
        seg2: -0.02,
        tail: -0.02,
        weakExposed: false,
        coreGlow: 0,
      };
    }
    case 'recover': {
      const p = 1 - clamp01(st / LEVIATHAN.RECOVER);
      return {
        jaw: lerp(LEVIATHAN.JAW_OPEN, 0, p),
        headPitch: lerp(0.05, 0, p),
        seg1: lerp(-0.04, 0, p),
        seg2: lerp(0.04, 0, p),
        tail: lerp(-0.06, 0, p),
        weakExposed: false,
        coreGlow: 0,
      };
    }
    case 'patrol':
      return {
        jaw: 0,
        headPitch: 0.04 * wave,
        seg1: -0.07 * wave,
        seg2: 0.09 * Math.sin(t * 2.0 - 0.8),
        tail: 0.16 * Math.sin(t * 2.0 - 1.6),
        weakExposed: false,
        coreGlow: 0,
      };
    default:
      // dormant / defeated
      return { jaw: 0, headPitch: 0, seg1: 0, seg2: 0, tail: 0, weakExposed: false, coreGlow: 0 };
  }
}

/** 水平距離・前方アーク・高さの共通判定（前方 -Z 基準。yaw で回る）。 */
function inSector(boss, playerPos, radius, arcHalf, height) {
  if (!boss || !playerPos) return false;
  const dx = num(playerPos.x) - num(boss.x);
  const dz = num(playerPos.z) - num(boss.z);
  const dy = num(playerPos.y) - num(boss.y);
  if (Math.abs(dy) > height) return false;
  const dist = Math.hypot(dx, dz);
  if (dist > radius) return false;
  if (dist < 1e-9) return true;
  const f = bossForward(boss.yaw);
  const cos = (dx * f.x + dz * f.z) / dist;
  return cos >= Math.cos(arcHalf);
}

/** 突進の当たり判定（水平 22 m・前方 ±0.40 rad・上下 ±9 m）。 */
export function inChargeRange(boss, playerPos) {
  return inSector(boss, playerPos, LEVIATHAN.CHARGE_R, LEVIATHAN.CHARGE_ARC, LEVIATHAN.CHARGE_HEIGHT);
}

/** ビームの当たり判定（射程 48 m・前方 ±0.12 rad・上下 ±6 m）。 */
export function inBeamRange(boss, playerPos) {
  return inSector(boss, playerPos, LEVIATHAN.BEAM_R, LEVIATHAN.BEAM_ARC, LEVIATHAN.BEAM_HEIGHT);
}

/** 現在の状態に応じた当たり判定。攻撃状態（charge/beam）以外は常に false（予告・接触は無害）。 */
export function inAttackRange(boss, playerPos) {
  if (!boss) return false;
  if (boss.state === 'charge') return inChargeRange(boss, playerPos);
  if (boss.state === 'beam') return inBeamRange(boss, playerPos);
  return false;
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
    return {
      boss: { ...boss, hp: 0, state: 'defeated', st: 0, attackMode: null, dead: true },
      applied, hp: 0, defeated: true,
    };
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
  const max = LEVIATHAN.TURN_RATE * slice;
  s.yaw = normalizeAngle(s.yaw + clamp(diff, -max, max));
}

/** 突進中に前方へ前進する（slice 秒ぶん。残時間ベースで分割差が出ない）。 */
function advanceCharge(s, slice) {
  const f = bossForward(s.yaw);
  s.x += f.x * LEVIATHAN.CHARGE_SPEED * slice;
  s.z += f.z * LEVIATHAN.CHARGE_SPEED * slice;
}

/** 水平距離（突進・ビーム・接敵判定の共通量）。 */
function horizontalDist(s, pos) {
  return Math.hypot(num(pos.x) - s.x, num(pos.z) - s.z);
}

/** 残時間 0 の境界で次状態へ。イベント時刻はその境界そのもの。 */
function transition(s, events, now, ctx) {
  switch (s.state) {
    case 'patrol': {
      if (ctx.alive && ctx.pos && horizontalDist(s, ctx.pos) <= LEVIATHAN.ENGAGE_R) {
        s.attackId += 1;
        s.attackMode = nextAttack(s.seed, s.attackId);
        s.state = 'windup';
        s.st = LEVIATHAN.WINDUP;
        events.push({ type: 'boss_leviathan_windup', t: now, attackId: s.attackId, attack: s.attackMode });
      } else {
        s.st = LEVIATHAN.PATROL;
      }
      break;
    }
    case 'windup': {
      const mode = s.attackMode === 'beam' ? 'beam' : 'charge';
      s.state = mode;
      s.st = mode === 'beam' ? LEVIATHAN.BEAM : LEVIATHAN.CHARGE;
      events.push({ type: `boss_leviathan_${mode}`, t: now, attackId: s.attackId, attack: mode });
      break;
    }
    case 'charge':
    case 'beam': {
      s.state = 'recover';
      s.st = LEVIATHAN.RECOVER;
      events.push({ type: 'boss_leviathan_recover', t: now, attackId: s.attackId });
      break;
    }
    case 'recover': {
      s.state = 'patrol';
      s.st = LEVIATHAN.PATROL;
      break;
    }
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
        const d = Math.hypot(
          num(pos.x) - s.x, num(pos.y) - s.y, num(pos.z) - s.z,
        );
        if (d <= LEVIATHAN.WAKE_R) {
          s.state = 'patrol';
          s.st = LEVIATHAN.PATROL;
          events.push({ type: 'boss_leviathan_wake', t: now }); // 0 秒で起床、残り dt は patrol が消費
          continue;
        }
      }
      remain = 0;
      break;
    }

    /* 攻撃の判定は消費より先（recover へ抜けるフレームでも攻撃中なら当てる）。 */
    if ((s.state === 'charge' || s.state === 'beam') &&
        s.hitAttack !== s.attackId && ctx.alive && pos && inAttackRange(s, pos)) {
      s.hitAttack = s.attackId;
      if (mode === 'barrier') {
        events.push({
          type: 'boss_leviathan_guard', t: now, attack: s.state,
          attackId: s.attackId, damage: 0,
        });
      } else {
        events.push({
          type: 'boss_leviathan_damage', t: now, attack: s.state, attackId: s.attackId,
          damage: s.state === 'beam' ? LEVIATHAN.BEAM_DAMAGE : LEVIATHAN.CHARGE_DAMAGE,
        });
      }
    }

    const dur = s.st;
    if (!(dur > EPS)) { transition(s, events, now, ctx); continue; }

    const use = Math.min(remain, dur);
    if (s.state === 'patrol') turnToward(s, pos, use);
    if (s.state === 'charge') advanceCharge(s, use);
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
