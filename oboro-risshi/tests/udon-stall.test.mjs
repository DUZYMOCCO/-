import test from 'node:test';
import assert from 'node:assert/strict';
import { STAGES } from '../js/data.js';
import { BattleWorld } from '../js/world.js?v=88';
import { createInitialSave, buildStageForTime } from '../js/rules.js?v=88';
import { placeUdonStall, UDON_REACH } from '../js/udon-stall.js';
import { collectLights } from '../js/night-lights.js?v=88';

test('random roadside stalls are on dry and unobstructed land; no stall in the palace', () => {
  for (const stage of STAGES.slice(0,4)) {
    const first=placeUdonStall(stage,()=>0), last=placeUdonStall(stage,()=>.999);
    assert.ok(first && last);
    assert.notDeepEqual(first,last);
    for (const spot of [first,last]) {
      assert.ok(!stage.river || spot.x < stage.river.xMin-66 || spot.x > stage.river.xMax+66);
      for (const p of stage.pillars||[]) assert.ok(Math.hypot(p.x-spot.x,p.y-spot.y)>=56+(p.r||16));
    }
  }
  assert.equal(placeUdonStall(STAGES[4],()=>0),null);
});

test('one deliberate meal recovers only the protagonist, never heals past maximum or credits merit', () => {
  const w=new BattleWorld(STAGES[0],createInitialSave('archer'),{});
  w.startPlaying();
  const p=w.player, s=w.udonStall, ally=w.allies[0];
  ally.hp=20;
  p.hp=10; p.x=s.x-UDON_REACH-1; p.y=s.y;
  assert.equal(w.eatUdon(),0);
  p.x=s.x-UDON_REACH;
  w.togglePause();
  assert.equal(w.eatUdon(),0);
  w.togglePause();
  assert.equal(w.eatUdon(),26);
  assert.equal(p.hp,36);
  assert.equal(ally.hp,20);
  assert.equal(w.eatUdon(),0);
  assert.equal(w.battleMerit,0);
  assert.equal(p.recoveryMasteryEarned || 0,0);
  s.served=false;
  p.hp=p.maxHp;
  assert.equal(w.eatUdon(),0);
  assert.equal(s.served,false);
  p.hp-=2;
  assert.equal(w.eatUdon(),2);
  assert.equal(p.hp,p.maxHp);
});

test('a single local warm light belongs to the stall at night, but not in daytime', () => {
  for (const t of ['day','night']) {
    const w=new BattleWorld(buildStageForTime(STAGES[0],t),createInitialSave(),{});
    w.camX=w.udonStall.x; w.camY=w.udonStall.y;
    const sources=collectLights(w,300,400).filter(l=>l.owner===w.udonStall);
    assert.equal(sources.length,t==='night'?1:0);
    if(t==='night') assert.equal(sources[0].color,'#ffb46b');
  }
});
