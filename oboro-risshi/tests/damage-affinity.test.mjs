import test from 'node:test';
import assert from 'node:assert/strict';
import { STAGES } from '../js/data.js';
import { BattleWorld } from '../js/world.js';
import { buildStageForTime, createInitialSave, normalizeSave, computeDamage, peerDetailInfo } from '../js/rules.js';

function setup(hero = 'archer', trained = true) {
  const save = createInitialSave(hero);
  if (trained) save.skills.hou_talisman = 3;
  const w = new BattleWorld(buildStageForTime(STAGES[3], 'night'), save);
  w.state = 'playing';
  w.enemies = []; w.rifts = []; w.allies = [];
  return w;
}
const spawn = (w,type,x=90) => w.spawnEnemy(type,w.player.x+x,w.player.y);
const hit = (w,e,channel) => w.applyEnemyDamage(e,computeDamage({
  kind:channel,baseDamage:24,targetIsYokai:e.isYokai,targetWard:e.ward,
}),0,90,'player',channel);

test('the two new enemies occur only at night, without adding bodies or replacing the boss', () => {
  const day = buildStageForTime(STAGES[3], 'day');
  const night = buildStageForTime(STAGES[3], 'night');
  for (const [i,wave] of night.waves.entries()) {
    const counts = wave.spawns.reduce((a,x)=>a+x.count,0);
    assert.equal(counts, STAGES[3].waves[i].spawns.reduce((a,x)=>a+x.count,0));
  }
  assert.ok(night.waves[0].spawns.some(x=>x.type==='blood_ogre'));
  assert.ok(night.waves[0].spawns.some(x=>x.type==='hollow_wraith'));
  assert.ok(day.waves.every(w=>w.spawns.every(x=>!/^(blood_ogre|hollow_wraith)$/.test(x.type))));
});
test('wrong attack changes no HP, ward, knockback or merit; correct attack lands', () => {
  const w=setup(), ogre=spawn(w,'blood_ogre'), ghost=spawn(w,'hollow_wraith',135);
  const merit=w.battleMerit;
  assert.equal(hit(w,ogre,'spirit'),false);
  assert.equal(hit(w,ghost,'physical'),false);
  assert.equal(ogre.hp,ogre.maxHp);
  assert.equal(ghost.hp,ghost.maxHp);
  assert.equal(ghost.ward,ghost.maxWard);
  assert.equal(ghost.kbX,0);
  assert.equal(w.battleMerit,merit);
  assert.equal(hit(w,ogre,'physical'),true);
  assert.equal(hit(w,ghost,'spirit'),true);
  assert.ok(ogre.hp<ogre.maxHp && ghost.hp<ghost.maxHp && ghost.ward<ghost.maxWard);
});
test('trained hero uses a paid sacred arrow and still has an ordinary physical arrow', () => {
  const w=setup(), ghost=spawn(w,'hollow_wraith');
  w.player.spirit=w.player.maxSpirit;
  const spirit=w.player.spirit;
  assert.ok(w.triggerSecondary());
  assert.equal(w.player.spirit,spirit-w.stats.talismanCost);
  assert.equal(w.player.pendingRelease?.sacred,true);
  const sacred=w.resolveHeroPrimaryRelease(w.player.pendingRelease);
  assert.equal(sacred.kind,'arrow');
  assert.ok(sacred.sacred && sacred.bowLaunch);
  Object.assign(sacred,{x:ghost.x,y:ghost.y,vx:0,vy:0,life:1});
  w.updateProjectiles(.016);
  assert.ok(ghost.hp<ghost.maxHp || ghost.ward<ghost.maxWard);
  const ordinary=w.resolveHeroPrimaryRelease({type:'arrow',facingX:1,angle:0});
  const ogre=spawn(w,'blood_ogre',90), before=ghost.hp;
  Object.assign(ordinary,{x:ghost.x,y:ghost.y,vx:0,vy:0,life:1});
  w.updateProjectiles(.016);
  assert.equal(ghost.hp,before);
  assert.ok(ogre.hp<ogre.maxHp,'arrow goes through ghost and damages enemy behind it');
  const basic=setup('archer',false);
  basic.player.spirit=basic.player.maxSpirit;
  assert.ok(basic.triggerSecondary());
  assert.equal(basic.player.pendingRelease,null);
  assert.equal(basic.projectiles[0].kind,'talisman');
});
test('innate aptitude rolls differ, persist through reload and govern ally sacred arrows', () => {
  const raw=createInitialSave('archer',71);
  assert.ok(new Set(raw.roster.map(p=>JSON.stringify(p.aptitude))).size>=6);
  const peer=raw.roster.find(p=>p.weapon==='bow');
  peer.aptitude={bu:2,hou:9};
  assert.deepEqual(normalizeSave(JSON.parse(JSON.stringify(raw))).roster.find(p=>p.id===peer.id).aptitude,peer.aptitude);
  assert.ok(peerDetailInfo(peer).abilities.some(x=>x.id==='sacred_arrow'));
  const legacy={...peer}; delete legacy.aptitude;
  assert.deepEqual(peerDetailInfo(legacy).aptitude,peerDetailInfo({...legacy,kills:99}).aptitude);
  const w=new BattleWorld(buildStageForTime(STAGES[3],'night'),raw);
  w.state='playing';w.enemies=[];w.rifts=[];
  const a=w.allies.find(x=>x.peerId===peer.id);
  assert.ok(a.sacredBow);
  w.resolveAllyBasicAttack(a,spawn(w,'hollow_wraith'),12,0);
  assert.equal(w.projectiles.at(-1).sacred,true);
  w.resolveAllyBasicAttack(a,spawn(w,'blood_ogre'),12,0);
  assert.equal(w.projectiles.at(-1).sacred,false);
});
