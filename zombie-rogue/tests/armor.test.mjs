import test from 'node:test';
import assert from 'node:assert/strict';
import * as api from '../js/armor.mjs';

const stock = (extra = {}) => ({ scrap: 20, cloth: 20, parts: 20, fuel: 10, ...extra });

const TECH_BY_TIER = { 1: 'workshop', 2: 'pipe_arms', 3: 'gunsmith', 4: 'military', 5: 'ordnance' };

test('ARMOR_DEFS covers four slots with 14+ recipes and T0-T5 progression', () => {
  assert.deepEqual(api.ARMOR_SLOTS, ['head', 'body', 'cloak', 'legs']);
  assert.ok(api.ARMOR_IDS.length >= 14, `defs: ${api.ARMOR_IDS.length}`);

  for (const [id, def] of Object.entries(api.ARMOR_DEFS)) {
    assert.equal(def.id, id);
    assert.ok(api.ARMOR_SLOTS.includes(def.slot), `${id}.slot`);
    assert.ok(def.tier >= 0 && def.tier <= 5, `${id}.tier`);
    assert.equal(typeof def.name, 'string');
    assert.equal(typeof def.color, 'number');
    for (const field of ['defense', 'hpBonus', 'speedMul', 'stealthMul', 'infectResist']) {
      assert.equal(typeof def[field], 'number', `${id}.${field}`);
    }
    for (const res of ['scrap', 'cloth', 'parts', 'fuel']) {
      assert.equal(typeof def.cost[res], 'number', `${id}.cost.${res}`);
    }
    if (def.tier === 0) assert.equal(def.reqTech, undefined);
    else assert.equal(def.reqTech, TECH_BY_TIER[def.tier], `${id}.reqTech`);
  }

  assert.deepEqual(api.armorsForSlot('head').map((id) => api.ARMOR_DEFS[id].tier), [0, 1, 2, 4]);
  assert.deepEqual(api.armorsForSlot('body').map((id) => api.ARMOR_DEFS[id].tier), [0, 1, 2, 3, 5]);
  assert.equal(api.armorsForSlot('cloak').length, 3);
  assert.equal(api.armorsForSlot('legs').length, 3);

  // 指示書どおりのIDが揃っている
  const required = [
    'cloth_hood', 'scrap_helm', 'gasmask_helm', 'knight_helm',
    'leather_vest', 'scrap_plate', 'chainmail', 'kevlar_vest', 'exo_armor',
    'rag_cloak', 'shadow_cloak', 'warlord_cape',
    'cloth_wraps', 'iron_greaves', 'tac_boots',
  ];
  for (const id of required) assert.ok(api.ARMOR_DEFS[id], id);
});

test('createArmorState starts empty', () => {
  assert.deepEqual(api.createArmorState(), {
    equipped: { head: null, body: null, cloak: null, legs: null },
    unlocked: [],
  });
});

test('craftArmor spends supplies, unlocks and equips in one call', () => {
  const state = api.createArmorState();
  const bag = stock();

  assert.equal(api.craftArmor(state, bag, 'cloth_hood'), true);
  assert.equal(state.equipped.head, 'cloth_hood');
  assert.deepEqual(state.unlocked, ['cloth_hood']);
  assert.equal(bag.cloth, 18);

  assert.equal(api.craftArmor(state, bag, 'leather_vest'), true);
  assert.equal(state.equipped.body, 'leather_vest');
  assert.equal(bag.cloth, 15);
  assert.equal(bag.scrap, 19);

  // 同じ部位の別防具に着替える
  assert.equal(api.craftArmor(state, bag, 'scrap_helm', ['workshop']), true);
  assert.equal(state.equipped.head, 'scrap_helm');
  assert.equal(state.unlocked.length, 3);
  assert.deepEqual(bag, { scrap: 15, cloth: 14, parts: 19, fuel: 10 });
});

