import test from 'node:test';
import assert from 'node:assert/strict';
import * as api from '../js/blueprints.mjs';

const seq = (...values) => {
  let i = 0;
  return () => values[Math.min(i++, values.length - 1)];
};

function lcg(seed = 2468) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

test('BLUEPRINT_DEFS lists the seven blueprints with their rarities', () => {
  assert.deepEqual(api.BLUEPRINT_IDS, ['crossbow', 'katana', 'gunsmith', 'bike', 'mine', 'tank', 'heli']);
  const expected = {
    crossbow: 'common',
    katana: 'uncommon',
    gunsmith: 'rare',
    bike: 'rare',
    mine: 'rare',
    tank: 'epic',
    heli: 'epic',
  };
  for (const [id, def] of Object.entries(api.BLUEPRINT_DEFS)) {
    assert.equal(def.id, id);
    assert.equal(def.rarity, expected[id], `${id}.rarity`);
    assert.equal(typeof def.name, 'string');
    assert.ok(def.weight > 0);
  }
  assert.deepEqual(api.RARITIES, ['common', 'uncommon', 'rare', 'epic']);
});

test('createBlueprintState starts empty', () => {
  assert.deepEqual(api.createBlueprintState(), { owned: [], duplicates: 0 });
  assert.deepEqual(api.blueprintProgress(api.createBlueprintState()),
    { ownedCount: 0, totalCount: 7, ratio: 0 });
});

test('hasBlueprint and blueprintProgress track the collection', () => {
  const state = api.createBlueprintState();
  assert.equal(api.hasBlueprint(state, 'katana'), false);

  state.owned.push('katana', 'bike', 'tank');
  assert.equal(api.hasBlueprint(state, 'katana'), true);
  assert.equal(api.hasBlueprint(state, 'heli'), false);
  assert.deepEqual(api.blueprintProgress(state), { ownedCount: 3, totalCount: 7, ratio: 0.429 });
});

test('a failed loot roll finds nothing and leaves the state untouched', () => {
  const state = api.createBlueprintState();
  const result = api.rollBlueprintDrop(state, 'loot', () => 0.9);
  assert.deepEqual(result, {
    blueprint: null, duplicate: false, bonusParts: 0, bonusScrap: 0, label: '設計図は見つからなかった',
  });
  assert.deepEqual(state, { owned: [], duplicates: 0 });
});

test('a successful roll prefers an unowned blueprint and reports it in Japanese', () => {
  const state = api.createBlueprintState();
  const result = api.rollBlueprintDrop(state, 'camp', seq(0, 0));

  assert.equal(result.blueprint.id, 'crossbow');
  assert.equal(result.duplicate, false);
  assert.equal(result.bonusParts, 0);
  assert.equal(result.bonusScrap, 0);
  assert.equal(result.label, 'スポーツクロスボウ設計図を発見！（common）');
  assert.deepEqual(state.owned, ['crossbow']);
  assert.equal(api.hasBlueprint(state, 'crossbow'), true);
});

test('already owned blueprints are never rolled twice', () => {
  const state = api.createBlueprintState();
  state.owned.push('crossbow', 'katana', 'gunsmith', 'bike', 'mine');

  // 残りは tank（weight 5）と heli（weight 4）だけ
  for (const roll of [0, 0.4, 0.8, 0.999]) {
    const result = api.rollBlueprintDrop(state, 'boss', seq(0, roll));
    assert.ok(['tank', 'heli'].includes(result.blueprint.id));
    state.owned.push(result.blueprint.id);
    if (state.owned.length === 7) break;
  }
  assert.equal(state.owned.length, 7);
});

test('owning everything turns a drop into a duplicate bonus', () => {
  const state = api.createBlueprintState();
  state.owned.push(...api.BLUEPRINT_IDS);

  const result = api.rollBlueprintDrop(state, 'boss', () => 0);
  assert.deepEqual(result, {
    blueprint: null,
    duplicate: true,
    bonusParts: 3,
    bonusScrap: 4,
    label: '設計図（重複）：機械部品+3、鉄くず+4',
  });
  assert.equal(state.duplicates, 1);
  assert.equal(state.owned.length, 7);

  // loot の取りこぼし判定は重複より先
  const miss = api.rollBlueprintDrop(state, 'loot', () => 0.99);
  assert.equal(miss.duplicate, false);
  assert.equal(miss.blueprint, null);
  assert.equal(state.duplicates, 1);
});

test('boss blueprints are uncommon and less biased toward rare plans than ordinary loot', () => {
  const rng = lcg(999);
  const sample = (source) => {
    let hits = 0;
    let rare = 0;
    for (let i = 0; i < 4000; i++) {
      const state = api.createBlueprintState();
      const result = api.rollBlueprintDrop(state, source, rng);
      if (!result.blueprint) continue;
      hits++;
      if (['rare', 'epic'].includes(result.blueprint.rarity)) rare++;
    }
    return { hits, share: rare / hits };
  };

  const loot = sample('loot');
  const boss = sample('boss');
  assert.ok(loot.hits > 1500 && loot.hits < 2600, `loot hits ${loot.hits}`);
  assert.ok(boss.hits > 400 && boss.hits < 820, `boss hits ${boss.hits}`);
  assert.ok(loot.share > 0.3 && loot.share < 0.55, `loot rare ${loot.share.toFixed(3)}`);
  assert.ok(boss.share < loot.share, `boss rare ${boss.share.toFixed(3)}`);
});

test('unknown sources fall back to loot odds', () => {
  assert.equal(api.rollBlueprintDrop(api.createBlueprintState(), 'mystery', () => 0.9).blueprint, null);
  const state = api.createBlueprintState();
  assert.equal(api.rollBlueprintDrop(state, 'mystery', seq(0, 0)).blueprint.id, 'crossbow');
});
