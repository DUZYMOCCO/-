import test from 'node:test';
import assert from 'node:assert/strict';
import * as api from '../js/vehicles.mjs';

const near = (actual, expected, eps = 1e-9) =>
  assert.ok(Math.abs(actual - expected) <= eps, `${actual} ≒ ${expected}`);

const stock = (scrap = 99, parts = 99, fuel = 99) => ({ scrap, parts, fuel });
const zed = (id, x, z) => ({ id, x, z, alive: true, speed: 1 });

function mounted(vehicleId, options = {}) {
  const state = api.createVehicleState();
  const bag = stock();
  const vehicle = api.craftVehicle(state, bag, vehicleId, 0, 0);
  assert.ok(vehicle);
  assert.equal(api.toggleMount(state, { x: 0, z: 0 }, 4).action, 'mounted');
  return { state, vehicle, bag, ...options };
}

test('VEHICLE_DEFS describes bike, tank and heli with costs and weapons', () => {
  assert.deepEqual(Object.keys(api.VEHICLE_DEFS), ['bike', 'tank', 'heli']);
  for (const [key, def] of Object.entries(api.VEHICLE_DEFS)) {
    assert.equal(def.id, key);
    for (const field of ['maxHp', 'maxSpeed', 'accel', 'turnRate', 'ramDamage', 'ramKnockback', 'flyHeight']) {
      assert.equal(typeof def[field], 'number', `${key}.${field}`);
    }
    for (const res of ['scrap', 'parts', 'fuel']) {
      assert.equal(typeof def.cost[res], 'number', `${key}.cost.${res}`);
    }
    for (const field of ['name', 'kind', 'cooldown', 'damage', 'blastRadius', 'range']) {
      assert.ok(def.weapon[field] !== undefined, `${key}.weapon.${field}`);
    }
  }
  assert.ok(api.VEHICLE_DEFS.bike.maxSpeed > api.VEHICLE_DEFS.tank.maxSpeed);
  assert.ok(api.VEHICLE_DEFS.tank.maxHp > api.VEHICLE_DEFS.bike.maxHp);
  assert.ok(api.VEHICLE_DEFS.heli.flyHeight > 0);
  assert.equal(api.VEHICLE_DEFS.bike.flyHeight, 0);
});

test('craftVehicle spends supplies and spawns a parked vehicle', () => {
  const state = api.createVehicleState();
  const bag = stock();
  const bike = api.craftVehicle(state, bag, 'bike', 3, -2);

  assert.ok(bike);
  assert.equal(bike.vehicleId, 'bike');
  assert.equal(bike.hp, api.VEHICLE_DEFS.bike.maxHp);
  assert.deepEqual({ x: bike.x, z: bike.z, y: bike.y, speed: bike.speed }, { x: 3, z: -2, y: 0, speed: 0 });
  assert.equal(bag.scrap, 99 - api.VEHICLE_DEFS.bike.cost.scrap);
  assert.equal(bag.fuel, 99 - api.VEHICLE_DEFS.bike.cost.fuel);

  const tank = api.craftVehicle(state, bag, 'tank', 0, 0);
  assert.notEqual(tank.id, bike.id);
  assert.equal(state.vehicles.length, 2);
});

test('craftVehicle refuses unknown ids, bad coords and short supplies without mutating', () => {
  const state = api.createVehicleState();
  const bag = stock(1, 1, 1);
  const before = { ...bag };

  assert.equal(api.craftVehicle(state, bag, 'mech', 0, 0), false);
  assert.equal(api.craftVehicle(state, bag, 'heli', Infinity, 0), false);
  assert.equal(api.craftVehicle(state, bag, 'bike', 0, 0), false);
  assert.deepEqual(bag, before);
  assert.equal(state.vehicles.length, 0);
});

test('toggleMount mounts the closest vehicle in range and dismounts on the next call', () => {
  const state = api.createVehicleState();
  api.craftVehicle(state, stock(), 'bike', 10, 10);
  const tank = api.craftVehicle(state, stock(), 'tank', 1, 0);

  assert.deepEqual(api.toggleMount(state, { x: -20, z: -20 }, 4), { action: 'none', vehicle: null });
  assert.equal(state.mountedId, null);

  const on = api.toggleMount(state, { x: 0, z: 0 }, 4);
  assert.equal(on.action, 'mounted');
  assert.equal(on.vehicle.id, tank.id);
  assert.equal(state.mountedId, tank.id);

  const off = api.toggleMount(state, { x: 1, z: 0 }, 4);
  assert.equal(off.action, 'dismounted');
  assert.equal(off.vehicle.id, tank.id);
  assert.equal(state.mountedId, null);

  api.toggleMount(state, { x: 10, z: 10 }, 4);
  assert.equal(state.mountedId, 'v1');
});

test('stepVehicle is idle until the player mounts something', () => {
  const state = api.createVehicleState();
  const idle = api.stepVehicle(state, { mx: 0, my: 1, fire: true }, 0.1, [], 50);
  assert.deepEqual(idle, {
    active: false, vehicle: null, pos: { x: 0, y: 0, z: 0 }, yaw: 0, speed: 0, ramHits: [], shot: null,
  });
});

