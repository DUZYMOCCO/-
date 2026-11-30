/**
 * ABYSS DIVE — 大型ボス第 2 号「深淵リヴァイアサン」行動＆予告攻撃: 純粋状態機械のテスト
 *
 * 担保する振る舞い:
 *   1. 生成直後は dormant・HP 満タン・顎は休息（0 rad）・弱点コア非表示。
 *   2. dormant は検知圏外で無害、検知圏内で patrol へ起きる。
 *   3. 通常接触・予告（windup）・回復（recover）・攻撃の有効時間外は一切ダメージを出さない。
 *   4. charge / beam はそれぞれ予告（windup）を挟み、有効時間かつ幾何範囲内だけ一撃。
 *   5. 同一攻撃は二重発火しない（有効時間中に居続けても／出入りしても 1 回）。
 *   6. barrier モードはダメージではなくガードイベントへ変換（HP 減なし）。
 *   7. 撃破はどの状態からでも割り込み、defeated が終端。以後イベント無し。
 *   8. 公開 API は不変（boss・input・playerPos を書き換えない／凍結 boss 可）・決定的。
 *   9. 3D 契約: Jaw.rotation.x は rest 相対・閉 0 / 全開 -0.75 rad、WeakCore は windup 中のみ表示。
 *  10. 時間境界: 実消費時間で残りを正に持ち越し、イベント時刻は遷移境界そのもの。フレーム分割差なし。
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import * as rules from '../js/eco-leviathan-rules.js';
import {
  LEVIATHAN, createBoss, stepBoss, leviathanPose, damageBoss,
  inChargeRange, inBeamRange, inAttackRange, bossForward, normalizeAngle, nextAttack,
} from '../js/eco-leviathan-rules.js';

const P = (x, y, z) => Object.freeze({ x, y, z });
const input = (playerPos, extra = {}) => Object.freeze({
  dt: 1 / 60,
  playerPos,
  playerMode: 'normal',
  playerAlive: true,
  ...extra,
});
const tick = (boss, playerPos, extra = {}) => stepBoss(boss, input(playerPos, extra));
const clone = (b, over = {}) => Object.freeze({ ...b, ...over });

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

const FRONT = (b, d = 12) => P(b.x - Math.sin(b.yaw) * d, b.y, b.z - Math.cos(b.yaw) * d);
const BACK = (b, d = 12) => P(b.x + Math.sin(b.yaw) * d, b.y, b.z + Math.cos(b.yaw) * d);

const base = (over = {}) => clone(createBoss({ x: 0, y: 0, z: 0 }), over);
/** 予告（windup）開始直後の状態を直接与える（攻撃モードを固定して幾何を検証する）。 */
const windupAt = (mode, over = {}) => base({
  state: 'windup', st: LEVIATHAN.WINDUP, attackId: 1, attackMode: mode, ...over,
});
const dmgOf = (events, type = 'boss_leviathan_damage') => events.filter((e) => e.type === type);
const close = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;

test('1. 生成直後は dormant・HP 満タン・顎は閉（0 rad）・弱点コア非表示', () => {
  const b = createBoss({ x: 100, y: -1500, z: -30 });
  assert.equal(b.state, 'dormant');
  assert.equal(b.hp, b.maxHp);
  assert.equal(b.maxHp, LEVIATHAN.MAX_HP);
  assert.equal(b.seed, 1);
  assert.equal(b.attackId, 0);
  assert.equal(b.t, 0);
  const pose = leviathanPose(b);
  assert.equal(pose.jaw, 0);
  assert.equal(pose.weakExposed, false);
  assert.equal(pose.coreGlow, 0);
  assert.equal(createBoss({ seed: 42 }).seed, 42);
});

test('2. dormant は検知圏外で無害、検知圏内で patrol へ起きる', () => {
  const b = createBoss({ x: 0, y: 0, z: 0 });
  const far = tick(b, P(0, 0, -200));
  assert.equal(far.boss.state, 'dormant');
  assert.deepEqual(far.events, []);

  const near = P(0, 0, -40); // WAKE_R 内
  const r = tick(b, near);
  assert.equal(r.boss.state, 'patrol');
  assert.equal(r.events[0].type, 'boss_leviathan_wake');
  assert.equal(r.events[0].t, 0);
});

