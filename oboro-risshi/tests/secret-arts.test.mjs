import test from 'node:test';
import assert from 'node:assert/strict';
import { BRANCHES } from '../js/branch-pose.js?v=71';
import {
  SECRET_ART_MATERIAL, SECRET_ART_MATERIAL_NAME, SECRET_ARTS, activeSecretArt,
  chooseSecretArt, normalizeSecretArt, secretArtForTrigger, secretArtOption,
} from '../js/secret-arts.js?v=1';

const hero={type:'hero'};
const peer=(peerId)=>({type:'peer',peerId});
const deepFreeze=obj=>{
  if(obj&&typeof obj==='object'&&!Object.isFrozen(obj)){
    Object.freeze(obj);
    for(const part of Object.values(obj))deepFreeze(part);
  }
  return obj;
};

test('all nine real branch ids have a unique, bounded, named secret art',()=>{
  assert.deepEqual(Object.keys(SECRET_ARTS).sort(),Object.keys(BRANCHES).sort());
  const recipes=Object.values(SECRET_ARTS);
  assert.equal(new Set(recipes.map(r=>r.id)).size,9);
  assert.equal(new Set(recipes.map(r=>r.name)).size,9);
  for(const [key,r] of Object.entries(SECRET_ARTS)){
    assert.equal(r.branchId,key);
    assert.equal(r.classId,BRANCHES[key].job);
    assert.ok(Object.isFrozen(r)&&Object.isFrozen(r.effect));
    assert.ok(r.effect.cooldown>=8&&r.effect.cooldown<=16);
    if(r.effect.radius)assert.ok(r.effect.radius<=130);
    if(r.effect.targets)assert.ok(r.effect.targets>=2&&r.effect.targets<=5);
  }
});

test('any earned branch can master its own art without another progression grind',()=>{
  for(const r of Object.values(SECRET_ARTS)){
    const save=deepFreeze({heroClass:r.classId,specialization:r.branchId,
      materials:{[SECRET_ART_MATERIAL]:2,iron:16},story:{day:4},roster:[]});
    const menu=secretArtOption(save);
    assert.equal(menu.id,r.id);
    assert.equal(menu.classId,r.classId);
    assert.equal(menu.branchId,r.branchId);
    assert.equal(menu.count,2);
    assert.equal(menu.materialName,SECRET_ART_MATERIAL_NAME);
    assert.equal(menu.required,1);
    assert.equal(menu.eligible,true);
    const out=chooseSecretArt(save,hero,menu.id);
    assert.equal(out.ok,true);
    assert.equal(out.save.secretArt,r.id);
    assert.equal(out.save.specialization,r.branchId);
    assert.equal(out.save.materials.secretSeal,1);
    assert.equal(out.save.materials.iron,16);
    assert.equal(out.save.story,save.story);
    assert.equal(out.save.roster,save.roster);
    const reload=JSON.parse(JSON.stringify(out.save));
    assert.equal(activeSecretArt(reload,r.classId),r);
    assert.deepEqual(normalizeSecretArt(reload,r.classId),{secretArt:r.id});
    assert.equal(secretArtOption(reload).isMastered,true);
    assert.deepEqual(chooseSecretArt(reload,hero,r.id),{ok:false,save:reload,reason:'locked'});
    assert.equal(reload.materials.secretSeal,1);
  }
});