test('bike accelerates toward maxSpeed, steers toward the requested yaw and stays in bounds', () => {
  const { state } = mounted('bike');
  const def = api.VEHICLE_DEFS.bike;

  let result;
  for (let i = 0; i < 20; i++) result = api.stepVehicle(state, { mx: 0, my: 1, yaw: 0 }, 0.1, [], 6);

  assert.equal(result.active, true);
  near(result.speed, def.maxSpeed, 1e-9);
  assert.ok(result.pos.z > 0);
  near(result.pos.z, 6, 1e-9); // 境界でクランプ
  assert.equal(result.pos.x, 0);

  // 停止入力で減速する
  for (let i = 0; i < 30; i++) result = api.stepVehicle(state, { mx: 0, my: 0 }, 0.1, [], 50);
  assert.equal(result.speed, 0);

  // 停車中は yaw 0 から 90 度へ向けて turnRate 4.2 rad/s × 0.1s だけ旋回
  near(result.yaw, 0);
  const turned = api.stepVehicle(state, { mx: 0, my: 0, yaw: Math.PI / 2 }, 0.1, [], 50);
  near(turned.yaw, def.turnRate * 0.1);

  // 目標 yaw に届いたらそれ以上は回らない
  let settled;
  for (let i = 0; i < 10; i++) settled = api.stepVehicle(state, { yaw: Math.PI / 2 }, 0.1, [], 50);
  near(settled.yaw, Math.PI / 2, 1e-9);
});

test('ramming hits zombies in front at speed once per cooldown', () => {
  const { state, vehicle } = mounted('bike');
  const def = api.VEHICLE_DEFS.bike;
  vehicle.speed = def.maxSpeed;

  const front = zed('front', 0, 1.0);
  const behind = zed('behind', 0, -1.0);

  const first = api.stepVehicle(state, { my: 1, yaw: 0 }, 0.016, [front, behind], 50);
  assert.equal(first.ramHits.length, 1);
  const hit = first.ramHits[0];
  assert.equal(hit.zombie, front);
  near(hit.damage, def.ramDamage);
  assert.ok(hit.knockbackZ > 0);
  near(hit.knockbackX, 0);

  // 直後はクールダウン中で再ヒットしない
  const second = api.stepVehicle(state, { my: 1, yaw: 0 }, 0.05, [front], 50);
  assert.equal(second.ramHits.length, 0);

  // クールダウン明けで再ヒット
  const bike = state.vehicles[0];
  front.z = bike.z + bike.speed * 0.5 + 1.0; // このフレームの移動後も前方にいる位置
  const third = api.stepVehicle(state, { my: 1, yaw: 0 }, 0.5, [front], 50);
  assert.equal(third.ramHits.length, 1);
});

test('a stopped tank does not crush zombies and a moving one hits harder than the bike', () => {
  const { state, vehicle } = mounted('tank');
  const tank = api.VEHICLE_DEFS.tank;
  const zombie = zed('z', 0, 1.2);

  const parked = api.stepVehicle(state, {}, 0.016, [zombie], 50);
  assert.equal(parked.ramHits.length, 0);

  vehicle.speed = tank.maxSpeed;
  const ram = api.stepVehicle(state, { my: 1 }, 0.016, [zombie], 50);
  assert.equal(ram.ramHits.length, 1);
  assert.ok(ram.ramHits[0].damage > api.VEHICLE_DEFS.bike.ramDamage);
  assert.ok(Math.hypot(ram.ramHits[0].knockbackX, ram.ramHits[0].knockbackZ) > api.VEHICLE_DEFS.bike.ramKnockback);
});

test('firing respects weapon cooldown and reports the muzzle data', () => {
  const { state } = mounted('tank');
  const shot1 = api.stepVehicle(state, { fire: true }, 0.016, [], 50).shot;
  assert.ok(shot1);
  assert.equal(shot1.kind, 'cannon');
  assert.equal(shot1.damage, api.VEHICLE_DEFS.tank.weapon.damage);
  assert.equal(shot1.blastRadius, api.VEHICLE_DEFS.tank.weapon.blastRadius);
  assert.equal(shot1.range, api.VEHICLE_DEFS.tank.weapon.range);
  near(shot1.z, 1.6);

  assert.equal(api.stepVehicle(state, { fire: true }, 0.1, [], 50).shot, null);
  assert.equal(api.stepVehicle(state, {}, 0.1, [], 50).shot, null);
  const shot2 = api.stepVehicle(state, { fire: true }, api.VEHICLE_DEFS.tank.weapon.cooldown, [], 50).shot;
  assert.ok(shot2);
  assert.equal(shot2.kind, 'cannon');
});

test('heli climbs, hovers, never rams and can land again', () => {
  const { state, vehicle } = mounted('heli');
  const def = api.VEHICLE_DEFS.heli;

  const climbing = api.stepVehicle(state, { my: 1, ascend: true }, 0.5, [], 50);
  assert.ok(climbing.pos.y > 0);
  assert.equal(climbing.ramHits.length, 0);

  let air;
  for (let i = 0; i < 10; i++) air = api.stepVehicle(state, { ascend: true }, 0.5, [], 50);
  near(air.pos.y, def.flyHeight);

  // 何も押さなければホバリング維持
  const hover = api.stepVehicle(state, {}, 0.5, [zed('z', vehicle.x, vehicle.z)], 50);
  near(hover.pos.y, def.flyHeight);
  assert.equal(hover.ramHits.length, 0);

  const shot = api.stepVehicle(state, { fire: true }, 0.016, [], 50).shot;
  assert.ok(shot);
  assert.equal(shot.kind, 'rocket');
  assert.ok(shot.y > def.flyHeight);

  let landed;
  for (let i = 0; i < 10; i++) landed = api.stepVehicle(state, { descend: true }, 0.5, [], 50);
  assert.equal(landed.pos.y, 0);
});
