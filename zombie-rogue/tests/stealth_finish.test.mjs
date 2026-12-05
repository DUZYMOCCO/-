import assert from 'node:assert/strict';
import test from 'node:test';
import {
  STEALTH_FINISHES, STEALTH_FINISH_IDS, pickStealthFinish,
  createStealthFinishState, beginStealthFinish, stepStealthFinish,
} from '../js/stealth_finish.mjs';
import { playerClip } from '../js/actor_scene.mjs';

const ALL = ['stick', 'bat', 'hammer', 'katana'];
const BLUNT = ['stick', 'bat', 'hammer'];

// [clip, name, duration, hitAt, weapons, victimClip?]
// 完全ペア同期の 5 本。受け手クリップ名は StealthKill_ → StealthVictim_ の置換。
const PAIRED = {
  choke: ['StealthKill_ChokePair', '背後絞め落とし', 2.20, 0.72, ALL],
  skull: ['StealthKill_SkullPair', '膝蹴り・後頭部強打', 1.55, 0.58, BLUNT],
  throat: ['StealthKill_ThroatPair', '肩押さえ・首元一閃', 1.45, 0.44, ['katana']],
  german: ['StealthKill_GermanRelease', '投げっぱなしジャーマン', 98 / 24, 64 / 98, ALL],
  german_hold: ['StealthKill_GermanHold', 'ジャーマンスープレックス・ホールド', 98 / 24, 64 / 98, ALL],
};
// ペア非対応リグ（女山賊・段差）用フォールバック。単体クリップ・受け手なし。
const FALLBACK = {
  fallback_choke: ['StealthKill_Choke', '背後絞め落とし', 1.05, 0.55, ALL],
  fallback_skull: ['StealthKill_Skull', '後頭部強打', 0.95, 0.48, BLUNT],
  fallback_throat: ['StealthKill_Throat', '首元一閃', 0.92, 0.46, ['katana']],
};
const EXPECTED = { ...PAIRED, ...FALLBACK };

const cycling = (values) => {
  let i = 0;
  return () => values[i++ % values.length];
};

// 指定した id が出るまで rng を走査して開始する（プール構成が変わっても壊れない）
const beginById = (id, weapon, canPair = true) => {
  for (let v = 0.0005; v < 1; v += 0.001) {
    const state = createStealthFinishState();
    const fin = beginStealthFinish(state, { alive: true }, weapon, () => v, canPair);
    if (fin && fin.id === id) return { state, fin };
    state.active = null;
  }
  throw new Error(`${id} が抽選されない`);
};

