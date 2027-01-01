import test from 'node:test';
import assert from 'node:assert/strict';
import {BattleWorld} from '../js/world.js';

function fixture() {
  const w = Object.assign(Object.create(BattleWorld.prototype), {
    allies:[], dyingUnits:[], deadPeerCount:0, deathChatterCooldown:1, player:{x:500,y:100,hp:100},
    spawnBurst(){}, addDecal(){}, addPopup(){}, queueChatter(){},
  });
  const peer={id:'peer',name:'peer',isPeer:true,weapon:'bow',alive:true,maxHp:100,appearance:{role:'archer',tile:10,variant:0},facingX:1,x:50,y:100};
  w.allies.push(peer);
  return {w,peer};
}

test('proximity rescues a downed peer only once, even if death is reported twice', () => {
  const {w,peer}=fixture();
  w.handleAllyDeath(peer);
  w.handleAllyDeath(peer);
  assert.equal(w.dyingUnits.length,1);
  assert.equal(w.deadPeerCount,0);
  assert.equal(peer.alive,false);
  assert.equal(peer.downed.effect.unit.appearance,peer.appearance);
  w.player.x=100;
  w.resolveDownedPeers(.15);
  assert.equal(peer.alive,false);
  w.resolveDownedPeers(.3);
  assert.equal(peer.alive,true);
  assert.equal(peer.hp,28);
  assert.equal(w.dyingUnits[0].life,0);
  w.handleAllyDeath(peer);
  assert.equal(peer.downed,null);
  assert.equal(w.deadPeerCount,1);
});

test('victory saves pending peers, defeat or deadline records the casualty exactly once', () => {
  for(const mode of ['victory','defeat','timeout']) {
    const {w,peer}=fixture();
    w.handleAllyDeath(peer);
    w.resolveDownedPeers(mode==='timeout' ? 4 : 0, mode==='timeout' ? undefined : mode==='victory');
    w.resolveDownedPeers(4);
    assert.equal(peer.alive,mode==='victory');
    assert.equal(peer.downed,null);
    assert.equal(w.deadPeerCount,mode==='victory'?0:1);
  }
});

test('story NPC keeps its existing faint state', () => {
  const {w,peer}=fixture();
  const named={...peer,id:'sayo',isStoryNpc:true,isPeer:false};
  w.handleAllyDeath(named);
  assert.equal(named.fainted,true);
  assert.equal(w.dyingUnits[0].life,.72);
  assert.equal(w.deadPeerCount,0);
});
