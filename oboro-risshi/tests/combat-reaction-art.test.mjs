import test from 'node:test';
import assert from 'node:assert/strict';
import {combatReactionView,articulatedReaction,unriggedReaction} from '../js/combat-reaction-art.js?v=2';
import {rigOf} from '../js/gait.js?v=10';
import {BattleReplay,replaySceneAt} from '../js/battle-replay.js?v=34';
import {BattleWorld} from '../js/world.js?v=45';
import {createInitialSave} from '../js/rules.js';
import {STAGES} from '../js/data.js';

const actor=(phase,fraction,dir=1,facingX=1)=>({
 alive:true,hp:50,facingX,reactionPhase:phase,reactionDir:dir,reactionTime:1-fraction,reactionDuration:1,
});
const len=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);

test('painted gait joints remain connected, feet recover to the floor and body bends continuously for all existing articulated types',()=>{
 for(const rigKey of ['hero','sword','spear','archer','archer10','archer11','shinobi','kunoichi','toudou','mio','enemySword','enemySpear','enemyArcher','enemyCaptain']){
  const rig=rigOf(rigKey);
  for(const dir of [1,-1]) for(const phase of ['stagger','down','rise']){
   for(const f of [0,.12,.28,.44,.60,.83,.99]){
    const view=combatReactionView(actor(phase,f,dir));
    const pose=articulatedReaction(rigKey,view);
    assert.ok(pose.ops.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)&&Number.isFinite(p.rot)));
    assert.ok(pose.support<=pose.floor+.001);
    if(phase!=='down'||f>=.44) assert.ok(Math.abs(pose.support-pose.floor)<.001);
    for(const leg of ['near','far']){
     if(rig.hem)continue;
     const find=part=>pose.ops.find(p=>p.part===leg+part);
     assert.ok(Math.abs(len(find('Thigh'),find('Shin'))-rig.thighLen[leg])<.001);
     assert.ok(Math.abs(len(find('Shin'),find('Foot'))-rig.shinLen[leg])<.001);
    }
   }
  }
  const down=articulatedReaction(rigKey,combatReactionView(actor('down',.8)));
  const pushUp=articulatedReaction(rigKey,combatReactionView(actor('rise',.65)));
  assert.ok(Math.abs(down.torso.rot)>1.3 && Math.abs(pushUp.torso.rot)<.5);
  assert.ok(pushUp.torso.y<down.torso.y);
 }
});

test('death/rescue take precedence, paired facings mirror anatomy, reduced-motion keeps stable milestones',()=>{
 for(const flags of [{alive:false},{hp:0},{downed:true},{fainted:true},{needsRescue:true}]){
  assert.equal(combatReactionView({...actor('down',.55),...flags}),null);
 }
 const left=combatReactionView(actor('down',.67,-1,-1));
 const right=combatReactionView(actor('down',.67,1,1));
 assert.equal(left.side,right.side);
 assert.equal(left.dir,-right.dir);
 assert.deepEqual(articulatedReaction('enemySword',left),articulatedReaction('enemySword',right));
 const reduced=combatReactionView(actor('down',.13),true);
 assert.equal(reduced.land,0);
 assert.deepEqual(reduced.key,combatReactionView(actor('down',.90),true).key);
 const heavy=unriggedReaction(combatReactionView(actor('stagger',.25)),true);
 assert.ok(Math.abs(heavy.lean)<.4);
 const beast=unriggedReaction(combatReactionView(actor('down',.67)));
 assert.ok(beast.upper<.7&&beast.lower<.8);
});

test('replay records independent pose timers and compatible interpolation, including enemy, player and ally',()=>{
 const w=new BattleWorld(STAGES[0],createInitialSave('soldier'));w.state='playing';
 w.spawnEnemy('ashigaru',800,850);
 const e=w.enemies[0],a=w.allies.find(u=>u.isPeer);
 assert.ok(w.startImpactReaction(e,10,0,115));
 assert.ok(w.startImpactReaction(a,15,Math.PI,114));
 assert.ok(w.startImpactReaction(w.player,25,0,105));
 const r=new BattleReplay();
 r.record(w,.05,true);
 for(const x of [w.player,e,a])w.advanceImpactReaction(x,.08);
 r.record(w,.08,true);
 const frames=r.frames(), liveEnd=w.player.reactionTime;
 const scene=replaySceneAt(frames,.04);
 for(const u of [scene.player,scene.enemies[0],scene.allies.find(u=>u.id===a.id)]){
  assert.equal(u.reactionPhase,'down');
  assert.ok(Math.abs(u.reactionTime-.28)<.001);
 }
 assert.equal(frames[0].view.player.reactionTime,.32);
 assert.equal(frames[1].view.player.reactionTime,liveEnd);
 assert.equal(scene.allies.find(u=>u.id===a.id).reactionDir,-1);
});

test('humanoid back-fall points shoulders behind its facing for either hit, with knees forward and recovery through a brace',()=>{
 for(const name of ['hero','spear','enemySword','enemyArcher','shinobi']){
  const resting=rigOf(name);
  for(const facing of [-1,1]){
   const withBody=articulatedReaction(name,combatReactionView(actor('down',.74,facing,facing)));
   const against=articulatedReaction(name,combatReactionView(actor('down',.74,-facing,facing)));
   assert.deepEqual(withBody,against,'knockback direction does not tip the body to the other side');
   const shoulderX=withBody.torso.x+Math.sin(withBody.torso.rot)*resting.parts.torso.pivotY*.54*withBody.torso.scaleY;
   const kneecap=withBody.ops.find(p=>p.part==='nearShin');
   assert.ok(shoulderX<withBody.torso.x-8);
   assert.ok(kneecap.x>withBody.torso.x+5);
   assert.ok(withBody.torso.scaleY<.84);
   const start=articulatedReaction(name,combatReactionView(actor('down',.15,facing,facing)));
   const recovery=articulatedReaction(name,combatReactionView(actor('rise',.72,facing,facing)));
   assert.ok(start.torso.rot>withBody.torso.rot&&recovery.torso.rot>withBody.torso.rot);
   assert.ok(recovery.torso.y<withBody.torso.y);
  }
 }
 const p=actor('stagger',.19,1,1);
 assert.notDeepEqual(articulatedReaction('enemyCaptain',combatReactionView(p)),
   articulatedReaction('enemyCaptain',combatReactionView({...p,reactionDir:-1})));
});
