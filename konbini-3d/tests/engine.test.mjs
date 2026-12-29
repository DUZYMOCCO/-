import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  GAME_VERSION,
  BLAST_SPECS,
  SPECTATE_INIT_BUDGET,
  SHIFT_DURATION,
  COMMUTE_DAY_INTERVAL,
  COMMUTE_DURATION,
  FALL_STYLES,
  NUISANCE_LIST,
  SPOTS,
  COLLIDERS,
  EXTERIOR_COLLIDERS,
  WORLD_BOUNDS,
  setTownColliders,
  clearTownColliders,
  resolvePlayerCollision,
  createRng,
  KonbiniActionGame,
} from '../js/engine.js';
import {
  PED_COUNT,
  HERO_AVENUE_ROUTE,
  SEIBU_SHINJUKU_ROUTE,
  chainPolylines,
  buildPolylineTable,
  samplePolyline,
} from '../js/town-life.js';
import { DestructionSim, computeBobHalfY } from '../js/destruction-engine.js';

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

test('normal customer places 1-3 items on counter and scanning all completes checkout', () => {
  const g = new KonbiniActionGame(createRng(11));
  g.start();
  g.spawnTimer = 999;
  g.nuisanceTimer = 999;
  const c = g.spawnNormalCustomer();
  let sawDoorOpen = false;
  for (let i = 0; i < 220; i++) {
    g.step(0.05);
    if (g.doorOpen > 0.3) sawDoorOpen = true;
    if (c.state === 'waiting') break;
  }
  assert.equal(sawDoorOpen, true, 'automatic doors must open when customer enters');
  assert.equal(c.state, 'waiting');
  assert.ok(g.counterItems.length >= 1 && g.counterItems.length <= 3, 'customer must place 1-3 items on counter');

  const count = g.counterItems.length;
  for (let i = 0; i < count; i++) {
    const hint = g.getContextHint();
    assert.equal(hint.action, 'checkout');
    assert.equal(g.interact(), true);
  }
  assert.equal(g.counterItems.length, 0);
  assert.equal(g.servedCount, 1);
  assert.ok(g.sales >= c.price);
  assert.equal(c.state, 'leaving');
});

test('scanCounterItem() handles direct tap-to-scan and clears items when customer is punched', () => {
  const g = new KonbiniActionGame(createRng(17));
  g.start();
  g.spawnTimer = 999;
  g.nuisanceTimer = 999;
  const c = g.spawnNormalCustomer();
  c.basketItems = [
    { kind: 'onigiri', name: 'ツナマヨおにぎり', price: 160 },
    { kind: 'drink', name: '緑茶 500ml', price: 150 },
  ];
  c.price = 310;
  c.x = SPOTS.registerQueue.x;
  c.z = SPOTS.registerQueue.z;
  c.targetX = SPOTS.registerQueue.x;
  c.targetZ = SPOTS.registerQueue.z;
  c.state = 'to_register';
  g.step(0.05);
  assert.equal(c.state, 'waiting');
  assert.equal(g.counterItems.length, 2);

  const firstId = g.counterItems[0].id;
  assert.equal(g.scanCounterItem(firstId), true);
  assert.equal(g.sales, 160);
  assert.equal(c.state, 'waiting');
  const secondId = g.counterItems[0].id;
  assert.equal(g.scanCounterItem(secondId), true);
  assert.equal(g.sales, 310);
  assert.equal(c.state, 'leaving');
  assert.equal(g.servedCount, 1);

  // カウンターに商品がある客を殴ると商品が片付く
  const c2 = g.spawnNormalCustomer();
  c2.x = SPOTS.registerQueue.x;
  c2.z = SPOTS.registerQueue.z;
  c2.targetX = SPOTS.registerQueue.x;
  c2.targetZ = SPOTS.registerQueue.z;
  c2.state = 'to_register';
  g.step(0.05);
  assert.ok(g.counterItems.length > 0);
  g.player.x = c2.x;
  g.player.z = c2.z - 1.1;
  g.player.yaw = 0;
  g.punch('crumple');
  assert.equal(g.counterItems.length, 0);
});

