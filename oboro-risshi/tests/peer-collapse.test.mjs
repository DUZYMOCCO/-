import test from 'node:test';
import assert from 'node:assert/strict';
import {BattleWorld} from '../js/world.js';
import {peerBloodPoolScale} from '../js/renderer.js';

function fixture() {
  const w = Object.assign(Object.create(BattleWorld.prototype), {
    allies:[], enemies:[], dyingUnits:[], rescued:0, battleMerit:0, deadPeerCount:0, deathChatterCooldown:1, player:{x:500,y:100,hp:100},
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

test('one safe archer may rescue without awarding player merit', () => {
  const {w,peer}=fixture();
  const helper={weapon:'bow',alive:true,hp:90,maxHp:100,x:100,y:100};
  const other={...helper,x:105};
  const guard={...helper,weapon:'spear',x:51};
  const diviner={...helper,weapon:'talisman',x:51};
  w.allies.push(guard,diviner,helper,other);
  w.handleAllyDeath(peer);
  w.resolveDownedPeers(.35);
  assert.equal(helper.helpDownedPeer,peer);
  assert.equal(other.helpDownedPeer,undefined);
  assert.equal(guard.helpDownedPeer,undefined);
  assert.equal(diviner.helpDownedPeer,undefined);
  helper.x=72;
  w.resolveDownedPeers(.05);
  assert.equal(peer.hp,28);
  assert.equal(w.rescued,0);
  assert.equal(helper.helpDownedPeer,null);
  assert.equal(w.deadPeerCount,0);
});

test('nearby threats and active attacks stop assistance, player still has priority', () => {
  const {w,peer}=fixture();
  const helper={weapon:'bow',alive:true,hp:90,maxHp:100,x:72,y:100,attackMotion:{key:'bow'}};
  w.allies.push(helper);
  w.handleAllyDeath(peer);
  w.resolveDownedPeers(.35);
  assert.equal(w.peerHelper,undefined);
  helper.attackMotion=null;
  w.enemies.push({alive:true,x:100,y:100});
  w.resolveDownedPeers(.3);
  assert.equal(peer.alive,false);
  w.enemies.length=0;
  w.player.x=75;
  w.resolveDownedPeers(.3);
  assert.equal(peer.alive,true);
  assert.equal(w.rescued,1);
  assert.equal(w.battleMerit,18);
  assert.equal(w.peerHelper,undefined);
});

test('only a confirmed permanent casualty leaves a slowly spreading blood stain', () => {
  const {w,peer}=fixture();
  w.handleAllyDeath(peer);
  const pose=w.dyingUnits[0];
  assert.equal(pose.confirmedLife,null);
  assert.equal(peerBloodPoolScale(pose),0);
  w.resolveDownedPeers(4);
  assert.equal(pose.confirmedLife,pose.life);
  assert.equal(peerBloodPoolScale(pose),0);
  pose.life -= .22;
  assert.ok(peerBloodPoolScale(pose)>0 && peerBloodPoolScale(pose)<1);
  assert.equal(peerBloodPoolScale(pose,true),1);
  assert.equal(peerBloodPoolScale({...pose,fainted:true},true),0);
  assert.equal(peerBloodPoolScale({...pose,life:0},true),0);
  const rescued=fixture();
  rescued.w.handleAllyDeath(rescued.peer);
  rescued.w.player.x=75;
  rescued.w.resolveDownedPeers(.4);
  assert.equal(peerBloodPoolScale(rescued.w.dyingUnits[0],true),0);
});