test('3. 通常接触・予告・回復は無害（攻撃の有効時間外はダメージ 0）', () => {
  const touch = P(0, 0, -1); // 密着
  for (const st of ['dormant', 'patrol', 'windup', 'recover']) {
    const b = st === 'windup'
      ? windupAt('charge', { st: LEVIATHAN.WINDUP * 0.5 })
      : st === 'recover' ? base({ state: 'recover', st: LEVIATHAN.RECOVER * 0.5 }) : base({ state: st });
    const { events } = run(b, 0.4, touch);
    assert.equal(dmgOf(events).length, 0, `${st} は体接触でダメージを出さない`);
    assert.equal(dmgOf(events, 'boss_leviathan_guard').length, 0, `${st} はガードも出さない`);
  }
});

test('4. windup は予告・顎開き・WeakCore 露出のみで無害', () => {
  const b = windupAt('charge');
  const entered = leviathanPose({ ...b, st: LEVIATHAN.WINDUP });
  const almostOpen = leviathanPose({ ...b, st: 0.001 });
  assert.equal(entered.jaw, 0, '予告開始時は閉');
  assert.ok(almostOpen.jaw < -0.74, `jaw=${almostOpen.jaw}`);
  assert.equal(entered.weakExposed, true);
  assert.equal(almostOpen.weakExposed, true);
  assert.ok(almostOpen.coreGlow > 0.9);

  const r4 = run(b, LEVIATHAN.WINDUP * 0.9, FRONT(b, 12));
  assert.equal(dmgOf(r4.events).length, 0, '予告中は範囲内でも当たらない');
  assert.equal(r4.boss.state, 'windup', '予告の残時間が残る');
});

test('5. charge は予告 → 突進で 1 撃だけダメージ（範囲内）', () => {
  const b = windupAt('charge');
  const p = FRONT(b, 12);
  const { boss, events } = run(b, LEVIATHAN.WINDUP + LEVIATHAN.CHARGE + 0.1, p);
  const start = events.find((e) => e.type === 'boss_leviathan_charge');
  assert.ok(start, 'charge 開始イベント');
  assert.equal(start.attack, 'charge');
  assert.equal(start.attackId, 1);
  const dmg = dmgOf(events);
  assert.equal(dmg.length, 1);
  assert.equal(dmg[0].attack, 'charge');
  assert.equal(dmg[0].damage, LEVIATHAN.CHARGE_DAMAGE);
  assert.equal(boss.hp, boss.maxHp, 'ボス HP はプレイヤー攻撃でのみ減る');
});

test('6. beam は予告 → 長射程ビームで 1 撃だけダメージ（範囲内 30 m）', () => {
  const b = windupAt('beam');
  const p = FRONT(b, 30);
  const { boss, events } = run(b, LEVIATHAN.WINDUP + LEVIATHAN.BEAM + 0.1, p);
  const start = events.find((e) => e.type === 'boss_leviathan_beam');
  assert.ok(start);
  assert.equal(start.attack, 'beam');
  const dmg = dmgOf(events);
  assert.equal(dmg.length, 1);
  assert.equal(dmg[0].damage, LEVIATHAN.BEAM_DAMAGE);
  assert.equal(boss.hp, boss.maxHp);
});

test('7. 予告中に範囲内でも当たらず、攻撃の有効時間に入ってから当たる（false hit なし）', () => {
  const b = windupAt('beam');
  const p = FRONT(b, 20);
  const before = run(b, LEVIATHAN.WINDUP - 0.02, p);
  assert.equal(dmgOf(before.events).length, 0, '予告中は当たらない');
  assert.equal(before.boss.state, 'windup');
  const after = tick(before.boss, p, { dt: 0.05 });
  assert.equal(after.boss.state, 'beam');
  assert.equal(dmgOf(after.events).length, 1, '有効時間の開始境界で当たる');
});