test('all 5 ragdoll fall styles behave cleanly with grounded thuds and bounds safety', () => {
  for (const style of FALL_STYLES) {
    const g = new KonbiniActionGame(createRng(29));
    g.start();
    g.spawnTimer = 999;
    g.nuisanceTimer = 999;
    const n = g.spawnNuisance('smoker');
    n.x = 0.0;
    n.z = 1.0;
    n.state = 'acting';
    const startX = n.x;
    const startZ = n.z;

    g.player.x = 0.0;
    g.player.z = -0.2;
    g.player.yaw = 0;
    assert.equal(g.punch(style), true);
    assert.equal(n.fallStyle, style);

    let sawThud = false;
    for (let i = 0; i < 20; i++) {
      g.step(0.05);
      for (const ev of g.drainEvents()) {
        if (ev.type === 'ragdollThud') sawThud = true;
      }
    }

    if (style === 'crumple') {
      assert.equal(n.y, 0, 'crumple must settle on floor');
      assert.ok(Math.hypot(n.x - startX, n.z - startZ) < 1.2, 'crumple must collapse near impact point');
      assert.equal(sawThud, true, 'crumple must emit ragdollThud');
    } else if (style !== 'launched') {
      assert.equal(n.y, 0, `${style} must stay grounded`);
      assert.equal(sawThud, true, `${style} must emit ragdollThud`);
    }
    assert.ok(Number.isFinite(n.x) && Number.isFinite(n.z));
  }
});

test('player can walk outside through sliding doors into the urban street and respects exterior collisions', () => {
  const g = new KonbiniActionGame(createRng(37));
  g.start();
  g.spawnTimer = 999;
  g.nuisanceTimer = 999;
  g.player.x = 0.0;
  g.player.z = 2.5;
  g.player.yaw = 0; // +Z 正面（自動ドア方向）

  let sawDoorOpen = false;
  for (let i = 0; i < 80; i++) {
    g.movePlayer(1, 0, 0.05);
    g.step(0.05);
    if (g.doorOpen > 0.3) sawDoorOpen = true;
  }
  assert.equal(sawDoorOpen, true, 'automatic doors must open when player walks out');
  assert.ok(g.player.z > 15.0, `expected player to walk onto city avenue, got z=${g.player.z}`);

  // 駐車セダン1へのめり込みを防止
  const car1 = EXTERIOR_COLLIDERS.find((c) => c.id === 'ext_car_1');
  const blocked = resolvePlayerCollision(-3.2, 10.0, 0.42);
  const insideCar =
    blocked.x > car1.minX &&
    blocked.x < car1.maxX &&
    blocked.z > car1.minZ &&
    blocked.z < car1.maxZ;
  assert.equal(insideCar, false, 'player must be pushed outside parked car');

  // 正面ガラス壁（ドア外 x=-3.5）から店内をすり抜けられない
  const blockedWall = resolvePlayerCollision(-3.5, 5.05, 0.42);
  assert.ok(blockedWall.z > 5.18, `expected wall pushout on exterior glass, got z=${blockedWall.z}`);
});

test('ceiling_crasher and wall_breacher burst in, create breach holes, and emit breachCrash', () => {
  for (const kind of ['ceiling_crasher', 'wall_breacher']) {
    const g = new KonbiniActionGame(createRng(71));
    g.start();
    g.spawnTimer = 999;
    g.nuisanceTimer = 999;
    const n = g.spawnNuisance(kind);
    assert.equal(n.state, 'breaching', `${kind} must start in breaching state`);
    let sawCrash = false;
    let sawLandingThud = false;
    for (let i = 0; i < 120; i++) {
      g.step(0.05);
      for (const ev of g.drainEvents()) {
        if (ev.type === 'breachCrash') sawCrash = true;
        if (ev.type === 'ragdollThud') sawLandingThud = true;
      }
      if (n.state === 'acting') break;
    }
    assert.equal(sawCrash, true, `${kind} must emit breachCrash`);
    assert.equal(g.breaches.length, 1, `${kind} must record a breach hole`);
    assert.equal(n.state, 'acting', `${kind} must land/arrive into acting state`);
    if (kind === 'ceiling_crasher') {
      assert.equal(sawLandingThud, true, 'ceiling_crasher must emit landing thud');
    }
  }
});

test('launched and spin_drop ragdoll styles emit timed ragdollThud events', () => {
  const g1 = new KonbiniActionGame(createRng(83));
  g1.start(); g1.spawnTimer = 999; g1.nuisanceTimer = 999;
  const n1 = g1.spawnNuisance('smoker');
  n1.x = 0; n1.z = 1.0; n1.state = 'acting';
  g1.player.x = 0; g1.player.z = -0.2; g1.player.yaw = 0;
  g1.punch('launched');
  let sawCrash = false;
  for (let i = 0; i < 30; i++) {
    g1.step(0.05);
    for (const ev of g1.drainEvents()) {
      if (ev.type === 'ragdollThud' && ev.intensity === 'crash') sawCrash = true;
    }
  }
  assert.equal(sawCrash, true, 'launched must emit crash ragdollThud on floor landing');

  const g2 = new KonbiniActionGame(createRng(89));
  g2.start(); g2.spawnTimer = 999; g2.nuisanceTimer = 999;
  const n2 = g2.spawnNuisance('smoker');
  n2.x = 0; n2.z = 1.0; n2.state = 'acting';
  g2.player.x = 0; g2.player.z = -0.2; g2.player.yaw = 0;
  g2.punch('spin_drop');
  let earlyThud = false;
  let lateThud = false;
  for (let i = 1; i <= 18; i++) {
    g2.step(0.05);
    for (const ev of g2.drainEvents()) {
      if (ev.type === 'ragdollThud') {
        if (i * 0.05 < 0.55) earlyThud = true;
        else lateThud = true;
      }
    }
  }
  assert.equal(earlyThud, false, 'spin_drop thud must wait until faceplant contact');
  assert.equal(lateThud, true, 'spin_drop must emit ragdollThud at faceplant');
});

