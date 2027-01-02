import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {FIELD_HEADS} from '../js/recruit-head-atlas.js?v=2';
import {fieldHeadLayout,fieldHeadSlot,fieldHeadScale} from '../js/recruit-field-head.js?v=3';
import {captureBattleView} from '../js/battle-replay.js?v=35';

const roles=['soldier','archer','onmyoji','kunoichi'];
const rolesWeapon=['katana','bow','talisman','shuriken'];
const peer=(r,i,v)=>({id:'fixture-'+r+'-'+i,isPeer:true,alive:true,weapon:rolesWeapon[r],
  appearance:{role:roles[r],tile:(r===3?1:12)+i,variant:v}});
test('field portraits consume exact existing saved ID and use that same ID in replay',()=>{
  const allies=roles.flatMap((_,r)=>[0,1,2,3].map((i)=>peer(r,i,i%2)));
  const snapshot=captureBattleView({player:{},allies,enemies:[],pillars:[],rifts:[],time:0});
  assert.deepEqual(snapshot.allies.map(fieldHeadSlot),Array.from({length:16},(_,i)=>i));
  for(const [i,p] of allies.entries()){
    assert.equal(fieldHeadSlot({...p,isOfficer:true}),-1);
    assert.equal(fieldHeadSlot({...p,isStoryNpc:true}),-1);
    assert.equal(fieldHeadSlot({...p,isPeer:false}),-1);
    assert.equal(fieldHeadSlot({...p,appearance:{...p.appearance,tile:0}}),-1);
    assert.equal(fieldHeadSlot({...p,appearance:{...p.appearance,variant:2}}),-1);
    assert.equal(fieldHeadSlot({...p,weapon:'not a profession'}),-1);
    assert.equal(fieldHeadSlot({...p,appearance:{...p.appearance,variant:1}}),i);
  }
});
test('field replacement has complete calibrated frame families and contained neck/eyes',()=>{
  assert.equal(FIELD_HEADS.length,16);
  for(const [i,f] of FIELD_HEADS.entries()){
    assert.deepEqual(f.rect,[i%4*192,Math.floor(i/4)*192,192,192]);
    assert.ok([f.neck,...f.eyes].flat().every(v=>v>0&&v<1));
    assert.ok(f.eyes[1][0]>f.eyes[0][0]&&f.neck[1]>Math.max(f.eyes[0][1],f.eyes[1][1]));
  }
  for(const key of ['ally_sword','ally_spear','ally_bow','ally_kunoichi','officer_mio'])
    assert.ok(fieldHeadLayout('static',key));
  for(const key of ['sword','spear','archer','kunoichi'])
    assert.ok(fieldHeadLayout('gait',key));
  for(const key of ['sword','spear','bow','kunoichi'])
    for(let i=0;i<4;i++)assert.ok(fieldHeadLayout('strip',key,i));
  for(let i=0;i<3;i++)assert.ok(fieldHeadLayout('corpse','settled',i));
  const src=readFileSync(new URL('../sw-assets.js',import.meta.url),'utf-8');
  for(const file of ['js/recruit-head-atlas.js','js/recruit-field-head.js','assets/sprites/recruit-field-heads.webp'])
    assert.ok(src.includes(file));
});

test('each field head uses measured opaque neck skin and reuses its own foreground collar',()=>{
  assert.equal(new Set(FIELD_HEADS.map(p=>p.neck[1])).size,3);
  assert.ok(FIELD_HEADS.slice(12).every(p=>p.neck[1]<FIELD_HEADS[0].neck[1]));
  const cases=[
    ['static','ally_sword',0,67,85],['static','ally_spear',0,101,91],
    ['static','ally_kunoichi',0,78,65],['gait','archer',0,43,45],
    ['strip','sword',1,197,94],['strip','spear',2,234,102],
    ['strip','bow',1,176,89],['corpse','settled',2,64,76]
  ];
  for(const [place,key,cell,x,y] of cases){
    const l=fieldHeadLayout(place,key,cell);
    assert.deepEqual([l.x,l.y],[x,y]);
    assert.ok(l.collar.length>=6);
  }
  assert.ok(fieldHeadLayout('strip','bow',1).front.length>=5,'bow hand/arrow remains the last original foreground layer');
});

test('only selected field professions change visual head scale; kunoichi and unlisted roles remain 1:1',()=>{
  assert.equal(fieldHeadScale('soldier'),1.15);
  assert.equal(fieldHeadScale('archer'),1.13);
  assert.equal(fieldHeadScale('onmyoji'),.88);
  assert.equal(fieldHeadScale('kunoichi'),1);
  assert.equal(fieldHeadScale('shinobi'),1);
  const bow=fieldHeadLayout('strip','bow',1);
  assert.deepEqual([bow.x,bow.y],[176,89]);
  assert.ok(bow.collar&&bow.front);
});
