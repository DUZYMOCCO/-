import assert from 'node:assert/strict';
import test from 'node:test';
import {
  STEALTH_FINISHES, STEALTH_FINISH_IDS, pickStealthFinish,
  createStealthFinishState, beginStealthFinish, stepStealthFinish,
} from '../js/stealth_finish.mjs';
import { playerClip } from '../js/actor_scene.mjs';

// [clip, name, duration, hitAt, weapons]
const EXPECTED = {
  backstab: ['StealthKill_Backstab', '背後急所突き', 0.90, 0.45, ['stick', 'bat', 'katana']],
  throat: ['StealthKill_Throat', '首元一閃', 0.92, 0.46, ['katana', 'stick', 'bat']],
  choke: ['StealthKill_Choke', '背後絞め落とし', 1.05, 0.55, ['stick', 'bat', 'hammer', 'katana']],
  sweep: ['StealthKill_Sweep', '足払い追撃', 0.95, 0.54, ['stick', 'bat', 'hammer', 'katana']],
  skull: ['StealthKill_Skull', '後頭部強打', 0.95, 0.48, ['hammer', 'bat', 'stick']],
  iai: ['StealthKill_Iai', '居合抜き', 0.88, 0.42, ['katana', 'stick']],
  headlock: ['StealthKill_Headlock', '頭固め投げ', 40 / 24, 0.625, ['stick', 'bat', 'hammer', 'katana']],
  german: ['StealthKill_GermanRelease', '投げっぱなしジャーマン', 98 / 24, 64 / 98, ['stick', 'bat', 'hammer', 'katana']],
  german_hold: ['StealthKill_GermanHold', 'ジャーマンスープレックス・ホールド', 98 / 24, 64 / 98, ['stick', 'bat', 'hammer', 'katana']],
};

const cycling = (values) => {
  let i = 0;
  return () => values[i++ % values.length];
};

test('German release and hold are distinct paired finishes and skip an incompatible rig', () => {
  const target = { alive: true };
  const picks = ['german', 'german_hold'].map((id, i) => {
    const state = createStealthFinishState();
    const finish = beginStealthFinish(state, target, 'hammer', () => i ? .999 : .75);
    assert.equal(finish.id, id);
    const start = stepStealthFinish(state, .016);
    assert.ok(start.pairedPose && start.victimClip && start.hideWeapon);
    return start.victimClip;
  });
  assert.notEqual(...picks);
  const fallback = beginStealthFinish(createStealthFinishState(), target, 'hammer', () => 1, false);
  assert.ok(fallback && !fallback.pairedPose);
});

// 決定論的な xorshift32。抽選の多様性を実測するために使う。
const seeded = (seed = 0x9e3779b9) => {
  let x = seed >>> 0;
  return () => {
    x ^= x << 13; x >>>= 0;
    x ^= x >>> 17;
    x ^= x << 5; x >>>= 0;
    return x / 4294967296;
  };
};

test('9種の暗殺モーション（ID・クリップ・尺・ヒット位置・武器種）が揃っている', () => {
  assert.deepEqual([...STEALTH_FINISH_IDS], Object.keys(EXPECTED));
  assert.ok(Object.isFrozen(STEALTH_FINISH_IDS));
  assert.ok(Object.isFrozen(STEALTH_FINISHES));
  for (const [id, [clip, name, duration, hitAt, weapons]] of Object.entries(EXPECTED)) {
    const def = STEALTH_FINISHES[id];
    assert.equal(def.id, id);
    assert.equal(def.clip, clip);
    assert.match(def.clip, /^StealthKill_/);
    assert.equal(def.name, name);
    assert.equal(def.duration, duration);
    assert.equal(def.hitAt, hitAt);
    assert.deepEqual(def.weapons, weapons);
    assert.ok(def.hitAt > 0 && def.hitAt < def.duration, id);
  }
});

test('装備武器に合う技を抽選し、直前と同じ技は続けない（複数候補時）', () => {
  for (const weapon of ['stick', 'bat', 'hammer', 'katana']) {
    const allowed = STEALTH_FINISH_IDS.filter((id) => STEALTH_FINISHES[id].weapons.includes(weapon));
    assert.ok(allowed.length > 1, weapon);
    const seen = new Set();
    let last = null;
    const rng = seeded(allowed.length * 7919);
    for (let i = 0; i < 240; i++) {
      const def = pickStealthFinish(weapon, last, rng);
      assert.ok(def && def.weapons.includes(weapon), `${weapon} に ${def?.id}`);
      assert.notEqual(def.id, last, `${weapon}: 連続で同じ技`);
      seen.add(def.id);
      last = def.id;
    }
    // 除外し続けても全候補が出る＝多様性がある
    assert.deepEqual([...seen].sort(), [...allowed].sort(), weapon);
  }
  // 未知の武器IDはすべての技から選ぶ
  const seen = new Set();
  let last = null;
  const rng = seeded();
  for (let i = 0; i < 600; i++) {
    const def = pickStealthFinish('gun', last, rng);
    assert.notEqual(def.id, last);
    seen.add(def.id);
    last = def.id;
  }
  assert.equal(seen.size, STEALTH_FINISH_IDS.length);
  // rng の端でも範囲外へ出ない
  assert.equal(pickStealthFinish('katana', null, () => 0).id, 'backstab');
  assert.equal(pickStealthFinish('hammer', null, () => 1).id, 'german_hold');
});

