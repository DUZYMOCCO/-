import test from 'node:test';
import assert from 'node:assert/strict';
import * as api from '../js/clan_looks.mjs';
import * as factions from '../js/factions.mjs';

function lcg(seed = 8642) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const LOOK_KEYS = [
  'clanId', 'clanName', 'primaryColor', 'accentColor', 'skinTone', 'hairStyle',
  'hairColor', 'beard', 'accessory', 'outfit', 'cape', 'armorVisual', 'label',
];

test('part catalogs meet the minimum variety', () => {
  assert.ok(api.SKIN_TONES.length >= 5);
  assert.ok(api.HAIR_STYLES.length >= 7);
  assert.ok(api.HAIR_COLORS.length >= 6);
  assert.ok(api.BEARD_STYLES.length >= 5);
  assert.ok(api.ACCESSORIES.length >= 7);
  assert.ok(api.OUTFIT_STYLES.length >= 6);
  assert.ok(api.CAPE_STYLES.length >= 5);

  for (const list of [api.SKIN_TONES, api.HAIR_COLORS]) {
    for (const color of list) assert.ok(Number.isInteger(color) && color >= 0 && color <= 0xffffff);
  }
  for (const list of [api.HAIR_STYLES, api.BEARD_STYLES, api.ACCESSORIES, api.OUTFIT_STYLES, api.CAPE_STYLES]) {
    assert.equal(new Set(list).size, list.length, '重複なし');
  }
  // 指示書の値が含まれる
  for (const value of ['bald', 'mohawk', 'spiky', 'long', 'ponytail', 'hood', 'helmet']) {
    assert.ok(api.HAIR_STYLES.includes(value), value);
  }
  for (const value of ['none', 'eyepatch', 'goggles', 'bandana', 'gasmask', 'scar', 'horns']) {
    assert.ok(api.ACCESSORIES.includes(value), value);
  }
  for (const value of ['rags', 'leather', 'chainmail', 'scrap_plate', 'tactical', 'knight_armor']) {
    assert.ok(api.OUTFIT_STYLES.includes(value), value);
  }
  for (const value of ['none', 'tattered', 'clan_banner', 'fur_cape', 'hooded_cloak']) {
    assert.ok(api.CAPE_STYLES.includes(value), value);
  }
});

test('EXTENDED_CLANS defines eight clans including the original three', () => {
  assert.deepEqual(api.EXTENDED_CLAN_IDS, [
    'iron_fang', 'night_crow', 'scrap_dogs', 'crimson_lotus',
    'frost_wolf', 'sand_vipers', 'black_steel', 'dusk_cult',
  ]);
  assert.equal(api.EXTENDED_CLAN_IDS.length, 8);

  for (const [id, clan] of Object.entries(api.EXTENDED_CLANS)) {
    assert.equal(clan.id, id);
    assert.equal(typeof clan.name, 'string');
    assert.equal(typeof clan.primaryColor, 'number');
    assert.equal(typeof clan.accentColor, 'number');
    for (const attr of ['hairStyle', 'beard', 'accessory', 'outfit', 'cape']) {
      assert.ok(clan.weights[attr] && Object.keys(clan.weights[attr]).length > 0, `${id}.${attr}`);
    }
  }

  // 既存 factions.mjs の色と一致している
  for (const id of ['iron_fang', 'night_crow', 'scrap_dogs']) {
    assert.equal(api.EXTENDED_CLANS[id].primaryColor, factions.CLAN_DEFS[id].color, id);
    assert.equal(api.EXTENDED_CLANS[id].name, factions.CLAN_DEFS[id].name, id);
  }
  assert.equal(api.EXTENDED_CLANS.dusk_cult.primaryColor, 0x24452f);
});

test('rollExtendedClan reaches every clan', () => {
  const rng = lcg(2024);
  const seen = new Set();
  for (let i = 0; i < 800; i++) seen.add(api.rollExtendedClan(rng));
  assert.equal(seen.size, 8);

  assert.equal(api.rollExtendedClan(() => 0), 'iron_fang');
  assert.equal(api.rollExtendedClan(() => 0.99), 'dusk_cult');
  assert.equal(api.rollExtendedClan(() => Number.NaN), 'iron_fang');
});

