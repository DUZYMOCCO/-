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

  // 0.85 * 0.94 * 0.80 * 0.90 = 0.57528 → 0.575 / 隠密 +43
  const totals = api.armorTotals(state);
  assert.deepEqual(totals, {
    defense: 6,
    dmgMul: 0.87,
    hpBonus: 0,
    speedMul: 1.04,
    stealthMul: 0.575,
    stealthRating: 43,
    infectResist: 0.05,
  });
  assert.equal(api.armorTotals(api.createArmorState()).dmgMul, 1);
});

test('armour totals clamp speed to 0.75-1.25 and stealth to 0.55-2.2', () => {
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
  // 0.85 * 0.62 = 0.527 → 下限 0.55
  assert.equal(api.armorTotals(sneaky).stealthMul, 0.55, '0.527 → 下限0.55');
  assert.equal(api.armorTotals(sneaky).stealthRating, 45);

  // 重装フル（knight_helm + exo_armor + warlord_cape + tac_boots）は 2.642 → 上限 2.2
  const maxed = api.createArmorState();
  maxed.equipped = { head: 'knight_helm', body: 'exo_armor', cloak: 'warlord_cape', legs: 'tac_boots' };
  const capped = api.armorTotals(maxed);
  assert.equal(capped.stealthMul, 2.2, '2.642 → 上限2.2');
  assert.equal(capped.stealthRating, -120);
});

test('armour totals ignore unknown equipped ids', () => {
  const state = api.createArmorState();
  state.equipped = { head: 'ghost_helm', body: null, cloak: null, legs: null };
  assert.deepEqual(api.armorTotals(state), {
    defense: 0, dmgMul: 1, hpBonus: 0, speedMul: 1, stealthMul: 1, stealthRating: 0, infectResist: 0,
  });
});

test('defence vs stealth is a strict trade-off inside head/body/legs', () => {
  for (const slot of ['head', 'body', 'legs']) {
    const ids = api.armorsForSlot(slot);
    const byDefense = ids
      .map((id) => api.ARMOR_DEFS[id])
      .sort((a, b) => a.defense - b.defense);
    assert.equal(byDefense.length, ids.length);
    for (let i = 1; i < byDefense.length; i += 1) {
      const low = byDefense[i - 1];
      const high = byDefense[i];
      assert.ok(high.defense > low.defense, `${slot}: ${high.id}.defense > ${low.id}.defense`);
      assert.ok(
        high.stealthMul > low.stealthMul,
        `${slot}: ${high.id} (防${high.defense}) は ${low.id} (防${low.defense}) より stealthMul が高い`,
      );
      assert.ok(
        api.stealthRatingOf(high.stealthMul) < api.stealthRatingOf(low.stealthMul),
        `${slot}: ${high.id} の隠密性は低い`,
      );
    }
  }
});

test('heavy loadout is far tankier and far less stealthy than the light one', () => {
  const heavy = api.createArmorState();
  heavy.equipped = { head: 'knight_helm', body: 'exo_armor', cloak: 'warlord_cape', legs: 'tac_boots' };
  const heavyTotals = api.armorTotals(heavy);

  const light = api.createArmorState();
  light.equipped = { head: 'cloth_hood', body: 'leather_vest', cloak: 'shadow_cloak', legs: 'cloth_wraps' };
  const lightTotals = api.armorTotals(light);

  // 遥かに高防御（66 vs 8）
  assert.ok(heavyTotals.defense >= 60, `heavy defence ${heavyTotals.defense}`);
  assert.ok(lightTotals.defense <= 12, `light defence ${lightTotals.defense}`);
  assert.ok(heavyTotals.defense - lightTotals.defense >= 50);

  // 遥かに低隠密（stealthMul 2.2 vs 0.575、隠密 -120% vs +43%）
  assert.ok(heavyTotals.stealthMul >= 2.0, `heavy stealthMul ${heavyTotals.stealthMul}`);
  assert.ok(lightTotals.stealthMul <= 0.65, `light stealthMul ${lightTotals.stealthMul}`);
  assert.ok(lightTotals.stealthMul * 3 < heavyTotals.stealthMul, '重装は軽装の3倍以上目立つ');
  assert.ok(lightTotals.stealthRating > 0 && heavyTotals.stealthRating < 0);
  assert.ok(heavyTotals.stealthRating - lightTotals.stealthRating <= -150);

  // マントだけは「隠密特化」：shadow_cloak が最強の隠密
  const cloaks = api.armorsForSlot('cloak').map((id) => api.ARMOR_DEFS[id]);
  const sneakiest = cloaks.reduce((a, b) => (b.stealthMul < a.stealthMul ? b : a));
  assert.equal(sneakiest.id, 'shadow_cloak');
  assert.equal(api.stealthRatingOf(sneakiest.stealthMul), 38);
});

test('stealthRatingOf / formatStealthRating expose human readable stealth', () => {
  assert.equal(api.stealthRatingOf(0.85), 15);
  assert.equal(api.stealthRatingOf(1.48), -48);
  assert.equal(api.stealthRatingOf(1.0), 0);
  assert.equal(api.stealthRatingOf(0.62), 38);
  assert.equal(api.stealthRatingOf(2.2), -120);

  assert.equal(api.formatStealthRating(0.85), '+15%');
  assert.equal(api.formatStealthRating(1.48), '-48%');
  assert.equal(api.formatStealthRating(1.0), '±0%');
  assert.equal(api.formatStealthRating(1.08), '-8%');
  assert.equal(api.formatStealthRating(0.8), '+20%');

  // 未装備は ±0%
  assert.equal(api.armorTotals(api.createArmorState()).stealthRating, 0);
  assert.equal(api.formatStealthRating(api.armorTotals(api.createArmorState()).stealthMul), '±0%');
});

test('every armour exposes a stealthMul that maps to a non-zero rating', () => {
  for (const id of api.ARMOR_IDS) {
    const def = api.ARMOR_DEFS[id];
    const rating = api.stealthRatingOf(def.stealthMul);
    assert.ok(Number.isInteger(rating), `${id}.rating`);
    const expected = Math.round((1 - def.stealthMul) * 100);
    assert.equal(rating, expected, `${id}: ${def.stealthMul} → ${rating}`);
    assert.equal(api.formatStealthRating(def.stealthMul), expected > 0 ? `+${expected}%` : `${expected}%`);
  }
});