test('開始からヒット確定・完了までが滑らかに進む', () => {
  const state = createStealthFinishState();
  assert.deepEqual(state, { active: null, lastId: null });
  assert.equal(beginStealthFinish(state, null, 'stick'), null);
  assert.equal(beginStealthFinish(state, { alive: false }, 'stick'), null);
  assert.equal(state.active, null);

  const target = { x: 1, z: 2, alive: true, displayName: 'ゾンビ' };
  const fin = beginStealthFinish(state, target, 'katana', () => 0);
  assert.ok(fin);
  assert.equal(fin.target, target);
  assert.equal(fin.elapsed, 0);
  assert.equal(fin.progress, 0);
  assert.equal(fin.struck, false);
  assert.deepEqual(fin.weapons, STEALTH_FINISHES[fin.id].weapons);
  assert.equal(state.lastId, fin.id);
  // 進行中は二重開始しない
  assert.equal(beginStealthFinish(state, target, 'katana'), null);

  // 非アクティブ時は無進行
  assert.deepEqual(stepStealthFinish(createStealthFinishState(), 0.5),
    {
      active: false, strikeNow: false, done: false, clip: null, name: null, progress: 0, target: null,
      id: null, victimClip: null, hideWeapon: false, backOffset: 0, pairedPose: null,
    });

  let strikes = 0, done = false, prev = 0, guard = 0;
  while (guard++ < 200) {
    const res = stepStealthFinish(state, 0.02);
    assert.equal(res.clip, fin.clip);
    assert.equal(res.name, fin.name);
    assert.equal(res.target, target);
    assert.ok(res.progress >= prev, 'progress は単調増加');
    prev = res.progress;
    if (res.strikeNow) {
      strikes++;
      assert.ok(res.progress >= fin.hitAt, 'strikeNow は hitAt 以降');
    }
    if (res.done) { done = true; break; }
    assert.equal(res.active, true);
    assert.ok(res.progress >= 0 && res.progress < 1);
  }
  assert.equal(strikes, 1, 'strikeNow はちょうど1回');
  assert.equal(done, true);
  assert.equal(state.active, null, '完了後は active を解放');
  // 完了後は再びアイドル
  assert.equal(stepStealthFinish(state, 0.02).done, false);
});

test('dt は 0.1 秒にクランプされ、hitAt と完了のタイミングが正確', () => {
  const state = createStealthFinishState();
  const fin = beginStealthFinish(state, { alive: true }, 'katana', () => 0);
  assert.equal(fin.id, 'backstab'); // duration 0.90 / hitAt 0.45
  const steps = [];
  for (let i = 0; i < 5; i++) steps.push(stepStealthFinish(state, 0.5)); // 0.1 へクランプ
  assert.equal(state.active.elapsed, 0.5);
  assert.deepEqual(steps.map((r) => r.strikeNow), [false, false, false, false, true]);
  assert.ok(Math.abs(steps[4].progress - 0.5 / 0.9) < 1e-9);
  let last = null;
  let doneAt = 0;
  for (let i = 1; i <= 10; i++) {
    last = stepStealthFinish(state, 0.15);
    if (last.done) { doneAt = i; break; }
  }
  // 浮動小数の端数で完了が 1 ステップ遅れない。
  assert.equal(doneAt, 4, '残り 0.4 秒を 0.1 秒刻みで詰めて完了');
  assert.equal(last.progress, 1);
  assert.equal(last.active, false);
  assert.equal(last.strikeNow, false, '完了フレームで二重にヒットしない');
});

