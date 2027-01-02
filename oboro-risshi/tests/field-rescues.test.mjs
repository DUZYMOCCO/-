import test from 'node:test';
import assert from 'node:assert/strict';
import { BattleWorld } from '../js/world.js?v=82';
import { STAGES } from '../js/data.js?v=82';
import {
  createInitialSave, normalizeSave, buildStageForTime, createLiberatedRecruit,
  drawRecruitCandidates, selectRecruitCandidate, RESERVE_LIMIT, RESERVE_DRAW_ID, assignReserveToField,
} from '../js/rules.js?v=82';
import {
  placeCivilianRescue, placeCapturedWarrior, CIVILIAN_RESCUE_SECONDS, rollCivilianReward,
} from '../js/civilian-rescue.js?v=1';
import { placeUdonStall } from '../js/udon-stall.js?v=1';
import { captureBattleView } from '../js/battle-replay.js?v=82';

function field(stage = STAGES[0]) {
  const w = new BattleWorld(stage,createInitialSave('soldier'),{});
  w.startPlaying();
  w.enemies = []; w.spawnQueue = ['ashigaru']; w.allies = [];
  return w;
}
function move(w, site) { w.player.x=site.x; w.player.y=site.y; }
function kill(w,e,actor='player') {
  w.applyEnemyDamage(e,{totalHpDamage:e.hp+1,wardDamage:0,flameDamage:0},0,0,actor);
}

test('outdoor sites exist for each placement, clear of the river, each other and the noodle stall',()=>{
  for(const base of STAGES.slice(0,4)) for(const stage of [buildStageForTime(base,'day'),buildStageForTime(base,'night')]) for(let i=0;i<60;i++) {
    const a=()=>i/60, stall=placeUdonStall(stage,a);
    const c=placeCivilianRescue(stage,stall,a); assert.ok(c);
    const p=placeCapturedWarrior(stage,stall,c,a); assert.ok(p);
    assert.ok(Math.hypot(p.x-c.x,p.y-c.y)>=300);
    for(const o of [p,c]) {
      assert.ok(Math.hypot(o.x-stall.x,o.y-stall.y)>=130);
      if(stage.river) assert.ok(o.x+90<stage.river.xMin || o.x-90>stage.river.xMax);
    }
  }
  assert.equal(placeCivilianRescue(STAGES[4],null),null);
  assert.equal(placeCapturedWarrior(STAGES[4],null,null),null);
});

test('distress countdown starts on approach, pauses, counts only the three associated foes and rewards once',()=>{
  const w=field(), c=w.civilianRescue;
  w.updateCivilianRescue(3); assert.equal(c.phase,'waiting');
  move(w,c); w.updateCivilianRescue(.05);
  assert.equal(c.remaining,CIVILIAN_RESCUE_SECONDS);
  const others=w.spawnEnemy('ashigaru',1500,500);
  const group=w.enemies.filter(e=>e.civilianGuard);
  assert.equal(group.length,3);
  w.togglePause(); w.update(1); assert.equal(c.remaining,CIVILIAN_RESCUE_SECONDS);
  w.togglePause(); w.visible=false; w.update(1); assert.equal(c.remaining,CIVILIAN_RESCUE_SECONDS);
  w.visible=true; w.updateCivilianRescue(1); assert.equal(c.remaining,CIVILIAN_RESCUE_SECONDS-1);
  kill(w,others); assert.equal(c.foesLeft,3);
  kill(w,group[0]); kill(w,group[1],'ally'); assert.equal(c.phase,'active');
  kill(w,group[2]); assert.equal(c.phase,'saved');
  const {kind,amount}=c.reward;
  kill(w,group[2]);
  assert.equal(kind==='merit'?w.battleMeritBySource.civilianRescue:w.pickedLoot[kind],amount);
  assert.equal(captureBattleView(w).civilianRescue.phase,'saved');
  w.retreatTimer=0; w.finishBattle('retreat'); assert.equal(w.result.civilianRescue.reward,c.reward.label);
});

test('time-out, unrelated casualties and defeat cannot create a civilian payout',()=>{
  const w=field(); move(w,w.civilianRescue); w.updateCivilianRescue(0);
  w.updateCivilianRescue(CIVILIAN_RESCUE_SECONDS);
  w.enemies.forEach(e=>kill(w,e));
  assert.equal(w.civilianRescue.phase,'expired');
  assert.equal(w.civilianRescue.reward,null);
  assert.deepEqual(new Set([0,.4,.99].map(v=>rollCivilianReward(()=>v).label)),new Set(['鍛冶くず +5','鍛冶くず +8','救出の戦功 +30']));
  const losing=field(); move(losing,losing.civilianRescue); losing.updateCivilianRescue(0);
  losing.enemies.forEach(e=>kill(losing,e)); losing.finishBattle(false);
  assert.equal(losing.result.civilianRescue.reward,null);
  assert.equal(losing.result.nextSave,null);
});

