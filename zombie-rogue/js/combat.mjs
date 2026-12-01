import {hordeCap} from './survival.mjs';

const DESPAWN_DIST = 54;

export function pickEnemyKind(rng = Math.random) {
  const r = rng();
  if (r < 0.08) return 'brute';
  if (r < 0.18) return 'spitter';
  if (r < 0.42) return 'runner';
  return 'walker';
}

export function pickRandomSpawn(game, anchor, minDist, maxDist, avoid = null, avoidDist = 0, rng = Math.random) {
  const half = (game.map?.half ?? game.half ?? 44) - 3;
  const cells = game.nav?.openCells?.(half);
  if (cells && cells.length) {
    for (let i = 0; i < 28; i++) {
      const cell = cells[Math.floor(rng() * cells.length)];
      const x = cell[0], z = cell[1], y = cell[2] || 0;
      const d = Math.hypot(x - anchor.x, z - anchor.z);
      if (d < minDist || d > maxDist) continue;
      if (avoid && Math.hypot(x - avoid.x, z - avoid.z) < avoidDist) continue;
      return { x, z, y };
    }
  }
  for (let i = 0; i < 24; i++) {
    const a = rng() * Math.PI * 2;
    const d = minDist + rng() * Math.max(1, maxDist - minDist);
    const x = anchor.x + Math.cos(a) * d;
    const z = anchor.z + Math.sin(a) * d;
    if (Math.abs(x) > half || Math.abs(z) > half) continue;
    if (avoid && Math.hypot(x - avoid.x, z - avoid.z) < avoidDist) continue;
    if (game.nav?.free && !game.nav.free(x, 0, z)) continue;
    return { x, z, y: 0 };
  }
  return game.pickSpawn ? game.pickSpawn() : { x: anchor.x + minDist, z: anchor.z, y: 0 };
}

// Patch the instance only: completely replace wave logic with simple open-world random spawning.
export function connectCombat(game, getField, meanFrame, rng = Math.random) {
  const origWaves = game.updateWaves;
  const origDamage = game.damagePlayer;
  const origCap = game.aliveCap;
  const origRemaining = game.remaining;
  const state = { seeded: false, spawnT: 0.6 };

  const countAlive = () => {
    let n = 0;
    for (const z of game.zombies || []) if (z.alive && !z.demo) n++;
    return n;
  };

  game.aliveCap = () => hordeCap(1, meanFrame());
  game.remaining = () => countAlive();

  game.updateWaves = function (dt) {
    const f = getField();
    this.interT = 0;
    if (this.queue) this.queue.length = 0;
    this.wave = 0;
    this.ojiPlan = null;

    const home = f.sites?.[0] || this.pos;

    // Recycle distant non-boss zombies so enemies stay populated around where the player explores.
    if (this.zombies && this.releaseZombie) {
      for (let i = this.zombies.length - 1; i >= 0; i--) {
        const z = this.zombies[i];
        if (!z.alive || z.demo || z.kind === 'boss') continue;
        const dp = Math.hypot(z.x - this.pos.x, z.z - this.pos.z);
        const dh = f.defending ? Math.hypot(z.x - home.x, z.z - home.z) : Infinity;
        if (dp > DESPAWN_DIST && dh > DESPAWN_DIST) {
          this.releaseZombie(z);
          this.zombies.splice(i, 1);
        }
      }
    }

    const cap = this.aliveCap();
    const alive = countAlive();

    if (!state.seeded) {
      state.seeded = true;
      const initial = Math.min(cap, 8);
      for (let i = 0; i < initial; i++) {
        const pt = pickRandomSpawn(this, this.pos, 15, 42, home, 9, rng);
        this.spawnZombie(pickEnemyKind(rng), pt.x, pt.z, 1, pt.y || 0);
      }
      state.spawnT = 1.4;
      return;
    }

    const target = Math.min(cap, f.defending ? 16 : 12);
    if (alive >= target) return;

    state.spawnT -= dt;
    if (state.spawnT > 0) return;

    const anchor = f.defending ? home : this.pos;
    const minD = f.defending ? 14 : 16;
    const maxD = f.defending ? 28 : 38;
    const pt = pickRandomSpawn(this, anchor, minD, maxD, f.defending ? null : home, f.defending ? 0 : 8, rng);
    this.spawnZombie(pickEnemyKind(rng), pt.x, pt.z, 1, pt.y || 0);

    const baseGap = f.defending ? 1.0 : 1.8;
    state.spawnT = baseGap * (0.75 + rng() * 0.5);
  };

  game.damagePlayer = function (d, z) {
    origDamage.call(this, d / (1 + 0.16 * getField().stock.armor), z);
  };

  const reset = () => {
    state.seeded = false;
    state.spawnT = 0.6;
  };
  const restore = () => {
    game.aliveCap = origCap;
    game.updateWaves = origWaves;
    game.damagePlayer = origDamage;
    game.remaining = origRemaining;
  };
  restore.reset = reset;
  return restore;
}
