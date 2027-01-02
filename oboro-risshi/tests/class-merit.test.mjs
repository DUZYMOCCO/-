import test from 'node:test';
import assert from 'node:assert/strict';
import { BattleWorld } from '../js/world.js';
import { createInitialSave } from '../js/rules.js';
import { STAGES } from '../js/data.js';

function world(heroClass, onFinish) {
  const w=new BattleWorld(STAGES[0],createInitialSave(heroClass),{onFinish});
  w.state='playing';
  w.enemies=[];
  return w;
}
test('caster awards only actual allied healing, not self or overheal',()=>{
 const w=world('caster'),p=w.player;
 w.allies=[{alive:true,x:p.x,y:p.y,hp:90,maxHp:100},{alive:true,x:p.x,y:p.y,hp:100,maxHp:100},{alive:false,x:p.x,y:p.y,hp:0,maxHp:100}];
 p.spirit=p.maxSpirit;p.hp-=30;
 assert.equal(w.triggerBarrier(),true);
 assert.equal(w.allies[0].hp,100);
 assert.equal(w.classMeritCredit.healed,10);
 assert.equal(w.classMeritBreakdown().healing,1);
});
test('personal smoke scores distinct newly affected living targets and is capped',()=>{
 const w=world('shinobi'),p=w.player;
 w.triggerSecondary();
 const c=w.smokeClouds[0];
 w.enemies=[{id:'held',alive:true,x:c.x,y:c.y,slowTimer:1,slowFactor:.3,disruptedTimer:1},
   {id:'dead',alive:false,x:c.x,y:c.y},{id:'out',alive:true,x:c.x+c.radius+2,y:c.y},
   {id:'fresh',alive:true,x:c.x,y:c.y}];
 w.updateTraps(.02);w.updateTraps(.02);
 assert.deepEqual([...w.classMeritCredit.smoke],['fresh']);
 w.enemies=Array.from({length:30},(_,i)=>({id:'new'+i,alive:true,x:p.x,y:p.y}));
 w.updateTraps(.02);
 assert.equal(w.classMeritBreakdown().smoke,35);
 const other=world('shinobi');
 other.smokeClouds=[{x:0,y:0,radius:80,life:1,playerControl:false}];
 other.enemies=[{id:'near',alive:true,x:0,y:0}];
 other.updateTraps(.02);
 assert.equal(other.classMeritBreakdown().smoke,0);
});
test('soldier credits effective nonkill landed strikes and real distinct nonlethal enemy blows only',()=>{
 const w=world('soldier'),p=w.player;
 const enemy=(id,hp,x,y)=>({id,alive:true,hp,maxHp:hp,x,y,ward:0,radius:10,brokenTimer:0,kbX:0,kbY:0,merit:6});
 w.enemies=[enemy('one',100,p.x+36,p.y),enemy('killed',1,p.x+42,p.y),enemy('miss',100,p.x-50,p.y)];
 w.rifts=[];
 p.slashAngle=0;
 w.resolveSlashContact(0);w.resolveSlashContact(0);
 assert.deepEqual([...w.classMeritCredit.landed],['one']);
 assert.equal(w.kills,1);
 assert.equal(w.battleMerit,6);
 const source=w.enemies[0];
 p.invuln=0;w.damagePlayer(1);
 p.invuln=0;w.damagePlayer(1,source);
 w.damagePlayer(1,{id:'blocked',alive:true});
 p.invuln=0;w.damagePlayer(1,source);
 assert.deepEqual([...w.classMeritCredit.endured],['one']);
});
test('class merit settles once with existing retreat payout, no change to snapshot',()=>{
 const results=[];const w=world('soldier',r=>results.push(r));
 w.battleMerit=6; w.classMeritCredit.landed.add('a');
 w.player.hp = 5;
 assert.equal(w.requestRetreat(), true);
 w.retreatTimer = 0;
 w.finishBattle('retreat');w.finishBattle(true);
 assert.equal(results.length,1);
 assert.equal(results[0].earnedMerit,7);
 assert.equal(results[0].classMerit.landed,1);
 assert.equal(results[0].firstClear,false);
});
