import test from 'node:test';
import assert from 'node:assert/strict';
import { STAGES } from '../js/data.js';
import { BattleWorld } from '../js/world.js?v=65';
import { createInitialSave, normalizeSave, computeStageReward, computeDamage } from '../js/rules.js?v=46';
import { chooseSpecialization, specializationOptions, SPECIALIZATIONS, creditSpecialization, earnedSpecializations } from '../js/specialization.js?v=1';

const stage=STAGES[0];
const world=(kind,id)=>{const w=new BattleWorld(stage,{...createInitialSave(kind,42),...(id?{specialization:id}:{})});
  w.state='playing';w.enemies=[]; w.rifts=[];w.allies=[];w.spawnQueue=[]; return w;};
const enemy=(w,x=40,y=0,type='ashigaru')=>w.spawnEnemy(type,w.player.x+x,w.player.y+y);
const ally=(w,x=24,y=0,hp=60)=>({id:'mate',hp,maxHp:100,alive:true,x:w.player.x+x,y:w.player.y+y});
function hit(w,e,type='melee',damage=18,owner='player'){
  return w.applyEnemyDamage(e,computeDamage({baseDamage:damage,kind:type==='spirit'?'spirit':'physical',
    targetIsYokai:e.isYokai,targetWard:e.ward,targetBroken:e.brokenTimer>0}),0,0,owner,type);
}

test('all 9 IDs fit the branches and only genuine roster members can elect them',()=>{
  for(const def of Object.values(SPECIALIZATIONS)){
    const seed=createInitialSave(def.classId);
    assert.equal(chooseSpecialization(seed,{type:'hero'},def.id).reason,'ineligible');
    seed.specializationProgress={[def.id]:def.required};
    const yes=chooseSpecialization(seed,{type:'hero'},def.id);
    assert.ok(yes.ok,def.id);
    assert.equal(seed.specialization,undefined);
    assert.equal(yes.save.specialization,def.id);
    assert.equal(chooseSpecialization(yes.save,{type:'hero'},def.id).reason,'locked');
    assert.deepEqual(normalizeSave(JSON.parse(JSON.stringify(yes.save))).specializationProgress,seed.specializationProgress);
    assert.equal(normalizeSave(yes.save).specialization,def.id);
  }
  const save=createInitialSave('soldier');
  const peer=save.roster.find(p=>p.weapon==='bow');
  peer.specializationProgress={marksman:10};
  const result=chooseSpecialization(save,{type:'peer',peerId:peer.id},'marksman');
  assert.ok(result.ok);
  assert.equal(result.save.specialization,undefined);
  const recovered=normalizeSave(result.save).roster.find(x=>x.id===peer.id);
  assert.equal(recovered.specialization,'marksman');
  assert.equal(recovered.specializationProgress.marksman,10);
  assert.equal(chooseSpecialization(save,{type:'hero'},'marksman').reason,'class');
  assert.equal(chooseSpecialization(save,{type:'peer',peerId:'recruit-offer'},'marksman').reason,'invalid_target');
  assert.equal(normalizeSave({...save,specialization:'marksman'}).specialization,undefined);
});

test('field XP is deduplicated, capped, elective and settled on victory/retreat only',()=>{
  const w=world('soldier');
  const a=enemy(w); hit(w,a); hit(w,a); 
  assert.equal(earnedSpecializations(w.player).assault,1);
  for(let i=0;i<20;i++) hit(w,enemy(w,75,i));
  assert.equal(earnedSpecializations(w.player).assault,6);
  assert.equal(w.save.specializationProgress,undefined);
  w.finishBattle(false);
  assert.equal(w.result.nextSave,null);
  const inputs={save:createInitialSave('soldier'),stage,battleMerit:10,specializationEarned:{assault:17,marksman:55}};
  const banked=computeStageReward({...inputs,won:false,retreated:true}).nextSave;
  assert.deepEqual(banked.specializationProgress,{assault:6});
  assert.equal(specializationOptions(banked).find(o=>o.id==='assault').eligible,false);
  const next=computeStageReward({...inputs,save:banked,won:false,retreated:true}).nextSave;
  assert.deepEqual(next.specializationProgress,{assault:12});
  assert.equal(specializationOptions(next).find(o=>o.id==='assault').eligible,true);
  assert.equal(next.specialization,undefined);
});

test('a living peer banks only its own credit; a fallen peer never transfers a class-up',()=>{
  const save=createInitialSave('soldier');
  const peers=save.roster.filter(p=>p.weapon==='bow');
  const [living,dead]=peers;
  const chosen={...living,specialization:'marksman',specializationProgress:{marksman:10}};
  save.roster=save.roster.map(p=>p.id===living.id?chosen:p);
  const w=new BattleWorld(stage, save); w.state='playing';
  const a=w.allies.find(p=>p.peerId===living.id), gone=w.allies.find(p=>p.peerId===dead.id);
  assert.equal(a.specialization,'marksman');
  creditSpecialization(a,'volley','effective-shot');
  creditSpecialization(gone,'marksman','effective-shot');
  gone.alive=false;
  w.finishBattle(true);
  const out=normalizeSave(w.result.nextSave);
  const returned=out.roster.find(p=>p.id===a.id);
  assert.equal(returned.specialization,'marksman');
  assert.deepEqual(returned.specializationProgress,{marksman:10,volley:1});
  assert.ok(!out.roster.some(p=>p.id===gone.id));
  assert.ok(out.recruitOffers.flatMap(o=>o.candidates).every(c=>!c.specialization));
});

