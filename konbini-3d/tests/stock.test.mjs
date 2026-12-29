import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SHELF_ZONES,
  SHELF_MAX_STOCK,
  SHELF_LOW_THRESHOLD,
  SPOTS,
  SHIFT_DURATION,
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

test('shelves initialize full across all 4 zones', () => {
  const g = new KonbiniActionGame(createRng(1));
  g.start();
  assert.equal(g.shelves.length, 4);
  assert.deepEqual(
    g.shelves.map((s) => s.id),
    SHELF_ZONES.map((z) => z.id)
  );
  for (const s of g.shelves) {
    assert.equal(s.stock, SHELF_MAX_STOCK);
    assert.equal(s.maxStock, SHELF_MAX_STOCK);
  }
  assert.equal(g.player.carryingBox, false);
  assert.equal(g.restockedCount, 0);
  assert.equal(g.stockoutCount, 0);
});

test('normal customer reduces target shelf stock and leaves disappointed on stockout', () => {
  const g = new KonbiniActionGame(createRng(21));
  g.start();
  g.spawnTimer = 999;
  g.nuisanceTimer = 999;

  const c = g.spawnNormalCustomer();
  c.shelfId = 'gondola_left';
  c.basketItems = [
    { kind: 'ramen', name: 'カップ麺（醤油）', price: 240 },
    { kind: 'onigiri', name: 'ツナマヨおにぎり', price: 160 },
  ];
  c.price = 400;
  c.state = 'browsing';
  c.timer = 0.05;
  g.step(0.05);

  assert.equal(g.getShelf('gondola_left').stock, SHELF_MAX_STOCK - 2);
  assert.equal(c.state, 'to_register');

  // 在庫1の棚に3点欲しい客は残数だけ買ってレジへ進む
  const gPartial = new KonbiniActionGame(createRng(22));
  gPartial.start();
  gPartial.spawnTimer = 999;
  gPartial.nuisanceTimer = 999;
  gPartial.getShelf('bento_case').stock = 1;
  const cPart = gPartial.spawnNormalCustomer();
  cPart.shelfId = 'bento_case';
  cPart.basketItems = [
    { kind: 'bento', name: '特製幕の内弁当', price: 540 },
    { kind: 'bento', name: '特製幕の内弁当', price: 540 },
  ];
  cPart.price = 1080;
  cPart.state = 'browsing';
  cPart.timer = 0.05;
  gPartial.step(0.05);
  assert.equal(gPartial.getShelf('bento_case').stock, 0);
  assert.equal(cPart.basketItems.length, 1);
  assert.equal(cPart.price, 540);
  assert.equal(cPart.state, 'to_register');

  // 売り切れ棚はレジに寄らず評価-6%で退店
  const cOut = gPartial.spawnNormalCustomer();
  cOut.shelfId = 'bento_case';
  cOut.state = 'browsing';
  cOut.timer = 0.05;
  const ratingBefore = gPartial.rating;
  gPartial.step(0.05);
  assert.equal(cOut.state, 'leaving');
  assert.equal(gPartial.stockoutCount, 1);
  assert.equal(gPartial.rating, ratingBefore - 6);
  assert.ok(gPartial.drainEvents().some((e) => e.type === 'stockout' && e.shelfId === 'bento_case'));
});

test('nuisances (wrecker, shoplifter, fridge) deplete shelf stock', () => {
  const g = new KonbiniActionGame(createRng(33));
  g.start();
  g.spawnTimer = 999;
  g.nuisanceTimer = 999;

  const w = g.spawnNuisance('wrecker');
  w.state = 'acting';
  w.timer = 0.05;
  const s = g.spawnNuisance('shoplifter');
  s.state = 'acting';
  s.timer = 0.05;
  const f = g.spawnNuisance('fridge');
  f.state = 'acting';
  f.timer = 0.05;

  g.step(0.05);
  assert.equal(g.getShelf('gondola_left').stock, SHELF_MAX_STOCK - 3);
  assert.equal(g.getShelf('bento_case').stock, SHELF_MAX_STOCK - 3);
  assert.equal(g.getShelf('drink_cooler').stock, SHELF_MAX_STOCK - 2);
});

