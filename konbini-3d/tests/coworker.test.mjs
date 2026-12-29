import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COWORKER_ROSTER,
  SHELF_MAX_STOCK,
  SPOTS,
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

test('shift starts with 1 coworker rotating by day and cycling cleanly via cycleCoworker()', () => {
  const g = new KonbiniActionGame(createRng(1));
  g.start();
  assert.ok(g.aiClerk, 'shift must spawn a coworker AI clerk');
  assert.equal(g.aiClerk.coworkerId, COWORKER_ROSTER[0].id); // minami
  assert.equal(g.aiClerk.deferToPlayer, true);

  g.day = 2;
  g.start(false);
  assert.equal(g.aiClerk.coworkerId, 'genta');

  g.day = 3;
  g.start(false);
  assert.equal(g.aiClerk.coworkerId, 'haruka');

  g.day = 4;
  g.start(false);
  assert.equal(g.aiClerk.coworkerId, 'ren');

  g.day = 1;
  assert.equal(g.selectedCoworkerId, null);
  assert.equal(g.cycleCoworker().id, 'minami');
  assert.equal(g.cycleCoworker().id, 'genta');
  assert.equal(g.cycleCoworker().id, 'haruka');
  assert.equal(g.cycleCoworker().id, 'ren');
  assert.equal(g.cycleCoworker().id, 'minami'); // back to auto (day 1)
  assert.equal(g.selectedCoworkerId, null);
});

test('minami (cashier) yields register when player is near, scans when away, and ignores nuisance/restock', () => {
  const g = new KonbiniActionGame(createRng(12));
  g.setCoworker('minami');
  g.start();
  g.spawnTimer = 999;
  g.nuisanceTimer = 999;

  // 迷惑客や減った棚には手を出さない
  const nuis = g.spawnNuisance('smoker');
  nuis.x = 0.0; nuis.z = 1.2; nuis.state = 'acting';
  g.getShelf('drink_cooler').stock = 1;

  // レジ待ち商品を1点配置
  const cust = g.spawnNormalCustomer();
  cust.basketItems = [{ kind: 'onigiri', name: 'ツナマヨおにぎり', price: 160 }];
  cust.price = 160;
  cust.x = SPOTS.registerQueue.x; cust.z = SPOTS.registerQueue.z;
  cust.targetX = cust.x; cust.targetZ = cust.z;
  cust.state = 'to_register';
  g.step(0.05);
  assert.equal(g.counterItems.length, 1);

  // プレイヤーがレジ前にいる間はミナミは譲る
  g.player.x = SPOTS.registerWork.x;
  g.player.z = SPOTS.registerWork.z;
  stepFor(g, 2.0);
  assert.equal(g.counterItems.length, 1, 'minami must defer checkout while player stands at register');
  assert.equal(nuis.state, 'acting', 'minami must not fight nuisances');
  assert.equal(g.getShelf('drink_cooler').stock, 1, 'minami must not restock shelves');

  // プレイヤーが売場へ離れるとミナミが素早くスキャン完了
  g.player.x = 2.0;
  g.player.z = 2.0;
  stepFor(g, 1.5);
  assert.equal(g.counterItems.length, 0, 'minami must scan counter items when player leaves register');
  assert.equal(g.servedCount, 1);
  assert.equal(g.sales, 160);
});

test('genta (bouncer) defeats indoor & outdoor nuisances, defers nearest nuisance to player, and skips checkout', () => {
  const g = new KonbiniActionGame(createRng(24));
  g.setCoworker('genta');
  g.start();
  g.spawnTimer = 999;
  g.nuisanceTimer = 999;

  // レジは打たない
  const cust = g.spawnNormalCustomer();
  cust.basketItems = [{ kind: 'drink', name: '緑茶 500ml', price: 150 }];
  cust.price = 150;
  cust.x = SPOTS.registerQueue.x; cust.z = SPOTS.registerQueue.z;
  cust.targetX = cust.x; cust.targetZ = cust.z;
  cust.state = 'to_register';
  g.step(0.05);
  g.player.x = 3.0; g.player.z = 3.0;

  // プレイヤー至近の迷惑客と、遠く（店外）の迷惑客
  const nearNuis = g.spawnNuisance('smoker');
  nearNuis.x = 2.4; nearNuis.z = 2.4; nearNuis.state = 'acting';
  const farNuis = g.spawnNuisance('fireworks');
  farNuis.x = 0.5; farNuis.z = 9.8; farNuis.state = 'acting';

  for (let i = 0; i < 160; i++) {
    g.step(0.05);
    if (farNuis.state === 'launched') break;
  }
  assert.equal(farNuis.state, 'launched', 'genta must defeat far/outdoor nuisance first');
  assert.equal(nearNuis.state, 'acting', 'genta must yield nuisance close to player');
  assert.equal(g.counterItems.length, 1, 'genta must not operate checkout');
});