test('German release and hold are distinct paired finishes and skip an incompatible rig', () => {
  const picks = ['german', 'german_hold'].map((id) => {
    const { state, fin: finish } = beginById(id, 'hammer');
    assert.equal(finish.id, id);
    const start = stepStealthFinish(state, .016);
    assert.ok(start.pairedPose && start.victimClip && start.hideWeapon);
    return start.victimClip;
  });
  assert.notEqual(...picks);
  const fallback = beginStealthFinish(createStealthFinishState(), { alive: true }, 'hammer', () => 1, false);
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

test('8種の暗殺モーション（5本のペア技＋3本のフォールバック）が揃っている', () => {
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
    if (PAIRED[id]) {
      // 5本のペア技は受け手クリップと組手の最終骨盤位置を持つ
      assert.equal(def.victimClip, clip.replace('StealthKill_', 'StealthVictim_'), id);
      assert.ok(def.pairedPose && Number.isFinite(def.pairedPose.x) && Number.isFinite(def.pairedPose.z), id);
      assert.equal(def.fallbackOnly, undefined, id);
      if (id !== 'skull' && id !== 'throat') assert.equal(def.hideWeapon, true, id);
    } else {
      // フォールバックは単体モーション。受け手クリップを持たない。
      assert.equal(def.victimClip, undefined, id);
      assert.equal(def.pairedPose, undefined, id);
      assert.equal(def.fallbackOnly, true, id);
    }
  }
});

test('装備武器に合う技を抽選し、直前と同じ技は続けない（複数候補時）', () => {
  for (const weapon of ALL) {
    const allowed = STEALTH_FINISH_IDS.filter((id) => STEALTH_FINISHES[id].weapons.includes(weapon)
      && STEALTH_FINISHES[id].pairedPose);
    assert.ok(allowed.length > 1, weapon);
    const seen = new Set();
    let last = null;
    const rng = seeded(allowed.length * 7919);
    for (let i = 0; i < 240; i++) {
      const def = pickStealthFinish(weapon, last, rng);
      assert.ok(def && def.weapons.includes(weapon), `${weapon} に ${def?.id}`);
      assert.ok(def.pairedPose, `${weapon}: ペア非対応の ${def.id} が混ざった`);
      assert.notEqual(def.id, last, `${weapon}: 連続で同じ技`);
      seen.add(def.id);
      last = def.id;
    }
    // 除外し続けても全候補が出る＝多様性がある
    assert.deepEqual([...seen].sort(), [...allowed].sort(), weapon);
  }
  // rng の端でも範囲外へ出ない
  assert.equal(pickStealthFinish('katana', null, () => 0).id, 'choke');
  assert.equal(pickStealthFinish('katana', null, () => 1).id, 'german_hold');
  assert.equal(pickStealthFinish('hammer', null, () => 0).id, 'choke');
});

test('ペア非対応リグはフォールバック枠からだけ抽選する', () => {
  for (const weapon of ALL) {
    const allowed = STEALTH_FINISH_IDS.filter((id) => STEALTH_FINISHES[id].weapons.includes(weapon)
      && STEALTH_FINISHES[id].fallbackOnly);
    assert.ok(allowed.length >= 1, weapon);
    const seen = new Set();
    let last = null;
    const rng = seeded(0x2545f491);
    for (let i = 0; i < 200; i++) {
      const def = pickStealthFinish(weapon, last, rng, false);
      assert.ok(def.fallbackOnly, `${weapon}: ペア技 ${def.id} が漏れた`);
      assert.ok(def.weapons.includes(weapon), `${weapon} に ${def.id}`);
      assert.notEqual(def.id, last);
      seen.add(def.id);
      last = def.id;
    }
    assert.deepEqual([...seen].sort(), [...allowed].sort(), weapon);
  }
  // 未知の武器IDは対象プール全種から選ぶ
  const seen = new Set();
  let last = null;
  const rng = seeded();
  for (let i = 0; i < 600; i++) {
    const def = pickStealthFinish('gun', last, rng);
    assert.notEqual(def.id, last);
    seen.add(def.id);
    last = def.id;
  }
  assert.deepEqual([...seen].sort(),
    STEALTH_FINISH_IDS.filter((id) => STEALTH_FINISHES[id].pairedPose).sort());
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
      active: false, strikeNow: false, cueNow: false, done: false, clip: null, name: null, progress: 0, target: null,
      id: null, victimClip: null, hideWeapon: false, backOffset: 0, pairedPose: null,
    });

  let strikes = 0, done = false, prev = 0, guard = 0;
  while (guard++ < 400) {
    const res = stepStealthFinish(state, 0.02);
    assert.equal(res.clip, fin.clip);
    assert.equal(res.name, fin.name);
    assert.equal(res.target, target);
    assert.ok(res.progress >= prev, 'progress は単調増加');
    prev = res.progress;
    if (res.strikeNow) {
      strikes++;
      assert.ok(res.progress + 1e-6 >= fin.hitAt, 'strikeNow は hitAt 以降');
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
  assert.equal(fin.id, 'choke'); // duration 2.20 / hitAt 0.72
  const steps = [];
  for (let i = 0; i < 20; i++) steps.push(stepStealthFinish(state, 0.5)); // 0.1 へクランプ
  assert.ok(Math.abs(state.active.elapsed - 2.0) < 1e-9, `elapsed ${state.active.elapsed}`);
  // hitAt 0.72 × 2.20s = 1.584s なので 16 ステップ目（1.6s）でヒット
  const firstStrike = steps.findIndex((r) => r.strikeNow);
  assert.equal(firstStrike, 15, '1.6s のステップでヒット');
  assert.equal(steps.filter((r) => r.strikeNow).length, 1, 'ヒットはちょうど1回');
  assert.ok(Math.abs(steps[15].progress - 1.6 / 2.2) < 1e-9);
  let last = null;
  let doneAt = 0;
  for (let i = 1; i <= 20; i++) {
    last = stepStealthFinish(state, 0.15);
    if (last.done) { doneAt = i; break; }
  }
  // 残り 0.2 秒を 0.1 秒刻みで詰めて完了
  assert.equal(doneAt, 2, '残り 0.2 秒を 0.1 秒刻みで詰めて完了');
  assert.equal(last.progress, 1);
  assert.equal(last.active, false);
  assert.equal(last.strikeNow, false, '完了フレームで二重にヒットしない');
});

test('finish.active 中は playerClip が暗殺クリップを最優先で返す', () => {
  const finish = { active: true, clip: 'StealthKill_ChokePair', progress: 0.5 };
  assert.equal(playerClip('prone', true, { swinging: true, weaponId: 'katana', step: 2 }, 1, 'Run', finish), 'StealthKill_ChokePair');
  assert.equal(playerClip('stand', false, null, 0, 'Idle', finish), 'StealthKill_ChokePair');
  // 非アクティブ・クリップ無しは従来どおり（既存挙動を壊さない）
  assert.equal(playerClip('prone', false, null, 0, 'Idle', { active: false, clip: 'StealthKill_ChokePair' }), 'Prone');
  assert.equal(playerClip('stand', true, null, 1, 'Idle', null), 'GunAim');
  assert.equal(playerClip('stand', false, { swinging: true, progress: 0.5, weaponId: 'bat', step: 1 }, 0), 'Melee_Precision_bat_1');
  assert.equal(playerClip('stand', false, null, 0), 'Idle');
  assert.equal(playerClip('stand', false, null, 0.4, 'Idle', { active: true, clip: '' }), 'Walk');
});

test('ペア技5本は投げ手と受け手のクリップが対で登録されている', () => {
  for (const [id, [clip, , duration, hitAt, weapons]] of Object.entries(PAIRED)) {
    const def = STEALTH_FINISHES[id];
    assert.equal(def.clip, clip, id);
    assert.equal(def.duration, duration, id);
    assert.equal(def.hitAt, hitAt, id);
    assert.deepEqual(def.weapons, weapons, id);
    assert.equal(def.victimClip, clip.replace('StealthKill_', 'StealthVictim_'), id);
    assert.ok(def.pairedPose && Number.isFinite(def.pairedPose.x) && Number.isFinite(def.pairedPose.z), id);
    // 4 種の近接武器すべてで抽選対象に入る
    for (const weapon of weapons) {
      const ids = new Set();
      const rng = seeded(0x51ed);
      let last = null;
      for (let i = 0; i < 400; i++) {
        const picked = pickStealthFinish(weapon, last, rng);
        assert.ok(picked.weapons.includes(weapon), `${weapon} → ${picked.id}`);
        ids.add(picked.id);
        last = picked.id;
      }
      assert.ok(ids.has(id), `${weapon} で ${id} が抽選されない`);
    }
  }
});

test('進行中はペア情報を返し、着地で一度だけ strikeNow・終端で done', () => {
  for (const [id, [, , , hitAt, weapons]] of Object.entries(PAIRED)) {
    const state = createStealthFinishState();
    const target = { x: 0, z: 0, alive: true };
    // その技を抽選できる武器で、id が出るまで rng をずらす
    let fin = null;
    for (const weapon of weapons) {
      for (let v = 0.0005; v < 1; v += 0.001) {
        state.active = null; state.lastId = null;
        fin = beginStealthFinish(state, target, weapon, () => v);
        if (fin && fin.id === id) break;
      }
      if (fin && fin.id === id) break;
    }
    assert.equal(fin.id, id);

    const seen = [];
    let strikeAt = null;
    let doneRes = null;
    for (let i = 0; i < 900; i++) {
      const res = stepStealthFinish(state, 0.02);
      seen.push(res);
      assert.equal(res.id, id);
      assert.equal(res.victimClip, STEALTH_FINISHES[id].victimClip);
      assert.equal(res.clip, STEALTH_FINISHES[id].clip);
      assert.equal(res.pairedPose, STEALTH_FINISHES[id].pairedPose);
      assert.equal(res.target, target);
      if (res.strikeNow) strikeAt = res.progress;
      if (res.done) { doneRes = res; break; }
    }
    assert.ok(seen.length > 1, id);
    assert.ok(strikeAt !== null, `${id}: strikeNow が来ない`);
    assert.ok(strikeAt + 1e-6 >= hitAt, `${id}: strikeNow は hitAt 以降`);
    assert.equal(seen.filter((res) => res.strikeNow).length, 1, id);
    assert.ok(doneRes, `${id}: done が来ない`);
    assert.equal(doneRes.progress, 1);
    assert.equal(doneRes.active, false);
    // 完了後（state.active === null）はペア用フィールドが中立値に戻る
    const idle = stepStealthFinish(state, 0.02);
    assert.equal(idle.id, null);
    assert.equal(idle.victimClip, null);
    assert.equal(idle.hideWeapon, false);
    assert.equal(idle.backOffset, 0);
    assert.equal(idle.pairedPose, null);
  }
});

test('膝蹴り予備動作 cueAt は膝蹴りの瞬間に一度だけ発火する', () => {
  const state = createStealthFinishState();
  let fin = null;
  for (let v = 0.0005; v < 1; v += 0.001) {
    state.active = null; state.lastId = null;
    fin = beginStealthFinish(state, { alive: true }, 'bat', () => v);
    if (fin && fin.id === 'skull') break;
  }
  assert.equal(fin.id, 'skull');
  assert.ok(Number.isFinite(fin.cueAt) && fin.cueAt > 0 && fin.cueAt < fin.hitAt);
  let cues = 0;
  for (let i = 0; i < 200; i++) {
    const res = stepStealthFinish(state, 0.02);
    if (res.cueNow) cues++;
    if (res.done) break;
  }
  assert.equal(cues, 1, 'cueNow はちょうど1回');
});

test('フォールバック技は victimClip/hideWeapon/backOffset が既定値', () => {
  const state = createStealthFinishState();
  const fin = beginStealthFinish(state, { alive: true }, 'katana', () => 0, false);
  assert.equal(fin.id, 'fallback_choke');
  const res = stepStealthFinish(state, 0.02);
  assert.equal(res.id, 'fallback_choke');
  assert.equal(res.victimClip, null);
  // 絞め落としは素手の技なので武器は隠す。受け手クリップと組手位置は持たない。
  assert.equal(res.hideWeapon, STEALTH_FINISHES.fallback_choke.hideWeapon);
  assert.equal(res.backOffset, 0);
  assert.equal(res.pairedPose, null);
});
