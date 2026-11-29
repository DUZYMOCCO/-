/**
 * ABYSS DIVE — 大型ボス（H5 巨蟹）行動＆予告攻撃: 純粋状態機械のテスト
 *
 * 担保する振る舞い:
 *   1. 生成直後は dormant、姿勢は休息（鋏 0 rad・弱点コア非表示）。
 *   2. dormant は検知圏外で無害。検知圏内で patrol へ起きる。
 *   3. 体接触・予告（windup）・回復（recover）は一切ダメージを出さない。
 *   4. strike の有効時間かつ攻撃範囲（距離＋前方アーク＋高さ）内だけ一撃。
 *   5. 同一攻撃は二重発火しない（strike 中に何フレーム居ても 1 回）。
 *   6. barrier モードならダメージではなくガードイベントへ変換（HP 減なし）。
 *   7. 撃破はどの状態からでも割り込み、defeated が終端。以後イベント無し。
 *   8. 公開 API は不変（boss・input を書き換えない／凍結 boss 可）・決定的。
 *   9. windup で弱点（WeakCore）が露出し、ClawL/ClawR は H5 の +0.95 rad へ上がる。
 *  10. 時間境界: 実消費時間で残りを正に持ち越し、イベント時刻は遷移境界そのもの。
 *      dt=0 / 不正 dt / フレーム分割差 / 遷移を跨ぐフレームでの strike 判定。
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import * as rules from '../js/eco-boss-rules.js';
import {
  BOSS, createBoss, stepBoss, bossPose, damageBoss,
} from '../js/eco-boss-rules.js';

const P = (x, y, z) => Object.freeze({ x, y, z });
const input = (playerPos, extra = {}) => Object.freeze({
  dt: 1 / 60,
  playerPos,
  playerMode: 'normal',
  playerAlive: true,
  ...extra,
});

/** 1 フレーム。immutable なので差し替えて使う。 */
const tick = (boss, playerPos, extra = {}) => stepBoss(boss, input(playerPos, extra));

/** 秒数を固定刻みで進める。 */
function run(boss, seconds, playerPos, extra = {}, stepSize = 1 / 60) {
  const events = [];
  const n = Math.round(seconds / stepSize);
  for (let i = 0; i < n; i++) {
    const r = stepBoss(boss, input(playerPos, { ...extra, dt: stepSize }));
    boss = r.boss;
    r.events.forEach((e) => events.push(e));
  }
  return { boss, events };
}

/** 指定状態に達するまで進める（時間で決まる。座標任せにしない）。 */
function advanceTo(boss, state, playerPos, extra = {}, maxSteps = 4000) {
  for (let i = 0; i < maxSteps; i++) {
    if (boss.state === state) return { ok: true, boss };
    boss = stepBoss(boss, input(playerPos, { ...extra, dt: 1 / 60 })).boss;
  }
  return { ok: boss.state === state, boss };
}

const FRONT = (boss, d = 8) => P(boss.x - Math.sin(boss.yaw) * d, boss.y, boss.z - Math.cos(boss.yaw) * d);
const clone = (b, over) => Object.freeze({ ...b, ...over });

test('1. 生成直後は dormant・休息姿勢・弱点コア非表示', () => {
  const b = createBoss({ x: 100, y: -2200, z: -30 });
  assert.equal(b.state, 'dormant');
  assert.equal(b.hp, b.maxHp);
  assert.ok(b.maxHp > 0);
  const pose = bossPose(b);
  assert.equal(pose.clawL, 0);
  assert.equal(pose.clawR, 0);
  assert.equal(pose.weakExposed, false);
  assert.equal(pose.coreGlow, 0);
  assert.equal(b.t, 0);
});

test('2. dormant は検知圏外で無害、検知圏内で patrol へ起きる', () => {
  const b = createBoss({ x: 0, y: 0, z: 0 });
  const r = tick(b, P(0, 0, -100));
  assert.equal(r.boss.state, 'dormant');
  assert.equal(r.events.some((e) => e.type.includes('damage')), false);

  let s = b;
  const near = P(0, 0, -30);
  for (let i = 0; i < 10 && s.state === 'dormant'; i++) s = tick(s, near).boss;
  assert.equal(s.state, 'patrol');
});

