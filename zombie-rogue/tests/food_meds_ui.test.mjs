import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMap } from '../../zombie-tps/js/map.js';
import { createField, stepField, act } from '../js/field.mjs';
import { createStructureState, placeStructure, useLivingStation } from '../js/structures.mjs';
import { ICON_PATTERNS, iconSvg, resolveIconKey } from '../js/craft_icons.mjs';

const city = buildMap('city');

function freshGame(pos = { x: 0, z: 0, y: 0 }) {
  return { pos: { ...pos }, kills: 0, hp: 60, maxHp: 100, zombies: [] };
}

test('use_meds spends one medicine and cures 40% infection plus 10 HP', () => {
  const f = createField(city);
  const g = freshGame();
  f.stock.meds = 2;
  f.stock.infection = 70;
  g.hp = 60;

  assert.equal(act(f, g, 'use_meds'), true);
  assert.equal(f.stock.meds, 1);
  assert.equal(f.stock.infection, 30);
  assert.equal(g.hp, 70);
  assert.match(f.message, /薬を飲んだ/);

  // 感染も満タンHPでもない -> 使えない。薬が無くても使えない
  f.stock.infection = 10;
  f.stock.meds = 0;
  const hpBefore = g.hp;
  assert.equal(act(f, g, 'use_meds'), false);
  assert.equal(g.hp, hpBefore);
});

test('medkit heals 35 HP and also removes 15% infection', () => {
  const f = createField(city);
  const g = freshGame();
  f.stock.cloth = 2;
  f.stock.meds = 2;
  f.stock.infection = 40;
  g.hp = 50;

  assert.equal(act(f, g, 'medkit'), true);
  assert.equal(g.hp, 85);
  assert.equal(f.stock.infection, 25);
  assert.equal(f.stock.cloth, 1);
  assert.equal(f.stock.meds, 1);
});

test('medkit is usable at full HP while infection remains', () => {
  const f = createField(city);
  const g = freshGame();
  f.stock.cloth = 1;
  f.stock.meds = 1;
  f.stock.infection = 20;
  g.hp = g.maxHp;

  assert.equal(act(f, g, 'medkit'), true);
  assert.equal(g.hp, g.maxHp);
  assert.equal(f.stock.infection, 5);
});

test('eat_food spends one food and restores hunger plus 12 HP', () => {
  const f = createField(city);
  const g = freshGame();
  f.stock.food = 2;
  f.stock.hunger = 40;
  g.hp = 60;

  assert.equal(act(f, g, 'eat_food'), true);
  assert.equal(f.stock.food, 1);
  assert.equal(f.stock.hunger, 85);
  assert.equal(g.hp, 72);
  assert.match(f.message, /非常食を食べた/);

  f.stock.food = 0;
  assert.equal(act(f, g, 'eat_food'), false);
});

test('createField starts with food and a full belly', () => {
  const f = createField(city);
  assert.equal(f.stock.food, 2);
  assert.equal(f.stock.hunger, 100);
  assert.equal(f.hungerSpeedMul, 1);
});

test('stepField drains hunger over time and applies speed multipliers plus starvation damage', () => {
  const f = createField(city);
  const g = freshGame({ x: city.playerStart.x, z: city.playerStart.z });
  f.stock.infection = 0;

  // 10 seconds -> loses 2.2% hunger, still in the "energetic" band
  stepField(f, g, 10, () => 0.99);
  assert.ok(f.stock.hunger < 100 && f.stock.hunger > 97);
  assert.equal(f.hungerSpeedMul, 1.05);
  assert.ok(f.hungerSpeedMul > 1);

  // Empty belly: slower movement and chip damage that never instantly kills
  f.stock.hunger = 0;
  g.hp = 40;
  stepField(f, g, 5, () => 0.99);
  assert.equal(f.stock.hunger, 0);
  assert.equal(f.hungerSpeedMul, 0.85);
  assert.ok(f.hungerSpeedMul < 1);
  assert.ok(g.hp < 40 && g.hp >= 33.9);

  // Low HP starves more slowly and floors at 1 HP rather than dying
  f.stock.hunger = 0;
  g.hp = 3;
  stepField(f, g, 30, () => 0.99);
  assert.equal(f.stock.hunger, 0);
  assert.ok(g.hp >= 1);
  assert.equal(f.reason, '');
});

test('mid-band hunger gives a neutral speed multiplier', () => {
  const f = createField(city);
  const g = freshGame({ x: city.playerStart.x, z: city.playerStart.z });
  f.stock.hunger = 50;
  stepField(f, g, 1, () => 0.99);
  assert.equal(f.hungerSpeedMul, 1);
});

test('cooking a meal consumes food and returns hungerRestore 85', () => {
  const st = createStructureState();
  const stock = { scrap: 20, cloth: 5, parts: 5, fuel: 2, meds: 2, food: 2, hunger: 30 };
  placeStructure(st, stock, 'cooking_table', 0, 0);

  const res = useLivingStation(st, stock, { x: 0, z: 1 }, 'cook_meal');
  assert.equal(res.ok, true);
  assert.equal(res.heal, 60);
  assert.equal(res.infectReduce, 15);
  assert.equal(res.hungerRestore, 85);
  assert.equal(stock.food, 1);
  assert.ok(st.mealBuffT > 0);

  // 食料を使い切ると調理できない
  stock.food = 0;
  assert.equal(useLivingStation(st, { ...stock, hunger: 30 }, { x: 0, z: 1 }, 'cook_meal').ok, false);
});

test('cook_meal still falls back to cloth+meds when stock has no food field', () => {
  const st = createStructureState();
  const stock = { scrap: 20, cloth: 2, parts: 5, fuel: 2, meds: 1 };
  placeStructure(st, stock, 'cooking_table', 0, 0);

  const res = useLivingStation(st, stock, { x: 0, z: 1 }, 'cook_meal');
  assert.equal(res.ok, true);
  assert.equal(res.heal, 60);
  assert.equal(res.hungerRestore, undefined);
  // 調理台の設置で布1、調理で布1と薬1を消費する
  assert.equal(stock.meds, 0);
  assert.equal(stock.cloth, 0);
});

test('food and bag icons are valid 8x8 grids and resolve from action ids', () => {
  for (const key of ['food', 'bag']) {
    const rows = ICON_PATTERNS[key];
    assert.ok(rows, `${key} icon exists`);
    assert.equal(rows.length, 8, `${key} height`);
    for (const row of rows) assert.equal(row.length, 8, `${key} row width`);
    assert.ok(iconSvg(key, 32).includes('<rect '));
  }
  assert.equal(resolveIconKey('eat_food'), 'food');
  assert.equal(resolveIconKey('use_meds'), 'meds');
  assert.equal(resolveIconKey('bag'), 'bag');
});