test('the prisoner survives without a timer, has a manual release and is only a recruit after victory',()=>{
  for (const won of [true,'retreat',false]) {
    const w=field(buildStageForTime(STAGES[0],'night')), cage=w.capturedWarrior;
    move(w,cage); w.updateCapturedWarrior(); assert.equal(cage.phase,'guarded');
    assert.equal(w.releaseCapturedWarrior(),false);
    assert.equal(w.getRemainingEnemies(),1);
    const enemies=w.enemies.filter(e=>e.prisonerGuard);
    assert.equal(enemies.length,3); assert.ok(enemies.every(e=>e.typeId==='gaki'));
    for(const e of enemies) kill(w,e);
    assert.equal(cage.phase,'unlocked');
    w.player.x+=90; assert.equal(w.releaseCapturedWarrior(),false);
    move(w,cage); assert.equal(w.releaseCapturedWarrior(),true);
    assert.equal(w.releaseCapturedWarrior(),false);
    w.retreatTimer=0; w.finishBattle(won);
    if(won===true) {
      const next=normalizeSave(w.result.nextSave);
      assert.equal(next.rescuedWarriors.length,1);
      assert.equal(next.rescuedWarriors[0].name,w.result.freedWarriorName);
    } else assert.equal(w.result.nextSave?.rescuedWarriors?.length || 0,0);
  }
});

test('freed warriors are generally veterans, not always, and can be hired with twelve deployed',()=>{
  const sample=Array.from({length:160},(_,i)=>createLiberatedRecruit(new Set(),100+i));
  const strong=sample.filter(p=>p.atk>=11).length;
  assert.ok(strong>95 && strong<148,strong);
  const w=field(), original=w.save;
  move(w,w.capturedWarrior); w.updateCapturedWarrior(); w.enemies.forEach(e=>kill(w,e));
  assert.equal(w.releaseCapturedWarrior(),true);
  w.finishBattle(true);
  const next=normalizeSave({...w.result.nextSave,roster:original.roster,recruitOffers:[]});
  const candidate=next.rescuedWarriors[0];
  const roll=drawRecruitCandidates(next,RESERVE_DRAW_ID,0);
  const reroll=drawRecruitCandidates(roll.save,RESERVE_DRAW_ID,1);
  assert.equal(reroll.save.rescuedWarriors[0].id,candidate.id);
  const hired=selectRecruitCandidate(reroll.save,candidate.id);
  assert.ok(hired.ok && hired.toReserve);
  const saved=normalizeSave(hired.save);
  assert.equal(saved.reserveRoster[0].id,candidate.id);
  assert.equal(saved.roster.length,12);
  assert.deepEqual(saved.rescuedWarriors,[]);
});

test('independent reserve draws fill exactly eight spots and deployment swaps without losing the displaced soldier',()=>{
  let save=createInitialSave('soldier');
  for(let i=0;i<RESERVE_LIMIT;i++) {
    const roll=drawRecruitCandidates(save,RESERVE_DRAW_ID,0);
    assert.ok(roll.ok);
    save=normalizeSave(selectRecruitCandidate(roll.save,roll.offer.candidates[0].id).save);
  }
  assert.equal(save.reserveRoster.length,8);
  assert.equal(save.roster.length,12);
  assert.equal(drawRecruitCandidates(save,RESERVE_DRAW_ID,0).ok,false);
  const ids=[...save.roster,...save.reserveRoster].map(p=>p.id);
  assert.equal(new Set(ids).size,20);
  const outgoing=save.roster[0], incoming=save.reserveRoster[0];
  assert.equal(assignReserveToField(save,incoming.id).ok,false);
  const tx=assignReserveToField(save,incoming.id,outgoing.id);
  assert.ok(tx.ok);
  const after=normalizeSave(tx.save);
  assert.equal(after.roster[0].id,incoming.id);
  assert.equal(after.reserveRoster[0].id,outgoing.id);
  const battle=new BattleWorld(STAGES[0],after,{});
  assert.equal(battle.allies.filter(a=>a.isPeer).length,12);
  assert.ok(battle.allies.some(a=>a.peerId===incoming.id));
  assert.ok(!battle.allies.some(a=>a.peerId===outgoing.id));
});
