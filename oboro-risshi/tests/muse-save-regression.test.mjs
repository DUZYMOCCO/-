import test from 'node:test';
import assert from 'node:assert/strict';
import { STAGES, ROSTER_SIZE } from '../js/data.js';
import { computeStageReward, createInitialSave, normalizeSave, drawRecruitCandidates, selectRecruitCandidate } from '../js/rules.js?v=44';
import { BattleWorld } from '../js/world.js?v=50';

test('confirmed casualties after a clear reload as vacancies until a recruit is explicitly chosen', ()=>{
 const old=createInitialSave('shinobi');
 const peerOutcomes=Object.fromEntries(old.roster.map(p=>[p.id,{alive:false}]));
 const {nextSave}=computeStageReward({save:old,stage:STAGES[0],won:true,peerOutcomes,battleMerit:0});
 assert.equal(nextSave.roster.length,0);
 assert.equal(nextSave.recruitOffers.length,ROSTER_SIZE);
 const saved=normalizeSave(JSON.parse(JSON.stringify(nextSave)));
 assert.deepEqual(saved.roster,[]);
 assert.deepEqual(saved.recruitOffers,nextSave.recruitOffers);
 const stage=new BattleWorld(STAGES[0],saved);
 assert.equal(stage.allies.filter(a=>a.isPeer).length,0);
 assert.ok(stage.allies.some(a=>a.isStoryNpc || a.isRecruit),'story and temporary aid remain playable');
 const offer=saved.recruitOffers[0];
 const drawn=drawRecruitCandidates(saved,offer.id,offer.draw);
 assert.equal(drawn.ok,true);
 assert.equal(drawn.save.roster.length,0);
 assert.deepEqual(drawn.save.materials,saved.materials);
 const id=drawn.save.recruitOffers[0].candidates[0].id;
 const chosen=selectRecruitCandidate(drawn.save,id);
 assert.equal(chosen.ok,true);
 const reload=normalizeSave(JSON.parse(JSON.stringify(chosen.save)));
 assert.deepEqual(reload.roster.map(p=>p.id),[id]);
 assert.equal(reload.recruitOffers.length,ROSTER_SIZE-1);
});

test('ancient saves missing the roster retain migration; explicitly empty ones keep all vacancies',()=>{
 const ancient={version:1,merit:258};
 assert.equal(normalizeSave(ancient).roster.length,ROSTER_SIZE);
 const now=normalizeSave({...ancient,roster:[]});
 assert.equal(now.roster.length,0);
 assert.equal(now.merit,258);
 assert.equal(now.recruitOffers.length,ROSTER_SIZE);
});
