import test from 'node:test';
import assert from 'node:assert/strict';
import {peerToughnessStats,peerPhysicalHit,peerToughnessCredit,resolveRosterAfterBattle} from '../js/rules.js';

test('enemy hit force credits toughness; overkill and repeated heal/hit cannot exceed budget',()=>{
  const a={alive:true,isPeer:true,hp:100,trainingBaseHp:100};
  assert.equal(peerPhysicalHit(a,0),0);
  assert.equal(peerPhysicalHit(a,NaN),0);
  assert.equal(peerToughnessCredit(a),0);
  assert.equal(peerPhysicalHit(a,25),25);
  assert.equal(peerToughnessCredit(a),10);
  a.hp=100;
  assert.equal(peerPhysicalHit(a,400),100);
  assert.equal(a.toughnessDamage,100);
  assert.equal(peerToughnessCredit(a),0, "dead actors cannot bank credit");
  a.hp=1;
  assert.equal(peerToughnessCredit(a),40, "an evacuated actor can bank up to the budget");
  a.alive=false;
  assert.equal(peerPhysicalHit(a,50),0);
  assert.equal(peerToughnessCredit(a),0);
  const named={...a,alive:true,isStoryNpc:true,hp:100,toughnessGuard:.15,toughnessDamage:0};
  assert.equal(peerPhysicalHit(named,40),40);
  assert.equal(named.toughnessDamage,0);
});

test('survivors preserve bounded toughness, fresh reserves inherit none',()=>{
  const a={id:'test-a',name:'A',weapon:'bow',kills:0,survived:0,maxHp:100,atk:10,toughness:980};
  const b={...a,id:'test-b',name:'B'};
  const result=resolveRosterAfterBattle([a,b],{'test-a':{alive:true,toughnessCredit:50},'test-b':{alive:false,toughnessCredit:40}});
  assert.equal(result.survivors[0].toughness,1000);
  const candidates=result.recruitOffers.flatMap(o=>o.candidates);
  assert.ok(result.recruited.length===0);
  assert.ok(candidates.length>0 && candidates.every(p=>p.toughness===0));
  assert.deepEqual(peerToughnessStats(100,undefined),{maxHp:100,guard:0});
  assert.deepEqual(peerToughnessStats(100,1500),{maxHp:110,guard:.15});
  const hardened={isPeer:true,alive:true,hp:100,toughnessGuard:.15};
  assert.equal(peerPhysicalHit(hardened,80),68);
});
