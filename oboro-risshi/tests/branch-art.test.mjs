import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createInitialSave } from '../js/rules.js?v=46';
import { STAGES } from '../js/data.js?v=13';
import { BattleWorld } from '../js/world.js?v=65';
import { BRANCHES, FRAMES, ROBES, branchPose, dressFormation, offset, releasedArrow, fieldLook, dressPreview, earnedVisualBranch } from '../js/branch-pose.js?v=72';
import { FACES, headScale } from '../js/branch-art.js?v=73';
import { stepGaitWorld } from '../js/gait.js?v=65';
import { captureBattleView, replaySceneAt } from '../js/battle-replay.js?v=65';
import { recruitPortrait } from '../js/recruit-portrait.js?v=20';

import { paintedFieldHeadScale } from '../js/branch-heads.js?v=71';
import { paintedFace } from '../js/recruit-painted-faces.js?v=3';

test('new painted recruits fit the normal field head span while keeping their painted neck anchor',()=>{
  for(const [role,tile] of [['soldier',21],['soldier',22],['archer',21],['kunoichi',6]]){
    const p=paintedFace({role,tile});
    const scale=paintedFieldHeadScale(p);
    assert.ok(scale*p.head[1]<=21.000001);
    assert.ok(scale<19.6/p.head[6]);
  }
  const legacy=paintedFace({role:'soldier',tile:20});
  assert.equal(paintedFieldHeadScale(legacy),19.6/legacy.head[6]);
});

const approx=(a,b)=>assert.ok(Math.abs(a-b)<1e-6, [a,b].join(' != '));

test('nine costumes use the existing four jobs and leave roster identities, stats and saves intact',()=>{
  assert.equal(Object.keys(BRANCHES).length,9);
  for (const [branch,spec] of Object.entries(BRANCHES)) {
    const save=createInitialSave(spec.job);
    const w=new BattleWorld(STAGES[0],save,{});
    const before=JSON.stringify(save), stats=JSON.stringify(w.stats);
    w.player.specialization=branch;
    for (const robe of Object.keys(ROBES)) {
      dressFormation(w,new Map([['player',{branch,robe,glasses:true}]]));
      assert.equal(w.player.fieldLook.branch,branch);
      assert.equal(w.player.fieldLook.robe,robe);
      assert.equal(w.player.heroClass,spec.job);
      for (const peer of w.allies.filter(a=>a.isPeer)){
        const row=save.roster.find(a=>a.id===peer.id);
        assert.deepEqual(peer.fieldLook.portrait,recruitPortrait(row));
      }
    }
    assert.equal(JSON.stringify(save),before);
    assert.equal(JSON.stringify(w.stats),stats);
  }
});

test('head scale includes height once and face swaps never move neck, grip or ground',()=>{
  for(const [branch,spec] of Object.entries(BRANCHES))for(const [frame,form] of FRAMES.entries()){
    const u={id:'player',heroClass:spec.job,specialization:branch,x:40,y:40,facingX:1};
    dressFormation({player:u,allies:[]},new Map([['player',{branch,frame}]]));
    const pose=branchPose(u,0,true);
    const shoulder=offset(pose.root,0,-22*form.height);
    approx(Math.hypot(pose.neck.x-shoulder.x,pose.neck.y-shoulder.y),3.2*form.height);
    for(const [face,metrics] of FACES.entries()){
      const height=headScale(form)*metrics[7]*.91*metrics[1];
      assert.ok(height/form.height>13 && height/form.height<17);
      u.fieldLook=fieldLook(u,{branch,frame,face,hair:face%4,glasses:face%2===1});
      const other=branchPose(u,0,true);
      for(const part of ['neck','legs','grip'])assert.deepEqual(other[part],pose[part]);
    }
  }
});

test('both directions keep support pivots planted through walk, run, braking and replay interpolation',()=>{
  for(const [branch,spec] of Object.entries(BRANCHES))for(const dir of [-1,1]){
    const w=new BattleWorld(STAGES[0],createInitialSave(spec.job),{});
    w.player.specialization=branch;
    dressFormation(w,new Map([['player',{branch}]]));
    w.allies=[];w.enemies=[];
    const u=w.player;u.facingX=dir;u.gait.dir=dir;
    let prev,count=0;
    const check=(actor,side,pin)=>{
      const {foot}=branchPose(actor).legs.find(l=>l.side===side);
      const pos=offset(foot,foot.pivot,4.3);
      approx(actor.x+pos.x*dir,pin.pinX);
      approx(actor.y+pos.y,pin.pinY);
      count++;
    };
    for(let i=0;i<130;i++){
      const dx=i<35?dir*.92:i<86?dir*2.42:0;
      u.x+=dx;
      stepGaitWorld(u.gait,1/60,u.x,u.y,dx,0,{dirX:dir});
      const view=captureBattleView(w);
      assert.deepEqual(view.player.fieldLook,u.fieldLook);
      const mix=prev && replaySceneAt([{view:prev,at:0},{view,at:1}],.5);
      for(const side of ['near','far']){
        const pin=u.gait.ground?.[side];
        if(pin?.contact)check(u,side,pin);
        if(mix?.player.stillPlanted?.[side])check(mix.player,side,pin);
      }
      prev=view;
    }
    assert.ok(count>100);
  }
});

