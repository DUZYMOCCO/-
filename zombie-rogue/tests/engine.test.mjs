import test from 'node:test';
import assert from 'node:assert/strict';
import {connectCombat} from '../js/combat.mjs';
import {createField} from '../js/field.mjs';

function makeGameStub() {
  const released = [];
  let origWaveCalls = 0;
  const g = {
    wave: 0,
    interT: 2.5,
    queue: ['walker'],
    pos: { x: 0, z: 4 },
    half: 44,
    map: { half: 44, playerStart: { x: 0, z: 4 } },
    zombies: [],
    aliveCap() { return 5; },
    remaining() { return 99; },
    updateWaves() { origWaveCalls++; this.wave++; },
    damagePlayer(d) { this.received = d; },
    spawnZombie(kind, x, z, hpMul = 1, y = 0) {
      const zObj = { kind, x, z, y, hpMul, alive: true, demo: false };
      this.zombies.push(zObj);
      return zObj;
    },
    releaseZombie(z) { released.push(z); },
    nav: {
      free() { return true; },
      openCells() {
        const out = [];
        for (let x = -36; x <= 36; x += 6) {
          for (let z = -36; z <= 36; z += 6) out.push([x, z, 0]);
        }
        return out;
      },
    },
  };
  return { g, released, getOrigWaveCalls: () => origWaveCalls };
}

test('only actual HP loss from a zombie hit advances infection', () => {
  const { g } = makeGameStub();
  const f = createField(g.map);
  g.hp = g.maxHp = 100;
  g.state = 'play';
  g.damagePlayer = d => { if (!g.invincible) g.hp -= d; };
  const restore = connectCombat(g, () => f, () => 16);
  try {
    g.damagePlayer(10, { faction: 'human' });
    assert.equal(f.stock.infection, 0);
    g.damagePlayer(10, { faction: 'zombie' });
    assert.equal(f.stock.infection, 5);
    g.invincible = true;
    g.damagePlayer(10, { faction: 'zombie' });
    assert.equal(f.stock.infection, 5);
  } finally { restore(); }
});

test('open-world spawner bypasses waves, seeds & spawns randomly, recycles distant foes, and restores hooks', () => {
  const f = createField({ playerStart: { x: 0, z: 4 } });
  const { g, released, getOrigWaveCalls } = makeGameStub();
  let ms = 16;
  let seq = 0;
  const rng = () => ((seq = (seq * 1664525 + 1013904223) >>> 0) / 4294967296);

  const restore = connectCombat(g, () => f, () => ms, rng);
  g.updateWaves(0.1);

  assert.equal(getOrigWaveCalls(), 0);
  assert.equal(g.wave, 0);
  assert.equal(g.interT, 0);
  assert.equal(g.queue.length, 0);
  assert.equal(g.zombies.length, 3);
  assert.equal(g.remaining(), 3);

  const uniqueSpots = new Set(g.zombies.map((z) => `${z.x},${z.z}`));
  assert.ok(uniqueSpots.size > 1);

  for (let i = 0; i < 8; i++) g.updateWaves(1.0);
  assert.ok(g.zombies.length > 3);
  assert.equal(g.wave, 0);

  g.zombies[0].x = 40;
  g.zombies[0].z = 40;
  g.pos = { x: -35, z: -35 };
  g.updateWaves(0.05);
  assert.ok(released.length >= 1);

  g.zombies.length = 0;
  f.defending = true;
  g.pos = { x: 0, z: 4 };
  for (let i = 0; i < 10; i++) g.updateWaves(1.0);
  assert.ok(g.zombies.length >= 2);
  for (const z of g.zombies) {
    const d = Math.hypot(z.x - f.sites[0].x, z.z - f.sites[0].z);
    assert.ok(d >= 13.5 && d <= 29, `expected raid spawn around base, got dist=${d}`);
  }

  const cap = g.aliveCap();
  ms = 45;
  assert.ok(g.aliveCap() < cap);

  f.stock.armor = 2;
  g.damagePlayer(20);
  assert.ok(g.received < 20);

  restore();
  assert.equal(g.aliveCap(), 5);
  assert.equal(g.remaining(), 99);
});
