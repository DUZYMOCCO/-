import test from 'node:test';
import assert from 'node:assert/strict';
import { KonbiniActionGame } from '../js/engine.js';

test('clocking out at the exit takes the same shift home without awarding a clear', () => {
  const g = new KonbiniActionGame();
  g.start();
  Object.assign(g.player, {x: 0, z: -4});
  assert.equal(g.goHome(), false);
  Object.assign(g.player, {x: 0, z: 5});
  assert.equal(g.goHome(), true);
  assert.equal(g.commuteEarly, true);
  assert.equal(g.phase, 'commute_home');
  assert.equal(g.goHome(), false);
  assert.equal(g.drainEvents().find(e => e.type === 'commuteHome').creditClear, false);
  assert.equal(g.skipCommute(), true);
  assert.equal(g.skipCommute(), false);
  assert.equal(g.drainEvents().filter(e => e.type === 'commuteDone').length, 1);
  assert.equal(g.day, 1);
});

test('a finished shift can go home without counting the same clear twice', () => {
  const g = new KonbiniActionGame();
  g.start();
  g.timeLeft=0.01;
  g.step(0.05);
  assert.equal(g.phase, 'clear');
  assert.equal(g.drainEvents().filter(e => e.type === 'clear').length, 1);
  assert.equal(g.goHome(), true);
  assert.equal(g.commuteEarly, false);
  assert.equal(g.drainEvents().find(e => e.type === 'commuteHome').creditClear, false);
});

test('store notices stop at a distance in all three travel modes without replay', () => {
  for (const mode of ['walk','drive','fly']) {
    const g = new KonbiniActionGame();
    g.startSpectate();
    g.setTravelMode(mode);
    Object.assign(g.player,{x:0,z:5,alt:0});
    g._setNotice('store');
    assert.equal(g.getHUDNotice().text,'store');
    if (mode==='fly') g.player.alt=28;
    else g.player.x=30;
    assert.equal(g.getHUDNotice(),null);
    g.step(0.01);
    assert.equal(g.notice,null);
    g._setNotice('store again');
    assert.equal(g.notice,null);
    g._setNotice('action rejected','danger',1,true);
    assert.equal(g.getHUDNotice().text,'action rejected');
  }
});

test('town restoration, safety state and car repair are independent', () => {
  const g = new KonbiniActionGame();
  g.startSpectate();
  Object.assign(g.player.damage, {serial:1, front:.8});
  g.hasTownDamage = true;
  g.destroyedBuildings = 2;
  g.hasRagdoll = true;
  assert.equal(g.repairCar(), true);
  assert.equal(g.player.damage.serial, 0);
  assert.equal(g.destroyedBuildings, 2);
  assert.equal(g.hasTownDamage, true);
  assert.equal(g.hasRagdoll, true);
  Object.assign(g.player.damage, {serial:1, front:.8});
  const before = g.player.damage;
  assert.equal(g.consumeRestore(), true);
  assert.equal(g.player.damage, before);
  assert.equal(g.player.damage.front, .8);
  assert.equal(g.destroyedBuildings, 0);
  assert.equal(g.hasTownDamage, false);
  assert.equal(g.hasRagdoll, false);
});
