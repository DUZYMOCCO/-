import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { STAGES } from '../js/data.js?v=13';
import { createInitialSave } from '../js/rules.js?v=42';
import { BattleWorld } from '../js/world.js?v=48';
import { captureBattleView, replaySceneAt, BattleReplay } from '../js/battle-replay.js?v=35';
import { bowLaunchFor, paintedBowNock, bowVisualFrame, BOW_NOCK_PULL } from '../js/bow-visual.js?v=4';
import { heroHandPoint } from '../js/hero-kit.js?v=4';

const close = (a, b, label) => assert.ok(Math.abs(a-b)<1e-7, label || `${a} ≈ ${b}`);

test('first drawn tail touches each painted string, mirrors around its feet, then rotates and joins flight', () => {
  for (const [style,painted] of [['enemy','static'],['ally','static'],['ally','shared'],['ally',10],['ally',11]]) {
    const world = {x:340,y:500};
    const n = paintedBowNock(bowLaunchFor(world,style,1,-.55,1.15),painted);
    const m = paintedBowNock(bowLaunchFor(world,style,-1,2.6,1.15),painted);
    close(n.x-world.x, world.x-m.x);
    close(n.y,m.y);
    assert.ok(n.y < world.y-48);
    // 20 FPS can be the first rendered projectile; no advance toward the floor may precede this hold.
    for (const [dir,targetAngle] of [[1,-.55],[-1,2.6]]) {
      const vx=Math.cos(targetAngle)*300,vy=Math.sin(targetAngle)*300;
      const bowLaunch=bowLaunchFor(world,style,dir,targetAngle,1.15);
      const pr={bowLaunch,x:340+vx*.05,y:490+vy*.05,vx,vy,life:1.10};
      const first=bowVisualFrame(pr,painted), point=paintedBowNock(bowLaunch,painted);
      close(first.x,point.x);close(first.y,point.y);close(first.angle,point.angle);
      assert.equal(first.contact,true);
      pr.life=1.04;
      const half=bowVisualFrame(pr,painted);
      assert.equal(half.contact,false);
      assert.ok(Math.abs(half.angle-first.angle)>0);
      pr.life=.90;
      const mature=bowVisualFrame(pr,painted);
      close(mature.x,pr.x-Math.cos(targetAngle)*16);
      close(mature.y,pr.y-Math.sin(targetAngle)*16-(style==='ally'?20:0));
      close(Math.sin(mature.angle),Math.sin(targetAngle));
      close(Math.cos(mature.angle),Math.cos(targetAngle));
    }
  }
  const w={x:340,y:500},a=bowLaunchFor(w,'ally',1,0,1);
  assert.notEqual(paintedBowNock(a,10).x,paintedBowNock(a,11).x);
  assert.notEqual(paintedBowNock(a,10).y,paintedBowNock(a,11).y);
});

test('hero pivots nock, arrow axis and length together around the painted grip', () => {
  for (const [dir,angle] of [[1,-.55],[1,.40],[-1,2.65],[-1,-2.38]]) {
    const actor={x:320,y:500};
    const b=bowLaunchFor(actor,'hero',dir,angle,1);
    const h=heroHandPoint('archer',actor.x,actor.y,dir), n=paintedBowNock(b);
    close(n.x+Math.cos(angle)*BOW_NOCK_PULL,h.x);
    close(n.y+Math.sin(angle)*BOW_NOCK_PULL,h.y);
    close(n.angle,angle);
    assert.equal(n.length,17);
  }
});

test('actual enemy bow and Sayo/veteran volley keep original combat spawn, with replay launch snapshot', () => {
  const w=new BattleWorld(STAGES[0],createInitialSave());
  w.state='playing';w.enemies=[];w.rifts=[];
  w.spawnEnemy('archer',600,800);
  const red=w.enemies[0], others=w.allies; w.allies=[];
  red.atkTimer=0;w.player.x=470;w.player.y=855;
  w.updateEnemies(0,new Map());
  let arrow=w.projectiles[0];
  assert.equal(arrow.kind,'enemy_arrow'); assert.equal(arrow.x,600); assert.equal(arrow.y,788);
  close(arrow.vx,300*(-130)/Math.hypot(130,55));
  close(arrow.vy,300*55/Math.hypot(130,55));
  assert.equal(arrow.bowLaunch.dir,-1);
  assert.equal(red.bowShotDir,-1);
  const after=captureBattleView(w);
  assert.deepEqual(after.projectiles[0].bowLaunch,arrow.bowLaunch);
  assert.notEqual(after.projectiles[0].bowLaunch,arrow.bowLaunch);
  const ring=new BattleReplay();ring.record(w,.04,true);
  assert.deepEqual(replaySceneAt(ring.frames(),0).projectiles[0].bowLaunch,arrow.bowLaunch);

  for (const volley of ['sayo','veteran']) {
    w.projectiles=[];
    const a=volley==='sayo'?others.find(u=>u.id==='sayo'):others.find(u=>u.isPeer&&u.weapon==='bow');
    Object.assign(a,{x:470,y:855,survived:8,skillTimer:0,facingAngle:0});
    assert.ok(w.tryAllySkill(a,red,Math.hypot(130,55)));
    assert.equal(a.attackMotion.key,'bow');
    assert.equal(a.attackMotion.target,null,'showing the release cell cannot fire a second attack');
    const count=volley==='sayo'?3:2;
    assert.equal(w.projectiles.length,count);
    for (const p of w.projectiles) {
      assert.equal(p.x,a.x);assert.equal(p.y,a.y-10);
      close(Math.hypot(p.vx,p.vy),410);
      assert.equal(p.bowLaunch.style,'ally');
    }
    w.advanceAllyAttack(a,.12);
    assert.equal(w.projectiles.length,count);
  }
});

test('renderer draws measured arrow from its tail, and manifest includes the module', async () => {
  const [renderer,worker] = await Promise.all(['../js/renderer.js','../sw-assets.js'].map(name=>readFile(new URL(name,import.meta.url),'utf8')));
  assert.match(renderer,/ctx\.translate\(f\.x, f\.y\);\s*ctx\.rotate\(f\.angle\)/);
  assert.match(renderer,/ctx\.moveTo\(0, 0\); ctx\.lineTo\(tip - 2, 0\)/);
  assert.match(worker,/js\/bow-visual\.js/);
});