test('3a. dormant 中の体接触は無害（ダメージイベント 0）', () => {
  const b = createBoss({ x: 0, y: 0, z: 0 });
  const { events } = run(b, 2, P(0, 2, -1));
  assert.equal(events.filter((e) => e.type === 'boss_strike_damage').length, 0);
  assert.equal(events.filter((e) => e.type === 'boss_strike_guard').length, 0);
});

test('3b. patrol 中の体接触も無害', () => {
  const b = tick(createBoss({ x: 0, y: 0, z: 0 }), P(0, 0, -30)).boss;
  assert.equal(b.state, 'patrol');
  const { events } = run(b, 1.0, P(0, 2, -1));
  assert.equal(events.filter((e) => e.type === 'boss_strike_damage').length, 0);
});

test('3c. windup は予告を出し、弱点を露出するが無害', () => {
  const b0 = createBoss({ x: 0, y: 0, z: 0 });
  const p = FRONT(b0, 8);
  const a = advanceTo(b0, 'windup', p);
  assert.ok(a.ok);
  const advanced = tick(a.boss, p);
  assert.equal(advanced.events.some((e) => e.type === 'boss_strike_damage'), false);
  const pose = bossPose(advanced.boss);
  assert.equal(pose.weakExposed, true);
  assert.ok(pose.clawL > 0 && pose.clawL <= BOSS.CLAW_RAISE + 1e-9);
});

test('3d. recover は無害', () => {
  const b0 = createBoss({ x: 0, y: 0, z: 0 });
  const p = FRONT(b0, 8);
  const a = advanceTo(b0, 'recover', p);
  assert.ok(a.ok);
  const { events } = run(a.boss, BOSS.RECOVER * 0.9, p);
  assert.equal(events.filter((e) => e.type === 'boss_strike_damage').length, 0);
});

test('4. strike の有効時間・範囲内なら 1 撃だけダメージを出す', () => {
  const b0 = createBoss({ x: 0, y: 0, z: 0 });
  const p = FRONT(b0, 8);
  const a = advanceTo(b0, 'windup', p);
  assert.ok(a.ok);
  const { boss, events } = run(a.boss, BOSS.WINDUP + BOSS.STRIKE + 0.1, p);
  const dmg = events.filter((e) => e.type === 'boss_strike_damage');
  assert.equal(dmg.length, 1, '1 攻撃につき 1 回');
  assert.equal(dmg[0].damage, BOSS.DAMAGE);
  assert.equal(dmg[0].attack, boss.attackId);
  assert.equal(boss.hp, boss.maxHp, 'ボス HP はプレイヤー攻撃でのみ減る');
});

test('5. strike の有効時間を過ぎた recover 中の密着は無害', () => {
  const b0 = createBoss({ x: 0, y: 0, z: 0 });
  const p = FRONT(b0, 8);
  const a = advanceTo(b0, 'strike', p);
  assert.ok(a.ok);
  const mid = run(a.boss, BOSS.STRIKE + 0.05, p);
  assert.ok(mid.boss.state === 'recover' || mid.boss.state === 'patrol');
  const { events } = run(mid.boss, 0.4, p);
  assert.equal(events.filter((e) => e.type === 'boss_strike_damage').length, 0);
});

test('6a. 攻撃範囲外（水平 20 m）では予告も strike も起きず無害', () => {
  const b = createBoss({ x: 0, y: 0, z: 0 });
  const { boss, events } = run(b, 6, FRONT(b, 20));
  assert.equal(boss.state, 'patrol');
  assert.equal(events.filter((e) => e.type === 'boss_windup').length, 0);
  assert.equal(events.filter((e) => e.type === 'boss_strike_damage').length, 0);
});

test('6b. 予告中に背後へ回れば strike は当たらない（方向）', () => {
  const b0 = createBoss({ x: 0, y: 0, z: 0 });
  const a = advanceTo(b0, 'windup', FRONT(b0, 8));
  assert.ok(a.ok);
  const behind = P(a.boss.x, a.boss.y, a.boss.z + 8);
  const { events } = run(a.boss, BOSS.WINDUP + BOSS.STRIKE + 0.05, behind);
  assert.equal(events.filter((e) => e.type === 'boss_strike_damage').length, 0);
});

