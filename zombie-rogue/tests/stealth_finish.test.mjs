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
// 完全ペア同期の 12 本。受け手クリップ名は StealthKill_ → StealthVictim_ の置換。
const PAIRED = {
  choke: ['StealthKill_ChokePair', '背後絞め落とし', 2.20, 0.72, ALL],
  skull: ['StealthKill_SkullPair', '膝蹴り・後頭部強打', 1.55, 0.58, BLUNT],
  throat: ['StealthKill_ThroatPair', '肩押さえ・首元一閃', 1.45, 0.44, ['katana']],
  german: ['StealthKill_GermanRelease', '投げっぱなしジャーマン', 98 / 24, 64 / 98, ALL],
  german_hold: ['StealthKill_GermanHold', 'ジャーマンスープレックス・ホールド', 98 / 24, 64 / 98, ALL],
  chokeslam: ['StealthKill_Chokeslam', 'チョークスラム', 88 / 24, 56 / 88, ALL],
  powerbomb_slam: ['StealthKill_PowerbombSlam', '叩きつけパワーボム', 88 / 24, 52 / 88, ALL],
  powerbomb_release: ['StealthKill_PowerbombRelease', '投げっぱなしパワーボム', 88 / 24, 52 / 88, ALL],
  piledriver_prone: ['StealthKill_PiledriverProne', 'パイルドライバー（うつ伏せ）', 100 / 24, 56 / 100, ALL],
  piledriver_supine: ['StealthKill_PiledriverSupine', 'パイルドライバー（仰向け転がり）', 110 / 24, 56 / 110, ALL],
  piledriver_prone_pain: ['StealthKill_PiledriverPronePain', 'パイルドライバー（うつ伏せ悶絶）', 148 / 24, 56 / 148, ALL],
  piledriver_supine_pain: ['StealthKill_PiledriverSupinePain', 'パイルドライバー（仰向け悶絶）', 158 / 24, 56 / 158, ALL],
};
const EXPECTED = { ...PAIRED };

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