test('haruka (restocker) cleans mess and avoids shelf where player carries a box', () => {
  const g = new KonbiniActionGame(createRng(35));
  g.setCoworker('haruka');
  g.start();
  g.spawnTimer = 999;
  g.nuisanceTimer = 999;

  const leftShelf = g.getShelf('gondola_left');
  const rightShelf = g.getShelf('gondola_right');
  leftShelf.stock = 5; // <= 6 threshold
  rightShelf.stock = 5;

  // プレイヤーは箱を持って左棚前に立つ → ハルカは右棚を補充！
  g.player.carryingBox = true;
  g.player.x = -2.5;
  g.player.z = 1.1;

  for (let i = 0; i < 320; i++) {
    g.step(0.05);
    if (rightShelf.stock === SHELF_MAX_STOCK) break;
  }
  assert.equal(rightShelf.stock, SHELF_MAX_STOCK, 'haruka must restock the other depleted shelf');
  assert.equal(leftShelf.stock, 5, 'haruka must avoid the shelf player is currently restocking');
  assert.equal(g.restockedCount, 1);

  // ゴミ掃除にも対応
  g.messes.push({ id: 501, kind: 'trash', x: 0.2, z: -1.4 });
  stepFor(g, 3.0);
  assert.equal(g.messes.length, 0, 'haruka must clean messes away from player');
});

test('ren (helper) fills in at register when away, yields and moves to aisle when player is at register, ignores outdoor nuisances', () => {
  const g = new KonbiniActionGame(createRng(46));
  g.setCoworker('ren');
  g.start();
  g.spawnTimer = 999;
  g.nuisanceTimer = 999;

  // 屋外迷惑客は無視
  const outNuis = g.spawnNuisance('fireworks');
  outNuis.x = 0.5; outNuis.z = 9.8; outNuis.state = 'acting';

  // プレイヤーがレジ前に立つと通路奥へ退き、売場フォロー待機
  g.player.x = SPOTS.registerWork.x;
  g.player.z = SPOTS.registerWork.z;
  stepFor(g, 3.5);
  assert.equal(outNuis.state, 'acting', 'ren must ignore outdoor nuisances');
  assert.ok(Math.hypot(g.aiClerk.x - SPOTS.coworkerAisle.x, g.aiClerk.z - SPOTS.coworkerAisle.z) < 0.8, 'ren must step back to aisle when player takes register');

  // プレイヤーが売場へ離れるとレジ商品をスキャン代行
  const cust = g.spawnNormalCustomer();
  cust.basketItems = [{ kind: 'ramen', name: 'カップ麺（醤油）', price: 240 }];
  cust.price = 240;
  cust.x = SPOTS.registerQueue.x; cust.z = SPOTS.registerQueue.z;
  cust.targetX = cust.x; cust.targetZ = cust.z;
  cust.state = 'to_register';
  g.step(0.05);
  g.player.x = 3.0; g.player.z = 2.0;
  stepFor(g, 4.0);
  assert.equal(g.counterItems.length, 0, 'ren must cover register when player leaves');
});

test('spectate mode keeps all-rounder auto clerk without deferToPlayer', () => {
  const g = new KonbiniActionGame(createRng(57));
  g.setCoworker('minami');
  g.startSpectate();
  assert.equal(g.aiClerk.coworkerId, 'auto');
  assert.equal(g.aiClerk.deferToPlayer, false);
  assert.equal(g.aiClerk.handlesNuisance, true);
  assert.equal(g.aiClerk.handlesRestock, true);
});