test('assault extends a real strike into a second spray, but not another attack of its own',()=>{
  const w=world('soldier','assault'), main=enemy(w), side=enemy(w,44,30), far=enemy(w,150);
  const hp=side.hp,farHp=far.hp;
  hit(w,main);
  assert.ok(side.hp<hp);
  assert.equal(far.hp,farHp);
  assert.equal(w.player.specializationCue,'assault');
  assert.equal(earnedSpecializations(w.player).assault,1,'generated follow-up is not a second practice event');
  const base=world('soldier'), single=enemy(base), second=enemy(base,44,30), prior=second.hp;
  hit(base,single);
  assert.equal(second.hp,prior);
});

test('guard assigns finite shields and does not grant general immunity',()=>{
  const w=world('soldier','guard'), main=enemy(w);
  const mate=ally(w); w.allies.push(mate);
  hit(w,main);
  assert.equal(w.player.specializationShieldCharges,2);
  assert.equal(mate.specializationShieldCharges,1);
  const start=w.player.hp;
  for(let i=0;i<3;i++){w.player.invuln=0;w.damagePlayer(10,main);}
  assert.equal(start-w.player.hp,18);
  assert.equal(w.player.specializationShieldCharges,0);
  assert.equal(earnedSpecializations(w.player).guard,1,'same aggressor only counts once');
});

test('marksman draws longer, then a single arrow pierces the second enemy at reduced power',()=>{
  const w=world('archer','marksman'), base=world('archer');
  assert.ok(w.triggerSlash()&&base.triggerSlash());
  assert.ok(w.player.pendingRelease.time>base.player.pendingRelease.time);
  const one=enemy(w,110), two=enemy(w,154);
  const pr=w.resolveHeroPrimaryRelease({type:'arrow',facingX:1,angle:0});
  const basePr=base.resolveHeroPrimaryRelease({type:'arrow',facingX:1,angle:0});
  assert.ok(pr.life*w.projectiles[0].speed>basePr.life*basePr.speed);
  pr.x=w.player.x;pr.y=one.y;
  for(let i=0;i<12;i++)w.updateProjectiles(.035);
  assert.ok(one.hp<two.hp);
  assert.ok(two.hp<two.maxHp);
  assert.ok(pr.classUpArrow.hits.has(one.id)&&pr.classUpArrow.hits.has(two.id));
});

test('volley release is a real short-range fan rather than three identical trajectories',()=>{
  const w=world('archer','volley'), base=world('archer');
  assert.ok(w.triggerSlash()&&base.triggerSlash());
  assert.ok(w.player.slashCooldown<base.player.slashCooldown);
  const p=w.resolveHeroPrimaryRelease({type:'arrow',facingX:1,angle:0});
  const normal=base.resolveHeroPrimaryRelease({type:'arrow',facingX:1,angle:0});
  assert.equal(w.projectiles.length,3);
  assert.equal(new Set(w.projectiles.map(x=>x.vy)).size,3);
  assert.ok(p.life<normal.life && p.dmg<normal.dmg);
});

test('fury chains across wards but never into a nearby human',()=>{
  const w=world('caster','fury'), main=enemy(w,40,0,'oni_minor'), next=enemy(w,70,5,'oni_minor'), human=enemy(w,55,0);
  const ward=next.ward;
  hit(w,main,'spirit',35);
  assert.ok(next.ward<ward);
  assert.equal(human.hp,human.maxHp);
  assert.equal(earnedSpecializations(w.player).fury,1);
});

test('heal branches an effective barrier heal outward and cannot heal an already full target',()=>{
  const upgraded=world('caster','heal'), plain=world('caster');
  for(const w of [upgraded,plain]) {
    w.player.spirit=w.player.maxSpirit;
    w.allies.push(ally(w,35,0,35),{...ally(w,75,0,40),id:'next'},{...ally(w,55,0,100),id:'full'});
    assert.ok(w.triggerBarrier());
  }
  assert.ok(upgraded.allies[1].hp>plain.allies[1].hp);
  assert.equal(upgraded.allies[2].hp,100);
  assert.ok(earnedSpecializations(upgraded.player).heal>=1);
});

test('ward converts a barrier into finite two-hit cover for more than one ally',()=>{
  const w=world('caster','ward');
  w.player.spirit=w.player.maxSpirit;
  w.allies.push(ally(w,20),{...ally(w,50),id:'second'});
  assert.ok(w.triggerBarrier());
  assert.deepEqual(w.allies.map(a=>a.specializationShieldCharges),[2,2]);
  assert.equal(w.player.specializationShieldCharges,2);
});

test('trap leaves a single-trigger shadow seal on an actual smoke step',()=>{
  const w=world('shinobi','trap'),e=enemy(w,15),before=e.hp;
  assert.ok(w.triggerSecondary());
  assert.equal(w.caltrops.length,1);
  assert.ok(w.caltrops[0].shadowSeal);
  w.updateTraps(.05);
  assert.ok(e.hp<before);
  const once=e.hp;
  w.updateTraps(.05);
  assert.equal(e.hp,once);
  assert.equal(earnedSpecializations(w.player).trap,1);
});

test('bind gets taller control time rather than a damaging shadow seal',()=>{
  const w=world('shinobi','bind'),base=world('shinobi'),e=enemy(w,50);
  assert.ok(w.triggerSecondary()&&base.triggerSecondary());
  assert.ok(w.smokeClouds[0].radius>base.smokeClouds[0].radius);
  assert.equal(w.caltrops.length,0);
  hit(w,e,'throw',5);
  assert.ok(e.slowTimer>=2.9&&e.slowFactor<.3&&e.disruptedTimer>=1.05);
  assert.equal(w.player.specializationCue,'bind');
});
