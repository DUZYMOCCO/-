import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  SHIFT_DURATION,
  NUISANCE_LIST,
  SPOTS,
  COLLIDERS,
  resolvePlayerCollision,
  createRng,
  KonbiniActionGame,
} from '../js/engine.js';

function stepFor(game, seconds, dt = 0.05) {
  let t = 0;
  while (t < seconds) {
    game.step(dt);
    t += dt;
  }
}

test('resolvePlayerCollision keeps player inside store bounds and outside fixtures', () => {
  const outWall = resolvePlayerCollision(-20, -20);
  assert.ok(outWall.x >= -5.4 && outWall.z >= -4.4);

  const counter = COLLIDERS.find((c) => c.id === 'counter_main');
  const insideCounter = resolvePlayerCollision(-3.0, -2.9, 0.42);
  const stillInside =
    insideCounter.x > counter.minX &&
    insideCounter.x < counter.maxX &&
    insideCounter.z > counter.minZ &&
    insideCounter.z < counter.maxZ;
  assert.equal(stillInside, false, 'player must be pushed outside checkout counter');
});

test('normal customer walks through doors, queues at register, and checks out via interact()', () => {
  const g = new KonbiniActionGame(createRng(11));
  g.start();
  const c = g.spawnNormalCustomer();
  let sawDoorOpen = false;
  for (let i = 0; i < 220; i++) {
    g.step(0.05);
    if (g.doorOpen > 0.3) sawDoorOpen = true;
    if (c.state === 'waiting') break;
  }
  assert.equal(sawDoorOpen, true, 'automatic doors must open when customer enters');
  assert.equal(c.state, 'waiting');

  const hint = g.getContextHint();
  assert.equal(hint.action, 'checkout');
  assert.equal(g.interact(), true);
  assert.equal(g.servedCount, 1);
  assert.ok(g.sales >= c.price);
  assert.equal(c.state, 'leaving');
});

test('all 5 nuisance types can spawn, act, and be ragdoll-launched by punch()', () => {
  for (const def of NUISANCE_LIST) {
    const g = new KonbiniActionGame(createRng(23));
    g.start();
    g.spawnTimer = 999;
    g.nuisanceTimer = 999;
    const n = g.spawnNuisance(def.id);

    // ターゲット到着して悪さ開始まで進める
    for (let i = 0; i < 260; i++) {
      g.step(0.05);
      if (n.state === 'acting') break;
    }
    assert.equal(n.state, 'acting', `${def.id} must reach acting state`);

    if (def.id === 'fridge') {
      g.step(0.2);
      assert.ok(g.fridgeOpen > 0.05, 'fridge door must open for fridge diver');
    }

    // 目の前に移動して正面を向き殴る！
    g.player.x = n.x;
    g.player.z = n.z - 1.2;
    g.player.yaw = 0; // +Z 正面
    const salesBefore = g.sales;
    assert.equal(g.punch(), true);
    assert.equal(n.state, 'launched', `${def.id} must be launched on punch`);
    assert.equal(g.defeatedCount, 1);
    assert.ok(g.sales > salesBefore);
    assert.ok(g.shoutText.length > 0);
  }
});

test('punching a normal customer penalizes rating and resets combo; cleaning mess rewards yen', () => {
  const g = new KonbiniActionGame(createRng(7));
  g.start();
  g.spawnTimer = 999;
  g.nuisanceTimer = 999;
  const c = g.spawnNormalCustomer();
  c.x = g.player.x;
  c.z = g.player.z + 1.2;
  g.player.yaw = 0;
  g.combo = 3;
  g.punch();
  assert.equal(g.rating, 84);
  assert.equal(g.combo, 0);

  // 散らかったゴミを片付ける
  g.messes.push({ id: 999, kind: 'trash', x: g.player.x + 0.5, z: g.player.z + 0.5 });
  assert.equal(g.getContextHint().action, 'clean');
  const sBefore = g.sales;
  assert.equal(g.interact(), true);
  assert.equal(g.messes.length, 0);
  assert.equal(g.cleanedCount, 1);
  assert.equal(g.sales, sBefore + 150);
});

