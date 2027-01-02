import test from 'node:test';
import assert from 'node:assert/strict';
import {STAGES} from '../js/data.js?v=13';
import {BattleWorld} from '../js/world.js?v=43';
import {createInitialSave} from '../js/rules.js?v=39';
import {HERO_CLASSES,canEquipGear} from '../js/gear.js?v=5';
import {ninjaThrowHand,ninjaThrowVisual} from '../js/ninja-player.js?v=1';
import {captureBattleView} from '../js/battle-replay.js?v=33';
import {gaitActorFor} from '../js/gait.js?v=10';

const eps=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,`${a} vs ${b}`);
const TEST_X=600,TEST_Y=820;
const start=(job='shinobi')=>{
 const w=new BattleWorld(STAGES[0],createInitialSave(job));w.state='playing';
 w.player.x=w.camX=TEST_X;w.player.y=w.camY=TEST_Y;
 w.player.facingAngle=0;w.player.facingX=1;
 w.pillars=[];w.enemies=[];w.rifts=[];w.allies=[];
 return w;
};
const foe=(w,dx,dy)=>{
 w.spawnEnemy('ashigaru',TEST_X+dx,TEST_Y+dy);
 return Object.assign(w.enemies.at(-1),{x:TEST_X+dx,y:TEST_Y+dy,hp:100,maxHp:100,alive:true,kbX:0,kbY:0});
};
const shoot=w=>{assert.equal(w.triggerSlash(),true);w.updatePlayer(.07);return w.projectiles[0];};

test('stationary shinobi acquires and hits in all four directions; all facing types miss along the directed axis when there is no target',()=>{
 for(const [x,y] of [[1,0],[-1,0],[0,1],[0,-1]]){
  const w=start(),e=foe(w,x*120,y*120);
  const p=shoot(w);
  eps(p.vx/p.speed,x);eps(p.vy/p.speed,y);
  for(let i=0;i<15;i++)w.updateProjectiles(1/30);
  assert.ok(e.hp<100);
  const miss=start();miss.player.facingAngle=Math.atan2(y,x);
  const arrow=shoot(miss);eps(arrow.vx/arrow.speed,x);eps(arrow.vy/arrow.speed,y);
  for(let i=0;i<17;i++)miss.updateProjectiles(1/30);
  assert.equal(miss.projectiles.length,0);
 }
});

test('shuriken locks the closest valid enemy behind/sideways without changing the movement input, speed, or facing for walking',()=>{
 for (const [mx,my,ex,ey] of [[1,0,-90,0],[0,1,0,-90],[0,-1,90,0],[-1,0,0,90]]) {
  const w=start(),nearest=foe(w,ex,ey),other=foe(w,mx*150,my*150);
  w.input.mx=mx;w.input.my=my;
  const speed=w.stats.moveSpeed;
  assert.ok(w.triggerSlash());
  assert.equal(w.player.pendingRelease.target.id,nearest.id);
  assert.deepEqual(w.player.ninjaAim,{x:nearest.x,y:nearest.y});
  w.updatePlayer(.07);
  const pr=w.projectiles[0], d=Math.hypot(nearest.x-pr.x,nearest.y-pr.y);
  eps(w.player.vx,mx*speed);eps(w.player.vy,my*speed);
  eps(w.player.x-TEST_X,mx*speed*.07);eps(w.player.y-TEST_Y,my*speed*.07);
  eps(pr.vx/pr.speed,(nearest.x-pr.x)/d);eps(pr.vy/pr.speed,(nearest.y-pr.y)/d);
  assert.equal(w.input.mx,mx);assert.equal(w.input.my,my);
  assert.equal(w.player.facingAngle,Math.atan2(my,mx));
  if(Math.abs(pr.vx/pr.speed)>.08)assert.equal(w.player.facingX,Math.sign(pr.vx));
  assert.equal(w.player.facingX,pr.ninjaLaunch.dir);
  for(let step=0;step<10;step++)w.updateProjectiles(1/30);
  assert.ok(nearest.hp<100);assert.equal(other.hp,100);
 }
});

