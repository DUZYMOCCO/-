import test from 'node:test';
import assert from 'node:assert/strict';
import { assignRosterPortraits, recruitFaceKey, paintedFaceAge, recruitPortraitAsset, portraitEarring } from '../js/recruit-portrait.js?v=20';
import { createInitialSave, createRecruitPeer, drawRecruitCandidates, normalizeSave,
  recruitFaceAlreadyOwned, selectRecruitCandidate, RESERVE_DRAW_ID } from '../js/rules.js?v=89';

const male=(id,tile,variant=0)=>{
  const unit=createRecruitPeer(new Set(), Number(id), {weapon:'katana',name:'同名でない'+id,gender:'male'});
  return {...unit,recruitStyle:'balanced',appearance:{role:'soldier',tile,variant}};
};

test('birth of a different ear variant never allows the same face to join the active or reserve roster',()=>{
  const save=createInitialSave();
  save.roster=save.roster.slice(0,10);
  save.reserveRoster=[male(911,16,0)];
  const candidate=male(912,16,2);
  save.recruitOffers=[{id:'vac_dup',candidates:[candidate],revealed:true,draw:0}];
  assert.equal(recruitFaceKey(candidate),'soldier:16');
  assert.ok(recruitFaceAlreadyOwned(save,candidate));
  const rejected=selectRecruitCandidate(save,candidate.id);
  assert.equal(rejected.reason,'duplicate_face');
  assert.equal(rejected.save,save);
  save.reserveOffer={id:RESERVE_DRAW_ID,candidates:[candidate],revealed:true,draw:0};
  save.recruitOffers=[];
  assert.equal(selectRecruitCandidate(save,candidate.id).reason,'duplicate_face');
  save.reserveOffer=null;
  save.rescuedWarriors=[candidate];
  assert.equal(selectRecruitCandidate(save,candidate.id).reason,'duplicate_face');
  assert.deepEqual(save.rescuedWarriors,[candidate]);
});

test('older parties including matching faces reload untouched, while new draws prefer genuinely different faces',()=>{
  const src=createInitialSave();
  src.roster=[male(921,16,0),male(922,16,2),...src.roster.slice(2,8)];
  const normalized=normalizeSave(src);
  assert.deepEqual(normalized.roster.slice(0,2).map(p=>p.appearance),src.roster.slice(0,2).map(p=>p.appearance));
  let state=normalized;
  for(let i=0;i<6;i++){
    const roll=drawRecruitCandidates(state,RESERVE_DRAW_ID,0);
    assert.ok(roll.ok);
    const first=roll.offer.candidates.find(p=>!recruitFaceAlreadyOwned(state,p));
    assert.ok(first);
    const hired=selectRecruitCandidate(roll.save,first.id);
    assert.ok(hired.ok&&hired.toReserve);
    state=hired.save;
  }
  assert.equal(new Set(state.reserveRoster.map(recruitFaceKey)).size,6);
});

test('young recruit portraits are reachable and have roster ages without altering a veteran’s saved look',()=>{
  const ages=new Set(), opts=new Set();
  for (const [weapon,gender] of [['katana','male'],['katana','female'],['bow','male'],['bow','female'],['talisman','male'],['talisman','female'],['kunai','male'],['shuriken','female']]) {
    for(let i=0;i<150;i++) {
      const [peer]=assignRosterPortraits([{id:weapon+gender+i,weapon,gender,recruitStyle:'balanced'}]);
      const age=paintedFaceAge(peer.appearance);
      if(age) {ages.add(age);opts.add(recruitFaceKey(peer));}
    }
  }
  assert.ok(ages.has(15)&&ages.has(16)&&ages.has(17));
  assert.ok(opts.has('shinobi:1')&&opts.has('shinobi:2')&&opts.has('kunoichi:5'));
  assert.ok([...opts].length>=10);
});

test('all four idol-style recruits can roll and use independent full paintings',()=>{
  const keys=new Set();
  for (const weapon of ['katana','bow','kunai']) {
    for(let i=0;i<150;i++) {
      const [peer]=assignRosterPortraits([{id:'idol'+weapon+i,weapon,gender:'female',recruitStyle:'balanced'}]);
      const p=peer.appearance;
      if(recruitPortraitAsset(p).file!=='recruits-idol-v1.webp')continue;
      keys.add(recruitFaceKey(peer));
      assert.ok([18,19,20].includes(paintedFaceAge(p)));
      assert.equal(p.variant,0);
      assert.equal(portraitEarring({...p,variant:2}),null);
    }
  }
  assert.deepEqual([...keys].sort(),['archer:21','kunoichi:6','soldier:21','soldier:22']);
});
