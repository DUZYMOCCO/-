import test from 'node:test';
import assert from 'node:assert/strict';
import { recruitReferenceSample, createInitialSave } from '../js/rules.js?v=44';
import { STAGES } from '../js/data.js?v=13';
import { BattleWorld } from '../js/world.js?v=50';
import { recruitRadarValues, recruitRadarReference, rareRecruitStats } from '../js/ui.js?v=60';
import { peerClassOf } from '../js/gear.js?v=5';

test('reference measures real distinct professions without touching a slot or random stream', () => {
  const sample=[...recruitReferenceSample()];
  assert.equal(sample.length,768);
  const groups=Map.groupBy(sample,peerClassOf);
  assert.deepEqual([...groups], [...Map.groupBy([...recruitReferenceSample()],peerClassOf)]);
  for(const [job,group] of groups){
    const reference=recruitRadarReference(group[0]);
    assert.equal(reference.n, group.length, job);
    for (const [i,mean] of reference.means.entries()) {
      assert.equal(mean, group.reduce((sum,p)=>sum+recruitRadarValues(p)[i],0)/group.length,job);
    }
  }
  const weaponFixtures=Object.values(Object.fromEntries(sample.map(p=>[p.soldierWeapon || p.weapon,p])));
  const world=new BattleWorld(STAGES[0],{...createInitialSave(),roster:weaponFixtures});
  for(const a of world.allies.filter(x=>x.isPeer)) {
    const p=weaponFixtures.find(x=>x.id===a.peerId);
    assert.deepEqual(recruitRadarValues(p),[a.maxHp,a.atk,a.range,10/a.cooldown]);
  }
});

test('rarity is a genuinely sparse upper tail, not merely above class average', () => {
  const sample=[...recruitReferenceSample()];
  const groups=Map.groupBy(sample,peerClassOf);
  for(const peers of groups.values()){
    const warnings=peers.filter(p=>rareRecruitStats(p).length);
    assert.ok(warnings.length && warnings.length<=peers.length*.045);
    assert.ok(warnings.every(p=>rareRecruitStats(p).length===1));
    const highest=Math.max(...peers.map(p=>recruitRadarValues(p)[0]));
    assert.ok(warnings.every(p=>recruitRadarValues(p)[0]>=highest-2));
    assert.ok(warnings.some(p=>recruitRadarValues(p)[0]===highest));
    assert.ok(!rareRecruitStats({...peers[0],maxHp:1000,atk:1000}).length);
  }
});
