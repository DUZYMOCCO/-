import test from 'node:test';
import assert from 'node:assert/strict';
import { STAGES } from '../js/data.js';
import { createInitialSave } from '../js/rules.js?v=85';
import { BattleWorld } from '../js/world.js?v=85';

function world(job = 'archer') {
  const w = new BattleWorld(STAGES[0], createInitialSave(job), {});
  w.startPlaying();
  const soldier = w.allies.find(a => a.isPeer && a.specializationClass === 'soldier');
  w.enemies = [];
  w.allies = [soldier];
  w.pillars = [];
  w.rifts = [];
  Object.assign(w.player, { x: 410, y: 800 });
  Object.assign(soldier, { x: 500, y: 800, hp: 200, maxHp: 200 });
  return { w, soldier };
}
function attack(w,x,y,type='ashigaru') {
  return w.spawnEnemy(type,x,y);
}

test('melee aim switches from backliner to the first soldier wall, and rear HP stays intact', () => {
  const {w,soldier}=world();
  w.player.x=470;
  const e=attack(w,540,800);
  Object.assign(e,{atkTimer: 0, targetId: 'player', retargetTimer: 1});
  const before=w.player.hp;
  w.updateEnemies(.05,new Map());
  assert.ok(soldier.hp < 200);
  assert.equal(w.player.hp,before);
});

test('the barrier is crossed outside the finite band and stops fast movement inside it', () => {
  const {w,soldier}=world();
  const e=attack(w,550,845,'archer');
  Object.assign(e,{targetId:'player', retargetTimer:1, speed:1800, atkRange:1});
  w.player.y=845;
  w.updateEnemies(.05,new Map());
  assert.ok(e.x>=soldier.x);
  e.x=550;
  e.y=w.player.y=849;
  w.updateEnemies(.05,new Map());
  assert.ok(e.x<soldier.x);
});

test('second line member covers the gap and front line drops immediately on knockdown', () => {
  const {w,soldier}=world('soldier');
  const second=w.player;
  second.x=500;
  second.y=890;
  const front=w.frontlineSoldiers();
  assert.equal(w.frontlineBetween(front,560,844,410,844),soldier);
  assert.equal(w.frontlineBetween(front,560,853,410,853),second);
  soldier.reactionPhase='down';
  assert.equal(w.frontlineBetween(front,560,825,410,825),null,'cached list still checks current state');
  assert.equal(w.frontlineBetween(front,560,890,410,890),second);
});

test('a soldier wall does not create cover for unoccupied vertical space or for ranged damage', () => {
  const {w,soldier}=world();
  w.player.y=835;
  const e=attack(w,570,835,'archer');
  Object.assign(e,{targetId:'player', retargetTimer:1, atkTimer:0});
  w.updateEnemies(.05,new Map());
  assert.ok(w.projectiles.some(pr=>pr.team==='enemy'));
  assert.equal(soldier.hp,200);
  assert.equal(w.frontlineBetween(w.frontlineSoldiers(),560,850,420,850),null);
});
