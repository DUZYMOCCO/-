import test from 'node:test';
import assert from 'node:assert/strict';
import {BattleWorld} from '../js/world.js';
import {createInitialSave,computeDamage} from '../js/rules.js';
import {STAGES} from '../js/data.js';

const battle=()=>Object.assign(new BattleWorld(STAGES[0],createInitialSave('soldier')),{state:'playing'});

test('surviving allies and enemies stagger and strong non-boss hits down/rise; bosses resist',()=>{
 const w=battle();
 const a=w.allies.find(a=>a.isPeer);
 const dead=a.hp-8;
 a.hp=dead;
 a.attackMotion={key:'sword',target:{}};
 assert.equal(w.startImpactReaction(a,8,0,40),true);
 assert.equal(a.reactionPhase,'stagger');
 assert.equal(a.attackMotion,null);
 assert.equal(a.hp,dead);
 assert.equal(w.startImpactReaction(a,22,0,120),false,'repeated hits do not restart a reaction');
 const start=a.x;
 w.advanceImpactReaction(a,.08);
 assert.ok(a.x>start);
 assert.ok(w.advanceImpactReaction(a,.06));
 assert.equal(a.reactionPhase,null);
 assert.equal(w.startImpactReaction(a,22,0,120),false,'no stun lock after recovery');
 w.advanceImpactReaction(a,.42);
 assert.equal(w.startImpactReaction(a,22,0,120),true);
 w.advanceImpactReaction(a,.32);
 assert.equal(a.reactionPhase,'rise');
 w.advanceImpactReaction(a,.20);
 assert.equal(a.reactionPhase,null);
 const e={hp:90,maxHp:90,isBoss:true,alive:true};
 assert.equal(w.startImpactReaction(e,12,0,60),false);
 assert.equal(w.startImpactReaction(e,55,0,120),true);
 assert.equal(e.reactionPhase,'stagger');
});

test('real player/enemy damage hooks preserve HP arithmetic and cancel an unfinished attack',()=>{
 const w=battle(), p=w.player;
 p.invuln=0;
 assert.equal(w.triggerSlash(),true);
 const hp=p.hp;
 w.damagePlayer(10,{x:p.x-50,y:p.y,alive:true});
 assert.equal(p.hp,hp-10);
 assert.equal(p.reactionPhase,'stagger');
 assert.equal(p.pendingSlash,null);
 assert.equal(w.triggerSlash(),false);
 const t=p.reactionTime;
 w.state='paused';w.update(.05);
 assert.equal(p.reactionTime,t);
 w.state='playing';
 const e={hp:90,maxHp:90,radius:16,alive:true,x:p.x+100,y:p.y,kbX:0,kbY:0};
 const res=computeDamage({baseDamage:10});
 w.applyEnemyDamage(e,res,0,120,'ally');
 assert.equal(e.hp,80);
 assert.equal(e.reactionPhase,'down');
 assert.ok(e.kbX>0);
});

test('transient nonlethal falls are not casualties; retreat retains HP-positive peer',()=>{
 const w=battle();
 const a=w.allies.find(a=>a.isPeer);
 w.startImpactReaction(a,22,Math.PI,120);
 assert.equal(a.reactionPhase,'down');
 assert.equal(a.downed,undefined);
 w.player.hp = 5;
 assert.equal(w.requestRetreat(), true);
 w.retreatTimer = 0;
 w.finishBattle('retreat');
 assert.ok(w.result.nextSave.roster.some(p=>p.id===a.id));
 assert.ok(!w.result.deadPeers.some(p=>p.name===a.name));
 const doomed=battle(),peer=doomed.allies.find(a=>a.isPeer);
 doomed.startImpactReaction(peer,22,0,120);
 doomed.handleAllyDeath(peer);
 assert.equal(peer.reactionPhase,null);
 assert.equal(peer.hp,0);
 assert.ok(peer.downed);
});
