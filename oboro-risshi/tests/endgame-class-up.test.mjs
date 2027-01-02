import test from 'node:test';
import assert from 'node:assert/strict';
import { BattleWorld } from '../js/world.js';
import { STAGES } from '../js/data.js';
import { createInitialSave, computeDamage, computeStageReward, normalizeSave } from '../js/rules.js';
import { SECRET_SEAL_ID } from '../js/rare-boss-loot.js';

const strike = (w,e,amount=85,owner='player') => w.applyEnemyDamage(e,computeDamage({
  baseDamage:amount, kind:'physical', targetIsYokai:e.isYokai, targetWard:e.ward,
  targetBroken:e.brokenTimer>0, harmony:w.stats.harmony,
}),0,12,owner,'melee');

test('actual late battle guard needs an upgraded fighter; the opening is for the whole group', () => {
  const save = createInitialSave('soldier');
  const w = new BattleWorld(STAGES[4],save,{});
  w.waveIndex = 2;
  w.enemies = [];
  const boss = w.spawnEnemy('samurai_captain',700,500);
  const hp = boss.hp;
  strike(w,boss);
  assert.equal(boss.hp,hp-1);
  boss.hp = 1;
  strike(w,boss);
  assert.equal(boss.hp,1);
  boss.hp = hp;
  const peer=w.allies.find(a=>a.isPeer && a.specializationClass==='soldier');
  assert.ok(peer);
  peer.specialization='guard';
  strike(w,boss,24,peer);
  assert.ok(boss.lastStand.open > 0);
  const exposed=boss.hp;
  strike(w,boss,85,'player');
  assert.ok(boss.hp < exposed-1);
  const early = new BattleWorld(STAGES[0],createInitialSave('soldier'),{});
  early.waveIndex=2;
  const earlyBoss=early.spawnEnemy('samurai_captain',700,500);
  assert.equal(earlyBoss.lastStand,null);
});

test('rare loot from a real boss must be picked up and actually brought home', () => {
  const save=createInitialSave('soldier');
  const stage=STAGES[2];
  const w=new BattleWorld(stage,save,{});
  const roll=Math.random;
  let e;
  try{
    Math.random=()=>0;
    e=w.spawnEnemy('samurai_captain',700,500);
    e.hp=1;
    strike(w,e);
    strike(w,e);
  }finally{ Math.random=roll; }
  assert.equal(w.loot.filter(d=>d.kind===SECRET_SEAL_ID).length,1);
  assert.equal(w.pickedLoot[SECRET_SEAL_ID],undefined);
  const drop=w.loot.find(d=>d.kind===SECRET_SEAL_ID);
  Object.assign(w.player,{x:drop.x,y:drop.y});
  w.updateLootPickups();
  assert.equal(w.pickedLoot[SECRET_SEAL_ID],1);
  const common={save,stage,battleMerit:0,kills:1,yokaiKills:0,rescued:0,maxCombo:0,pickedLoot:w.pickedLoot};
  for(const result of [
    computeStageReward({...common,won:true}),
    computeStageReward({...common,won:false,retreated:true}),
  ])assert.equal(normalizeSave(result.nextSave).materials[SECRET_SEAL_ID],1);
  assert.equal(computeStageReward({...common,won:false,retreated:false}).nextSave,null);
  assert.equal(save.materials[SECRET_SEAL_ID],undefined);
});