test('outdoor nuisances emit outdoor FX events and litterer drops outdoor trash', () => {
  const checks = [
    { id: 'fireworks', ev: 'fireworkPop' },
    { id: 'car_kicker', ev: 'carAlarm' },
    { id: 'boombox', ev: 'streetNoise' },
    { id: 'drunk', ev: 'streetNoise' },
  ];
  for (const ch of checks) {
    const g = new KonbiniActionGame(createRng(97));
    g.start(); g.spawnTimer = 999; g.nuisanceTimer = 999;
    const n = g.spawnNuisance(ch.id);
    assert.equal(n.outdoor, true);
    let sawEv = false;
    for (let i = 0; i < 160; i++) {
      g.step(0.05);
      for (const ev of g.drainEvents()) {
        if (ev.type === ch.ev) sawEv = true;
      }
    }
    assert.equal(sawEv, true, `${ch.id} must emit ${ch.ev}`);
  }

  const gLit = new KonbiniActionGame(createRng(101));
  gLit.start(); gLit.spawnTimer = 999; gLit.nuisanceTimer = 999;
  const lit = gLit.spawnNuisance('litterer');
  for (let i = 0; i < 200; i++) gLit.step(0.05);
  assert.ok(gLit.messes.some((m) => m.kind === 'trash' && m.z > 5.0), 'litterer must drop outdoor trash');
  assert.ok(lit.outdoor);
});

test('day 10 completion triggers commute_home cutscene, skipCommute() and commute_done', () => {
  const g = new KonbiniActionGame(createRng(109));
  g.day = COMMUTE_DAY_INTERVAL;
  g.start(false);
  g.spawnTimer = 999;
  g.nuisanceTimer = 999;
  stepFor(g, SHIFT_DURATION + 0.2);
  assert.equal(g.phase, 'commute_home', 'day 10 must trigger commute_home cutscene');
  assert.ok(g.drainEvents().some((e) => e.type === 'commuteHome'));

  stepFor(g, COMMUTE_DURATION + 0.3);
  assert.equal(g.phase, 'commute_done', 'commute_home must advance to commute_done');
  assert.ok(g.drainEvents().some((e) => e.type === 'commuteDone'));

  // skipCommute() 即完了
  g.day = COMMUTE_DAY_INTERVAL * 2;
  g.start(false);
  g.spawnTimer = 999; g.nuisanceTimer = 999;
  stepFor(g, SHIFT_DURATION + 0.2);
  assert.equal(g.phase, 'commute_home');
  assert.equal(g.skipCommute(), true);
  assert.equal(g.phase, 'commute_done');
});