test('one shared seal is consumed atomically for only the selected existing colleague',()=>{
  const a={id:'a',weapon:'bow',specialization:'marksman',portrait:{tile:3}};
  const b={id:'b',weapon:'kunai',specialization:'trap',equipment:{waist:'pouch'}};
  const save=deepFreeze({heroClass:'caster',specialization:'heal',materials:{secretSeal:1},roster:[a,b],merit:92});
  assert.equal(secretArtOption(save,peer('b')).id,'shadowMine');
  const tx=chooseSecretArt(save,peer('b'),'shadowMine');
  assert.equal(tx.ok,true);
  assert.equal(tx.save.secretArt,undefined);
  assert.equal(tx.save.roster[0],a);
  assert.equal(tx.save.roster[1].secretArt,'shadowMine');
  assert.equal(tx.save.roster[1].equipment,b.equipment);
  assert.equal(tx.save.materials.secretSeal,0);
  assert.equal(tx.save.merit,92);
  assert.equal(save.materials.secretSeal,1);
  assert.equal(b.secretArt,undefined);
  assert.equal(activeSecretArt(JSON.parse(JSON.stringify(tx.save.roster[1])),'shinobi')?.id,'shadowMine');
  assert.deepEqual(chooseSecretArt(tx.save,peer('b'),'shadowMine'),{ok:false,save:tx.save,reason:'locked'});
  assert.deepEqual(chooseSecretArt(tx.save,hero,'returningSpring'),{ok:false,save:tx.save,reason:'material'});
});

test('unearned, wrong class, missing, malformed, and ambiguous cases never consume material',()=>{
  const old={roster:[{id:'soldier',weapon:'katana'},{id:'named',weapon:'bow',isStoryNpc:true,specialization:'volley'},
    {id:'dup',weapon:'bow',specialization:'volley'},{id:'dup',weapon:'bow',specialization:'volley'}]};
  const probes=[
    [old,hero,'crimsonSweep','branch'],
    [old,peer('soldier'),'crimsonSweep','branch'],
    [old,peer('named'),'craneFan','invalid_target'],
    [old,peer('dup'),'craneFan','invalid_target'],
    [old,peer('missing'),'craneFan','invalid_target'],
    [{heroClass:'archer',specialization:'guard',materials:{secretSeal:5}},hero,'ironBastion','branch'],
    [{heroClass:'archer',specialization:'marksman',materials:{secretSeal:5}},hero,'craneFan','class'],
    [{heroClass:'archer',specialization:'marksman',materials:{secretSeal:0}},hero,'piercingMoon','material'],
    [{heroClass:'archer',specialization:'marksman',materials:{secretSeal:Infinity}},hero,'piercingMoon','material'],
    [{heroClass:'archer',specialization:'marksman',materials:{secretSeal:-1}},hero,'piercingMoon','material'],
    [{heroClass:'archer',specialization:'marksman',materials:{secretSeal:.9}},hero,'piercingMoon','material'],
  ];
  for(const [save,target,id,reason] of probes){
    deepFreeze(save);
    const result=chooseSecretArt(save,target,id);
    assert.deepEqual(result,{ok:false,save,reason});
    assert.equal(result.save,save);
  }
  for(const corrupt of [{},{secretArt:'crimsonSweep'},
    {specialization:'__proto__',secretArt:'crimsonSweep'},
    {specialization:'assault',secretArt:'other'},
    {specialization:'guard',secretArt:'crimsonSweep'}]){
    assert.equal(activeSecretArt(corrupt,'soldier'),null);
    assert.deepEqual(normalizeSecretArt(corrupt,'soldier'),{});
  }
});

test('world trigger hint is quiet for all ordinary, unearned or cooldown-blocked events',()=>{
  for(const art of Object.values(SECRET_ARTS)){
    const record={specialization:art.branchId,secretArt:art.id};
    assert.equal(secretArtForTrigger(record,art.classId,art.trigger,12,13),null);
    assert.equal(secretArtForTrigger(record,art.classId,art.trigger,13,13),art);
    assert.equal(secretArtForTrigger(record,art.classId,art.trigger,13,Infinity),null);
    assert.equal(secretArtForTrigger(record,art.classId,art.trigger,NaN,0),null);
    assert.equal(secretArtForTrigger(record,art.classId,'unrelated',90),null);
    assert.equal(secretArtForTrigger(record,'not-a-class',art.trigger,90),null);
    assert.equal(secretArtForTrigger({...record,secretArt:null},art.classId,art.trigger,90),null);
  }
});
