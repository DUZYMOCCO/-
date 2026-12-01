import test from 'node:test';
import assert from 'node:assert/strict';
import {connectCombat, resupplyAmmo} from '../js/combat.mjs';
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
    guns: { rifle: { w: { mag: 30, reserve: 180 }, reserve: 30 } },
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
  assert.equal(g.zombies.length, 8);
  assert.equal(g.remaining(), 8);

  // Spawned positions are spread across open cells, not stacked at a single fixed point.
  const uniqueSpots = new Set(g.zombies.map((z) => `${z.x},${z.z}`));
  assert.ok(uniqueSpots.size > 1);

  // Continuous random spawning brings population up toward target without wave transitions.
  for (let i = 0; i < 6; i++) g.updateWaves(1.0);
  assert.ok(g.zombies.length > 8);
  assert.equal(g.wave, 0);

  // Far-away zombies are despawned when the player moves across the city.
  g.zombies[0].x = 40;
  g.zombies[0].z = 40;
  g.pos = { x: -35, z: -35 };
  g.updateWaves(0.05);
  assert.ok(released.length >= 1);

  // Defending spawns around home base rather than a fixed coordinate.
  g.zombies.length = 0;
  f.defending = true;
  g.pos = { x: 0, z: 4 };
  for (let i = 0; i < 6; i++) g.updateWaves(0.8);
  assert.ok(g.zombies.length >= 2);
  for (const z of g.zombies) {
    const d = Math.hypot(z.x - f.sites[0].x, z.z - f.sites[0].z);
    assert.ok(d >= 13.5 && d <= 29, `expected raid spawn around base, got dist=${d}`);
  }

  // Adaptive cap, armor mitigation, ammo resupply, and cleanup.
  const cap = g.aliveCap();
  ms = 45;
  assert.ok(g.aliveCap() < cap);

  f.stock.armor = 2;
  g.damagePlayer(20);
  assert.ok(g.received < 20);

  resupplyAmmo(g, 1);
  assert.equal(g.guns.rifle.reserve, 60);

  restore();
  assert.equal(g.aliveCap(), 5);
  assert.equal(g.remaining(), 99);
});
