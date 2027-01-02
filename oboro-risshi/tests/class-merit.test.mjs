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
test('soldier credits effective melee contacts, including finishing blows, and distinct nonlethal enemy blows',()=>{
 const w=world('soldier'),p=w.player;
 const enemy=(id,hp,x,y)=>({id,alive:true,hp,maxHp:hp,x,y,ward:0,radius:10,brokenTimer:0,kbX:0,kbY:0,merit:6});
 w.enemies=[enemy('one',100,p.x+36,p.y),enemy('killed',1,p.x+42,p.y),enemy('miss',100,p.x-50,p.y)];
 w.rifts=[];
 p.slashAngle=0;
 w.resolveSlashContact(0);w.resolveSlashContact(0);
 assert.deepEqual([...w.classMeritCredit.landed],['one','killed']);
 assert.equal(w.classMeritBreakdown().landed,6);
 assert.equal(w.kills,1);
 assert.equal(w.battleMerit,6);
 const source=w.enemies[0];
 p.invuln=0;w.damagePlayer(1);
 p.invuln=0;w.damagePlayer(1,source);
 w.damagePlayer(1,{id:'blocked',alive:true});
 p.invuln=0;w.damagePlayer(1,source);
 assert.deepEqual([...w.classMeritCredit.endured],['one']);
 assert.equal(w.classMeritBreakdown().endured,4);
});
test('class merit settles once with existing retreat payout, no change to snapshot',()=>{
 const results=[];const w=world('soldier',r=>results.push(r));
 w.battleMerit=6; w.classMeritCredit.landed.add('a');
 w.player.hp = 5;
 assert.equal(w.requestRetreat(), true);
 w.retreatTimer = 0;
 w.finishBattle('retreat');w.finishBattle(true);
 assert.equal(results.length,1);
 assert.equal(results[0].earnedMerit,9);
 assert.equal(results[0].classMerit.landed,3);
 assert.equal(results[0].firstClear,false);
});

test('same team credit, but only real front-line participation adds soldier merit',()=>{
  function end(active) {
    const w=world('soldier'), p=w.player;
    w.battleMerit=180;
    if(active) {
      w.enemies=[{id:'duel',alive:true,hp:100,maxHp:100,x:p.x+36,y:p.y,
        ward:0,radius:10,brokenTimer:0,kbX:0,kbY:0,merit:6}];
      w.rifts=[];
      p.slashAngle=0;
      w.resolveSlashContact(0);
      w.damagePlayer(18,w.enemies[0]);
    }
    p.hp=5;
    assert.equal(w.requestRetreat(),true);
    w.retreatTimer=0;
    w.finishBattle('retreat');
    return w.result;
  }
  const reserve=end(false), front=end(true);
  assert.equal(reserve.earnedMerit,180);
  assert.equal(front.earnedMerit,187);
  assert.equal(front.classMerit.landed,3);
  assert.equal(front.classMerit.endured,4);
  assert.equal(front.nextSave.battlesSurvived,reserve.nextSave.battlesSurvived);
});

test('a main-army kill or victory does not credit a passive protagonist, but survival remains',()=>{
 const w=world('soldier');
 const ally=w.allies.find(a=>a.isPeer);
 const e={id:'main-army', alive:true, hp:12, maxHp:12, x:700, y:800,
   radius:12, ward:0, brokenTimer:0, kbX:0, kbY:0, merit:56};
 const r={totalHpDamage:13,wardDamage:0};
 w.applyEnemyDamage(e,r,0,0,ally,'melee');
 assert.equal(w.kills,1);
 assert.equal(w.battleMerit,0);
 w.finishBattle(true);
 assert.equal(w.result.won,true);
 assert.equal(w.result.earnedMerit,0);
 assert.equal(w.result.earnedPoints,0);
 assert.equal(w.result.firstClear,false);
 assert.equal(w.result.nextSave.battlesSurvived,1);
 assert.deepEqual(w.result.nextSave.clearedStages,[]);
});

test('an archer can earn personal aid for a real hit without the killing blow',()=>{
 const w=world('archer');
 const e={id:'assisted', alive:true, hp:30, maxHp:30, x:700,y:800,radius:12,
   ward:0, brokenTimer:0, kbX:0, kbY:0, merit:12};
 for(let i=0;i<2;i++)w.applyEnemyDamage(e,{totalHpDamage:4,wardDamage:0},0,0,'player','arrow');
 assert.equal(w.kills,0);
 assert.equal(w.classMeritBreakdown().support,2);
});

test('personal merit rows account for every point, including both portions of rescue credit', () => {
  const w=world('soldier');
  for(let i=0;i<14;i++) w.classMeritCredit.landed.add('hit'+i);
  for(let i=0;i<13;i++) w.classMeritCredit.endured.add('endured'+i);
  w.addBattleMerit('kills',49);
  w.addBattleMerit('parries',6);
  w.addBattleMerit('rescue',18);
  w.rescued=1;
  w.player.hp=5;
  assert.equal(w.requestRetreat(),true);
  w.retreatTimer=0;
  w.finishBattle('retreat');
  assert.equal(w.result.earnedMerit,187);
  assert.deepEqual(w.result.meritBreakdown.map(({key,points})=>[key,points]),[
    ['kills',49],['landed',42],['endured',52],['rescue',38],['parries',6],
  ]);
  assert.equal(w.result.meritBreakdown.reduce((sum,row)=>sum+row.points,0),w.result.nextSave.merit);
});

test('a credited victory lists its bonus; a defeat never lists unbanked points', () => {
  const winner=world('archer');
  winner.addBattleMerit('objective',50);
  winner.finishBattle(true);
  assert.deepEqual(winner.result.meritBreakdown.map(({key,points})=>[key,points]),[
    ['objective',50], ['victory',STAGES[0].clearMerit],
  ]);
  const defeated=world('archer');
  defeated.addBattleMerit('wardBreak',10);
  defeated.finishBattle(false);
  assert.deepEqual(defeated.result.meritBreakdown,[]);
  assert.equal(defeated.result.earnedMerit,0);
});
