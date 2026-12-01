import test from 'node:test';
import assert from 'node:assert/strict';
import * as api from '../js/factions.mjs';

const human = (id, clan, x, z, extra = {}) => ({ id, x, z, yaw: 0, alive: true, faction: 'human', clan, ...extra });
const zombie = (id, x, z, extra = {}) => ({ id, x, z, yaw: 0, alive: true, faction: 'zombie', ...extra });

test('CLAN_DEFS defines the three clans with their accent colours', () => {
  assert.deepEqual(api.CLAN_IDS, ['iron_fang', 'night_crow', 'scrap_dogs']);
  assert.equal(api.CLAN_DEFS.iron_fang.name, '鉄牙団');
  assert.equal(api.CLAN_DEFS.iron_fang.color, 0xd94b38);
  assert.equal(api.CLAN_DEFS.night_crow.name, '夜鴉組');
  assert.equal(api.CLAN_DEFS.night_crow.color, 0x5c4b8a);
  assert.equal(api.CLAN_DEFS.scrap_dogs.name, '廃鉄犬');
  assert.equal(api.CLAN_DEFS.scrap_dogs.color, 0xd4a438);
  for (const [id, def] of Object.entries(api.CLAN_DEFS)) assert.equal(def.id, id);
});

test('rollClan splits evenly across the clan ids', () => {
  assert.equal(api.rollClan(() => 0), 'iron_fang');
  assert.equal(api.rollClan(() => 0.34), 'night_crow');
  assert.equal(api.rollClan(() => 0.67), 'scrap_dogs');
  assert.equal(api.rollClan(() => 1), 'scrap_dogs');
  assert.equal(api.rollClan(() => Number.NaN), 'iron_fang');

  const counts = { iron_fang: 0, night_crow: 0, scrap_dogs: 0 };
  let seed = 42;
  const rng = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 3000; i++) counts[api.rollClan(rng)]++;
  for (const id of api.CLAN_IDS) assert.ok(Math.abs(counts[id] - 1000) < 120, `${id}: ${counts[id]}`);
});

test('areHostile encodes clan and species relations', () => {
  const fang = human('f', 'iron_fang', 0, 0);
  const crow = human('c', 'night_crow', 1, 0);
  const fang2 = human('f2', 'iron_fang', 2, 0);
  const walker = zombie('z', 0, 1);
  const runner = zombie('z2', 1, 1);
  const clanless = human('n', null, 3, 0);

  assert.equal(api.areHostile(fang, fang2), false, '同じクランは敵対しない');
  assert.equal(api.areHostile(fang, crow), true, '別クランは鉢合わせで喧嘩');
  assert.equal(api.areHostile(walker, runner), false, 'ゾンビ同士は敵対しない');
  assert.equal(api.areHostile(fang, walker), true);
  assert.equal(api.areHostile(walker, fang), true, '向きは問わない');
  assert.equal(api.areHostile(fang, clanless), false, '未所属は抗争しない');
  assert.equal(api.areHostile(fang, null), false);
  assert.equal(api.areHostile(fang, fang), false);
  assert.equal(api.areHostile(human('d', 'iron_fang', 0, 0, { alive: false }), crow), false, '死体は対象外');
});

test('different clans in range start an engagement with steering data', () => {
  const fang = human('fang', 'iron_fang', 0, 0);
  const crow = human('crow', 'night_crow', 5, 0);

  const result = api.stepFactionFights([fang, crow], 0.1);
  assert.equal(result.skirmishCount, 1);
  assert.equal(result.engagements.length, 2, '双方が相手を向く');
  assert.equal(result.attacks.length, 0, '間合いの外では殴らない');

  const toward = result.engagements.find((e) => e.attacker === fang);
  assert.equal(toward.target, crow);
  assert.equal(toward.dx, 5);
  assert.equal(toward.dz, 0);
  assert.equal(toward.dist, 5);
  assert.equal(fang.fightTargetId, 'crow');
  assert.equal(crow.fightTargetId, 'fang');
  assert.equal(result.skirmishes[0].x, 2.5);
});

