import test from 'node:test';
import assert from 'node:assert/strict';
import {
  STRUCTURE_DEFS,
  STRUCTURE_IDS,
  createStructureState,
  placeStructure,
  hasNearbyStructure,
  useLivingStation,
  stepStructures,
} from '../js/structures.mjs';

test('STRUCTURE_DEFS provides both defense (fences/walls/towers) and living stations (fireplace/cooking/bed/tank/bench)', () => {
  assert.ok(STRUCTURE_IDS.length >= 10);
  for (const id of ['wood_fence', 'barbed_fence', 'sandbag', 'steel_wall', 'watchtower']) {
    assert.equal(STRUCTURE_DEFS[id].category, 'defense');
  }
  for (const id of ['fireplace', 'cooking_table', 'workbench', 'water_tank', 'bed']) {
    assert.equal(STRUCTURE_DEFS[id].category, 'living');
  }
});

test('barbed fence blocks zombies and deals thorns damage while fireplace heals nearby player', () => {
  const st = createStructureState();
  const stock = { scrap: 20, cloth: 20, parts: 10, fuel: 5, meds: 5 };

  const fence = placeStructure(st, stock, 'barbed_fence', 0, 0, 0);
  assert.ok(fence);
  const fire = placeStructure(st, stock, 'fireplace', 10, 0, 0);
  assert.ok(fire);

  const z = { x: 0.5, z: 0, alive: true, demo: false };
  const res = stepStructures(st, { x: 11, z: 0 }, [z], 1.0);

  // Zombie was pushed back to fence radius and took thorns damage
  assert.ok(Math.hypot(z.x, z.z) >= STRUCTURE_DEFS.barbed_fence.radius + 0.44);
  assert.equal(res.enemyHits.length, 1);
  assert.ok(res.enemyHits[0].damage >= 9);
  assert.ok(fence.hp < fence.maxHp);

  // Player near fireplace receives warmth healing & infection cleaning
  assert.equal(res.nearWarmth, true);
  assert.ok(res.warmHeal > 0);
  assert.ok(res.warmClean > 0);
});

test('living stations allow cooking meals, drinking clean water, and sleeping in bed within range', () => {
  const st = createStructureState();
  const stock = { scrap: 20, cloth: 20, parts: 10, fuel: 5, meds: 3 };

  placeStructure(st, stock, 'cooking_table', 0, 0);
  placeStructure(st, stock, 'water_tank', 2, 0);
  placeStructure(st, stock, 'bed', -2, 0);

  assert.equal(hasNearbyStructure(st, { x: 0, z: 1 }, 'cooking_table', 5), true);
  assert.equal(hasNearbyStructure(st, { x: 20, z: 20 }, 'cooking_table', 5), false);

  const meal = useLivingStation(st, stock, { x: 0, z: 1 }, 'cook_meal');
  assert.equal(meal.ok, true);
  assert.equal(meal.heal, 60);
  assert.ok(st.mealBuffT > 0);

  const water = useLivingStation(st, stock, { x: 2, z: 1 }, 'drink_water');
  assert.equal(water.ok, true);
  assert.equal(water.infectReduce, 30);
  // Cooldown prevents instant re-drink
  assert.equal(useLivingStation(st, stock, { x: 2, z: 1 }, 'drink_water').ok, false);

  const sleep = useLivingStation(st, stock, { x: -2, z: 1 }, 'sleep_bed');
  assert.equal(sleep.ok, true);
  assert.ok(sleep.heal >= 100);
});