test('finish.active 中は playerClip が暗殺クリップを最優先で返す', () => {
  const finish = { active: true, clip: 'StealthKill_Choke', progress: 0.5 };
  assert.equal(playerClip('prone', true, { swinging: true, weaponId: 'katana', step: 2 }, 1, 'Run', finish), 'StealthKill_Choke');
  assert.equal(playerClip('stand', false, null, 0, 'Idle', finish), 'StealthKill_Choke');
  // 非アクティブ・クリップ無しは従来どおり（既存挙動を壊さない）
  assert.equal(playerClip('prone', false, null, 0, 'Idle', { active: false, clip: 'StealthKill_Choke' }), 'Prone');
  assert.equal(playerClip('stand', true, null, 1, 'Idle', null), 'GunAim');
  assert.equal(playerClip('stand', false, { swinging: true, progress: 0.5, weaponId: 'bat', step: 1 }, 0), 'Melee_Precision_bat_1');
  assert.equal(playerClip('stand', false, null, 0), 'Idle');
  assert.equal(playerClip('stand', false, null, 0.4, 'Idle', { active: true, clip: '' }), 'Walk');
});

test('ジャーマンスープレックスは投げ手と受け手のペアクリップとして登録されている', () => {
  const def = STEALTH_FINISHES.german;
  assert.equal(def.id, 'german');
  assert.equal(def.clip, 'StealthKill_GermanRelease');
  assert.equal(def.victimClip, 'StealthVictim_GermanRelease');
  assert.equal(def.name, '投げっぱなしジャーマン');
  assert.equal(def.duration, 98 / 24);
  assert.equal(def.hitAt, 64 / 98);
  assert.ok(def.pairedPose.z > 0);
  assert.equal(def.hideWeapon, true);
  assert.deepEqual(def.weapons, ['stick', 'bat', 'hammer', 'katana']);
  // 受け手クリップは投げ手クリップの StealthKill_ を StealthVictim_ に置換した名前になる
  assert.equal(def.victimClip, def.clip.replace('StealthKill_', 'StealthVictim_'));
  // 4 種の近接武器すべてで抽選対象に入る
  for (const weapon of ['stick', 'bat', 'hammer', 'katana']) {
    assert.ok(def.weapons.includes(weapon), weapon);
    const ids = new Set();
    const rng = seeded(0x51ed);
    let last = null;
    for (let i = 0; i < 400; i++) {
      const picked = pickStealthFinish(weapon, last, rng);
      assert.ok(picked.weapons.includes(weapon), `${weapon} → ${picked.id}`);
      ids.add(picked.id);
      last = picked.id;
    }
    assert.ok(ids.has('german'), `${weapon} で german が抽選されない`);
    assert.ok(ids.has('german_hold'), `${weapon} で german_hold が抽選されない`);
  }
});

test('ジャーマン進行中はペア情報を返し、着地で一度だけ strikeNow・終端で done', () => {
  const state = createStealthFinishState();
  const target = { x: 0, z: 0, alive: true };
  const fin = beginStealthFinish(state, target, 'hammer', () => .75);
  assert.equal(fin.id, 'german');

  const seen = [];
  let strikeAt = null;
  let doneRes = null;
  for (let i = 0; i < 400; i++) {
    const res = stepStealthFinish(state, 0.02);
    seen.push(res);
    assert.equal(res.id, 'german');
    assert.equal(res.victimClip, 'StealthVictim_GermanRelease');
    assert.equal(res.hideWeapon, true);
    assert.equal(res.pairedPose, STEALTH_FINISHES.german.pairedPose);
    assert.equal(res.clip, 'StealthKill_GermanRelease');
    assert.equal(res.target, target);
    if (res.strikeNow) strikeAt = res.progress;
    if (res.done) { doneRes = res; break; }
  }
  assert.ok(seen.length > 1);
  assert.ok(strikeAt !== null, 'strikeNow が来ない');
  assert.ok(strikeAt >= 64 / 98 - 1e-9, 'strikeNow は hitAt 以降');
  assert.equal(seen.filter((res) => res.strikeNow).length, 1);
  assert.ok(doneRes, 'done が来ない');
  assert.equal(doneRes.progress, 1);
  assert.equal(doneRes.active, false);
  // 完了後（state.active === null）はペア用フィールドが中立値に戻る
  const idle = stepStealthFinish(state, 0.02);
  assert.equal(idle.id, null);
  assert.equal(idle.victimClip, null);
  assert.equal(idle.hideWeapon, false);
  assert.equal(idle.backOffset, 0);
  assert.equal(idle.pairedPose, null);
});

test('ペアクリップを持たない技は victimClip/hideWeapon/backOffset が既定値', () => {
  const state = createStealthFinishState();
  const fin = beginStealthFinish(state, { alive: true }, 'katana', () => 0);
  assert.equal(fin.id, 'backstab');
  const res = stepStealthFinish(state, 0.02);
  assert.equal(res.id, 'backstab');
  assert.equal(res.victimClip, null);
  assert.equal(res.hideWeapon, false);
  assert.equal(res.backOffset, 0);
});