test('6c. 高さが許容外（+12 m）なら strike は当たらない（上下回避）', () => {
  const b0 = createBoss({ x: 0, y: 0, z: 0 });
  const a = advanceTo(b0, 'windup', FRONT(b0, 8));
  assert.ok(a.ok);
  const above = P(a.boss.x, a.boss.y + 12, a.boss.z - 8);
  const { events } = run(a.boss, BOSS.WINDUP + BOSS.STRIKE + 0.05, above);
  assert.equal(events.filter((e) => e.type === 'boss_strike_damage').length, 0);
});

test('7. 同一攻撃は二重発火しない（範囲内に居続けても／出戻っても 1 回）', () => {
  const b0 = createBoss({ x: 0, y: 0, z: 0 });
  const p = FRONT(b0, 8);
  const a = advanceTo(b0, 'windup', p);
  assert.ok(a.ok);
  let b = a.boss;
  let n = 0;
  for (let i = 0; i < 300; i++) {
    const q = i % 2 === 0 ? p : P(b.x + 40, b.y, b.z); // 出たり入ったり
    const r = tick(b, q);
    b = r.boss;
    n += r.events.filter((e) => e.type === 'boss_strike_damage').length;
    if (b.state === 'recover') break;
  }
  assert.equal(n, 1);
});

test('8. 次の攻撃は別 ID で再度当たる', () => {
  const b = createBoss({ x: 0, y: 0, z: 0 });
  const p = FRONT(b, 8);
  const { events } = run(b, BOSS.PATROL + BOSS.WINDUP + BOSS.STRIKE + BOSS.RECOVER + BOSS.PATROL + BOSS.WINDUP + BOSS.STRIKE + 0.2, p);
  const dmg = events.filter((e) => e.type === 'boss_strike_damage');
  assert.equal(dmg.length, 2);
  assert.equal(dmg[0].attack + 1, dmg[1].attack);
});

test('9. barrier モードはダメージではなくガードイベント（HP 減なし）', () => {
  const b0 = createBoss({ x: 0, y: 0, z: 0 });
  const p = FRONT(b0, 8);
  const a = advanceTo(b0, 'windup', p, { playerMode: 'barrier' });
  assert.ok(a.ok);
  const { boss, events } = run(a.boss, BOSS.WINDUP + BOSS.STRIKE + 0.1, p, { playerMode: 'barrier' });
  assert.equal(events.filter((e) => e.type === 'boss_strike_damage').length, 0);
  const g = events.filter((e) => e.type === 'boss_strike_guard');
  assert.equal(g.length, 1);
  assert.equal(g[0].damage, 0);
  assert.equal(g[0].attack, boss.attackId);
});

test('9b. 撃破された自艇（playerAlive=false）には当たらない', () => {
  const b0 = createBoss({ x: 0, y: 0, z: 0 });
  const p = FRONT(b0, 8);
  const a = advanceTo(b0, 'windup', p);
  assert.ok(a.ok);
  const { events } = run(a.boss, BOSS.WINDUP + BOSS.STRIKE + 0.1, p, { playerAlive: false });
  assert.equal(events.filter((e) => e.type === 'boss_strike_damage').length, 0);
});

test('10. damageBoss は HP を減らし、0 で defeated（終端）', () => {
  const b = createBoss({ x: 0, y: 0, z: 0, hp: 100 });
  const r1 = damageBoss(b, 40);
  assert.equal(r1.applied, 40);
  assert.equal(r1.boss.hp, 60);
  assert.equal(r1.defeated, false);
  assert.equal(r1.boss.state, 'dormant');
  const r2 = damageBoss(r1.boss, 999);
  assert.equal(r2.applied, 60);
  assert.equal(r2.hp, 0);
  assert.equal(r2.defeated, true);
  assert.equal(r2.boss.state, 'defeated');
  assert.equal(r2.boss.dead, true);
  assert.equal(damageBoss(r2.boss, 50).applied, 0, '死体への追撃は 0');
});

test('11. windup 中に撃破すると割り込み、以後イベントもダメージも出さない', () => {
  const b0 = createBoss({ x: 0, y: 0, z: 0 });
  const p = FRONT(b0, 8);
  const a = advanceTo(b0, 'windup', p);
  assert.ok(a.ok);
  const killed = damageBoss(a.boss, a.boss.maxHp);
  assert.equal(killed.boss.state, 'defeated');
  const pose = bossPose(killed.boss);
  assert.equal(pose.weakExposed, false);
  assert.equal(pose.clawL, 0);
  const { events } = run(killed.boss, 4, p);
  assert.equal(events.length, 0);
  assert.equal(stepBoss(killed.boss, input(p)).boss.state, 'defeated');
  assert.equal(killed.boss.attackId, 0, 'strike へ進んでいない');
});

