import test from 'node:test';
import assert from 'node:assert/strict';
import { createField, act } from '../js/field.mjs';
import { ICON_PATTERNS, iconSvg } from '../js/craft_icons.mjs';
import { THROWABLE_DEFS, THROWABLE_IDS, activeThrowableId, createKnifeState, craftThrowable, findKnifeTarget, selectThrowable, throwKnife, stepKnives } from '../js/throwing_knife.mjs';

const origin = { x: 0, y: 0, z: 0 };
const dir = { x: 0, z: -1 };
const enemy = (z, extra = {}) => ({ x: 0, z, alive: true, alerted: false, ...extra });

const recipes = [
  ['knife', 'knives', { scrap: 1 }, 3, 18, 36, 0.48, 0.85, 42, 1.0, 1.8, null],
  ['shuriken', 'shurikens', { scrap: 1 }, 4, 15, 40, 0.24, 0.90, 30, 0.6, 1.5, { dps: 7, time: 3.5 }],
  ['kunai', 'kunais', { scrap: 1, cloth: 1 }, 3, 24, 44, 0.58, 0.85, 58, 1.8, 1.8, null],
];

for (const [id, key, cost, count, range, speed, cd, radius, damage, knock, noise, bleed] of recipes) {
  test(`${id}: 素材消費・作成数・素材不足・開始時の自動装備`, () => {
    assert.deepEqual(THROWABLE_DEFS[id].cost, cost);
    const stock = { ...cost, [key]: 2 };
    assert.equal(craftThrowable(stock, id), true);
    assert.deepEqual(stock, { ...Object.fromEntries(Object.keys(cost).map(k => [k, 0])), [key]: count + 2 });
    for (const k of Object.keys(cost)) {
      const short = { ...cost, [k]: 0 };
      assert.equal(craftThrowable(short, id), false);
      assert.deepEqual(short, { ...cost, [k]: 0 });
    }
    const f = createField({ playerStart: origin });
    assert.deepEqual(f.knives, createKnifeState());
    assert.equal(f.stock[key], 0);
    assert.equal(act(f, {}, `throw_craft:${id}`), true);
    assert.equal(f.stock[key], count);
    assert.equal(f.knives.selected, id);
    assert.equal(act(f, {}, 'throw_sel:knife'), true);
    assert.equal(f.knives.selected, 'knife');
  });

  test(`${id}: 射程・当たり幅・連射間隔・通常ダメージ・出血`, () => {
    const options = { id }, target = enemy(-range, { alerted: true });
    assert.equal(findKnifeTarget(origin, dir, [enemy(-range - 0.01)], options), null);
    assert.ok(findKnifeTarget(origin, dir, [enemy(-8, { x: radius })], options));
    assert.equal(findKnifeTarget(origin, dir, [enemy(-8, { x: radius + 0.01 })], options), null);
    const state = createKnifeState(), stock = { [key]: 2 };
    const result = throwKnife(state, stock, origin, dir, [target], options);
    assert.equal(result.target, target);
    assert.equal(result.name, THROWABLE_DEFS[id].name);
    assert.equal(result.stealthKill, false);
    assert.equal(result.damage, damage);
    assert.equal(result.knock, knock);
    assert.equal(result.noiseRadius, noise);
    assert.deepEqual(result.bleed, bleed);
    assert.equal(result.duration, range / speed);
    assert.equal(state.cd, cd);
    assert.equal(throwKnife(state, stock, origin, dir, [target], options), null);
    assert.equal(stock[key], 1);
  });

  test(`${id}: 最大射程で未警戒なら999ダメージ、壁越しは非命中`, () => {
    const target = enemy(-range);
    const result = throwKnife(createKnifeState(), { [key]: 1 }, origin, dir, [target], { id });
    assert.equal(result.target, target);
    assert.equal(result.stealthKill, true);
    assert.equal(result.damage, 999);
    const miss = throwKnife(createKnifeState(), { [key]: 1 }, origin, dir, [target], { id, lineClear: () => false });
    assert.equal(miss.target, null);
    assert.equal(miss.stealthKill, false);
    assert.equal(miss.damage, 0);
  });
}