test('rating hitting 0 causes gameover; surviving SHIFT_DURATION reaches clear with grade', () => {
  const g = new KonbiniActionGame(createRng(3));
  g.start();
  g.rating = 10;
  const c = g.spawnNormalCustomer();
  c.x = g.player.x;
  c.z = g.player.z + 1.2;
  g.player.yaw = 0;
  g.punch();
  assert.equal(g.phase, 'gameover');

  const g2 = new KonbiniActionGame(createRng(5));
  g2.start();
  g2.spawnTimer = 999;
  g2.nuisanceTimer = 999;
  stepFor(g2, SHIFT_DURATION + 0.5);
  assert.equal(g2.phase, 'clear');
  assert.ok(['S', 'A', 'B', 'C'].includes(g2.grade));
});

test('player can walk freely out of the checkout counter booth via movePlayer()', () => {
  const g = new KonbiniActionGame(createRng(19));
  g.start();
  assert.equal(g.player.x, SPOTS.playerStart.x);
  assert.equal(g.player.z, SPOTS.playerStart.z);

  // +X方向（スタッフ出入口）へ歩いてレジの外側へ抜ける
  g.player.yaw = Math.PI * 0.5;
  for (let i = 0; i < 30; i++) g.movePlayer(1, 0, 0.05);
  assert.ok(g.player.x > -1.0, `expected player to exit register booth rightwards, got x=${g.player.x}`);

  // +Z方向（売場側）へ直進して店内通路へ出られることを確認
  g.player.yaw = 0;
  for (let i = 0; i < 30; i++) g.movePlayer(1, 0, 0.05);
  assert.ok(g.player.z > -2.0, `expected player to walk into store floor, got z=${g.player.z}`);
});

test('all files declared in sw-assets.js and assets/CREDITS.md exist on disk', () => {
  const gameDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const swText = fs.readFileSync(path.join(gameDir, 'sw-assets.js'), 'utf8');
  const ctx = { self: {} };
  // sw-assets.js は self.GAME_ASSETS への代入のみなので安全に評価
  new Function('self', swText)(ctx.self);
  const entry = ctx.self.GAME_ASSETS['konbini-3d'];
  assert.ok(entry && Array.isArray(entry.files) && entry.files.length > 30);
  for (const rel of entry.files) {
    const fp = path.join(gameDir, rel);
    assert.equal(fs.existsSync(fp), true, `missing sw-assets file: ${rel}`);
  }
  assert.equal(fs.existsSync(path.join(gameDir, 'assets', 'CREDITS.md')), true);
});

test('getPunchTarget() prioritizes nuisances over nearby normal customers and unlocks generous mobile range', () => {
  const g = new KonbiniActionGame(createRng(41));
  g.start();
  g.spawnTimer = 999;
  g.nuisanceTimer = 999;
  g.player.x = 0;
  g.player.z = 0;
  g.player.yaw = 0; // +Z正面

  const normal = g.spawnNormalCustomer();
  normal.x = 0.0;
  normal.z = 1.4;
  normal.state = 'waiting';

  const nuisance = g.spawnNuisance('smoker');
  nuisance.x = 1.6;
  nuisance.z = 2.65; // 約3.1m・やや斜め前方
  nuisance.state = 'acting';

  const target = g.getPunchTarget();
  assert.equal(target, nuisance, 'must prioritize nuisance over closer normal customer');
  assert.equal(g.punch(), true);
  assert.equal(nuisance.state, 'launched');
  assert.equal(normal.state, 'waiting', 'normal customer must remain untouched');
  assert.equal(g.rating, 100);
});

test('moving while punching applies subtle aim assist, micro-lunge, and respects collisions', () => {
  const g = new KonbiniActionGame(createRng(53));
  g.start();
  g.spawnTimer = 999;
  g.nuisanceTimer = 999;
  g.player.x = -0.2;
  g.player.z = 0.5;
  g.player.yaw = -0.35; // 少し左を向いたまま右へ移動しながら殴る

  const n = g.spawnNuisance('shoplifter');
  n.x = 0.35;
  n.z = 2.6;
  n.state = 'acting';

  g.movePlayer(0.8, 0.4, 0.05);
  const yawBefore = g.player.yaw;
  assert.equal(g.punch(), true);
  assert.equal(n.state, 'launched');
  assert.ok(g.player.yaw > yawBefore, 'aim assist must gently turn toward nuisance');
  assert.ok(Number.isFinite(g.player.x) && Number.isFinite(g.player.z));
});