test('12. strike 中に撃破しても、以後は二撃目が来ない', () => {
  const b = createBoss({ x: 0, y: 0, z: 0 });
  const p = FRONT(b, 8);
  const first = run(b, BOSS.PATROL + BOSS.WINDUP + BOSS.STRIKE, p);
  assert.equal(first.events.filter((e) => e.type === 'boss_strike_damage').length, 1);
  const killed = damageBoss(first.boss, first.boss.maxHp);
  const after = run(killed.boss, 12, p);
  assert.equal(after.events.length, 0);
});

test('13. windup 終端の姿勢は H5 の +0.95 rad・弱点露出', () => {
  const b0 = createBoss({ x: 0, y: 0, z: 0 });
  const p = FRONT(b0, 8);
  const a = advanceTo(b0, 'windup', p);
  assert.ok(a.ok);
  const b = { ...a.boss, st: 0.001 }; // 予告のほぼ終端
  const pose = bossPose(b);
  assert.ok(Math.abs(pose.clawL - BOSS.CLAW_RAISE) < 1e-3, `clawL=${pose.clawL}`);
  assert.equal(pose.clawR, pose.clawL);
  assert.equal(pose.weakExposed, true);
  assert.ok(pose.coreGlow > 0.9);
});

test('14. strike で振り下ろし、recover で休息へ戻る', () => {
  const b0 = createBoss({ x: 0, y: 0, z: 0 });
  const p = FRONT(b0, 8);
  const a = advanceTo(b0, 'windup', p);
  assert.ok(a.ok);
  const entered = run(a.boss, BOSS.WINDUP + 0.02, p).boss;
  assert.equal(entered.state, 'strike');
  const raised = bossPose({ ...entered, st: BOSS.STRIKE }).clawL;
  const midPose = bossPose({ ...entered, st: BOSS.STRIKE * 0.5 });
  assert.ok(midPose.clawL < raised);
  assert.equal(midPose.weakExposed, false);
  const rec = bossPose({ ...entered, state: 'recover', st: BOSS.RECOVER * 0.5 }).clawL;
  assert.ok(Math.abs(rec) < Math.abs(BOSS.CLAW_SWING) + 1e-9);
  assert.ok(Math.abs(bossPose({ ...entered, state: 'recover', st: 1e-6 }).clawL) < 0.01);
});

test('15. bossPose は左右個別の角を返す純粋関数（ノード代入は統合側。副作用 API は無い）', () => {
  const b = { ...createBoss({ x: 0, y: 0, z: 0 }), state: 'windup', st: BOSS.WINDUP * 0.5 };
  const p1 = bossPose(b);
  assert.ok(Number.isFinite(p1.clawL) && Number.isFinite(p1.clawR));
  assert.ok('clawL' in p1 && 'clawR' in p1, '左右それぞれの角を持つ');
  const r0 = p1.clawR;
  p1.clawL = 99;
  assert.equal(p1.clawR, r0, '左右は独立フィールド（片方を書き換えても他方は不変）');
  assert.equal(bossPose(b).clawL, r0, '呼ぶたびに新しい値を返す（決定的）');
  assert.equal('applyBossPose' in rules, false, 'ノード副作用は純粋 module から外す');
});

test('16. 決定的: 同じ入力列から同じ最終状態・同じイベント列', () => {
  const build = () => {
    const b = createBoss({ x: -4, y: -100, z: 12, yaw: 0.3 });
    return run(b, 9, FRONT(b, 9));
  };
  const a = build(), c = build();
  assert.deepEqual(a.events, c.events);
  assert.deepEqual(
    { s: a.boss.state, hp: a.boss.hp, t: a.boss.t, id: a.boss.attackId, x: a.boss.x, z: a.boss.z, yaw: a.boss.yaw },
    { s: c.boss.state, hp: c.boss.hp, t: c.boss.t, id: c.boss.attackId, x: c.boss.x, z: c.boss.z, yaw: c.boss.yaw },
  );
});