test('shuriken excludes occluded, dead, offscreen, out-of-range and off-map targets and breaks ties by stable id',()=>{
 const screened=start();screened.input.viewHalfW=52;foe(screened,63,0);
 const visible=foe(screened,0,-150);screened.input.viewHalfH=190;
 assert.ok(screened.triggerSlash());assert.equal(screened.player.pendingRelease.target.id,visible.id);
 const blocked=start(),cover=foe(blocked,130,0),open=foe(blocked,-175,0);
 blocked.pillars=[{x:670,y:820,r:22}];
 assert.ok(blocked.triggerSlash());assert.equal(blocked.player.pendingRelease.target.id,open.id);
 assert.notEqual(blocked.player.pendingRelease.target.id,cover.id);
 const escaping=start(),e=foe(escaping,225,0);shoot(escaping);
 for(let i=0;i<30;i++)escaping.updateProjectiles(1/30);
 assert.equal(e.hp,100,'outside throw range and hit radius');
 const w=start(),dead=foe(w,22,0),a=foe(w,-95,0),b=foe(w,95,0);
 dead.alive=false;a.id='z';b.id='a';w.input.mx=-1;
 w.enemies.reverse();
 assert.ok(w.triggerSlash());assert.equal(w.player.pendingRelease.target,b);
 const edge=start();edge.player.x=edge.camX=10;
 foe(edge,-630,0);
 const inBounds=foe(edge,-515,0);
 assert.ok(edge.triggerSlash());assert.equal(edge.player.pendingRelease.target,inBounds);
});

test('windup tracks the same valid target and cleanly replaces an invalid target or uses the heading fallback, never homes after release',()=>{
 const w=start(),first=foe(w,-90,0),next=foe(w,0,-130);
 w.input.mx=1;assert.ok(w.triggerSlash());assert.equal(w.player.pendingRelease.target,first);
 first.x-=10;
 w.updatePlayer(.017);assert.deepEqual(w.player.ninjaAim,{x:first.x,y:first.y});assert.equal(w.player.facingX,-1);
 first.alive=false;
 w.updatePlayer(.017);assert.equal(w.player.pendingRelease.target,next);
 assert.deepEqual(w.player.ninjaAim,{x:next.x,y:next.y});
 w.updatePlayer(.07);
 const pr=w.projectiles[0],vx=pr.vx,vy=pr.vy;
 assert.ok(vy<0 && vx<0);
 next.x+=100;w.updateProjectiles(.03);
 eps(pr.vx,vx);eps(pr.vy,vy);
 const miss=start(),vanished=foe(miss,-90,0);
 miss.input.mx=1;assert.ok(miss.triggerSlash());vanished.alive=false;miss.updatePlayer(.07);
 const q=miss.projectiles[0];eps(q.vx,q.speed);eps(q.vy,0);assert.equal(q.ninjaLaunch.dir,1);
 const empty=start();empty.input.my=-1;const p=shoot(empty);eps(p.vx,0);eps(p.vy,-p.speed);
});

test('painted hand origin appears at first displayed frame and is mirrored; it never shifts the collision',()=>{
 for(const x of [1,-1]){
  const w=start();foe(w,x*120,30);const p=shoot(w);const tx=p.x,ty=p.y;
  const h=ninjaThrowHand(tx,ty,x,true);p.life-=.05;
  const f=ninjaThrowVisual(p,true,w.player);
  eps(f.x,h.x);eps(f.y,h.y);
  eps(p.x,TEST_X);eps(p.y,TEST_Y);
  const replay=captureBattleView(w);assert.deepEqual(replay.projectiles[0].ninjaLaunch,p.ninjaLaunch);
  assert.notEqual(replay.projectiles[0].ninjaLaunch,p.ninjaLaunch);
 }
 assert.equal(gaitActorFor(start().player,true),'shinobi');
 assert.equal(gaitActorFor(start('soldier').player,true),'hero');
 assert.equal(canEquipGear('torso_iron_do',{classId:'shinobi'}),false);
});

test('utility is a weak bounded melee only for shinobi; wards and rhythmic slashes stay with the old jobs',()=>{
 const w=start(),near=foe(w,32,0),rear=foe(w,-37,0),far=foe(w,80,0);
 assert.ok(w.triggerUtility());assert.equal(w.triggerUtility(),false);
 w.updatePlayer(.065);assert.ok(near.hp<100);
 assert.equal(rear.hp,100);assert.equal(far.hp,100);
 assert.equal(w.slashes[0].ninja,true);assert.equal(w.player.bufferedSlash,null);assert.equal(w.player.slashAnim,0);
 const soldier=start('soldier');soldier.player.spirit=100;
 assert.ok(soldier.triggerUtility());assert.equal(soldier.barriers.length,1);
 const archer=start('archer');foe(archer,105,0);
 const ap=shootAfter(archer,.112);const sp=shoot(start());
 assert.ok(sp.dmg<ap.dmg);assert.ok(HERO_CLASSES.shinobi.kit.primary.range<HERO_CLASSES.archer.kit.primary.range);
 function shootAfter(w,dt){assert.ok(w.triggerSlash());w.updatePlayer(dt);return w.projectiles[0];}
});

