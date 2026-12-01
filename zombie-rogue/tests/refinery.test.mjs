import test from 'node:test';
import assert from 'node:assert/strict';
import * as api from '../js/refinery.mjs';

const stock = (extra = {}) => ({ scrap: 10, cloth: 4, parts: 6, fuel: 5, ...extra });

test('MATERIAL_RECIPES lists the four intermediate materials with their inputs', () => {
  assert.deepEqual(api.MATERIAL_IDS, ['gunpowder', 'steel', 'spring', 'explosive']);
  assert.deepEqual(api.MATERIAL_RECIPES.gunpowder.cost, { scrap: 1, cloth: 2 });
  assert.equal(api.MATERIAL_RECIPES.gunpowder.out, 2);
  assert.deepEqual(api.MATERIAL_RECIPES.steel.cost, { scrap: 3, fuel: 1 });
  assert.deepEqual(api.MATERIAL_RECIPES.spring.cost, { scrap: 2, parts: 1 });
  assert.deepEqual(api.MATERIAL_RECIPES.explosive.cost, { gunpowder: 2, parts: 2, fuel: 1 });
  assert.equal(api.MATERIAL_RECIPES.explosive.out, 1);
  for (const [id, def] of Object.entries(api.MATERIAL_RECIPES)) {
    assert.equal(def.id, id);
    assert.equal(typeof def.name, 'string');
    assert.ok(def.out > 0);
  }
});

test('createRefineryState starts with an empty queue and zero production', () => {
  assert.deepEqual(api.createRefineryState(), {
    queue: [],
    produced: { gunpowder: 0, steel: 0, spring: 0, explosive: 0 },
  });
});

test('canRefine only looks at the stock and never mutates it', () => {
  const bag = stock({ scrap: 1, cloth: 2 });
  const before = { ...bag };
  assert.equal(api.canRefine(bag, 'gunpowder'), true);
  assert.equal(api.canRefine(bag, 'steel'), false, '燃料と鉄くずが足りない');
  assert.equal(api.canRefine(bag, 'explosive'), false);
  assert.equal(api.canRefine(bag, 'diamond'), false);
  assert.deepEqual(bag, before);
});

test('refineMaterial consumes inputs and stores the output on the stock and the state', () => {
  const state = api.createRefineryState();
  const bag = stock();

  assert.equal(api.refineMaterial(state, bag, 'gunpowder'), true);
  assert.equal(bag.scrap, 9);
  assert.equal(bag.cloth, 2);
  assert.equal(bag.gunpowder, 2);
  assert.equal(state.produced.gunpowder, 2);

  assert.equal(api.refineMaterial(state, bag, 'steel', 2), true);
  assert.equal(bag.scrap, 3);
  assert.equal(bag.fuel, 3);
  assert.equal(bag.steel, 4);
  assert.equal(state.produced.steel, 4);

  // 中間素材を使う成形爆薬は gunpowder を消費する
  assert.equal(api.refineMaterial(state, bag, 'explosive'), true);
  assert.equal(bag.gunpowder, 0);
  assert.equal(bag.parts, 4);
  assert.equal(bag.fuel, 2);
  assert.equal(bag.explosive, 1);
  assert.equal(state.produced.explosive, 1);
});

test('refineMaterial refuses bad ids, bad counts and short supplies without touching anything', () => {
  const state = api.createRefineryState();
  const bag = stock({ scrap: 1, cloth: 1 });
  const before = { ...bag };
  const producedBefore = { ...state.produced };

  assert.equal(api.refineMaterial(state, bag, 'plasma'), false);
  assert.equal(api.refineMaterial(state, bag, 'gunpowder', 0), false);
  assert.equal(api.refineMaterial(state, bag, 'gunpowder', -2), false);
  assert.equal(api.refineMaterial(state, bag, 'gunpowder', 1.5), false);
  assert.equal(api.refineMaterial(state, bag, 'gunpowder', Number.NaN), false);
  assert.equal(api.refineMaterial(state, bag, 'gunpowder', 2), false, '布が1足りない');

  assert.deepEqual(bag, before);
  assert.deepEqual(state.produced, producedBefore);
});

test('productionStage climbs 原始 → 鍛冶 → 火薬 → 重工業', () => {
  const state = api.createRefineryState();
  const bag = stock();
  assert.equal(api.productionStage(state), '原始');
  assert.equal(api.productionStage({ produced: { gunpowder: 0, steel: 0, spring: 0, explosive: 0 } }), '原始');

  assert.equal(api.refineMaterial(state, bag, 'spring'), true);
  assert.equal(api.productionStage(state), '鍛冶');

  assert.equal(api.refineMaterial(state, bag, 'gunpowder'), true);
  assert.equal(api.productionStage(state), '火薬');

  assert.equal(api.refineMaterial(state, bag, 'explosive'), true);
  assert.equal(api.productionStage(state), '重工業');
  assert.deepEqual(api.PRODUCTION_STAGES, ['原始', '鍛冶', '火薬', '重工業']);

  // produced だけを渡しても動く
  assert.equal(api.productionStage({ gunpowder: 2 }), '火薬');
});