test('rollHumanLook returns a complete, catalog-valid recipe', () => {
  const rng = lcg(11);
  for (const clanId of api.EXTENDED_CLAN_IDS) {
    for (const variant of ['bandit', 'thief', 'robber']) {
      for (let i = 0; i < 20; i++) {
        const look = api.rollHumanLook(clanId, variant, rng);
        assert.deepEqual(Object.keys(look).sort(), [...LOOK_KEYS].sort());
        assert.equal(look.clanId, clanId);
        assert.equal(look.clanName, api.EXTENDED_CLANS[clanId].name);
        assert.equal(look.primaryColor, api.EXTENDED_CLANS[clanId].primaryColor);
        assert.equal(look.accentColor, api.EXTENDED_CLANS[clanId].accentColor);
        assert.ok(api.SKIN_TONES.includes(look.skinTone));
        assert.ok(api.HAIR_STYLES.includes(look.hairStyle));
        assert.ok(api.HAIR_COLORS.includes(look.hairColor));
        assert.ok(api.BEARD_STYLES.includes(look.beard));
        assert.ok(api.ACCESSORIES.includes(look.accessory));
        assert.ok(api.OUTFIT_STYLES.includes(look.outfit));
        assert.ok(api.CAPE_STYLES.includes(look.cape));
        assert.equal(typeof look.armorVisual, 'boolean');
        assert.ok(look.label.includes(look.clanName), look.label);
        assert.ok(look.label.length > 8);
      }
    }
  }
});

test('heavy outfits always bring armour plating', () => {
  const rng = lcg(555);
  for (let i = 0; i < 400; i++) {
    const look = api.rollHumanLook(api.rollExtendedClan(rng), 'bandit', rng);
    if (['scrap_plate', 'tactical', 'knight_armor'].includes(look.outfit)) {
      assert.equal(look.armorVisual, true, `${look.clanId}: ${look.outfit}`);
    }
  }
});

test('roles skew the look: thieves sneak, robbers armour up', () => {
  const rng = lcg(7777);
  const sample = (variant, count = 500) =>
    Array.from({ length: count }, () => api.rollHumanLook(api.rollExtendedClan(rng), variant, rng));

  const thieves = sample('thief');
  const robbers = sample('robber');

  const share = (list, test) => list.filter(test).length / list.length;

  const thiefHood = share(thieves, (l) => ['hood', 'bandana'].includes(l.hairStyle) || l.accessory === 'bandana');
  const robberHood = share(robbers, (l) => ['hood', 'bandana'].includes(l.hairStyle) || l.accessory === 'bandana');
  assert.ok(thiefHood > 0.5, `盗賊の隠密率 ${thiefHood}`);
  assert.ok(thiefHood > robberHood + 0.2);

  const robberHeavy = share(robbers, (l) => l.hairStyle === 'helmet' || l.accessory === 'gasmask' || l.armorVisual);
  const thiefHeavy = share(thieves, (l) => l.hairStyle === 'helmet' || l.accessory === 'gasmask' || l.armorVisual);
  assert.ok(robberHeavy > 0.6, `強盗の重装率 ${robberHeavy}`);
  assert.ok(robberHeavy > thiefHeavy + 0.25);

  assert.ok(share(robbers, (l) => l.outfit === 'knight_armor' || l.outfit === 'tactical') > 0.3);
  assert.ok(share(thieves, (l) => l.outfit === 'rags' || l.outfit === 'leather') > 0.6);
});

test('clan identity shows through (mohawks, helmets, fur capes)', () => {
  const rng = lcg(31);
  const sample = (clanId) =>
    Array.from({ length: 300 }, () => api.rollHumanLook(clanId, 'bandit', rng));

  const fang = sample('iron_fang');
  assert.ok(fang.filter((l) => l.hairStyle === 'mohawk').length / fang.length > 0.3);

  const steel = sample('black_steel');
  assert.ok(steel.filter((l) => l.hairStyle === 'helmet').length / steel.length > 0.5);
  assert.ok(steel.filter((l) => l.armorVisual).length / steel.length > 0.8);

  const wolves = sample('frost_wolf');
  assert.ok(wolves.filter((l) => l.cape === 'fur_cape').length / wolves.length > 0.4);

  const crows = sample('night_crow');
  assert.ok(crows.filter((l) => l.hairStyle === 'hood').length / crows.length > 0.4);

  const vultures = sample('sand_vipers');
  assert.ok(vultures.filter((l) => l.accessory === 'bandana').length / vultures.length > 0.35);

  const cult = sample('dusk_cult');
  assert.ok(cult.filter((l) => l.accessory === 'gasmask').length / cult.length > 0.3);
});

test('looks are deterministic per rng seed and unknown clans fall back safely', () => {
  const a = api.rollHumanLook('crimson_lotus', 'bandit', lcg(5));
  const b = api.rollHumanLook('crimson_lotus', 'bandit', lcg(5));
  assert.deepEqual(a, b);

  const fallback = api.rollHumanLook('unknown_clan', 'bandit', lcg(1));
  assert.equal(fallback.clanId, 'iron_fang');
  assert.ok(fallback.label.includes('鉄牙団'));

  const noVariant = api.rollHumanLook('frost_wolf', 'farmer', lcg(2));
  assert.ok(noVariant.label.includes('山賊'), '不明な役職は山賊扱い');
});
