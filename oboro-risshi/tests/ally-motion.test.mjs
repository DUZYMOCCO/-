import test from 'node:test';
import assert from 'node:assert/strict';
import { ALLY_MOTIONS, allyMotionCell, allyMotionKey } from '../js/ally-motion.js?v=9';
import { BattleWorld } from '../js/world.js?v=9';
import { STAGES } from '../js/data.js?v=13';
import { createInitialSave } from '../js/rules.js?v=6';

function setup(key) {
  const world = new BattleWorld(STAGES[0], createInitialSave());
  world.state = 'playing';
  const target = { id: 'qa', alive: true, x: 30, y: 0, radius: 10 };
  const a = { alive: true, weapon: key, range: 50, x: 0, y: 0, attackMotion: { key, elapsed: 0, dir: 1, angle: 0, dmg: 10, target } };
  return { world, a, target };
}

test('standard weapons wind up at different speeds, then contact once', () => {
  for (const key of ['sword', 'spear', 'bow']) {
    const { world, a } = setup(key);
    const phases = ALLY_MOTIONS[key];
    const damage = [];
    world.damageRift = (target, damageValue) => damage.push(damageValue);
    assert.equal(world.advanceAllyAttack(a, phases.windup - .001), true);
    assert.equal(allyMotionCell(a.attackMotion), key === 'bow' ? 1 : 0);
    assert.deepEqual([damage.length, world.projectiles.length], [0, 0]);
    assert.equal(world.advanceAllyAttack(a, .002), false);
    assert.equal(allyMotionCell(a.attackMotion), key === 'bow' ? 2 : 1);
    world.advanceAllyAttack(a, .03);
    assert.deepEqual([damage.length, world.projectiles.length], key === 'bow' ? [0, 1] : [1, 0]);
  }
});

test('dead, displaced or retreating units do not leave delayed hits, and unique officers are not replaced', () => {
  for (const change of [(a, t) => a.alive = false, (a, t) => t.alive = false, (a, t) => t.x = 100, (a, t) => a.fearTimer = 1]) {
    const { world, a, target } = setup('bow');
    change(a, target);
    world.advanceAllyAttack(a, .2);
    assert.equal(world.projectiles.length, 0);
  }
  assert.equal(allyMotionKey({ id: 'toudou', weapon: 'sword' }), null);
  assert.equal(allyMotionKey({ id: 'mio', weapon: 'bow' }), null);
  assert.equal(allyMotionKey({ id: 'genta', weapon: 'spear' }), 'spear');
  assert.equal(allyMotionKey({ id: 'sayo', weapon: 'bow' }), 'bow');
});

test('actual starter roster can initiate all three motions with no build-specific fixture', () => {
  const w = new BattleWorld(STAGES[0], createInitialSave());
  w.state = 'playing';
  w.allies = ['katana', 'spear', 'bow'].map((key, i) => {
    const a = w.allies.find(c => c.weapon === key && !c.isOfficer && (key === 'bow' || c.soldierWeapon === (key === 'katana' ? 'sword' : 'spear')));
    return Object.assign(a, { x: 600, y: 600 + i * 200, atkTimer: 0, skillTimer: 4 });
  });
  w.enemies = w.allies.map((a, i) => ({ id: 'test' + i, alive: true, x: a.x + 20, y: a.y, radius: 10 }));
  w.rifts = [];
  w.updateAllies(1 / 60, new Map());
  assert.deepEqual(w.allies.map(a => a.attackMotion?.key), ['sword', 'spear', 'bow']);
  assert.equal(w.projectiles.length, 0);
});