test('clan damage multipliers apply and attacks respect the cooldown', () => {
  const fang = human('fang', 'iron_fang', 0, 0);
  const crow = human('crow', 'night_crow', 1.5, 0);

  const first = api.stepFactionFights([fang, crow], 0.1);
  assert.equal(first.attacks.length, 2);
  const byFang = first.attacks.find((a) => a.attacker === fang);
  const byCrow = first.attacks.find((a) => a.attacker === crow);
  assert.equal(byFang.damage, 16.8);
  assert.equal(byFang.clanA, 'iron_fang');
  assert.equal(byFang.clanB, 'night_crow');
  assert.equal(byCrow.damage, 11.9);
  assert.equal(fang.fightCd, 1.1);

  const tooSoon = api.stepFactionFights([fang, crow], 0.1);
  assert.equal(tooSoon.attacks.length, 0);

  const ready = api.stepFactionFights([fang, crow], 1.1);
  assert.equal(ready.attacks.length, 2);
});

test('humans and zombies fight, but alerted enemies and same-clan friends do not', () => {
  const fang = human('fang', 'iron_fang', 0, 0);
  const walker = zombie('walker', 0, 2);
  const clash = api.stepFactionFights([fang, walker], 0.1);
  assert.equal(clash.skirmishCount, 1);
  assert.equal(clash.attacks.length, 2);
  assert.equal(clash.attacks.find((a) => a.attacker === walker).damage, 14);
  assert.equal(clash.attacks.find((a) => a.attacker === walker).clanA, null);

  const busy = human('busy', 'iron_fang', 0, 0, { alerted: true });
  const other = human('other', 'night_crow', 2, 0);
  assert.equal(api.stepFactionFights([busy, other], 0.1).skirmishCount, 0);

  const ally = human('ally', 'iron_fang', 2, 0);
  assert.equal(api.stepFactionFights([fang, ally], 0.1).skirmishCount, 0);

  const dead = human('dead', 'night_crow', 1, 0, { alive: false });
  assert.equal(api.stepFactionFights([fang, dead], 0.1).skirmishCount, 0);
});

test('aggroRadius is configurable and clan aggro widens it for 鉄牙団', () => {
  const fang = human('fang', 'iron_fang', 0, 0);
  const crow = human('crow', 'night_crow', 15, 0);

  // 鉄牙団は aggro 1.15 倍（14 → 16.1m）まで気付くが、夜鴉組は 14m まで
  const lopsided = api.stepFactionFights([fang, crow], 0.1);
  assert.equal(lopsided.engagements.length, 1);
  assert.equal(lopsided.engagements[0].attacker, fang);

  const tight = api.stepFactionFights([fang, crow], 0.1, { aggroRadius: 10 });
  assert.equal(tight.engagements.length, 0);
  assert.equal(tight.skirmishCount, 0);

  const far = human('far', 'night_crow', 40, 0);
  assert.equal(api.stepFactionFights([fang, far], 0.1).skirmishCount, 0);
  assert.equal(fang.fightTargetId, null);
});

test('each fighter locks onto only the closest rival and pairs are counted once', () => {
  const a = human('a', 'iron_fang', 0, 0);
  const b = human('b', 'night_crow', 2.5, 0);
  const c = human('c', 'scrap_dogs', 30, 0);
  const d = human('d', 'iron_fang', 32, 0);

  const result = api.stepFactionFights([a, b, c, d], 0.1);
  assert.equal(result.engagements.length, 4, '各1体につき1つの相手');
  assert.equal(result.skirmishCount, 2);
  assert.deepEqual(
    result.skirmishes.map((s) => [s.a.id, s.b.id].sort().join('-')).sort(),
    ['a-b', 'c-d'],
  );
  assert.equal(a.fightTargetId, 'b');
  assert.equal(c.fightTargetId, 'd');

  // 3クランが入り乱れても、近い相手を1つ選ぶ
  const t1 = human('t1', 'iron_fang', 0, 0);
  const t2 = human('t2', 'night_crow', 2, 0);
  const t3 = human('t3', 'scrap_dogs', 1, 1.4);
  const brawl = api.stepFactionFights([t1, t2, t3], 0.1);
  assert.equal(brawl.engagements.length, 3);
  assert.ok(brawl.attacks.length >= 2);
  assert.equal(t1.fightTargetId, 't3');
});