test('射程外や背後、狙いから外れた敵、死亡・デモの敵は除外する', () => {
  const near = enemy(-5, { x: 0.85 });
  const far = enemy(-8);
  const excluded = [enemy(-20), enemy(-18, { x: 0.5 }), enemy(1), enemy(-2, { x: 0.86 }), enemy(-1, { alive: false }), enemy(-1, { demo: true })];
  assert.equal(findKnifeTarget(origin, dir, excluded), null);
  assert.equal(findKnifeTarget(origin, dir, [far, ...excluded, near]), near);
  assert.equal(throwKnife(createKnifeState(), { knives: 1 }, origin, dir, excluded).hit, false);
});

test('壁越しには命中せず、手前の見通せる敵だけを選ぶ', () => {
  const options = { lineClear: (x0, y0, z0, x1, y1, z1) => z1 > -6 };
  const behind = enemy(-7);
  const inFront = enemy(-5);
  const state = createKnifeState();
  const result = throwKnife(state, { knives: 1 }, origin, dir, [behind], options);
  assert.equal(result.hit, false);
  assert.equal(result.damage, 0);
  assert.ok(result.to.z <= -5 && result.to.z > -6);
  assert.equal(findKnifeTarget(origin, dir, [behind, inFront], options), inFront);
  assert.equal(findKnifeTarget(origin, dir, [behind], { lineClear: () => false }), null);
});

test('弾数消費・クールダウン・飛翔の進行と終了', () => {
  const state = createKnifeState();
  const stock = { knives: 2 };
  assert.equal(throwKnife(state, {}, origin, dir, []), null);
  const result = throwKnife(state, stock, origin, dir, []);
  assert.equal(stock.knives, 1);
  assert.equal(state.cd, 0.48);
  assert.equal(throwKnife(state, stock, origin, dir, []), null);
  assert.equal(stock.knives, 1);
  assert.equal(result.dist, THROWABLE_DEFS.knife.range);
  assert.deepEqual(state.flights, [{ id: 'knife', from: origin, to: { x: 0, y: 0, z: -18 }, dist: 18, duration: 0.5, elapsed: 0 }]);
  stepKnives(state, 0.25);
  assert.equal(state.cd, 0.48 - 0.25);
  assert.equal(state.flights[0].elapsed, 0.25);
  stepKnives(state, 0.25);
  assert.equal(state.cd, 0);
  assert.deepEqual(state.flights, []);
  assert.ok(throwKnife(state, stock, origin, dir, []));
  assert.equal(stock.knives, 0);
});

test('在庫切れ時は別種へフォールバックし、明示指定時は代替しない', () => {
  assert.deepEqual(THROWABLE_IDS, ['knife', 'shuriken', 'kunai']);
  assert.ok(Object.isFrozen(THROWABLE_IDS));
  const state = createKnifeState(), stock = { knives: 1, shurikens: 1, kunais: 1 };
  assert.equal(selectThrowable(state, 'kunai'), true);
  assert.equal(selectThrowable(state, 'toString'), false);
  assert.equal(craftThrowable(stock, 'toString'), false);
  assert.equal(throwKnife(state, stock, origin, dir, []).id, 'kunai');
  assert.equal(activeThrowableId(state, stock), 'knife');
  stepKnives(state, 1);
  assert.equal(throwKnife(state, stock, origin, dir, [], { id: 'kunai' }), null);
  assert.equal(throwKnife(state, stock, origin, dir, []).id, 'knife');
  assert.equal(activeThrowableId(state, stock), 'shuriken');
  stepKnives(state, 1);
  assert.equal(throwKnife(state, stock, origin, dir, []).id, 'shuriken');
  assert.equal(activeThrowableId(state, stock), 'kunai');
});

test('投擲3種に描画可能で異なる8×8アイコンがある', () => {
  const svgs = new Set();
  for (const id of THROWABLE_IDS) {
    const rows = ICON_PATTERNS[id], svg = iconSvg(id);
    assert.equal(rows.length, 8);
    for (const row of rows) assert.match(row, /^[.ksSdWcC]{8}$/);
    assert.match(svg, /viewBox="0 0 8 8"/);
    assert.equal([...svg.matchAll(/<rect\b/g)].length, rows.join('').replaceAll('.', '').length);
    svgs.add(svg);
  }
  assert.equal(svgs.size, 3);
});
