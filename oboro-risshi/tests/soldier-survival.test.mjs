import test from 'node:test';
import assert from 'node:assert/strict';
import { BattleWorld } from '../js/world.js?v=48';
import { STAGES } from '../js/data.js';
import { createInitialSave, normalizeSave, peerCombatStats, peerPhysicalHit, peerDetailInfo, resolveRosterAfterBattle } from '../js/rules.js?v=42';

test('soldier durability is derived, applies to sword/spear only, and agrees with council',()=>{
  const save=normalizeSave(createInitialSave('soldier'));
  const previous=JSON.stringify(save);
  const w=new BattleWorld(STAGES[0],save);
  for(const peer of save.roster) {
    const a=w.allies.find(x=>x.peerId===peer.id);
    const soldier=['katana','spear'].includes(peer.weapon);
    const info=peerDetailInfo(peer);
    assert.equal(a.maxHp,info.hp.effective);
    assert.equal(info.hp.soldierBonus,soldier ? Math.round(peer.maxHp*.25) : 0);
    assert.equal(info.meleeGuard,soldier ? .20 : 0);
    assert.equal(a.soldierMeleeGuard,soldier ? .20 : 0);
  }
  assert.equal(JSON.stringify(save),previous);
  assert.equal(w.player.maxHp,w.stats.maxHp);
  assert.ok(w.allies.some(a=>!a.isPeer && a.weapon==='katana' && a.maxHp===105));
  const robust={weapon:'katana',maxHp:998,atk:20,toughness:1000};
  assert.equal(peerCombatStats(robust).effectiveHp,1000);
  assert.equal(peerCombatStats(robust).meleeGuard,.35);
  const results=Object.fromEntries(save.roster.map(p=>[p.id,{alive:true}]));
  const next=resolveRosterAfterBattle(save.roster,results);
  assert.ok(next.survivors.every((p,i)=>p.id===save.roster[i].id && p.maxHp===save.roster[i].maxHp+6));
});

test('paired fixed-seed melee damage: 0.8s same first contact, longer survival, no ranged bonus',()=>{
  let seed=20270102;
  const sequence=Array.from({length:12},()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return 18+seed%7;});
  function encounter(weapon,hardened) {
    const base={weapon,maxHp:92,atk:10};
    const stats=peerCombatStats(base);
    const u={isPeer:true,alive:true,hp:hardened?stats.effectiveHp:92,soldierMeleeGuard:hardened?stats.soldierMeleeGuard:0};
    const received=[];
    for(const damage of sequence) {
      received.push(peerPhysicalHit(u,damage,true));
      if(u.hp<=0)break;
    }
    return {firstContact:.8,firstHit:received[0],deathAt:.8+(received.length-1)*.8,received};
  }
  const base=encounter('katana',false),after=encounter('katana',true);
  assert.ok(after.firstHit<base.firstHit && after.deathAt>base.deathAt);
  assert.deepEqual(encounter('bow',false),encounter('bow',true));
  const u={isPeer:true,alive:true,hp:115,soldierMeleeGuard:.20};
  assert.equal(peerPhysicalHit(u,22),22);
  console.log('seeded melee',JSON.stringify({base,after}));
});