test('8. 攻撃範囲外では charge / beam ともダメージ 0（距離）', () => {
  const far = FRONT(windupAt('charge'), LEVIATHAN.CHARGE_R + 6);
  const a = run(windupAt('charge'), LEVIATHAN.WINDUP + LEVIATHAN.CHARGE * 0.3, far);
  assert.equal(dmgOf(a.events).length, 0);

  const farBeam = FRONT(windupAt('beam'), LEVIATHAN.BEAM_R + 6);
  const c = run(windupAt('beam'), LEVIATHAN.WINDUP + LEVIATHAN.BEAM * 0.3, farBeam);
  assert.equal(dmgOf(c.events).length, 0);
});

test('9. 背後は安全（charge / beam とも背後 8 m では当たらない）', () => {
  for (const mode of ['charge', 'beam']) {
    const b = windupAt(mode);
    const behind = BACK(b, 8);
    const { events } = run(b, LEVIATHAN.WINDUP + (mode === 'charge' ? LEVIATHAN.CHARGE : LEVIATHAN.BEAM) + 0.05, behind);
    assert.equal(dmgOf(events).length, 0, `${mode}: 背後は安全`);
  }
});

test('10. 高さが許容外なら当たらない（上下回避）', () => {
  const b1 = windupAt('charge');
  const high1 = P(b1.x, b1.y + LEVIATHAN.CHARGE_HEIGHT + 3, b1.z - 12);
  const r1 = run(b1, LEVIATHAN.WINDUP + LEVIATHAN.CHARGE * 0.3, high1);
  assert.equal(dmgOf(r1.events).length, 0);

  const b2 = windupAt('beam');
  const high2 = P(b2.x, b2.y + LEVIATHAN.BEAM_HEIGHT + 2, b2.z - 30);
  const r2 = run(b2, LEVIATHAN.WINDUP + LEVIATHAN.BEAM * 0.3, high2);
  assert.equal(dmgOf(r2.events).length, 0);
});

test('11. 同一攻撃は二重発火しない（範囲内に居続けても 1 回）', () => {
  const b = windupAt('beam');
  const p = FRONT(b, 20);
  let s = b;
  let n = 0;
  for (let i = 0; i < 300; i++) {
    const r = tick(s, p);
    s = r.boss;
    n += dmgOf(r.events).length;
    if (s.state === 'recover') break;
  }
  assert.equal(n, 1);
});

test('12. 出たり入ったりしても 1 攻撃 1 回、次の攻撃は別 ID で再度当たる', () => {
  const b = windupAt('charge');
  let s = b;
  let n = 0;
  for (let i = 0; i < 300; i++) {
    const q = i % 2 === 0 ? FRONT(b, 10) : P(b.x + 60, b.y, b.z);
    const r = tick(s, q);
    s = r.boss;
    n += dmgOf(r.events).length;
    if (s.state === 'recover') break;
  }
  assert.equal(n, 1);

  const seq = run(
    createBoss({ x: 0, y: 0, z: 0, seed: 3 }), 24, P(0, 0, -14),
  );
  const ids = seq.events.filter((e) => e.type === 'boss_leviathan_windup').map((e) => e.attackId);
  assert.ok(ids.length >= 3, `attacks=${ids.length}`);
  for (let i = 1; i < ids.length; i++) assert.equal(ids[i], ids[i - 1] + 1);
  const dmgIds = dmgOf(seq.events).map((e) => e.attackId);
  const uniq = new Set(dmgIds);
  assert.equal(uniq.size, dmgIds.length, '各攻撃 ID のダメージは 1 回');
});

test('13. barrier モードはダメージではなくガード（charge / beam 両方）', () => {
  for (const mode of ['charge', 'beam']) {
    const b = windupAt(mode);
    const p = FRONT(b, 16);
    const { events } = run(
      b, LEVIATHAN.WINDUP + (mode === 'charge' ? LEVIATHAN.CHARGE : LEVIATHAN.BEAM) + 0.05, p,
      { playerMode: 'barrier' },
    );
    assert.equal(dmgOf(events).length, 0, `${mode}: ダメージなし`);
    const g = dmgOf(events, 'boss_leviathan_guard');
    assert.equal(g.length, 1, `${mode}: ガード 1 回`);
    assert.equal(g[0].damage, 0);
    assert.equal(g[0].attack, mode);
    assert.equal(g[0].attackId, 1);
  }
});