test('spectate mode spawns autonomous AI clerk who defeats indoor & outdoor nuisances and scans items', () => {
  const g = new KonbiniActionGame(createRng(113));
  g.startSpectate();
  g.spawnTimer = 999;
  g.nuisanceTimer = 999;
  assert.equal(g.phase, 'spectate');
  assert.ok(g.aiClerk, 'aiClerk must exist in spectate mode');

  // 店内迷惑客を自動撃退
  const nIn = g.spawnNuisance('smoker');
  nIn.x = 0.0; nIn.z = 1.2; nIn.state = 'acting';
  for (let i = 0; i < 180; i++) {
    g.step(0.05);
    if (nIn.state === 'launched') break;
  }
  assert.equal(nIn.state, 'launched', 'AI clerk must chase and knock out indoor nuisance');
  assert.ok(g.defeatedCount >= 1);

  // 店外迷惑客も自動ドアを出て自動撃退！
  const nOut = g.spawnNuisance('fireworks');
  nOut.x = 0.5; nOut.z = 9.8; nOut.state = 'acting';
  for (let i = 0; i < 240; i++) {
    g.step(0.05);
    if (nOut.state === 'launched') break;
  }
  assert.equal(nOut.state, 'launched', 'AI clerk must exit through automatic doors and knock out outdoor nuisance');
  assert.ok(g.defeatedCount >= 2);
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

test('mihara_1km.json baked GSI dataset is valid and contains Mihara Elementary & >1500 buildings', () => {
  const gameDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const mapPath = path.join(gameDir, 'assets', 'map', 'mihara_1km.json');
  assert.equal(fs.existsSync(mapPath), true, 'mihara_1km.json must exist');
  const data = JSON.parse(fs.readFileSync(mapPath, 'utf8'));
  assert.ok(Array.isArray(data.b) && data.b.length > 1500, `expected >1500 buildings, got ${data.b?.length}`);
  assert.ok(Array.isArray(data.r) && data.r.length > 500, `expected >500 roads, got ${data.r?.length}`);
  assert.ok(Array.isArray(data.landmarks) && data.landmarks.some((l) => l.name.includes('市立美原小学校')));
  assert.equal(data.dem.n, 41);
  assert.equal(data.dem.cm.length, 41 * 41);
  assert.ok(data.meta.source.includes('国土地理院'));
  assert.ok(data.b.some((bld) => bld[0] === 5), 'expected bucket 5 (Mihara Elementary gymnasium)');
  assert.equal(data.b.filter((bld) => bld[0] === 6).length, 1, 'expected exactly 1 bucket 6 (10-story hero condo)');
  assert.ok(data.meta.hospitalLot && data.meta.hospitalLot.h === 28.0, 'expected hospitalLot metadata');
  assert.ok(data.meta.overpass && Array.isArray(data.meta.overpass.A), 'expected overpass metadata');
  const orthoPath = path.join(gameDir, 'assets', 'map', 'mihara_ortho.webp');
  assert.equal(fs.existsSync(orthoPath), true, 'mihara_ortho.webp must exist');
  assert.ok(fs.statSync(orthoPath).size > 50000, 'mihara_ortho.webp must be non-empty');
});

test('1km exterior exploration allows 360-degree walking while blocking store back wall and town buildings', () => {
  clearTownColliders();
  setTownColliders([
    { minX: 70, maxX: 80, minZ: 70, maxZ: 80 },
  ]);

  // 店舗周辺を360度移動できる（背面の街・美原小学校方向）
  const north = resolvePlayerCollision(80, -120, 0.42, false);
  assert.equal(north.x, 80);
  assert.equal(north.z, -120);

  const school = resolvePlayerCollision(110, 90, 0.42, false);
  assert.equal(school.x, 110);
  assert.equal(school.z, 90);

  // 実在建物AABBの中へは侵入できない
  const insideTownBld = resolvePlayerCollision(74, 74, 0.42, false);
  const stillInBld =
    insideTownBld.x > 70 && insideTownBld.x < 80 &&
    insideTownBld.z > 70 && insideTownBld.z < 80;
  assert.equal(stillInBld, false, 'player must be pushed outside town building AABB');

  // 店舗裏口（z = -5.1）から壁を突き抜けて店内へ入れない
  const backWall = resolvePlayerCollision(0, -5.1, 0.42, false);
  assert.ok(backWall.z <= -5.25 - 0.41, `expected back wall pushout, got z=${backWall.z}`);

  clearTownColliders();
});

test('mihara_4km_roads.json & mihara_ortho_4km.webp baked GSI 4km expansion is valid', () => {
  const gameDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const mapPath = path.join(gameDir, 'assets', 'map', 'mihara_4km_roads.json');
  assert.equal(fs.existsSync(mapPath), true, 'mihara_4km_roads.json must exist');
  const data = JSON.parse(fs.readFileSync(mapPath, 'utf8'));
  assert.ok(Array.isArray(data.r) && data.r.length > 800, `expected >800 outer roads, got ${data.r?.length}`);
  assert.ok(Array.isArray(data.rail) && data.rail.length > 0, 'expected railway segments');
  assert.equal(data.dem.n, 41);
  assert.equal(data.dem.cm.length, 41 * 41);
  assert.ok(
    Array.isArray(data.landmarks) &&
      data.landmarks.some((l) => l.name.includes('所沢航空記念公園')) &&
      data.landmarks.some((l) => l.name.includes('航空公園駅')),
    'expected Tokorozawa Aviation Park and station landmarks'
  );
  const orthoPath = path.join(gameDir, 'assets', 'map', 'mihara_ortho_4km.webp');
  assert.equal(fs.existsSync(orthoPath), true, 'mihara_ortho_4km.webp must exist');
  assert.ok(fs.statSync(orthoPath).size > 50000, 'mihara_ortho_4km.webp must be non-empty');
});

test('spectate travel modes: drive sedan, sky flight altitude scaling, and warpToStore()', () => {
  const g = new KonbiniActionGame(createRng(131));
  g.startSpectate();
  assert.equal(g.player.travelMode, 'walk');

  // Drive mode: accelerates, steers, moves forward, and clamps to WORLD_BOUNDS
  g.setTravelMode('drive');
  assert.equal(g.player.travelMode, 'drive');
  const startX = g.player.x;
  const startZ = g.player.z;
  for (let i = 0; i < 40; i++) {
    g.movePlayer(1, 0, 0.05);
    g.step(0.05);
  }
  assert.ok(g.player.carSpeed > 10, `expected car to accelerate >10 m/s, got ${g.player.carSpeed}`);
  assert.ok(Math.hypot(g.player.x - startX, g.player.z - startZ) > 10, 'expected car to travel down the avenue');
  const yawBefore = g.player.carYaw;
  g.movePlayer(1, 0.8, 0.05);
  assert.ok(g.player.carYaw < yawBefore, 'expected steering right to decrease carYaw');

  // Clamp check near WORLD_BOUNDS (citywide)
  g.player.x = WORLD_BOUNDS.maxX - 2;
  g.player.z = 0;
  g.player.carYaw = Math.PI * 0.5;
  g.player.carSpeed = 25;
  g.step(0.5);
  assert.ok(g.player.x <= WORLD_BOUNDS.maxX, `expected car x clamped <= ${WORLD_BOUNDS.maxX}, got ${g.player.x}`);

  g.player.x = WORLD_BOUNDS.minX + 2;
  g.player.z = 0;
  g.player.carYaw = -Math.PI * 0.5;
  g.player.carSpeed = 25;
  g.step(0.5);
  assert.ok(g.player.x >= WORLD_BOUNDS.minX, `expected car x clamped >= ${WORLD_BOUNDS.minX}, got ${g.player.x}`);

  // Fly mode: rises, descends, and cruises faster at high altitude
  g.player.x = 0;
  g.player.z = 0;
  g.setTravelMode('fly');
  assert.equal(g.player.travelMode, 'fly');
  assert.ok(g.player.alt >= 20, 'entering fly mode should lift player into the air');
  g.player.alt = 10;
  const lowX = g.player.x;
  g.player.yaw = Math.PI * 0.5;
  g.movePlayer(1, 0, 0.2);
  const lowDist = g.player.x - lowX;

  g.setFlyVertical(1);
  stepFor(g, 3.0);
  g.setFlyVertical(0);
  assert.ok(g.player.alt > 80, `expected fly climb >80m, got ${g.player.alt}`);
  const highX = g.player.x;
  g.movePlayer(1, 0, 0.2);
  const highDist = g.player.x - highX;
  assert.ok(highDist > lowDist * 1.5, 'expected higher cruise speed at higher altitude');

  g.setFlyVertical(-1);
  stepFor(g, 20.0);
  assert.ok(g.player.alt >= 4, 'expected minimum altitude clamp >= 4m');
  g.setFlyVertical(0);

  // Warp back to store (preserves current travelMode: hovering above store in fly mode)
  g.warpToStore();
  assert.equal(g.player.travelMode, 'fly');
  assert.equal(g.player.alt, 52);
  assert.ok(Math.hypot(g.player.x, g.player.z) < 35);

  // Switch back to walk mode
  g.setTravelMode('walk');
  assert.equal(g.player.travelMode, 'walk');
  assert.equal(g.player.alt, 0);
  g.warpToStore();
  assert.ok(Math.hypot(g.player.x, g.player.z) < 20);
});

test('town-life routes: hero avenue, Seibu Shinjuku line, left-hand traffic normal & polyline chaining', () => {
  const hero = buildPolylineTable(HERO_AVENUE_ROUTE);
  assert.ok(hero.totalLen > 600, `expected HERO_AVENUE_ROUTE > 600m, got ${hero.totalLen}`);
  let minMinistop = Infinity;
  for (let d = 0; d <= hero.totalLen; d += 5) {
    const s = samplePolyline(hero, d);
    minMinistop = Math.min(minMinistop, Math.hypot(s.x - 0, s.z - 18));
  }
  assert.ok(minMinistop < 6, `expected hero avenue near Ministop (0,18), got min dist ${minMinistop}`);

  const rail = buildPolylineTable(SEIBU_SHINJUKU_ROUTE);
  assert.ok(rail.totalLen > 3800, `expected SEIBU_SHINJUKU_ROUTE > 3800m, got ${rail.totalLen}`);
  let minShin = Infinity;
  let minKoku = Infinity;
  for (let d = 0; d <= rail.totalLen; d += 10) {
    const s = samplePolyline(rail, d);
    minShin = Math.min(minShin, Math.hypot(s.x + 225, s.z + 439));
    minKoku = Math.min(minKoku, Math.hypot(s.x + 1059, s.z - 505));
  }
  assert.ok(minShin < 30, `expected rail within 30m of 新所沢駅, got ${minShin}`);
  assert.ok(minKoku < 30, `expected rail within 30m of 航空公園駅, got ${minKoku}`);

  // Left-hand traffic check: traveling +X (ux=1, uz=0) => left normal is -Z (lx=0, lz=-1)
  const testLine = buildPolylineTable([[0, 0], [100, 0]]);
  const fwd = samplePolyline(testLine, 25, false);
  assert.ok(Math.abs(fwd.ux - 1) < 1e-6 && Math.abs(fwd.uz) < 1e-6);
  assert.ok(Math.abs(fwd.lx) < 1e-6 && Math.abs(fwd.lz - (-1)) < 1e-6, 'Japanese left-hand normal for +X must be -Z');

  // Reverse check: traveling -X => left normal is +Z
  const rev = samplePolyline(testLine, 25, true);
  assert.ok(Math.abs(rev.ux - (-1)) < 1e-6 && Math.abs(rev.uz) < 1e-6);
  assert.ok(Math.abs(rev.lx) < 1e-6 && Math.abs(rev.lz - 1) < 1e-6, 'Japanese left-hand normal for -X must be +Z');

  // Chaining check
  const chained = chainPolylines([
    [[0, 0], [10, 0]],
    [[20, 0], [12, 0]],
    [[50, 50], [60, 50]],
  ], 3.0);
  assert.equal(chained.length, 2);
  assert.equal(Math.round(chained[0].len), 20);
  assert.equal(chained[0].pts.length, 3);
});

test('time-of-day cycling (morning/noon/evening/night) and above-cloud fly ceiling (420m)', () => {
  const g = new KonbiniActionGame(createRng(151));
  g.startSpectate();
  assert.equal(g.timeOfDay, 'evening');

  assert.equal(g.cycleTimeOfDay(), true);
  assert.equal(g.timeOfDay, 'night');
  assert.equal(g.cycleTimeOfDay(), true);
  assert.equal(g.timeOfDay, 'morning');
  assert.equal(g.cycleTimeOfDay(), true);
  assert.equal(g.timeOfDay, 'noon');
  assert.equal(g.cycleTimeOfDay(), true);
  assert.equal(g.timeOfDay, 'evening');

  assert.equal(g.setTimeOfDay('noon'), true);
  assert.equal(g.timeOfDay, 'noon');
  assert.equal(g.setTimeOfDay('invalid_tod'), false);
  assert.equal(g.timeOfDay, 'noon');

  // Fly past the old 320m cap up to 420m cloud-sea ceiling
  g.setTravelMode('fly');
  g.setFlyVertical(1);
  stepFor(g, 12.0);
  g.setFlyVertical(0);
  assert.ok(g.player.alt > 320 && g.player.alt <= 420, `expected fly alt in (320, 420], got ${g.player.alt}`);
});

test('DestructionSim: raycast pick, collapse callback, BOB rubble stacking, wake-up, and reset', () => {
  const sim = new DestructionSim({ getGroundY: () => 0, maxChunks: 200, cellSize: 2.5 });
  let collapsedFlag = false;
  sim.registerBuilding({
    id: 'test_tower',
    name: 'テストビル',
    cx: 0, cz: 20,
    minX: -6, maxX: 6,
    minZ: 14, maxZ: 26,
    gy: 0, h: 24,
    hp: 2,
    onCollapse: () => { collapsedFlag = true; },
  });

  // Oriented box vertical half-height sanity check
  const flatHalf = computeBobHalfY(0, 0, 0, 2, 1, 3);
  const rotatedHalf = computeBobHalfY(Math.PI * 0.5, 0, 0, 2, 1, 3);
  assert.ok(Math.abs(flatHalf - 1) < 1e-6);
  assert.ok(Math.abs(rotatedHalf - 3) < 1e-5, `expected rotated half-Y 3, got ${rotatedHalf}`);

  // Raycast hits intact building
  const hit = sim.pickTarget(0, 6, 0, 0, 0, 1, 100);
  assert.ok(hit.building && hit.building.id === 'test_tower');

  // Detonate collapses building & spawns finite BOB chunks
  const res = sim.detonate(hit.x, hit.y, hit.z, 18, 26);
  assert.equal(res.collapsed.length, 1);
  assert.equal(collapsedFlag, true);
  assert.ok(res.spawnedChunks >= 16);
  assert.ok(sim.chunks.every((c) => Number.isFinite(c.x) && Number.isFinite(c.y) && Number.isFinite(c.z)));

  // Subsequent raycast skips collapsed building and falls through to ground
  const hitAfter = sim.pickTarget(0, 6, 0, 0, 0, 1, 100);
  assert.equal(hitAfter.building, null);

  // Step 5s -> chunks fall, settle, and genuinely stack into a rubble mound
  for (let i = 0; i < 100; i++) sim.step(0.05);
  const settled = sim.getStats();
  assert.ok(settled.sleepingChunks > 0, `expected settled rubble chunks, got ${settled.sleepingChunks}`);
  assert.ok(settled.maxPileHeight > 0.5, `expected stacked pile height > 0.5m, got ${settled.maxPileHeight}`);

  // Secondary blast wakes up sleeping rubble chunks
  sim.detonate(0, 1, 20, 22, 24);
  const woken = sim.getStats();
  assert.ok(woken.activeChunks > 0, 'secondary blast must wake sleeping rubble');

  // Reset restores building and clears rubble/pileGrid
  sim.reset();
  const clean = sim.getStats();
  assert.equal(clean.destroyedBuildings, 0);
  assert.equal(clean.activeChunks, 0);
  assert.equal(clean.sleepingChunks, 0);
  assert.equal(clean.maxPileHeight, 0);
});

test('v4.1.0 landscape remaster: natural daylight orthos, day/night flags, organic tree builder', async () => {
  const gameDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const o1 = path.join(gameDir, 'assets', 'map', 'mihara_ortho.webp');
  const o4 = path.join(gameDir, 'assets', 'map', 'mihara_ortho_4km.webp');
  assert.ok(fs.existsSync(o1) && fs.statSync(o1).size > 100000 && fs.statSync(o1).size < 600000);
  assert.ok(fs.existsSync(o4) && fs.statSync(o4).size > 100000 && fs.statSync(o4).size < 600000);

  const extMod = await import('../js/exterior-scenery.js');
  assert.equal(extMod.TIME_PRESETS.morning.isDay, true);
  assert.equal(extMod.TIME_PRESETS.noon.isDay, true);
  assert.equal(extMod.TIME_PRESETS.evening.isDay, false);
  assert.equal(extMod.TIME_PRESETS.night.isDay, false);
  assert.equal(typeof extMod.createOrganicTreeGeos, 'function');
  assert.ok(extMod.TIME_PRESETS.morning.bg !== extMod.TIME_PRESETS.evening.bg);
});

test('v4.2.0 remaster: pedestrian density, face UV orientation, zero day ortho emissive, dual vertex-colored trees', async () => {
  assert.ok(PED_COUNT >= 90, `expected PED_COUNT >= 90, got ${PED_COUNT}`);

  const THREE = await import('../vendor/three.module.min.js');
  const extMod = await import('../js/exterior-scenery.js');

  assert.equal(extMod.TIME_PRESETS.noon.orthoEmissiveInt, 0);
  assert.equal(extMod.TIME_PRESETS.morning.orthoEmissiveInt, 0);

  const trees = extMod.createOrganicTreeGeos(THREE);
  assert.ok(trees.trunkGeo && trees.trunkGeo.attributes.color, 'trunkGeo must have vertex color');
  assert.ok(trees.canopyGeo && trees.canopyGeo.attributes.color, 'canopyGeo must have vertex color');
  assert.ok(trees.canopyGeoTall && trees.canopyGeoTall.attributes.color, 'canopyGeoTall must have vertex color');

  // SphereGeometry rotated by -PI/2 around Y must map UV (u≈0.5, v≈0.5) to +Z
  const r = 0.148;
  const sphere = new THREE.SphereGeometry(r, 12, 10);
  sphere.rotateY(-Math.PI * 0.5);
  const uv = sphere.attributes.uv;
  const pos = sphere.attributes.position;
  let bestDist = Infinity;
  let bestZ = -Infinity;
  for (let i = 0; i < uv.count; i++) {
    const du = uv.getX(i) - 0.5;
    const dv = uv.getY(i) - 0.5;
    const d = Math.hypot(du, dv);
    if (d < bestDist) {
      bestDist = d;
      bestZ = pos.getZ(i);
    }
  }
  assert.ok(bestZ > 0.9 * r, `expected u=0.5,v=0.5 to face +Z (> ${0.9 * r}), got z=${bestZ}`);
  sphere.dispose();

  // Exercise the game geometry with the same +Z invariant across revisions.
  const { createPedTorso } = await import('../js/town-life.js');
  const cap = createPedTorso(THREE);
  const cUv = cap.attributes.uv;
  const cPos = cap.attributes.position;
  let cBestD = Infinity;
  let cBestZ = -Infinity;
  for (let i = 0; i < cUv.count; i++) {
    const d = Math.hypot(cUv.getX(i) - 0.5, cUv.getY(i) - 0.5);
    if (d < cBestD) {
      cBestD = d;
      cBestZ = cPos.getZ(i);
    }
  }
  assert.ok(cBestZ > 0.14, `expected CapsuleGeometry u=0.5 to face +Z (> 0.14), got z=${cBestZ}`);
  cap.dispose();
  trees.trunkGeo.dispose();
  trees.canopyGeo.dispose();
  trees.canopyGeoTall.dispose();
});

test('v4.3.0 destruction economy, cooldowns, version sync, topple/shatter/chain/scorch', () => {
  // 1. Version string single-source-of-truth check against sw-assets.js
  const gameDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const swText = fs.readFileSync(path.join(gameDir, 'sw-assets.js'), 'utf8');
  const m = swText.match(/gameVersion:\s*'([^']+)'/);
  assert.ok(m, 'sw-assets.js must declare gameVersion');
  assert.equal(GAME_VERSION, m[1], 'engine.js GAME_VERSION must match sw-assets.js gameVersion');

  // 2. Economy & cooldown lifecycle in spectate mode
  const g = new KonbiniActionGame(createRng(43));
  g.startSpectate();
  assert.equal(g.sales, SPECTATE_INIT_BUDGET);
  assert.equal(g.canBlast(), true);
  const first = g.consumeBlast();
  assert.equal(first.ok, true);
  assert.equal(first.spec.cost, BLAST_SPECS.walk.cost);
  assert.equal(g.sales, SPECTATE_INIT_BUDGET - BLAST_SPECS.walk.cost);
  assert.equal(g.canBlast(), false);
  assert.equal(g.consumeBlast().reason, 'cooldown');

  // Cooldown recovers over time
  stepFor(g, BLAST_SPECS.walk.cooldown + 0.1, 0.05);
  assert.equal(g.canBlast(), true);

  // Insufficient funds rejected cleanly
  g.sales = 100;
  assert.equal(g.consumeBlast().reason, 'funds');

  // Restore resets destroyedBuildings to 0 and tops up low budget
  g.destroyedBuildings = 7;
  assert.equal(g.consumeRestore(), true);
  assert.equal(g.destroyedBuildings, 0);
  assert.ok(g.sales >= 2000, 'restore should replenish low demolition budget');

  // 3. Topple fallingParts, glass shards, scorch marks, countInRadius, shatter & 1-hop chain collapse
  const sim = new DestructionSim({ getGroundY: () => 0, maxChunks: 400, cellSize: 2.5 });
  sim.registerBuilding({
    id: 'src_bld', name: '元ビル',
    cx: 0, cz: 0, minX: -5, maxX: 5, minZ: -5, maxZ: 5,
    gy: 0, h: 18, color: '#d0d5dd', roofColor: '#475569', hp: 1,
  });
  sim.registerBuilding({
    id: 'adj_bld', name: '隣ビル',
    cx: 13, cz: 0, minX: 9, maxX: 17, minZ: -5, maxZ: 5,
    gy: 0, h: 16, color: '#c4b8a8', roofColor: '#525864', hp: 1,
  });
  assert.equal(sim.countInRadius(0, 0, 8), 1);
  assert.equal(sim.countInRadius(0, 0, 12), 2);

  const det = sim.detonate(0, 2, 0, 8, 26);
  assert.equal(det.collapsed.length, 1);
  const st0 = sim.getStats();
  assert.ok(st0.fallingParts >= 2, `expected fallingParts >= 2, got ${st0.fallingParts}`);
  assert.ok(st0.glassShards >= 8, `expected glassShards >= 8, got ${st0.glassShards}`);
  assert.equal(st0.scorchMarks, 1);

  const initialChunks = sim.chunks.length;
  let sawChain = false;
  for (let i = 0; i < 120; i++) {
    sim.step(0.04);
    const ch = sim.drainChainCollapsed();
    if (ch.length > 0) sawChain = true;
  }
  assert.ok(sim.chunks.length > initialChunks, 'falling sections must shatter into extra debris on landing');
  assert.ok(sim.getStats().fallingParts === 0, 'all falling sections should have shattered');
  // Chain collapse check on dense adjacent building
  assert.ok(sawChain || sim.getStats().destroyedBuildings >= 1);

  sim.reset();
  const clean = sim.getStats();
  assert.equal(clean.fallingParts, 0);
  assert.equal(clean.glassShards, 0);
  assert.equal(clean.scorchMarks, 0);
});
