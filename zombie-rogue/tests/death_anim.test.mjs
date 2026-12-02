import test from 'node:test';
import assert from 'node:assert/strict';
import * as api from '../js/death_anim.mjs';

const ALL_CAUSES = ['melee', 'stealth', 'arrow', 'gun', 'shotgun', 'blast', 'vehicle', 'shock', 'fire'];

function lcg(seed = 1357) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function collectNumbers(value, out = []) {
  if (typeof value === 'number') out.push(value);
  else if (Array.isArray(value)) for (const v of value) collectNumbers(v, out);
  else if (value && typeof value === 'object') for (const v of Object.values(value)) collectNumbers(v, out);
  return out;
}

function allFinite(pose) {
  const numbers = collectNumbers(pose);
  assert.ok(numbers.length > 20, '姿勢に十分な数値が入っている');
  for (const n of numbers) assert.ok(Number.isFinite(n), `非有限値: ${n}`);
  return true;
}

function runToDone(anim, dt = 1 / 60, maxFrames = 900) {
  let pose = null;
  let frames = 0;
  while (!anim.done && frames < maxFrames) {
    pose = api.stepDeathAnim(anim, dt);
    allFinite(pose);
    frames++;
  }
  return { pose, frames };
}

test('DEATH_STYLES defines 14+ varied styles with the documented shape', () => {
  assert.ok(api.DEATH_STYLE_IDS.length >= 14, `styles: ${api.DEATH_STYLE_IDS.length}`);
  assert.equal(new Set(api.DEATH_STYLE_IDS).size, api.DEATH_STYLE_IDS.length);

  for (const id of api.DEATH_STYLE_IDS) {
    const style = api.DEATH_STYLES[id];
    assert.equal(style.id, id);
    assert.equal(typeof style.name, 'string');
    assert.equal(typeof style.category, 'string');
    assert.ok(Array.isArray(style.causes) && style.causes.length > 0, `${id}.causes`);
    for (const cause of style.causes) assert.ok(ALL_CAUSES.includes(cause), `${id}: ${cause}`);
    assert.equal(typeof style.ragdoll, 'boolean');
    assert.ok(style.duration > 0, `${id}.duration`);
    if (style.headshotOnly) assert.equal(id, 'headshot_whip', 'ヘッドショット専用は1種');
  }

  // 指示書の14種がすべて存在する
  const required = [
    'kneel_collapse', 'faceplant', 'back_sprawl', 'headshot_whip', 'spin_drop', 'side_roll',
    'stagger_fall', 'homerun_ragdoll', 'blast_ragdoll', 'roadkill_ragdoll',
    'shock_convulse', 'burn_writhe', 'cartwheel_ragdoll', 'dramatic_dramatic',
  ];
  for (const id of required) assert.ok(api.DEATH_STYLES[id], id);
  assert.equal(api.DEATH_STYLES.headshot_whip.headshotOnly, true);
  assert.deepEqual(api.DEATH_STYLES.blast_ragdoll.causes, ['blast']);
});

test('every style animates to a settled, finite, faded-out pose', () => {
  for (const id of api.DEATH_STYLE_IDS) {
    const anim = api.createDeathAnim(
      { styleId: id, x: 3, y: 1, z: -2, yaw: 0.4, dirX: 1, dirZ: 0, knock: 6, cause: 'gun' },
      () => 0.5,
    );
    assert.equal(anim.styleId, id);

    const first = api.stepDeathAnim(anim, 1 / 60);
    allFinite(first);
    assert.equal(first.alpha, 1, `${id}: 落下中は不透明`);
    assert.equal(first.done, false);

    const { pose, frames } = runToDone(anim);
    assert.ok(anim.done, `${id}: done にならない (${frames} frames)`);
    assert.ok(frames < 600, `${id}: 時間がかかりすぎ (${frames} frames)`);
    assert.equal(pose.done, true);
    assert.equal(pose.alpha, 0, `${id}: フェードアウト`);
    assert.ok(pose.pos.y >= anim.groundY - 1e-9, `${id}: 地面より下に潜らない`);
  }
});

test('pickDeathStyle matches the kill cause', () => {
  const rng = lcg(7);
  const sample = (options) => Array.from({ length: 200 }, () => api.pickDeathStyle(options, rng));

  assert.deepEqual([...new Set(sample({ cause: 'shock' }))], ['shock_convulse']);
  const fireIds = new Set(sample({ cause: 'fire' }));
  assert.ok(fireIds.has('burn_writhe'));
  for (const id of fireIds) assert.ok(api.DEATH_STYLES[id].causes.includes('fire'), id);

  for (const id of new Set(sample({ cause: 'blast' }))) {
    assert.ok(api.DEATH_STYLES[id].causes.includes('blast'), id);
    assert.equal(api.DEATH_STYLES[id].headshotOnly, undefined);
  }
  for (const id of new Set(sample({ cause: 'vehicle' }))) {
    assert.ok(api.DEATH_STYLES[id].causes.includes('vehicle'), id);
  }
  for (const id of new Set(sample({ cause: 'stealth' }))) {
    assert.ok(api.DEATH_STYLES[id].causes.includes('stealth'), id);
    assert.equal(api.DEATH_STYLES[id].ragdoll, false, 'ステルスキルは静かな倒れ方');
  }
  assert.ok(new Set(sample({ cause: 'vehicle' })).size >= 2, '車両の倒れ方は複数');
});