test('14. 撃破された自艇（playerAlive=false）には当たらない', () => {
  const b = windupAt('beam');
  const p = FRONT(b, 20);
  const { events } = run(b, LEVIATHAN.WINDUP + LEVIATHAN.BEAM + 0.05, p, { playerAlive: false });
  assert.equal(dmgOf(events).length, 0);
  assert.equal(dmgOf(events, 'boss_leviathan_guard').length, 0);
});

test('15. damageBoss は HP を減らし 0 で defeated（終端・イベント 0）', () => {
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

  const { events } = run(r2.boss, 6, FRONT(r2.boss, 10));
  assert.equal(events.length, 0);
});

test('16. 予告中に撃破すると割り込み、顎は閉じ弱点も消える（攻撃は始まらない）', () => {
  const b = windupAt('charge', { st: 0.4 });
  const killed = damageBoss(b, b.maxHp);
  assert.equal(killed.boss.state, 'defeated');
  const pose = leviathanPose(killed.boss);
  assert.equal(pose.jaw, 0);
  assert.equal(pose.weakExposed, false);
  assert.equal(pose.coreGlow, 0);
  const { events } = run(killed.boss, 6, FRONT(killed.boss, 8));
  assert.equal(events.length, 0);
  const again = stepBoss(killed.boss, input(FRONT(killed.boss, 8)));
  assert.equal(again.boss, killed.boss, '終端は同じ boss を返す');
  assert.deepEqual(again.events, []);
});

test('17. 攻撃中に撃破しても以後の攻撃は来ない', () => {
  const b = windupAt('beam');
  const p = FRONT(b, 20);
  const first = run(b, LEVIATHAN.WINDUP + 0.1, p);
  assert.equal(first.boss.state, 'beam');
  const killed = damageBoss(first.boss, first.boss.maxHp);
  const after = run(killed.boss, 20, p);
  assert.equal(after.events.length, 0);
});

test('18. 3D 契約: Jaw は rest 相対 0〜-0.75 rad、WeakCore は windup のみ表示', () => {
  const samples = [];
  for (let i = 0; i <= 20; i++) {
    const st = LEVIATHAN.WINDUP * (1 - i / 20);
    samples.push(leviathanPose({ ...windupAt('charge'), st }).jaw);
  }
  assert.equal(samples[0], 0, '予告開始は閉（0）');
  assert.ok(close(samples[samples.length - 1], LEVIATHAN.JAW_OPEN, 1e-9), '予告終端は全開 -0.75');
  assert.ok(close(LEVIATHAN.JAW_OPEN, -0.75, 1e-12), '全開は -0.75 rad');
  for (let i = 0; i < samples.length; i++) {
    assert.ok(samples[i] <= 0 + 1e-12 && samples[i] >= -0.75 - 1e-12, `jaw[${i}]=${samples[i]}`);
    if (i) assert.ok(samples[i] <= samples[i - 1] + 1e-12, '単調に開く');
  }
  assert.equal(leviathanPose(base({ state: 'charge', st: 0.1, attackMode: 'charge' })).jaw, -0.75);
  assert.equal(leviathanPose(base({ state: 'beam', st: 0.1, attackMode: 'beam' })).jaw, -0.75);
  assert.ok(Math.abs(leviathanPose(base({ state: 'recover', st: 1e-6 })).jaw) < 0.01);

  const states = ['dormant', 'patrol', 'windup', 'charge', 'beam', 'recover', 'defeated'];
  for (const st of states) {
    const p = leviathanPose(base({ state: st, st: 0.2, dead: st === 'defeated' }));
    assert.equal(p.weakExposed, st === 'windup', `${st}: WeakCore.visible は windup のみ`);
    assert.ok(p.jaw >= -0.75 - 1e-12 && p.jaw <= 0 + 1e-12, `${st}: jaw 範囲`);
  }
});