test('German release and hold are distinct paired finishes', () => {
  const picks = ['german', 'german_hold'].map((id) => {
    const { state, fin: finish } = beginById(id, 'hammer');
    assert.equal(finish.id, id);
    const start = stepStealthFinish(state, .016);
    assert.ok(start.pairedPose && start.victimClip && start.hideWeapon);
    return start.victimClip;
  });
  assert.notEqual(...picks);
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

test('5種の完全ペア同期暗殺のみが登録され、旧フォールバックは完全に削除されている', () => {
  assert.deepEqual([...STEALTH_FINISH_IDS], Object.keys(EXPECTED));
  assert.ok(Object.isFrozen(STEALTH_FINISH_IDS));
  assert.ok(Object.isFrozen(STEALTH_FINISHES));
  assert.equal(STEALTH_FINISH_IDS.some((id) => id.startsWith('fallback_')), false);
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
    assert.equal(def.victimClip, clip.replace('StealthKill_', 'StealthVictim_'), id);
    assert.ok(def.pairedPose && Number.isFinite(def.pairedPose.x) && Number.isFinite(def.pairedPose.z), id);
    assert.equal(def.fallbackOnly, undefined, id);
    if (id !== 'skull' && id !== 'throat') assert.equal(def.hideWeapon, true, id);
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
  assert.equal(pickStealthFinish('katana', null, () => 1).id, 'piledriver_supine_pain');
  assert.equal(pickStealthFinish('hammer', null, () => 0).id, 'choke');
});

test('未知の武器IDでも新ペア5本からだけ抽選される（旧フォールバックは一切出ない）', () => {
  const seen = new Set();
  let last = null;
  const rng = seeded();
  for (let i = 0; i < 600; i++) {
    const def = pickStealthFinish('gun', last, rng);
    assert.ok(def.pairedPose && def.victimClip);
    assert.notEqual(def.id, last);
    seen.add(def.id);
    last = def.id;
  }
  assert.deepEqual([...seen].sort(), [...STEALTH_FINISH_IDS].sort());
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
      active: false, strikeNow: false, cueNow: false, done: false, playerFree: false, clip: null, name: null, progress: 0, target: null,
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

test('女性盗賊ジャーマン: 掴み(前方)→反り投げ(空中)→接地(pairedPose一致・二重回転なし)', async () => {
  const { evalFemaleGermanPose } = await import('../js/actor_scene.mjs');
  for (const id of ['german', 'german_hold']) {
    const def = STEALTH_FINISHES[id];
    const isHold = id === 'german_hold';
    const grab = evalFemaleGermanPose(0.15, isHold, def.pairedPose);
    assert.ok(grab.z < -0.35, `${id}: 掴みフェーズはプレイヤー前方に立つ`);
    assert.equal(grab.y, 0);
    assert.equal(grab.rotX, 0);
    assert.equal(grab.clip, 'HurtHeavy');
    assert.equal(grab.ground, false);

    const mid = evalFemaleGermanPose(0.52, isHold, def.pairedPose);
    assert.ok(mid.y > 0.45, `${id}: 投げ頂点で持ち上がる`);
    assert.ok(mid.rotX < -0.5, `${id}: 後ろへ反り回転する`);
    assert.equal(mid.clip, 'HurtHeavy');

    const end = evalFemaleGermanPose(1.0, isHold, def.pairedPose);
    assert.ok(Math.abs(end.x - def.pairedPose.x) < 1e-6, `${id}: XがpairedPoseと一致`);
    assert.ok(Math.abs(end.z - def.pairedPose.z) < 1e-6, `${id}: ZがpairedPoseと一致（テレポート0）`);
    assert.equal(end.y, 0);
    assert.equal(end.rotX, 0, `${id}: 終了時はinner.rotX=0でKnockdownと二重回転しない`);
    assert.equal(end.clip, 'Knockdown');
    assert.equal(end.clipProgress, 1);
    assert.equal(end.ground, true);
  }
});

test('女性盗賊チョークスラム: 掴み(前方)→リフト(上方)→叩きつけ→接地(pairedPose一致・二重回転なし)', async () => {
  const { evalFemaleChokeslamPose } = await import('../js/actor_scene.mjs');
  const def = STEALTH_FINISHES.chokeslam;
  const grab = evalFemaleChokeslamPose(0.15, def.pairedPose);
  assert.ok(grab.z < -0.35);
  assert.equal(grab.y, 0);
  assert.equal(grab.rotX, 0);
  assert.equal(grab.ground, false);

  const apex = evalFemaleChokeslamPose(0.55, def.pairedPose);
  assert.ok(apex.y > 0.40, '片手リフトで高く持ち上がる');
  assert.equal(apex.clip, 'HurtHeavy');

  const end = evalFemaleChokeslamPose(1.0, def.pairedPose);
  assert.ok(Math.abs(end.x - def.pairedPose.x) < 1e-6);
  assert.ok(Math.abs(end.z - def.pairedPose.z) < 1e-6);
  assert.equal(end.y, 0);
  assert.equal(end.rotX, 0);
  assert.equal(end.clip, 'Knockdown');
  assert.equal(end.clipProgress, 1);
  assert.equal(end.ground, true);
});

test('女性盗賊パワーボム2種(叩きつけ/投げっぱなし): 肩上リフト→叩きつけ→接地(pairedPose一致・二重回転なし)', async () => {
  const { evalFemalePowerbombPose } = await import('../js/actor_scene.mjs');
  for (const [id, isRelease] of [['powerbomb_slam', false], ['powerbomb_release', true]]) {
    const def = STEALTH_FINISHES[id];
    const grab = evalFemalePowerbombPose(0.10, def.pairedPose, isRelease);
    assert.ok(grab.z < -0.5);
    assert.equal(grab.y, 0);
    assert.equal(grab.ground, false);

    const apex = evalFemalePowerbombPose(0.49, def.pairedPose, isRelease);
    assert.ok(apex.y > 0.45, `${id}: 肩上リフトで高く持ち上がる`);
    assert.equal(apex.clip, 'HurtHeavy');

    const end = evalFemalePowerbombPose(1.0, def.pairedPose, isRelease);
    assert.ok(Math.abs(end.x - def.pairedPose.x) < 1e-6);
    assert.ok(Math.abs(end.z - def.pairedPose.z) < 1e-6);
    assert.equal(end.y, 0);
    assert.equal(end.rotX, 0);
    assert.equal(end.clip, 'Knockdown');
    assert.equal(end.clipProgress, 1);
    assert.equal(end.ground, true);
  }
  const slamEnd = evalFemalePowerbombPose(1.0, STEALTH_FINISHES.powerbomb_slam.pairedPose, false);
  const relEnd = evalFemalePowerbombPose(1.0, STEALTH_FINISHES.powerbomb_release.pairedPose, true);
  assert.ok(relEnd.z < slamEnd.z - 0.25, '投げっぱなしは叩きつけより遠くへ吹っ飛ぶ');
});

test('大柄な女性盗賊(scale=1.45)でもジャーマンの掴み・空中頭上・pairedPose着地がズレず埋まらない', async () => {
  const { evalFemaleGermanPose, femaleFinishLocalTransform } = await import('../js/actor_scene.mjs');
  const scale = { x: 1.45, y: 1.45, z: 1.45 };
  for (const id of ['german', 'german_hold']) {
    const def = STEALTH_FINISHES[id];
    const grabPose = evalFemaleGermanPose(0.15, id === 'german_hold', def.pairedPose);
    const grabLoc = femaleFinishLocalTransform(grabPose, scale);
    // ワールド座標 = local * scale が元poseと完全一致すること
    assert.ok(Math.abs(grabLoc.z * scale.z - grabPose.z) < 1e-6);
    assert.ok(Math.abs(grabLoc.x * scale.x - grabPose.x) < 1e-6);

    const archPose = evalFemaleGermanPose(0.58, id === 'german_hold', def.pairedPose);
    const archLoc = femaleFinishLocalTransform(archPose, scale);
    // ローカル頭頂(0, 1.60, 0)をrotX回転＋localオフセットしてscale倍したワールドYが地中へ深く埋まらない
    const headWorldY = (archLoc.y + 1.60 * Math.cos(archLoc.rotX)) * scale.y;
    assert.ok(headWorldY > -0.15, `${id}: 大柄個体の頭頂が地中へ埋まった (${headWorldY.toFixed(2)}m)`);

    const endPose = evalFemaleGermanPose(1.0, id === 'german_hold', def.pairedPose);
    const endLoc = femaleFinishLocalTransform(endPose, scale);
    assert.ok(Math.abs(endLoc.x * scale.x - def.pairedPose.x) < 1e-6);
    assert.ok(Math.abs(endLoc.z * scale.z - def.pairedPose.z) < 1e-6);
    assert.equal(endLoc.y, 0);
  }
});

test('女性盗賊パイルドライバー全4種: 逆さまリフト→突き刺し→着地(pairedPose一致・大柄でも埋まらない)', async () => {
  const { evalFemalePiledriverPose, femaleFinishLocalTransform } = await import('../js/actor_scene.mjs');
  for (const id of ['piledriver_prone', 'piledriver_supine', 'piledriver_prone_pain', 'piledriver_supine_pain']) {
    const def = STEALTH_FINISHES[id];
    const isSupine = id.includes('supine');
    const end = evalFemalePiledriverPose(1.0, def.pairedPose, def.hitAt, isSupine);
    assert.ok(Math.abs(end.x - def.pairedPose.x) < 1e-6);
    assert.ok(Math.abs(end.z - def.pairedPose.z) < 1e-6);
    assert.equal(end.y, 0);
    assert.equal(end.rotX, 0);
    assert.equal(end.clip, 'Knockdown');
    assert.equal(end.ground, true);
    const big = femaleFinishLocalTransform(end, { x: 1.4, y: 1.4, z: 1.4 });
    assert.ok(Math.abs(big.z * 1.4 - def.pairedPose.z) < 1e-6);
  }
});

test('投げっぱなしジャーマン・パイルドライバー悶絶等は投げ終わり(playerFreeAt)で主人公が即解放され、受け手だけ完走する', () => {
  for (const id of ['german', 'powerbomb_release', 'piledriver_prone_pain', 'piledriver_supine_pain']) {
    const { state } = beginById(id, 'stick');
    let freedAt = null;
    let struckAt = null;
    for (let i = 0; i < 200; i++) {
      const r = stepStealthFinish(state, 0.05);
      if (r.strikeNow) struckAt = r.progress;
      if (r.playerFree && freedAt === null) freedAt = r.progress;
      if (r.done) break;
    }
    assert.ok(struckAt !== null && freedAt !== null, `${id}: hit & playerFree occurred`);
    assert.ok(freedAt >= struckAt, `${id}: playerFree(${freedAt.toFixed(2)}) >= hitAt(${struckAt.toFixed(2)})`);
    assert.ok(freedAt < 0.85, `${id}: player freed early (${freedAt.toFixed(2)}) while victim writhes`);
  }
});
