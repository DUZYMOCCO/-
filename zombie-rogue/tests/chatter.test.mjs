import test from 'node:test';
import assert from 'node:assert/strict';
import { CHATTER_LINES, createChatterState, pickChatterLine, stepChatter } from '../js/chatter.mjs';

test('chatter only targets nearby living human enemies, never zombies', () => {
  const st = createChatterState();
  const entities = [
    { alive: true, faction: 'zombie', x: 3, z: 0 },
    { alive: true, faction: 'human', x: 40, z: 0 }, // 遠すぎる
  ];
  const active = stepChatter(st, entities, { x: 0, z: 0 }, 3.0, () => 0.1);
  assert.equal(active.length, 0);

  entities.push({ alive: true, faction: 'human', clanId: 'iron_wolves', x: 6, z: 2 });
  const active2 = stepChatter(st, entities, { x: 0, z: 0 }, 2.0, () => 0.1);
  assert.equal(active2.length, 1);
  assert.equal(active2[0].zombie.faction, 'human');
  assert.ok(active2[0].text.length > 0);
});

test('chatter bubbles expire on ttl or immediately when speaker dies', () => {
  const st = createChatterState();
  const human = { alive: true, faction: 'human', alerted: true, x: 5, z: 0 };
  stepChatter(st, [human], { x: 0, z: 0 }, 2.5, () => 0.2);
  assert.equal(st.active.length, 1);
  assert.ok(CHATTER_LINES.alert.includes(st.active[0].text));

  // 死亡で即消滅
  human.alive = false;
  stepChatter(st, [human], { x: 0, z: 0 }, 0.1, () => 0.2);
  assert.equal(st.active.length, 0);
});

test('pickChatterLine supports skirmish and clan jokes', () => {
  const line = pickChatterLine({ clanId: 'black_steel' }, 'skirmish', () => 0.0);
  assert.equal(line, CHATTER_LINES.skirmish[0]);
  const clanLine = pickChatterLine({ clanId: 'black_steel' }, 'idle', () => 0.0);
  assert.equal(clanLine, CHATTER_LINES.clan.black_steel[0]);
});
