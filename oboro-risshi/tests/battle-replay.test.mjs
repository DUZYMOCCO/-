import test from 'node:test';
import assert from 'node:assert/strict';
import {BattleReplay, captureBattleView, replaySceneAt, replayAllies, REPLAY_MAX_FRAMES} from '../js/battle-replay.js?v=13';

function battle() {
  return {
    player: {x:0,y:0,slashAnim:.1}, stage:{id:1}, stats:{rank:{},harmony:{}}, time:0, camX:0,camY:0,
    allies:[{id:'ally',name:'test',alive:true,isPeer:true,x:10,y:20,appearance:{role:'archer',tile:10,variant:0},attackMotion:{key:'bow',elapsed:.13,dir:1,target:{secret:true}}}],
    enemies:[], pillars:[], rifts:[], projectiles:[{x:12,y:13,vx:1,owner:{hurtFlash:.2,hidden:1}}],
  };
}

test('replay caps time/data and never retains simulation actors as effect owners', () => {
  const w = battle(), replay = new BattleReplay();
  for (let i=0;i<2400;i++) replay.record(w,1/60);
  const frames = replay.frames();
  assert.ok(frames.length <= REPLAY_MAX_FRAMES && frames.length > 225);
  assert.ok(frames.at(-1).at-frames[0].at <=10);
  const f = frames.at(-1).view;
  assert.notEqual(f.allies[0],w.allies[0]);
  assert.deepEqual(f.projectiles[0].owner,{hurtFlash:.2});
  assert.equal(f.allies[0].attackMotion.target,undefined);
  assert.notEqual(f.allies[0].appearance,w.allies[0].appearance);
  assert.deepEqual(f.allies[0].appearance,{role:'archer',tile:10,variant:0});
  assert.deepEqual(f.consumeDecals(),[]);
});

test('deterministic scrubbing interpolates positions and preserves discrete poses and effects', () => {
  const w = battle();
  const f1 = {at:4,view:captureBattleView(w)};
  w.allies[0].x=30;
  w.projectiles=[];
  w.allies[0].attackMotion.elapsed=.19;
  const f2 = {at:5,view:captureBattleView(w)};
  w.allies[0].alive=false;
  const f3 = {at:6,view:captureBattleView(w)};
  const frames = [f1,f2,f3];
  assert.deepEqual([...replayAllies(frames)],[['ally','test']]);
  const half = replaySceneAt(frames,.5,'ally');
  assert.equal(half.camX,20);
  assert.equal(half.camY,-14);
  assert.equal(half.replayFocus,true);
  assert.equal(replaySceneAt(frames,.5).replayFocus,undefined);
  assert.equal(half.allies[0].attackMotion.elapsed,.13);
  assert.equal(half.projectiles.length,1);
  assert.equal(replaySceneAt(frames,1,'ally').projectiles.length,0);
  assert.equal(replaySceneAt(frames,2,'ally').camX,30);
  assert.deepEqual(replaySceneAt(frames,.5,'ally'),half);
});
