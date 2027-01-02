import test from 'node:test';
import assert from 'node:assert/strict';
import {BattleWorld} from '../js/world.js?v=48';
import {STAGES} from '../js/data.js';
import {createInitialSave,createRecruitPeer,normalizeSave,peerDetailInfo,drawRecruitCandidates,selectRecruitCandidate,resolveRosterAfterBattle} from '../js/rules.js?v=42';

test('specialty covers four options, legacy maps stable, candidates and advancement preserve it',()=>{
 const old=createInitialSave();
 const records=old.roster.map(({soldierWeapon,...p})=>p);
 const migrated=normalizeSave({...old,roster:records});
 assert.deepEqual(migrated.roster.map(p=>p.soldierWeapon),records.map(p=>p.weapon==='katana'?'sword':p.weapon==='spear'?'spear':undefined));
 const fresh=createInitialSave();
 assert.deepEqual(new Set(fresh.roster.map(p=>p.soldierWeapon).filter(Boolean)),new Set(['sword','axe','hammer','spear']));
 for(let seed=1;seed<=12;seed++) {
   assert.equal(createRecruitPeer(new Set(),seed,{weapon:'katana',gender:'male'}).soldierWeapon,
     createRecruitPeer(new Set(),seed,{weapon:'katana',gender:'female'}).soldierWeapon);
 }
 const empty=normalizeSave({...fresh,roster:[],recruitOffers:[]});
 const offer=empty.recruitOffers[0];
 const drawn=drawRecruitCandidates(empty,offer.id,offer.draw).save;
 const confirmed=normalizeSave(JSON.parse(JSON.stringify(drawn)));
 const candidate=confirmed.recruitOffers[0].candidates[0];
 assert.ok(['axe','hammer'].includes(candidate.soldierWeapon));
 assert.equal(peerDetailInfo(candidate).weaponLabel,candidate.soldierWeapon==='axe'?'斧':'ハンマー');
 const chosen=selectRecruitCandidate(confirmed,candidate.id).save;
 const advanced=resolveRosterAfterBattle(chosen.roster,{[candidate.id]:{alive:true}}).roster.find(p=>p.id===candidate.id);
 assert.equal(advanced.soldierWeapon,candidate.soldierWeapon);
 assert.equal(advanced.weapon,candidate.weapon);
});

test('actual ally AI starts and times heavy single hits; targets can leave range and hit interruption cancels',()=>{
 const w=new BattleWorld(STAGES[0],createInitialSave());
 w.state='playing';
 const [axe,hammer]=['axe','hammer'].map(id=>w.allies.find(a=>a.isPeer&&a.soldierWeapon===id));
 w.allies=[axe,hammer];
 w.rifts=[];
 for(const [i,a] of w.allies.entries()) Object.assign(a,{x:900,y:700+i*200,skillTimer:99,atkTimer:0});
 const target=(a,id)=>({id,typeId:'ashigaru',alive:true,x:a.x+22,y:a.y,hp:100,maxHp:100,ward:0,radius:12,kbX:0,kbY:0});
 const ea=target(axe,'enemy-a'),eh=target(hammer,'enemy-h');
 w.enemies=[ea,eh];
 w.updateAllies(.02,new Map());
 assert.equal(axe.meleeWeaponContact,.21);
 assert.equal(hammer.meleeWeaponContact,.34);
 assert.ok(hammer.atkTimer>axe.atkTimer);
 assert.equal(ea.hp,100);assert.equal(eh.hp,100);
 w.updateAllies(.22,new Map());
 assert.ok(ea.hp<100);assert.equal(eh.hp,100);
 w.updateAllies(.14,new Map());
 assert.ok(100-eh.hp>100-ea.hp);
 assert.equal(w.classMeritBreakdown().landed,0);
 const arm=(a,e)=>{a.meleeWeaponTime=0;a.atkTimer=0;return w.startAllySpecialtyAttack(a,e,a.atk);};
 assert.ok(arm(axe,ea));const hp=ea.hp;ea.x+=140;w.advanceAllySpecialtyAttack(axe,.24);assert.equal(ea.hp,hp);
 assert.ok(arm(hammer,eh));const hh=eh.hp;w.startImpactReaction(hammer,9,0,75);w.advanceAllySpecialtyAttack(hammer,.4);assert.equal(eh.hp,hh);
});

test('a fresh run shuffles fixed specialties without changing identities, class counts, or reloads',()=>{
 const one=createInitialSave('soldier',1952), two=createInitialSave('soldier',6663);
 const fixed=s=>s.roster.map(p=>p.soldierWeapon);
 assert.notDeepEqual(fixed(one),fixed(two));
 assert.deepEqual(fixed(one).sort(),fixed(two).sort());
 assert.deepEqual(one.roster.map(p=>p.id),two.roster.map(p=>p.id));
 assert.deepEqual(fixed(normalizeSave(JSON.parse(JSON.stringify(one)))),fixed(one));
 assert.deepEqual(fixed(normalizeSave(JSON.parse(JSON.stringify(two)))),fixed(two));
 assert.deepEqual(fixed(createInitialSave('soldier',1952)),fixed(one));
});
