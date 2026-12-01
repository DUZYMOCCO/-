import test from 'node:test';
import assert from 'node:assert/strict';
import { createHousesState, findNearbyHouse, stepHouses, interactHouse, canTrade, executeTrade, TRADE_OFFERS } from '../js/houses.mjs';

test('createHousesState spawns ordinary, friendly, trader and bandit houses away from start', () => {
  const st = createHousesState({ half: 48, playerStart: { x: 0, z: 0 } }, () => 0.4);
  assert.equal(st.items.length, 5);
  const kinds = new Set(st.items.map((h) => h.kind));
  assert.ok(kinds.has('ordinary'));
  assert.ok(kinds.has('friendly'));
  assert.ok(kinds.has('trader'));
  assert.ok(kinds.has('bandit'));
  for (const h of st.items) {
    assert.ok(Math.hypot(h.x, h.z) >= 12);
  }
});

test('approaching bandit house triggers ambush and looting requires clearing enemies', () => {
  const st = createHousesState({ half: 48, playerStart: { x: 0, z: 0 } }, () => 0.4);
  const bandit = st.items.find((h) => h.kind === 'bandit');
  const res = stepHouses(st, { x: bandit.x + 5, z: bandit.z }, 0.5, () => 0.2);
  assert.equal(res.ambushes.length, 1);
  assert.ok(res.ambushes[0].guards.length >= 2);
  assert.equal(bandit.triggered, true);

  const stock = { scrap: 0, parts: 0, fuel: 0 };
  const blocked = interactHouse(st, stock, bandit.id, 2);
  assert.equal(blocked.ok, false);

  const looted = interactHouse(st, stock, bandit.id, 0);
  assert.equal(looted.ok, true);
  assert.equal(stock.scrap, 5);
  assert.equal(stock.parts, 3);
  assert.equal(stock.fuel, 2);
});

test('friendly house heals & gifts, trader house executes trades', () => {
  const st = createHousesState({ half: 48, playerStart: { x: 0, z: 0 } }, () => 0.4);
  const friendly = st.items.find((h) => h.kind === 'friendly');
  const trader = st.items.find((h) => h.kind === 'trader');

  assert.equal(findNearbyHouse(st, { x: friendly.x + 2, z: friendly.z })?.id, friendly.id);
  const stock = { scrap: 4, cloth: 2, meds: 0, parts: 0, fuel: 0 };
  const fRes = interactHouse(st, stock, friendly.id);
  assert.equal(fRes.ok, true);
  assert.equal(fRes.heal, 60);
  assert.equal(stock.meds, 2);

  const tRes = interactHouse(st, stock, trader.id);
  assert.equal(tRes.openTrade, true);
  assert.equal(canTrade(stock, TRADE_OFFERS[0].id), true);
  assert.ok(executeTrade(stock, TRADE_OFFERS[0].id));
  assert.equal(stock.parts, 2);
});
