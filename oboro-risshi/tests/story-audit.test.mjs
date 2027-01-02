import test from 'node:test';
import assert from 'node:assert/strict';
import { MAP_NODES, getLocationScene, createInitialStory, applyStoryAction, normalizeStory, evaluateEnding } from '../js/story.js';
import { STAGES } from '../js/data.js';
import { buildStageForTime } from '../js/rules.js';

const fresh = () => ({ story: createInitialStory(), skills: {}, merit: 0, points: 0, clearedStages: [] });
function actions(s, node, time) {
  assert.ok(s.story.unlockedNodes.includes(node), 'normal travel never enters a locked node');
  return getLocationScene(node, time, s).actions;
}
function step(s, node, time, id, opts = {}) {
  const a = actions(s, node, time).find(x => x.id === id);
  assert.ok(a, 'missing normal UI action ' + [node,time,id]);
  return applyStoryAction(s, { ...a, ...opts });
}
const atForge = () => step(step(fresh(),'katsura','day','evacuate'),'kaido','day','ask_lord');
test('travel, testimony and training points cannot be farmed by revisiting or reloading; first discovery still pays', () => {
  let s = atForge();
  assert.equal(s.merit, 100); assert.equal(s.points, 1);
  const original = s;
  delete s.story.paidActions; // simulate previous public save
  for (let n=0;n<4;n++) s=step(s,'kaido','day','ask_lord');
  s=step(s,'kaido','day','detour'); // nothing newly learned or opened
  assert.equal(s.merit, original.merit); assert.equal(s.points,1);
  s=step(s,'kaji','day','pass'); assert.equal(s.merit,125);
  s=step(s,'kaji','day','pass'); assert.equal(s.merit,125);
  s=step(s,'kaido','night','observe'); assert.equal(s.merit,180);
  assert.ok(s.story.paidActions.includes('kaido:night:observe'));
});
test('burning and purification are irreversible across both visits and a stale UI callback', () => {
  const s=atForge(), purify=actions(s,'kaji','night').find(a=>a.id==='purify'), burn=actions(s,'kaji','day').find(a=>a.id==='burn');
  for(const [first,stale,visible] of [[burn,purify,'burnedFurnace'],[purify,burn,'furnacePurified']]) {
    let visit=applyStoryAction(s,first);
    for(const t of ['day','night']) assert.ok(actions(visit,'kaji',t).every(a=>a.id!=='purify' && a.id!=='burn'));
    assert.deepEqual(applyStoryAction(visit,stale),visit);
    assert.ok(visit.story.flags[visible]); assert.ok(visit.story.unlockedNodes.includes('rashomon'));
    if(first===burn) {
      visit=step(visit,'kaji','night','hear_mio');
      assert.ok(visit.story.clues.includes('mio_confession')); assert.ok(!visit.story.clues.includes('furnace_truth'));
      assert.ok(actions(visit,'kaji','night').find(a=>a.id==='battle').clues==null);
    }
  }
  const old=normalizeStory({ ...s.story,flags:{burnedFurnace:true,furnacePurified:true,mioConfessed:true},clues:['mio_confession'] });
  assert.ok(old.flags.burnedFurnace && !old.flags.furnacePurified); assert.ok(old.clues.includes('mio_confession'));
});
test('four endings through actual offered routes; peaceful route stays open without a victory; force requires palace victory', () => {
  let s=atForge(); s=step(s,'kaji','night','purify'); s=step(s,'rashomon','day','waterway');
  assert.deepEqual(s.clearedStages, []);
  const endings = () => actions(s,'oborokyo','day').filter(a=>a.kind==='ending').map(a=>evaluateEnding(s,a.stance).id);
  assert.deepEqual(endings(), ['noisy_dawn','quiet_blind','rashomon_embers']);
  assert.notEqual(evaluateEnding(s,'iron').id,'iron_age');
  s=step(s,'oborokyo','night','final_battle',{wonAt:'oborokyo'});
  assert.equal(s.story.foughtMainBattles,1); assert.ok(endings().includes('iron_age'));
  s=step(s,'oborokyo','day','final_battle',{wonAt:'oborokyo'}); assert.equal(s.story.foughtMainBattles,1);
  const migrated=normalizeStory({},[1,2,2,3]); assert.equal(migrated.foughtMainBattles,3);
  assert.equal(evaluateEnding({...fresh(),story:migrated}).id,'iron_age');
});
test('all five locations keep humans by day and yokai by night',()=>{
  const army=['ashigaru','spearman','archer','samurai_captain'];
  for(const n of MAP_NODES){
    const base=STAGES.find(s=>s.id===n.stageId);
    for(const t of ['day','night']) {
      const spawns=buildStageForTime(base,t).waves.flatMap(w=>w.spawns);
      assert.ok(spawns.length>0);
      assert.ok(spawns.every(s=>army.includes(s.type)===(t==='day')), n.id+' '+t);
    }
  }
});