test('headshots always use headshot_whip and unknown causes fall back safely', () => {
  const rng = lcg(99);
  for (let i = 0; i < 50; i++) {
    assert.equal(api.pickDeathStyle({ cause: 'gun', head: true }, rng), 'headshot_whip');
    assert.equal(api.pickDeathStyle({ cause: 'blast', head: true }, rng), 'headshot_whip');
  }
  const ids = new Set();
  for (let i = 0; i < 50; i++) ids.add(api.pickDeathStyle({ cause: 'laser' }, rng));
  assert.deepEqual([...ids], ['faceplant']);

  // 引数なしでも必ず実在するスタイルを返す
  const fallback = api.pickDeathStyle({}, rng);
  assert.ok(api.DEATH_STYLES[fallback], fallback);
});

test('heavy knockback leans toward ragdoll styles', () => {
  const rng = lcg(4242);
  const share = (knock) => {
    let ragdoll = 0;
    for (let i = 0; i < 800; i++) {
      if (api.DEATH_STYLES[api.pickDeathStyle({ cause: 'melee', knock }, rng)].ragdoll) ragdoll++;
    }
    return ragdoll / 800;
  };
  const light = share(1);
  const heavy = share(9);
  assert.ok(heavy > light + 0.2, `light ${light} heavy ${heavy}`);
  assert.ok(heavy > 0.4);
  assert.ok(light < 0.35);
});

test('ragdolls leave the ground briefly, hit it and settle under gravity', () => {
  // 脱コミカル化：空中大回転ではなく「低く浮いて、ドサッと落ちて、転がって止まる」物理。
  for (const [id, minLoft, maxLoft] of [
    ['blast_ragdoll', 0.25, 1.2],
    ['homerun_ragdoll', 0.05, 0.6],
    ['roadkill_ragdoll', 0.15, 1.2],
  ]) {
    const anim = api.createDeathAnim({ styleId: id, dirX: 1, dirZ: 0, knock: 7, y: 0, groundY: 0 });
    let maxY = 0;
    let strikes = 0;
    let prevY = anim.pos.y;
    let frames = 0;
    while (!anim.done && frames < 900) {
      const pose = api.stepDeathAnim(anim, 1 / 60);
      maxY = Math.max(maxY, pose.pos.y);
      if (prevY > anim.groundY + 1e-6 && pose.pos.y <= anim.groundY + 1e-6) strikes++;
      prevY = pose.pos.y;
      frames++;
    }

    assert.ok(maxY >= minLoft && maxY <= maxLoft, `${id}: 打ち上がり ${maxY}`);
    assert.ok(anim.bounces >= 1, `${id}: 接地して沈む`);
    assert.ok(strikes >= 1, `${id}: 接地回数 ${strikes}`);
    assert.ok(anim.done, `${id}: 減衰して停止する`);
    assert.ok(Math.abs(anim.vel.x) + Math.abs(anim.vel.y) + Math.abs(anim.vel.z) < 0.5, `${id}: 速度が残る`);
  }

  // 轢き飛ばしは低空のまま前へ流れる
  const roadkill = api.createDeathAnim({ styleId: 'roadkill_ragdoll', dirX: 1, dirZ: 0, knock: 6 });
  runToDone(roadkill);
  assert.ok(roadkill.pos.x > 1.2, `前方へ流れる (${roadkill.pos.x})`);
});

test('no death style launches into a comic arc or spins like a top', () => {
  for (const id of api.DEATH_STYLE_IDS) {
    const anim = api.createDeathAnim(
      { styleId: id, x: 0, y: 0, z: 0, dirX: 1, dirZ: 0, knock: 9 },
      () => 0.5,
    );
    // 初速の上向き成分は重力 22 m/s^2 と合わせて 0.8m 以下＝人の背丈を超えて飛ばない
    const loft = (anim.vel.y ** 2) / (2 * api.GRAVITY);
    assert.ok(loft <= 0.8, `${id}: 見上げる高さ ${loft.toFixed(2)}m`);
    assert.ok(Math.abs(anim.spinY) <= 3.6, `${id}: 回転 ${anim.spinY}`);
    assert.ok(Math.abs(anim.tiltVel.x) <= 3.6, `${id}: 前後転 ${anim.tiltVel.x}`);
    assert.ok(Math.abs(anim.tiltVel.z) <= 3.6, `${id}: 横転 ${anim.tiltVel.z}`);
    assert.ok(anim.motion.restitution <= 0.2, `${id}: 跳ね返り ${anim.motion.restitution}`);
  }
});