test('19. Head / BodySeg1 / BodySeg2 / TailPivot のポーズも純粋に返る（有限・有界）', () => {
  for (const st of ['dormant', 'patrol', 'windup', 'charge', 'beam', 'recover']) {
    for (const rem of [0, 0.3, 1.0]) {
      const pose = leviathanPose(base({ state: st, st: rem, t: 3.7 }));
      for (const k of ['headPitch', 'seg1', 'seg2', 'tail']) {
        assert.ok(Number.isFinite(pose[k]), `${st}.${k} が有限`);
        assert.ok(Math.abs(pose[k]) <= 0.3, `${st}.${k}=${pose[k]} が有界`);
      }
    }
  }
  const a = leviathanPose(base({ state: 'patrol', st: 1, t: 2.5 }));
  const b = leviathanPose(base({ state: 'patrol', st: 1, t: 2.5 }));
  assert.deepEqual(a, b, '同一状態から同一値（決定的）');
  assert.equal('applyLeviathanPose' in rules, false, 'ノード副作用 API は持たない');
});

test('20. 決定的: 同じ seed・同じ入力列から同じイベント列・同じ最終状態', () => {
  const build = () => run(createBoss({ x: -4, y: -800, z: 12, yaw: 0.3, seed: 9 }), 10, P(0, 0, -12));
  const a = build();
  const c = build();
  assert.deepEqual(a.events, c.events);
  const pick = (b) => ({
    s: b.state, hp: b.hp, t: b.t, id: b.attackId, mode: b.attackMode,
    x: b.x, y: b.y, z: b.z, yaw: b.yaw, st: b.st, hit: b.hitAttack,
  });
  assert.deepEqual(pick(a.boss), pick(c.boss));
});

test('21. seed と攻撃番号で攻撃が決まる（nextAttack は純粋・別 seed で系列が変わる）', () => {
  const s1 = [1, 2, 3, 4, 5, 6].map((i) => nextAttack(1, i));
  const s1b = [1, 2, 3, 4, 5, 6].map((i) => nextAttack(1, i));
  assert.deepEqual(s1, s1b);
  for (const a of s1) assert.ok(a === 'charge' || a === 'beam');
  assert.ok(s1.includes('charge') && s1.includes('beam'), `seed1 系列=${s1}`);
  const s2 = [1, 2, 3, 4, 5, 6].map((i) => nextAttack(2, i));
  assert.ok(s2.some((v, i) => v !== s1[i]), 'seed が変われば系列も変わる');
});

test('22. 入力は不変（凍結 boss / input / playerPos で連続 step できる）', () => {
  let b = Object.freeze(createBoss({ x: 0, y: 0, z: 0 }));
  const snap = { ...b };
  const p = Object.freeze({ x: 0, y: 0, z: -14 });
  const inp = Object.freeze({ dt: 1 / 60, playerPos: p, playerMode: 'normal', playerAlive: true });
  const first = stepBoss(b, inp);
  assert.notEqual(first.boss, b);
  for (let i = 0; i < 600; i++) b = Object.freeze(stepBoss(b, inp).boss);
  assert.deepEqual({ ...snap }, { ...createBoss({ x: 0, y: 0, z: 0 }) }, '元 boss は初期値のまま');
  assert.deepEqual(p, { x: 0, y: 0, z: -14 });
  assert.ok(b.attackId >= 1);
});

test('23. 時間境界: dt=0 / NaN は無変化、残時間ちょうどで遷移', () => {
  const b = windupAt('charge', { st: 0.1 });
  const p = FRONT(b, 12);
  const zero = stepBoss(b, input(p, { dt: 0 }));
  assert.deepEqual(zero.events, []);
  assert.equal(zero.boss, b);
  assert.equal(stepBoss(b, input(p, { dt: NaN })).boss.st, 0.1);
  const r = tick(b, p, { dt: 0.1 });
  assert.equal(r.boss.state, 'charge');
  assert.equal(r.boss.st, LEVIATHAN.CHARGE);
});