test('already unlocked armour can be swapped for free', () => {
  const state = api.createArmorState();
  const bag = stock();
  api.craftArmor(state, bag, 'cloth_hood');

  assert.equal(api.craftArmor(state, bag, 'rag_cloak'), true);
  assert.equal(state.equipped.cloak, 'rag_cloak');

  const before = { ...bag };
  assert.equal(api.craftArmor(state, bag, 'cloth_hood'), true);
  assert.equal(state.equipped.head, 'cloth_hood');
  assert.deepEqual(bag, before, '着替えは物資を消費しない');
  assert.equal(state.unlocked.length, 2);
});

test('craftArmor refuses missing tech, missing supplies and unknown ids without changes', () => {
  const state = api.createArmorState();
  const bag = stock({ scrap: 1, cloth: 0, parts: 0, fuel: 0 });
  const before = { ...bag };

  assert.equal(api.craftArmor(state, bag, 'knight_helm', []), false, '技術不足');
  assert.equal(api.craftArmor(state, bag, 'scrap_helm', []), false, '技術不足');
  assert.equal(api.craftArmor(state, bag, 'scrap_helm', ['workshop']), false, '物資不足');
  assert.equal(api.craftArmor(state, bag, 'chainmail', ['workshop', 'pipe_arms']), false);
  assert.equal(api.craftArmor(state, bag, 'power_armor', ['ordnance']), false);

  assert.deepEqual(bag, before);
  assert.deepEqual(state, { equipped: { head: null, body: null, cloak: null, legs: null }, unlocked: [] });
});

test('unequipArmor clears a slot and rejects unknown slots', () => {
  const state = api.createArmorState();
  const bag = stock();
  api.craftArmor(state, bag, 'cloth_hood');

  assert.equal(api.unequipArmor(state, 'head'), true);
  assert.equal(state.equipped.head, null);
  assert.equal(api.unequipArmor(state, 'tail'), false);
  assert.equal(api.unequipArmor(state, 'body'), true);
});

test('armorTotals sums defence/HP and multiplies speed/stealth', () => {
  const state = api.createArmorState();
  const bag = stock();
  for (const id of ['cloth_hood', 'leather_vest', 'rag_cloak', 'cloth_wraps']) {
    assert.equal(api.craftArmor(state, bag, id), true);
  }

  const totals = api.armorTotals(state);
  assert.deepEqual(totals, {
    defense: 6,
    dmgMul: 0.87,
    hpBonus: 0,
    speedMul: 1.04,
    stealthMul: 0.69,
    infectResist: 0.05,
  });
  assert.equal(api.armorTotals(api.createArmorState()).dmgMul, 1);
});

test('armour totals clamp speed to 0.75-1.25 and stealth to at least 0.55', () => {
  const heavy = api.createArmorState();
  heavy.equipped = { head: 'knight_helm', body: 'exo_armor', cloak: 'rag_cloak', legs: 'iron_greaves' };
  const slow = api.armorTotals(heavy);
  assert.equal(slow.speedMul, 0.75);
  assert.ok(slow.defense >= 56);
  assert.ok(slow.hpBonus >= 60);
  assert.ok(slow.dmgMul < 0.45);

  const fast = api.createArmorState();
  fast.equipped = { head: 'cloth_hood', body: 'leather_vest', cloak: 'shadow_cloak', legs: 'tac_boots' };
  assert.equal(api.armorTotals(fast).speedMul, 1.25);

  const sneaky = api.createArmorState();
  sneaky.equipped = { head: 'cloth_hood', body: null, cloak: 'shadow_cloak', legs: null };
  assert.equal(api.armorTotals(sneaky).stealthMul, 0.55, '0.5456 → 下限0.55');
});

test('armour totals ignore unknown equipped ids', () => {
  const state = api.createArmorState();
  state.equipped = { head: 'ghost_helm', body: null, cloak: null, legs: null };
  assert.deepEqual(api.armorTotals(state), {
    defense: 0, dmgMul: 1, hpBonus: 0, speedMul: 1, stealthMul: 1, infectResist: 0,
  });
});