test('normal combat mostly collapses to the ground instead of launching bodies', () => {
  const rng = lcg(2024);
  const collapse = new Set([
    'kneel_collapse', 'faceplant', 'back_sprawl', 'headshot_whip', 'stagger_fall',
  ]);
  for (const cause of ['melee', 'gun', 'arrow', 'shotgun']) {
    let hits = 0;
    for (let i = 0; i < 400; i++) {
      if (collapse.has(api.pickDeathStyle({ cause, knock: 3 }, rng))) hits++;
    }
    assert.ok(hits / 400 > 0.75, `${cause}: 崩れ落ち率 ${hits / 400}`);
  }
  // マンガ的な大吹っ飛びは通常戦闘ではほぼ出ない
  let comic = 0;
  for (let i = 0; i < 2000; i++) {
    const id = api.pickDeathStyle({ cause: 'melee', knock: 3 }, rng);
    if (id === 'homerun_ragdoll' || id === 'cartwheel_ragdoll' || id === 'sniper_flip') comic++;
  }
  assert.ok(comic / 2000 < 0.03, `コミカル系の出現率 ${comic / 2000}`);
});

test('shock_convulse convulses at high frequency before toppling sideways', () => {
  const anim = api.createDeathAnim({ styleId: 'shock_convulse', knock: 3 });
  const early = [];
  const late = [];
  let pose = null;

  for (let i = 1; i <= 180; i++) {
    pose = api.stepDeathAnim(anim, 1 / 60);
    const t = i / 60;
    if (t > 0.05 && t < 0.44) early.push(pose.innerRot.z);
    if (t > 1.2 && t < 1.5) late.push(pose.innerRot.z);
  }

  const std = (values) => {
    const mean = values.reduce((s, v) => s + v, 0) / values.length;
    return Math.sqrt(values.reduce((s, v) => s + (v - mean) ** 2, 0) / values.length);
  };
  const earlyStd = std(early);
  const lateStd = std(late);
  assert.ok(earlyStd > 0.1, `前半の痙攣 ${earlyStd}`);
  assert.ok(earlyStd > lateStd * 5, `痙攣が止む (${earlyStd} vs ${lateStd})`);
  assert.ok(Math.abs(pose.innerRot.z) > 1, '横倒しになっている');
  assert.ok(Math.abs(pose.limbs.armL.z) > 0, '四肢も震える');
});

test('stepDeathAnim survives dt = 0, NaN and absurdly large dt', () => {
  const anim = api.createDeathAnim({ styleId: 'blast_ragdoll', dirX: 0, dirZ: 1, knock: 6 });

  const still = api.stepDeathAnim(anim, 0);
  allFinite(still);
  assert.equal(anim.age, 0);
  assert.equal(still.pos.y, 0);

  const nan = api.stepDeathAnim(anim, Number.NaN);
  allFinite(nan);
  assert.equal(anim.age, 0);

  const negative = api.stepDeathAnim(anim, -5);
  allFinite(negative);
  assert.equal(anim.age, 0);

  const huge = api.stepDeathAnim(anim, 1e9);
  allFinite(huge);
  assert.ok(anim.age <= api.MAX_STEP + 1e-9);

  // その後も普通に最後まで進める
  const { pose } = runToDone(anim);
  assert.equal(pose.done, true);
});

test('a zero direction vector falls back to the facing direction', () => {
  const anim = api.createDeathAnim({ styleId: 'faceplant', yaw: 0, dirX: 0, dirZ: 0, knock: 4 });
  assert.equal(Math.abs(anim.dirX), 0);
  assert.equal(anim.dirZ, -1, '前方向 (-sin0, -cos0)');

  const { pose } = runToDone(anim);
  allFinite(pose);
  assert.ok(anim.pos.z < 0, '前に倒れる');
});

test('finished animations stay finished and keep returning finite poses', () => {
  const anim = api.createDeathAnim({ styleId: 'kneel_collapse', knock: 2 });
  runToDone(anim);
  const snapshot = JSON.stringify(anim.pos);

  for (let i = 0; i < 5; i++) {
    const pose = api.stepDeathAnim(anim, 1 / 30);
    allFinite(pose);
    assert.equal(pose.done, true);
    assert.equal(pose.alpha, 0);
  }
  assert.equal(JSON.stringify(anim.pos), snapshot, 'done 後は動かない');
});

test('collapse styles bow down instead of launching', () => {
  for (const id of ['kneel_collapse', 'faceplant', 'back_sprawl', 'headshot_whip']) {
    const anim = api.createDeathAnim({ styleId: id, dirX: 0, dirZ: 1, knock: 4 });
    const { pose } = runToDone(anim);
    assert.ok(anim.bounces === 0, `${id}: 跳ねない`);
    assert.ok(pose.innerOffsetY < -0.4, `${id}: 沈み込む (${pose.innerOffsetY})`);
    assert.ok(Math.abs(pose.innerRot.x) > 1, `${id}: 倒れている`);
    assert.ok(pose.pos.y === 0);
  }
});