test('24. 余剰 dt の持ち越し: patrol→windup / dormant→patrol / windup→charge', () => {
  const b0 = base({ state: 'patrol', st: 0.05 });
  const p = FRONT(b0, 12);
  const r = tick(b0, p, { dt: 0.1 });
  assert.equal(r.boss.state, 'windup');
  assert.ok(close(r.boss.st, LEVIATHAN.WINDUP - 0.05), `st=${r.boss.st}`);
  const w = r.events.find((e) => e.type === 'boss_leviathan_windup');
  assert.ok(w && close(w.t, 0.05), `windup t=${w && w.t}`);

  const d = createBoss({ x: 0, y: 0, z: 0 });
  const rd = tick(d, FRONT(d, 12), { dt: 0.1 });
  assert.equal(rd.boss.state, 'patrol');
  assert.ok(close(rd.boss.st, LEVIATHAN.PATROL - 0.1));
  assert.equal(rd.events.find((e) => e.type === 'boss_leviathan_wake').t, 0);

  const b1 = windupAt('charge', { st: 0.04 });
  const r1 = tick(b1, FRONT(b1, 12), { dt: 0.1 });
  assert.equal(r1.boss.state, 'charge');
  assert.ok(close(r1.boss.st, LEVIATHAN.CHARGE - 0.06), `st=${r1.boss.st}`);
  const st = r1.events.find((e) => e.type === 'boss_leviathan_charge');
  assert.ok(st && close(st.t, 0.04), `charge t=${st && st.t}`);
  const dmg = r1.events.find((e) => e.type === 'boss_leviathan_damage');
  assert.ok(dmg && close(dmg.t, 0.04), '攻撃開始境界で当たる');
  assert.equal(dmg.attackId, 1);
});

test('25. charge から recover へ抜けるフレームでも 1 回だけ当たる（境界時刻）', () => {
  const b = base({ state: 'charge', st: 0.04, attackId: 4, attackMode: 'charge', hitAttack: -1 });
  const p = FRONT(b, 10);
  const t0 = b.t;
  const r = tick(b, p, { dt: 0.1 });
  assert.equal(r.boss.state, 'recover');
  assert.ok(close(r.boss.st, LEVIATHAN.RECOVER - 0.06));
  const hits = dmgOf(r.events);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].attackId, 4);
  assert.equal(hits[0].t, t0, 'フレーム開始時点で有効');
  const rec = r.events.find((e) => e.type === 'boss_leviathan_recover');
  assert.ok(rec && close(rec.t, t0 + 0.04));
});

test('26. 全遷移で実消費どおりの残時間とイベント時刻（境界の総当たり）', () => {
  const mk = (state, st) => base({ state, st, attackId: 1, attackMode: 'beam' });
  const cases = [
    ['patrol', 'windup', LEVIATHAN.WINDUP],
    ['windup', 'beam', LEVIATHAN.BEAM],
    ['beam', 'recover', LEVIATHAN.RECOVER],
    ['recover', 'patrol', LEVIATHAN.PATROL],
  ];
  for (const [from, next, dur] of cases) {
    const b = mk(from, 0.04);
    const r = tick(b, FRONT(b, 20), { dt: 0.1 });
    assert.equal(r.boss.state, next, `${from}->${next}`);
    assert.ok(close(r.boss.st, dur - 0.06), `${from}->${next} st=${r.boss.st}`);
    const evName = next === 'beam' ? 'boss_leviathan_beam' : `boss_leviathan_${next}`;
    const ev = r.events.find((e) => e.type === evName);
    if (next === 'patrol') {
      assert.equal(ev, undefined, 'patrol 復帰はイベントを出さない');
      assert.equal(r.events.filter((e) => e.type === 'boss_leviathan_damage').length, 0, '回復中は当たらない');
    } else {
      assert.ok(ev && close(ev.t, 0.04), `${evName} t=${ev && ev.t}`);
    }
  }
});