test('smoke marks only enemies inside the displayed area, delays a real attack, and never grants invulnerability',()=>{
 const w=start();const inSmoke=foe(w,128,0),out=foe(w,129,0);
 w.player.invuln=0;assert.ok(w.triggerSecondary());assert.equal(w.player.invuln,0);
 w.updateTraps(.016);
 assert.ok(inSmoke.slowFactor<.6&&inSmoke.disruptedTimer>0&&inSmoke.smokeAffectedTimer>0);
 assert.ok(!out.disruptedTimer&&!out.smokeAffectedTimer);
 assert.equal(w.smokeClouds[0].radius,128);
 const r=captureBattleView(w);assert.equal(r.smokeClouds[0].playerControl,true);
 assert.ok(r.enemies.find(e=>e.id===inSmoke.id).smokeAffectedTimer>0);
 const userHp=w.player.hp;w.damagePlayer(5);assert.ok(w.player.hp<userHp);
 w.updateTraps(2);assert.equal(w.smokeClouds.length,0);
});

const shot=(team,kind,x,y,vx=0,vy=0)=>({id:kind,team,kind,x:TEST_X+x,y:TEST_Y+y,vx,vy,radius:5,life:2,dmg:16});
test('only hostile projectiles born inside or swept into player smoke are erased before damage, even with endpoints outside',()=>{
 const w=start();
 const inside=shot('enemy','enemy_arrow',128,0);
 const fast=shot('enemy','foxfire',-160,60,2000,0);
 const contact=shot('enemy','enemy_arrow',-160,0,800,0);
 const safe=shot('enemy','foxfire',-160,129,2000,0);
 const ally=shot('ally','arrow',0,12,50,0);
 const own={...shot('ally','shuriken',18,-26,50,0),owner:'player'};
 const allySpell=shot('ally','talisman',-144,90,1600,0);
 assert.ok(w.triggerSecondary());
 const hp=w.player.hp;
 w.projectiles.push(inside,fast,contact,safe,ally,own,allySpell);
 const initialParticles=w.particles.length;
 w.updateProjectiles(.2);
 assert.deepEqual(w.projectiles,[safe,ally,own,allySpell]);
 assert.equal(w.player.hp,hp);
 assert.equal(w.particles.length-initialParticles,9);
 const snapshot=captureBattleView(w);
 assert.equal(snapshot.smokeClouds[0].radius,128);
 assert.ok(snapshot.particles.some(p=>p.color==='#dbeafe'));
 assert.deepEqual(snapshot.projectiles.map(p=>p.kind),[safe,ally,own,allySpell].map(p=>p.kind));
});

test('overlapping fields use the first intersection, expiration is time-limited, and ally smoke does not intercept',()=>{
 const w=start();
 w.smokeClouds=[
  {x:TEST_X+120,y:TEST_Y+30,radius:128,life:1,playerControl:true},
  {x:TEST_X-35,y:TEST_Y+30,radius:128,life:1,playerControl:true},
  {x:TEST_X+350,y:TEST_Y+30,radius:65,life:1,playerControl:false},
 ];
 w.projectiles.push(shot('enemy','enemy_arrow',-200,30,400,0),shot('enemy','foxfire',350,30));
 const puffs=[];w.spawnBurst=(...p)=>puffs.push(p);
 w.updateProjectiles(.2);
 assert.equal(w.projectiles.length,1);
 assert.equal(w.projectiles[0].kind,'foxfire');
 assert.deepEqual(puffs.map(p=>p.slice(0,2)),[[TEST_X-163,TEST_Y+22]]);
 const v=start();
 v.smokeClouds=[{x:TEST_X,y:TEST_Y+90,radius:128,life:.025,playerControl:true}];
 v.projectiles.push(shot('enemy','enemy_arrow',-140,90,1000,0),shot('enemy','foxfire',-180,90,1000,0));
 const active=v.playerSmokeWindows();
 v.updateTraps(.1);
 assert.equal(v.smokeClouds.length,0);
 v.updateProjectiles(.1,active);
 assert.deepEqual(v.projectiles.map(p=>p.kind),['foxfire']);
 const expiredShot=shot('enemy','enemy_arrow',0,90,0,0);
 v.projectiles.push(expiredShot);v.updateProjectiles(.01);
 assert.ok(v.projectiles.includes(expiredShot),'expired smoke cannot absorb');
});
