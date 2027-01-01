import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createInitialSave,normalizeSave,computePlayerStats,computeDamage,resolveRosterAfterBattle,peerToughnessStats,formatCombatNumber} from '../js/rules.js';
import {BattleWorld} from '../js/world.js';

test('legacy magnitudes and post-battle growth are capped, permanent progress and ordinary stats are not changed',()=>{
  const raw=createInitialSave();
  const baseline=computePlayerStats(raw);
  raw.merit=12345;
  raw.roster[0].maxHp=123456;
  raw.roster[0].atk=99999;
  raw.roster[0].kills=12345;
  raw.roster[1].maxHp=Infinity;
  raw.roster[1].atk=NaN;
  const save=normalizeSave(raw);
  const [a,b]=save.roster;
  assert.equal(save.merit,12345);
  assert.equal(a.kills,12345);
  assert.equal(a.maxHp,1000);
  assert.equal(a.atk,1000);
  assert.ok(Number.isFinite(b.maxHp)&&Number.isFinite(b.atk));
  const [grown]=resolveRosterAfterBattle(save.roster,{}).survivors;
  assert.equal(grown.maxHp,1000);
  assert.equal(grown.atk,1000);
  assert.deepEqual(peerToughnessStats(1000,1000),{maxHp:1000,guard:.15});
  assert.equal(baseline.slashDmg,17);
  assert.equal(baseline.maxHp,98);
  assert.equal(baseline.maxSpirit,80);
});

test('actual damage popups display rounded sane numbers without rounding finisher damage',()=>{
  const w=Object.create(BattleWorld.prototype);
  const events=[];
  Object.assign(w,{state:'playing',player:{x:0,y:0,hp:98,maxHp:98,spirit:0,maxSpirit:80},stats:{spiritGainPerHit:8},combo:0,addPopup(_x,_y,text){events.push(text);}});
  const hit=computeDamage({baseDamage:17*1.38});
  const e={alive:true,hp:100,kbX:0,kbY:0,radius:15};
  w.applyEnemyDamage(e,hit,0,0,'player');
  assert.equal(e.hp,100-17*1.38);
  w.damagePlayer(17.61);
  w.damagePlayer(Infinity);
  const r={alive:true,hp:100};
  w.damageRift(r,17*1.38);
  assert.equal(r.hp,100-17*1.38);
  assert.deepEqual(events,['23','-18','23']);
  assert.equal(formatCombatNumber(99999),'1000');
  assert.equal(formatCombatNumber(NaN),'0');
  assert.ok(Number.isFinite(computeDamage({baseDamage:Infinity}).totalHpDamage));
  assert.equal(computeDamage({baseDamage:1380}).totalHpDamage,1380);
});