test('27. フレーム分割差: 1/60・0.05・変則 dt で最終状態と攻撃数が一致', () => {
  const mk = () => createBoss({ x: 0, y: 0, z: 0, seed: 3 });
  const player = P(0, 0, -12); // 正面軸上（旋回差が出ない）
  const a = run(mk(), 6, player, {}, 1 / 60);
  const c = run(mk(), 6, player, {}, 0.05);
  const dts = [0.007, 0.023, 0.051, 0.011, 0.033, 0.1, 0.016, 0.045];
  let d = mk();
  let tSim = 0;
  let i = 0;
  const dEvents = [];
  while (tSim < 6 - 1e-9) {
    const dt = Math.min(dts[i++ % dts.length], 6 - tSim);
    const r = stepBoss(d, input(player, { dt }));
    d = r.boss;
    dEvents.push(...r.events);
    tSim += dt;
  }
  assert.equal(a.boss.state, c.boss.state);
  assert.equal(a.boss.state, d.state);
  assert.equal(a.boss.attackId, c.boss.attackId);
  assert.equal(a.boss.attackId, d.attackId);
  assert.equal(dmgOf(a.events).length, dmgOf(c.events).length);
  assert.equal(dmgOf(a.events).length, dmgOf(dEvents).length);
  assert.ok(Math.abs(a.boss.t - c.boss.t) < 1e-9);
  assert.ok(Math.abs(a.boss.x - c.boss.x) < 1e-6 && Math.abs(a.boss.z - c.boss.z) < 1e-6, '位置も一致');
  assert.ok(Math.abs(a.boss.x - d.x) < 1e-6 && Math.abs(a.boss.z - d.z) < 1e-6);
});

test('28. 向きロック: windup / charge / beam 中は yaw が変わらない（回り込まれても）', () => {
  for (const state of ['windup', 'charge', 'beam']) {
    const b = base({ state, st: 0.5, attackMode: 'charge', attackId: 1 });
    const side = P(20, 0, 0);
    const { boss } = run(b, 0.3, side);
    assert.equal(boss.yaw, b.yaw, `${state} 中は向き固定`);
  }
});

test('29. patrol は自艇の方向へ最短で旋回する（大きな yaw でも有限）', () => {
  const b0 = createBoss({ x: 0, y: 0, z: 0, yaw: 100 * Math.PI });
  assert.ok(Math.abs(b0.yaw) < 1e-9, '生成時に正規化');
  const r = tick(b0, P(30, 0, 0));
  assert.equal(r.boss.state, 'patrol');
  const { boss } = run(b0, 3.0, P(30, 0, 0));
  assert.ok(Number.isFinite(boss.yaw));
  assert.ok(Math.abs(boss.yaw + Math.PI / 2) < 0.06, `yaw=${boss.yaw}`);
});

test('30. charge は前方へ突進し、beam は位置を変えない（幾何と一致）', () => {
  let c = base({ state: 'charge', st: LEVIATHAN.CHARGE, attackMode: 'charge', attackId: 2, yaw: 0 });
  const far = P(0, 0, -200);
  for (let i = 0; i < 11; i++) c = tick(c, far, { dt: 0.05 }).boss; // 0.55 s = CHARGE
  assert.equal(c.state, 'recover');
  assert.ok(close(c.z, -LEVIATHAN.CHARGE_SPEED * LEVIATHAN.CHARGE, 1e-9), `z=${c.z}`);
  assert.ok(close(c.x, 0, 1e-12));

  const s = base({ state: 'beam', st: LEVIATHAN.BEAM, attackMode: 'beam', attackId: 2 });
  const rs = tick(s, far, { dt: 0.3 });
  assert.equal(rs.boss.x, s.x);
  assert.equal(rs.boss.z, s.z);
});

test('31. 幾何ヘルパ: inChargeRange / inBeamRange / inAttackRange（windup は常に false）', () => {
  const b = base({ state: 'charge', attackMode: 'charge' });
  assert.equal(inChargeRange(b, FRONT(b, 10)), true);
  assert.equal(inChargeRange(b, BACK(b, 10)), false);
  assert.equal(inBeamRange(b, FRONT(b, 30)), true, 'ビームは長射程');
  assert.equal(inChargeRange(b, P(b.x, b.y + LEVIATHAN.CHARGE_HEIGHT + 1, b.z - 10)), false);
  assert.equal(inBeamRange(b, P(b.x + 30, b.y, b.z)), false, '横方向は外');
  assert.equal(inAttackRange(base({ state: 'charge' }), FRONT(b, 10)), true);
  assert.equal(inAttackRange(base({ state: 'beam' }), FRONT(b, 30)), true);
  assert.equal(inAttackRange(windupAt('beam'), FRONT(b, 30)), false, '予告中は判定しない');
  assert.equal(inAttackRange(base({ state: 'patrol' }), FRONT(b, 2)), false, '通常状態は判定しない');
  assert.equal(inAttackRange(base({ state: 'charge' }), null), false);
});