test('17. 入力は不変（凍結 input / playerPos でも動く）', () => {
  let b = createBoss({ x: 0, y: 0, z: 0 });
  const p = Object.freeze({ x: 0, y: 0, z: -8 });
  const inp = Object.freeze({ dt: 1 / 60, playerPos: p, playerMode: 'normal', playerAlive: true });
  assert.doesNotThrow(() => { for (let i = 0; i < 300; i++) b = stepBoss(b, inp).boss; });
  assert.deepEqual(p, { x: 0, y: 0, z: -8 });
  assert.equal(b.attackId, 1);
});

test('18. 時間境界: dt=0 は無変化、dt ちょうどで遷移、不正 dt は無視', () => {
  const b0 = createBoss({ x: 0, y: 0, z: 0 });
  const p = FRONT(b0, 8);
  const a = advanceTo(b0, 'windup', p);
  assert.ok(a.ok);
  const t0 = a.boss.t, st0 = a.boss.st;
  const zero = stepBoss(a.boss, input(p, { dt: 0 }));
  assert.deepEqual(zero.events, []);
  assert.equal(zero.boss.t, t0);
  assert.equal(zero.boss.st, st0);
  assert.equal(stepBoss(a.boss, input(p, { dt: NaN })).boss.st, st0);
  const b = { ...a.boss, st: 0.1 };
  const r = tick(b, p, { dt: 0.1 });
  assert.equal(r.boss.state, 'strike', '残り時間ちょうどで strike へ');
  assert.equal(r.boss.st, BOSS.STRIKE);
});

test('19. フレーム分割差: 1/60 刻みと 0.05 刻みで最終状態・ダメージ数が一致', () => {
  const mk = () => createBoss({ x: 0, y: 0, z: 0 });
  const a0 = mk(), c0 = mk();
  const p = FRONT(a0, 8);
  const a = run(a0, 9, p, {}, 1 / 60);
  const c = run(c0, 9, p, {}, 0.05);
  assert.equal(a.boss.state, c.boss.state);
  assert.equal(a.boss.attackId, c.boss.attackId);
  assert.equal(a.events.filter((e) => e.type === 'boss_strike_damage').length,
               c.events.filter((e) => e.type === 'boss_strike_damage').length);
  assert.ok(Math.abs(a.boss.t - c.boss.t) < 1e-9);
});

test('20. patrol は自艇の方向へ旋回する（座標・向き）', () => {
  const b0 = createBoss({ x: 0, y: 0, z: 0, yaw: 0 });
  const p = P(30, 0, 0); // 真右（+X）
  assert.equal(tick(b0, p).boss.state, 'patrol');
  const { boss } = run(b0, 2.0, p);
  // +X を向く yaw は -π/2（前方 -Z の右手系）
  assert.ok(Math.abs(boss.yaw + Math.PI / 2) < 0.05, `yaw=${boss.yaw}`);
});

test('21. windup 中は向きを固定する（予告中に回り込まれても振り先は変わらない）', () => {
  const b0 = createBoss({ x: 0, y: 0, z: 0 });
  const a = advanceTo(b0, 'windup', FRONT(b0, 8));
  assert.ok(a.ok);
  const locked = a.boss.yaw;
  const { boss } = run(a.boss, 0.5, P(9, 0, 0));
  assert.equal(boss.yaw, locked);
});

test('22. 1 サイクルのイベント順: wake → windup → strike → damage → recover', () => {
  const b = createBoss({ x: 0, y: 0, z: 0 });
  const p = FRONT(b, 8);
  const types = run(b, BOSS.PATROL + BOSS.WINDUP + BOSS.STRIKE + 0.1, p).events.map((e) => e.type);
  const order = ['boss_wake', 'boss_windup', 'boss_strike', 'boss_strike_damage', 'boss_recover'];
  let i = 0;
  for (const t of types) if (t === order[i]) i++;
  assert.equal(i, order.length, types.join(','));
});

test('23. 暴走 dt は 0.1 s で頭打ち（時計が飛ばない）', () => {
  const b = createBoss({ x: 0, y: 0, z: 0 });
  const r = tick(b, FRONT(b, 8), { dt: 5 });
  assert.ok(r.boss.t <= 0.1 + 1e-9);
  assert.ok(r.boss.t > 0);
});

/* ---- 親レビュー追補: 公開 API の不変性と時間境界 ---- */