test('drawn arrows and live projectile tails meet the same nock in both directions and in replay',()=>{
  for(const branch of ['marksman','volley'])for(const dir of [-1,1]){
    const w=new BattleWorld(STAGES[0],createInitialSave('archer'),{});
    w.player.specialization=branch;
    dressFormation(w,new Map([['player',{branch}]]));
    w.startPlaying();w.enemies=[];w.allies=[];
    const u=w.player;u.facingX=dir;w.input.mx=dir;
    w.triggerSlash();w.update(.05);
    const drawn=branchPose(u);
    assert.deepEqual(drawn.near.wrist,drawn.bow.nock);
    assert.deepEqual(drawn.far.wrist,drawn.bow.grip);
    for(let step=0;step<30 && u.pendingRelease;step++)w.update(1/60);
    const snapshot=captureBattleView(w);
    for(const state of [w,snapshot]){
      const pr=state.projectiles.findLast(pr=>pr.bowLaunch);
      assert.equal(pr.bowLaunch.actorId,'player');
      const pose=branchPose(state.player), start=releasedArrow(pr,pose,state.player);
      assert.equal(pose.bow.fired,true);
      assert.equal(start.contact,true);
      const dx=state.player.x+dir*pose.bow.grip.x-start.x;
      const dy=state.player.y+pose.bow.grip.y-start.y;
      approx(dx*Math.sin(start.angle)-dy*Math.cos(start.angle),0);
      assert.ok(Math.hypot(dx,dy)<start.length);
    }
  }
});

test('replay retains face, glasses, body and gear after changes in the live formation',()=>{
  const w=new BattleWorld(STAGES[0],createInitialSave(),{});
  const peer=w.allies.find(a=>a.isPeer);
  peer.equipment={head:{itemId:'head_iron_kabuto',quality:2}};
  const view=captureBattleView(w);
  const snap=view.allies.find(a=>a.id===peer.id);
  const expected=structuredClone(peer.fieldLook);
  peer.fieldLook.portrait.tile=99;peer.fieldLook.frame=99;peer.fieldLook.glasses=!peer.fieldLook.glasses;
  peer.equipment.head.quality=1;
  assert.deepEqual(snap.fieldLook,expected);
  assert.equal(snap.equipment.head.quality,2);
});

test('unearned or cross-class art never reaches combat from a dressing room preview',()=>{
  for(const [candidate,spec] of Object.entries(BRANCHES)){
    const w=new BattleWorld(STAGES[0],createInitialSave(spec.job),{});
    const u=w.player, loadout=new Map([['player',{branch:candidate,frame:2,face:3,glasses:true}]]);
    assert.equal(earnedVisualBranch(u),null);
    dressFormation(w,loadout);
    assert.equal(u.fieldLook.branch,null);
    assert.equal(u.fieldLook.preview,false);
    assert.equal(u.fieldLook.job,spec.job);
    assert.equal(u.fieldLook.frame,2);
    assert.equal(u.fieldLook.glasses,true);
    assert.equal(branchPose(u,0,true).spec.job,spec.job);
    const sample={...u,gait:undefined};
    dressPreview(sample,loadout.get('player'),candidate);
    assert.equal(sample.fieldLook.branch,candidate);
    assert.equal(sample.fieldLook.preview,true);
    assert.equal(u.fieldLook.branch,null);
    assert.equal(captureBattleView(w).player.fieldLook.branch,null);
    u.specialization=Object.keys(BRANCHES).find(k=>BRANCHES[k].job!==spec.job);
    dressFormation(w,loadout);
    assert.equal(u.fieldLook.branch,null);
  }
});

test('earned branch and identity win against costume selection, stay frozen in replay',()=>{
  for(const [active,spec] of Object.entries(BRANCHES)){
    const fake=Object.keys(BRANCHES).find(k=>k!==active&&BRANCHES[k].job===spec.job);
    const w=new BattleWorld(STAGES[0],createInitialSave(spec.job),{});
    const u=w.player;
    u.specialization=active;
    const look=new Map([['player',{branch:fake,hair:1,face:2,glasses:true}]]);
    dressFormation(w,look);
    const view=captureBattleView(w), snap=view.player;
    assert.equal(snap.specialization,active);
    assert.equal(snap.fieldLook.branch,active);
    assert.equal(snap.fieldLook.preview,false);
    assert.equal(snap.fieldLook.face,2);
    assert.equal(branchPose(snap).look.branch,active);
    const dummy={...u,gait:undefined};
    dressPreview(dummy,look.get('player'),fake);
    assert.equal(dummy.fieldLook.preview,true);
    assert.equal(dummy.fieldLook.branch,fake);
    assert.equal(u.fieldLook.branch,active);
    assert.equal(snap.fieldLook.branch,active);
    u.specialization=fake;
    dressFormation(w);
    assert.equal(u.fieldLook.branch,fake);
    assert.equal(snap.fieldLook.branch,active);
  }
});
