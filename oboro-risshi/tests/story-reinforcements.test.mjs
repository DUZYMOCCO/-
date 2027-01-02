import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialSave, buildStageForTime } from '../js/rules.js';
import { STAGES } from '../js/data.js';
import { BattleWorld } from '../js/world.js';
test('actual tagged reinforcement sources match day/night and still summon two units', () => {
 for(const time of ['day','night']){
  const stage=buildStageForTime(STAGES[2],time);
  const w=new BattleWorld(stage,createInitialSave(),{});
  w.startPlaying();
  w.enemies=[];
  w.spawnQueue=[];
  w.allies=[];
  w.waveIndex=1;
  const [first,...rest]=w.rifts;
  assert.equal(first.humanRelay,time==='day');
  for(const other of rest) other.alive=false;
  first.spawnTimer=.01;
  w.update(.02);
  assert.deepEqual(w.enemies.map(e=>e.typeId),Array(2).fill(time==='day'?'ashigaru':'gaki'));
  assert.equal(first.spawnTimer,8.5);
 }
});