test('24. stepBoss は boss 引数を書き換えず、新しい boss を返す（凍結 boss 可）', () => {
  const p = Object.freeze({ x: 0, y: 0, z: -8 });
  let b = Object.freeze(createBoss({ x: 0, y: 0, z: 0 }));
  const snap = { ...b };
  const r = stepBoss(b, input(p));
  assert.ok(r.boss, 'stepBoss は { boss, events } を返す');
  assert.notEqual(r.boss, b, '新しい boss オブジェクト');
  assert.deepEqual({ ...b }, snap, '元の boss は不変');
  b = r.boss;
  for (let i = 0; i < 5; i++) b = stepBoss(b, input(p)).boss;
  assert.equal(b.state, 'patrol');
  assert.equal(snap.state, 'dormant', '元オブジェクトは dormant のまま');
});

test('25. damageBoss も boss を書き換えず新しい boss を返す（凍結 boss 可）', () => {
  const b = Object.freeze(createBoss({ x: 0, y: 0, z: 0, hp: 100 }));
  const r = damageBoss(b, 30);
  assert.ok(r.boss);
  assert.equal(r.applied, 30);
  assert.equal(r.hp, 70);
  assert.equal(r.boss.hp, 70);
  assert.equal(b.hp, 100, '元は不変');
  const k = damageBoss(b, 999);
  assert.equal(k.defeated, true);
  assert.equal(k.boss.state, 'defeated');
  assert.equal(k.boss.dead, true);
  assert.equal(b.state, 'dormant');
});

test('26. patrol→windup の余剰 dt が windup の残時間へ正で持ち越される', () => {
  const base = createBoss({ x: 0, y: 0, z: 0 });
  const p = FRONT(base, 8);
  const b0 = tick(base, p).boss;
  const b = clone(b0, { state: 'patrol', st: 0.05 });
  const t0 = b.t;
  const r = tick(b, p, { dt: 0.1 });
  assert.equal(r.boss.state, 'windup');
  assert.ok(Math.abs(r.boss.st - (BOSS.WINDUP - 0.05)) < 1e-9, `st=${r.boss.st}`);
  const w = r.events.find((e) => e.type === 'boss_windup');
  assert.ok(w && Math.abs(w.t - (t0 + 0.05)) < 1e-9, `event t=${w && w.t}`);
});

test('27. dormant→patrol の余剰 dt が patrol の残時間へ持ち越される（wake 時刻は境界）', () => {
  const b = createBoss({ x: 0, y: 0, z: 0 });
  const t0 = b.t;
  const r = tick(b, FRONT(b, 8), { dt: 0.1 });
  assert.equal(r.boss.state, 'patrol');
  assert.ok(Math.abs(r.boss.st - (BOSS.PATROL - 0.1)) < 1e-9, `st=${r.boss.st}`);
  const w = r.events.find((e) => e.type === 'boss_wake');
  assert.ok(w && Math.abs(w.t - t0) < 1e-9, `wake t=${w && w.t}`);
});

test('28. windup を跨いで strike が境界から始まるフレームでも、その境界時刻に当たる', () => {
  const base = createBoss({ x: 0, y: 0, z: 0 });
  const p0 = FRONT(base, 8);
  const b = clone(base, { state: 'windup', st: 0.04 });
  const t0 = b.t;
  const r = tick(b, p0, { dt: 0.1 });
  assert.equal(r.boss.state, 'strike');
  assert.ok(Math.abs(r.boss.st - (BOSS.STRIKE - 0.06)) < 1e-9, `strike st=${r.boss.st}`);
  const st = r.events.find((e) => e.type === 'boss_strike');
  assert.ok(st && Math.abs(st.t - (t0 + 0.04)) < 1e-9, `strike t=${st && st.t}`);
  const d = r.events.find((e) => e.type === 'boss_strike_damage');
  assert.ok(d, 'strike 開始境界で範囲内なら当たる');
  assert.ok(Math.abs(d.t - (t0 + 0.04)) < 1e-9, `damage t=${d.t}`);
  assert.equal(d.attack, r.boss.attackId);
});