test('passive stock drain stops at floor 1 and keeps idle shift clear safe', () => {
  const g = new KonbiniActionGame(createRng(45));
  g.start();
  g.nuisanceTimer = 999;
  g.spawnTimer = 120; // keep natural drain enabled (< 900) without spawning customers
  for (let i = 0; i < 60; i++) {
    g.stockDrainTimer = 0.01;
    g.step(0.05);
  }
  for (const s of g.shelves) {
    assert.ok(s.stock >= 1, `${s.id} must not drop below 1 from passive drain`);
    assert.equal(s.stock, 1, `${s.id} should eventually drain to 1`);
  }

  // spawnTimer=999 の放置テストでは自然減少が動かずシフトクリアできる
  const gIdle = new KonbiniActionGame(createRng(46));
  gIdle.start();
  gIdle.spawnTimer = 999;
  gIdle.nuisanceTimer = 999;
  stepFor(gIdle, SHIFT_DURATION + 0.5);
  assert.equal(gIdle.phase, 'clear');
  for (const s of gIdle.shelves) {
    assert.equal(s.stock, SHELF_MAX_STOCK);
  }
});

test('player can pick up supply box and restock depleted shelf for +200 yen and +4% rating', () => {
  const g = new KonbiniActionGame(createRng(55));
  g.start();
  g.spawnTimer = 999;
  g.nuisanceTimer = 999;
  const shelf = g.getShelf('gondola_right');
  shelf.stock = 2;
  g.rating = 80;
  g.sales = 100;

  // 減った棚の前で箱を持っていないと need_box ヒント
  g.player.x = 2.85;
  g.player.z = 1.1;
  assert.equal(g.getContextHint().action, 'need_box');
  assert.equal(g.interact(), false);

  // 左奥スタッフルーム前で補充箱を取得
  g.player.x = SPOTS.restockSupply.x;
  g.player.z = SPOTS.restockSupply.z;
  assert.equal(g.getContextHint().action, 'pickup_box');
  assert.equal(g.interact(), true);
  assert.equal(g.player.carryingBox, true);
  assert.ok(g.drainEvents().some((e) => e.type === 'pickupBox'));

  // 棚へ運んで補充
  g.player.x = 2.85;
  g.player.z = 1.1;
  const hint = g.getContextHint();
  assert.equal(hint.action, 'restock');
  assert.equal(hint.shelfId, 'gondola_right');
  assert.equal(g.interact(), true);

  assert.equal(shelf.stock, SHELF_MAX_STOCK);
  assert.equal(g.player.carryingBox, false);
  assert.equal(g.restockedCount, 1);
  assert.equal(g.sales, 300);
  assert.equal(g.rating, 84);
  assert.ok(g.drainEvents().some((e) => e.type === 'restockShelf' && e.shelfId === 'gondola_right'));
});

test('spectate AI clerk fetches supply box and restocks low shelf automatically', () => {
  const g = new KonbiniActionGame(createRng(77));
  g.startSpectate();
  g.spawnTimer = 999;
  g.nuisanceTimer = 999;
  const shelf = g.getShelf('drink_cooler');
  shelf.stock = SHELF_LOW_THRESHOLD - 1;

  let sawPickup = false;
  let sawRestock = false;
  for (let i = 0; i < 320; i++) {
    g.step(0.05);
    for (const ev of g.drainEvents()) {
      if (ev.type === 'pickupBox' && ev.byClerk) sawPickup = true;
      if (ev.type === 'restockShelf' && ev.byClerk && ev.shelfId === 'drink_cooler') sawRestock = true;
    }
    if (sawRestock) break;
  }

  assert.equal(sawPickup, true, 'AI clerk must pick up supply box');
  assert.equal(sawRestock, true, 'AI clerk must restock drink cooler');
  assert.equal(shelf.stock, SHELF_MAX_STOCK);
  assert.equal(g.aiClerk.carryingBox, false);
  assert.ok(g.restockedCount >= 1);
});
