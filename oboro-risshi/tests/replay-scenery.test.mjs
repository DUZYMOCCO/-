import test from 'node:test';
import assert from 'node:assert/strict';
import {ReplayScenery, sceneryLayout} from '../js/replay-scenery.js?v=14';

test('parallax remains bounded at map edges, with a clear middle 85% and reduced-motion static art', () => {
  for (const [width,height] of [[390,844],[844,390],[1366,768]]) {
    const a = sceneryLayout(width,height,0,0), b = sceneryLayout(width,height,2600,1700);
    for (const {far,left,right} of [a,b]) {
      assert.ok(far.x < 0 && far.x+far.w > width);
      assert.ok(left.x+left.w <= width*.075+1e-7);
      assert.ok(right.x >= width*.925);
      assert.ok(left.y > height*.71 && right.y > height*.71);
    }
    assert.ok(Math.abs(a.far.x-b.far.x) < width*.035);
    const travel = sceneryLayout(width,height,160,0);
    assert.ok(Math.abs(travel.far.x-a.far.x) >= width*.02);
    assert.ok(Math.max(Math.abs(travel.left.x-a.left.x), Math.abs(travel.right.x-a.right.x)) >= width*.04);
    assert.deepEqual(sceneryLayout(width,height,0,0,true),sceneryLayout(width,height,2600,1700,true));
  }
});

test('live play, other stages and A/B off do not request scenery assets', () => {
  const loads=[];
  globalThis.Image = class {set src(value) { loads.push(value); }};
  const nullCtx = {save(){},setTransform(){},restore(){}};
  const enabled = new ReplayScenery(true);
  enabled.draw(nullCtx,{stage:{id:1}},390,844,1,false);
  enabled.draw(nullCtx,{stage:{id:2},replayPlayback:true},390,844,1,false);
  new ReplayScenery(false).draw(nullCtx,{stage:{id:1},replayPlayback:true},390,844,1,false);
  assert.deepEqual(loads,[]);
  enabled.draw(nullCtx,{stage:{id:1},replayPlayback:true},390,844,1,false);
  enabled.draw(nullCtx,{stage:{id:1},replayPlayback:true},390,844,1,false);
  assert.equal(loads.length,3);
  delete globalThis.Image;
});