test('28b. strike から recover へ抜けるフレームでも、strike 中なら 1 回だけ当たる', () => {
  const base = createBoss({ x: 0, y: 0, z: 0 });
  const p0 = FRONT(base, 8);
  const b = clone(base, { state: 'strike', st: 0.04, attackId: 4, hitAttack: -1 });
  const t0 = b.t;
  const r = tick(b, p0, { dt: 0.1 });
  assert.equal(r.boss.state, 'recover');
  assert.ok(Math.abs(r.boss.st - (BOSS.RECOVER - 0.06)) < 1e-9, `recover st=${r.boss.st}`);
  const hits = r.events.filter((e) => e.type === 'boss_strike_damage');
  assert.equal(hits.length, 1);
  assert.equal(hits[0].attack, 4);
  assert.equal(hits[0].t, t0, 'フレーム開始時点で strike は有効');
  const rec = r.events.find((e) => e.type === 'boss_recover');
  assert.ok(rec && Math.abs(rec.t - (t0 + 0.04)) < 1e-9);
});

test('29. 各状態の跨ぎで実消費時間どおりに残りとイベント時刻が決まる（遷移境界の総当たり）', () => {
  const mk = (state, st) => clone(createBoss({ x: 0, y: 0, z: 0 }), { state, st, attackId: 1 });
  const cases = [
    ['patrol', 'windup', BOSS.PATROL], ['windup', 'strike', BOSS.STRIKE],
    ['strike', 'recover', BOSS.RECOVER], ['recover', 'patrol', BOSS.PATROL],
  ];
  for (const [from, next, dur] of cases) {
    const b = mk(from, 0.04);
    const t0 = b.t;
    const r = tick(b, FRONT(b, 20), { dt: 0.1 }); // 範囲外: 攻撃判断は起きない
    const expectedState = next === 'windup' ? 'patrol' : next;
    assert.equal(r.boss.state, expectedState, `${from}->${next}`);
    assert.ok(Math.abs(r.boss.st - (dur - 0.06)) < 1e-9, `${from}->${next} st=${r.boss.st}`);
    if (next === 'strike' || next === 'recover') {
      const ev = r.events.find((e) => e.type === `boss_${next}`);
      assert.ok(ev && Math.abs(ev.t - (t0 + 0.04)) < 1e-9, `${next} event t`);
    }
  }
});

test('30. 大きな yaw（±100π）でも最短方向へ旋回し、有限・決定的', () => {
  const b0 = createBoss({ x: 0, y: 0, z: 0, yaw: 100 * Math.PI });
  const p = P(30, 0, 0);
  const { boss } = run(b0, 2.1, p);
  assert.ok(Number.isFinite(boss.yaw));
  assert.ok(Math.abs(boss.yaw + Math.PI / 2) < 0.05, `yaw=${boss.yaw}`);
  assert.ok(Math.abs(b0.yaw) < 1e-9, `createBoss は 100π を 0 に正規化 yaw=${b0.yaw}`);
});

test('31. 変則 dt 分割でも終端・攻撃 ID・同一攻撃 1 回が保たれる', () => {
  const dts = [0.007, 0.023, 0.051, 0.011, 0.033, 0.1, 0.016, 0.045];
  const b0 = createBoss({ x: 0, y: 0, z: 0 });
  const p = FRONT(b0, 8);
  let b = b0;
  const seen = new Map();
  let tSim = 0, i = 0;
  while (tSim < 9) {
    const dt = dts[i++ % dts.length];
    const r = stepBoss(b, input(p, { dt }));
    b = r.boss;
    tSim += Math.min(dt, 0.1);
    for (const e of r.events) {
      if (e.type === 'boss_strike_damage') seen.set(e.attack, (seen.get(e.attack) || 0) + 1);
    }
  }
  assert.ok(b.attackId >= 1);
  for (const [id, n] of seen) assert.equal(n, 1, `attack#${id} は 1 回`);
  assert.equal(b.hp, b.maxHp, 'プレイヤー攻撃では減らない');
  const dead = damageBoss(b, b.maxHp);
  assert.equal(dead.boss.state, 'defeated');
  const after = stepBoss(dead.boss, input(p));
  assert.deepEqual(after.events, []);
  assert.equal(after.boss.state, 'defeated');
});

test('32. 次状態の出力は呼び側で凍結でき、連続 step に耐える', () => {
  let b = Object.freeze(createBoss({ x: 0, y: 0, z: 0 }));
  const p = Object.freeze({ x: 0, y: 0, z: -8 });
  for (let i = 0; i < 400; i++) b = Object.freeze(stepBoss(b, input(p)).boss);
  assert.ok(b.attackId >= 1);
  assert.ok(['patrol', 'windup', 'strike', 'recover'].includes(b.state));
});