test('32. 1 サイクルのイベント順: wake → windup → charge|beam → damage → recover', () => {
  const b = createBoss({ x: 0, y: 0, z: 0, seed: 3 });
  const types = run(b, 6.5, P(0, 0, -12))
    .events.map((e) => e.type);
  const iWake = types.indexOf('boss_leviathan_wake');
  const iWind = types.indexOf('boss_leviathan_windup');
  const iDmg = types.indexOf('boss_leviathan_damage');
  const iRec = types.indexOf('boss_leviathan_recover');
  assert.ok(iWake >= 0 && iWind > iWake, types.join(','));
  assert.ok(iDmg > iWind, types.join(','));
  assert.ok(iRec > iDmg, types.join(','));
});

test('33. 暴走 dt は 0.1 s で頭打ち・イベント時刻は単調', () => {
  const b = createBoss({ x: 0, y: 0, z: 0, seed: 5 });
  const r = tick(b, FRONT(b, 12), { dt: 5 });
  assert.ok(r.boss.t <= 0.1 + 1e-9 && r.boss.t > 0);

  let s = createBoss({ x: 0, y: 0, z: 0, seed: 5 });
  let last = -Infinity;
  for (let i = 0; i < 60 * 12; i++) {
    const q = FRONT(s, 12);
    const rr = stepBoss(s, input(q, { dt: 1 / 60 }));
    s = rr.boss;
    for (const e of rr.events) {
      assert.ok(e.t >= last - 1e-12, `t 単調: ${e.t} < ${last}`);
      last = e.t;
    }
  }
  assert.ok(s.attackId >= 2);
  assert.equal(s.hp, s.maxHp, 'ボス HP はプレイヤー攻撃では減らない');
});

test('34. 長丁場でも攻撃 ID は単調増加し、各攻撃 1 回・終端後は完全停止', () => {
  let b = createBoss({ x: 0, y: 0, z: 0, seed: 7 });
  const counts = new Map();
  const modes = new Set();
  for (let i = 0; i < 60 * 30; i++) {
    const q = FRONT(b, 14);
    const r = stepBoss(b, input(q));
    b = r.boss;
    for (const e of r.events) {
      if (e.type === 'boss_leviathan_windup') modes.add(e.attack);
      if (e.type === 'boss_leviathan_damage') counts.set(e.attackId, (counts.get(e.attackId) || 0) + 1);
    }
  }
  assert.ok(b.attackId >= 3);
  assert.equal(modes.size, 2, `両モードが出る: ${[...modes]}`);
  for (const [id, n] of counts) assert.equal(n, 1, `attack#${id}`);
  const dead = damageBoss(b, b.maxHp);
  assert.equal(dead.boss.state, 'defeated');
  assert.deepEqual(stepBoss(dead.boss, input(P(0, 0, -8))).events, []);
  assert.equal(leviathanPose(dead.boss).jaw, 0);
});

test('35. 前方ベクトルと角度正規化の規約（Three.js: yaw=0 で -Z、+Y 上）', () => {
  const f = bossForward(0);
  assert.ok(close(f.x, 0, 1e-12) && close(f.z, -1, 1e-12) && f.y === 0);
  const f2 = bossForward(Math.PI / 2);
  assert.ok(close(f2.x, -1, 1e-12) && close(f2.z, 0, 1e-12));
  assert.ok(close(normalizeAngle(3 * Math.PI), Math.PI, 1e-12));
  assert.ok(close(normalizeAngle(-3 * Math.PI), Math.PI, 1e-12));
  const b = createBoss({ x: 0, y: 0, z: 0, yaw: Math.PI / 2 });
  assert.equal(inChargeRange(b, P(-10, 0, 0)), true, 'yaw=π/2 の前方は -X');
  assert.equal(inChargeRange(b, P(10, 0, 0)), false);
});
