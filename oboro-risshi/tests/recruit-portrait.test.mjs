import test from 'node:test';
import assert from 'node:assert/strict';
import { assignRosterPortraits, portraitEarring, recruitPortrait, recruitPortraitAsset } from '../js/recruit-portrait.js?v=19';
import { createInitialSave, normalizeSave, resolveRosterAfterBattle } from '../js/rules.js?v=44';
import { isShinobiRole } from '../js/shinobi.js?v=1';

test('peer role and face tile survive save/reload and changes to name or rank', () => {
  const saved = createInitialSave();
  const restored = normalizeSave(JSON.parse(JSON.stringify(saved)));
  assert.deepEqual(restored.roster.map(recruitPortrait), saved.roster.map(recruitPortrait));
  for (const role of ['archer', 'soldier']) {
    assert.ok(new Set(saved.roster.map(recruitPortrait).filter(p => p.role === role).map(p => p.tile)).size > 1);
  }
  const a = { id: 'example_20', weapon: 'talisman', name: 'First' };
  assert.equal(recruitPortrait(a).role, 'onmyoji');
  assert.deepEqual(recruitPortrait(a), recruitPortrait({ ...a, name: 'Other', survived: 4 }));
});

test('all three sixteen-face pools are reachable and story portraits are not replaced', () => {
  for (const weapon of ['bow', 'talisman', 'katana']) {
    const tiles = new Set(Array.from({length: 256}, (_, i) => recruitPortrait({id: 'peer_' + i, weapon}).tile));
    assert.equal(tiles.size, 16);
  }
  for (const id of ['genta', 'sayo', 'toudou', 'mio']) assert.equal(recruitPortrait({id, weapon: 'talisman'}), null);
  assert.equal(recruitPortrait({ id: 'custom', portraitId: 'mio', weapon: 'talisman'}), null);
});

test('all twelve same-role/gender soldiers are visually unique and exhaust base eyes first', () => {
  for (const gender of ['female', 'male']) for (const weapon of ['bow', 'katana', 'talisman']) {
    const source = Array.from({ length: 12 }, (_, i) => ({ id: 'soldier_' + i, weapon, gender }));
    const roster = assignRosterPortraits(source);
    const appearance = roster.map(u => u.appearance);
    assert.equal(new Set(appearance.map(p => [p.tile, p.variant].join(':'))).size, 12);
    const femaleCapacity = weapon === 'talisman' ? 11 : 10;
    const capacity = gender === 'female' ? femaleCapacity : 16 - femaleCapacity;
    const first = assignRosterPortraits(source.slice(0, capacity)).map(u => u.appearance);
    assert.equal(new Set(first.map(p => p.tile)).size, capacity);
    assert.ok(first.every(p => p.variant === 0));
    assert.equal(new Set(appearance.map(p => p.tile)).size, capacity);
    assert.deepEqual(assignRosterPortraits(JSON.parse(JSON.stringify(roster)).reverse()).reverse(), roster);
  }
});

test('casualty and shortlist preserve survivors face and assign free candidate looks', () => {
  const save = createInitialSave();
  const replaced = resolveRosterAfterBattle(save.roster, { [save.roster[1].id]: {alive: false} }, 100);
  assert.equal(replaced.roster.length, 11);
  for (const survivor of replaced.survivors) {
    assert.deepEqual(survivor.appearance, save.roster.find(p => p.id === survivor.id).appearance);
  }
  const candidates = replaced.recruitOffers.flatMap(o => o.candidates);
  assert.equal(candidates.length, 3);
  const combined = [...replaced.roster, ...candidates];
  assert.equal(new Set(combined.map(p => p.id)).size, combined.length);
  // Roster faces stay put; candidate faces come from the same roster pools without reusing a non-ninja look.
  const looks = combined.filter(p => !isShinobiRole(p.appearance.role))
    .map(p => `${p.appearance.role}:${p.appearance.tile}:${p.appearance.variant}`);
  assert.equal(new Set(looks).size, looks.length);
  for (const p of candidates) assert.deepEqual(recruitPortrait(p), p.appearance);
});

test('stock fictional identities use their authored gender, preserving explicit custom metadata', () => {
  const fresh = createInitialSave();
  for (const name of ['お菊', 'お梅', 'お松']) {
    const peer = fresh.roster.find(p => p.name === name);
    assert.equal(peer.gender, 'female');
    assert.ok([1, 5, 8, 9, 10, 11, 12, 13, 14, 15].includes(peer.appearance.tile));
  }
  const a = fresh.roster.find(p => p.name === 'お菊');
  const custom = fresh.roster.find(p => p.name === 'お梅');
  const explicit = fresh.roster.find(p => p.name === 'お松');
  const legacy = JSON.parse(JSON.stringify(fresh));
  Object.assign(legacy.roster.find(p => p.id === a.id), {gender: undefined, appearance: {...a.appearance, tile:0}});
  Object.assign(legacy.roster.find(p => p.id === custom.id), {id: 'custom_1', gender: undefined});
  const variant = [0,1,2,3].find(v => !fresh.roster.some(p => p.appearance.role === explicit.appearance.role && p.appearance.tile === 0 && p.appearance.variant === v));
  const maleFace = {...explicit.appearance, tile: 0, variant};
  Object.assign(legacy.roster.find(p => p.id === explicit.id), {gender: 'male', appearance: maleFace});
  const result = normalizeSave(legacy);
  const byId = id => result.roster.find(p => p.id === id);
  assert.equal(byId(a.id).gender, 'female');
  assert.ok([1, 5, 8, 9, 10, 11, 12, 13, 14, 15].includes(byId(a.id).appearance.tile));
  assert.equal(byId('custom_1').gender, undefined);
  assert.deepEqual(byId('custom_1').appearance, custom.appearance);
  assert.equal(byId(explicit.id).gender, 'male');
  assert.deepEqual(byId(explicit.id).appearance, maleFace);
});


test('new female role rows use separate tile coordinates and legacy identities keep their original sheet', () => {
  for(const [row, weapon, role] of [[0,'axe','soldier'],[0,'hammer','soldier'],[1,'bow','archer'],[2,'talisman','onmyoji'],[3,'kunai','kunoichi']]){
    const start = role==='kunoichi'?1:12;
    const source=Array.from({length:256},(_,i)=>({id:`added_${i}`,weapon,gender:'female'}));
    const found=new Set(source.map(recruitPortrait).map(p=>p.tile));
    for(let i=0;i<4;i++){
      const tile=start+i;
      assert.ok(found.has(tile));
      const appearance={role,tile,variant:0};
      assert.deepEqual(recruitPortrait({...source[0],appearance}),appearance);
      assert.deepEqual(recruitPortraitAsset(appearance),{file:'recruits-female-20270102.webp',x:i*100/3,y:row*100/3,rows:4});
    }
    const firstOld=role==='kunoichi'?0:role==='onmyoji'?7:10;
    const legacy={role,tile:firstOld,variant:role==='kunoichi'?0:1};
    assert.deepEqual(recruitPortrait({...source[0],appearance:legacy}),legacy);
    assert.equal(recruitPortraitAsset(legacy).file,`recruits-${role}.webp`);
  }
  const former={role:'kunoichi',tile:0,variant:0};
  const sisters=assignRosterPortraits(['a','b'].map(id=>({id,weapon:'kunai',gender:'female',appearance:former})));
  assert.ok(sisters.every(x=> x.appearance===former),'preexisting identical kunoichi faces remain unchanged');
  assert.equal(recruitPortrait({id:'male',weapon:'kunai',gender:'male'}).tile,0);
});

test('fitted new glasses preserve the selected face with individually drawn lens openings', () => {
  const roles = ['soldier', 'archer', 'onmyoji', 'kunoichi'];
  const urls = new Set();
  for (const role of roles) {
    const first = role === 'kunoichi' ? 1 : 12;
    for (let i = 0; i < 4; i++) {
      const p = {role, tile: first + i, variant: 1};
      const fit = fittedPortraitGlasses(p);
      assert.ok(fit && fit.x > 85 && fit.x < 180 && fit.y > 75 && fit.y < 155);
      assert.ok(fit.gap >= 43 && fit.gap <= 65 && Math.abs(fit.angle) <= 25);
      assert.equal(fittedPortraitGlasses({...p, variant: 0}), null);
      assert.deepEqual(recruitPortraitAsset(p), recruitPortraitAsset({...p, variant: 0}));
      const url = fittedPortraitGlassesUrl(p);
      assert.match(decodeURIComponent(url), /fill-rule="evenodd"/);
      urls.add(url);
    }
    assert.equal(!!fittedPortraitGlassesUrl({role, tile: first - 1, variant: 1}), role !== 'kunoichi');
  }
  assert.equal(urls.size, 16);
  assert.equal(fittedPortraitGlasses({role:'soldier',tile:12,variant:1}).x, 146.5);
  assert.equal(fittedPortraitGlasses({role:'soldier',tile:13,variant:1}).y, 107);
  assert.ok(fittedPortraitGlasses({role:'soldier',tile:13,variant:1}).angle < -13);
});

test('saved eye variations retain their identity; new painted recruits get measured ear pieces', () => {
  const preserved = {role:'archer',tile:10,variant:1};
  const legacy = ['a','b'].map(id => ({id,gender:'female',weapon:'bow',appearance:preserved}));
  assert.deepEqual(assignRosterPortraits(legacy),legacy);
  const styles=new Set(), tiles=new Set();
  for (let i=0;i<1800;i++) {
    const gender=i%2===0?'female':'male', weapon=gender==='female'?'bow':'katana';
    const [c]=assignRosterPortraits([{id:'draw'+i,gender,weapon,recruitStyle:'steady'}]);
    const a=c.appearance;
    assert.notEqual(a.variant,1,'new recruits do not get an eyewear overlay');
    if(recruitPortraitAsset(a).file==='recruits-painted-v1.webp') {
      tiles.add(a.role+':'+a.tile);
      assert.equal(recruitPortraitAsset(a).file,'recruits-painted-v1.webp');
      if (portraitEarring(a)) styles.add(portraitEarring(a).shape);
      assert.deepEqual(assignRosterPortraits(JSON.parse(JSON.stringify([c]))),[c]);
    }
  }
  assert.equal(tiles.size,4);
  assert.deepEqual(styles,new Set(['stud','drop']));
  assert.equal(portraitEarring({role:'archer',tile:9,variant:2}),null);
  assert.equal(portraitEarring({role:'soldier',tile:17,variant:3}),null);
  assert.equal(portraitEarring({role:'archer',tile:16,variant:0}),null);
  assert.deepEqual(portraitEarring({role:'archer',tile:16,variant:3}),{x:102,y:109,shape:'drop'});
});
import { fittedPortraitGlasses, fittedPortraitGlassesUrl, frameGeometry, handDrawnGlasses, portraitFrameStyle } from '../js/recruit-glasses-fit.js';
test('all 52 eligible faces have a stable, face-specific perspective and frame', () => {
  const urls = new Set(), counts = {round:0, angular:0, vermilion:0};
  for(const role of ['soldier','archer','onmyoji','kunoichi']) {
    const start=role==='kunoichi'?1:0, end=role==='kunoichi'?4:15;
    for(let tile=start;tile<=end;tile++) {
      const p={role,tile,variant:1}, fit=fittedPortraitGlasses(p), geometry=frameGeometry(fit);
      assert.equal(fit.style,portraitFrameStyle(role,tile));
      assert.equal(geometry.paths.length,5);
      assert.ok(geometry.weight>0 && fit.gap>0 && fit.left>=.25 && fit.right>=.25);
      for(const line of geometry.paths.flat()) assert.ok(line.slice(1).every(Number.isFinite));
      counts[fit.style]++; const url=fittedPortraitGlassesUrl(p); urls.add(url);
      assert.equal(url,fittedPortraitGlassesUrl(JSON.parse(JSON.stringify(p))));
      assert.equal(fittedPortraitGlassesUrl({...p,variant:0}),null);
      assert.equal(fittedPortraitGlassesUrl({...p,variant:2}),null);
    }
  }
  assert.deepEqual(counts,{round:21,angular:15,vermilion:16});assert.equal(urls.size,52);
  for(const [role,tile] of [['kunoichi',0],['shinobi',0],['soldier',-1],['archer',16]])
    assert.equal(fittedPortraitGlassesUrl({role,tile,variant:1}),null);
});
test('regression: old soldier 4 and once-misaligned new faces use their own native eye landmarks',()=>{
  const nativeEyes=(role,tile,side)=>{
    const f=fittedPortraitGlasses({role,tile,variant:1}),a=f.angle*Math.PI/180,d=f.gap*side/2;
    return [f.x+d*Math.cos(a),f.y+d*Math.sin(a)].map(n=>Math.round(n*(tile<12&&role!=='kunoichi'?160/256:1)));
  };
  assert.deepEqual(nativeEyes('soldier',4,-1),[51,48]);assert.deepEqual(nativeEyes('soldier',4,1),[72,41]);
  assert.deepEqual(nativeEyes('onmyoji',13,-1),[114,90]);assert.deepEqual(nativeEyes('kunoichi',4,1),[178,97]);
});

test('hand-drawn portrait openings each contain the pupil; bridge and temples belong to that face', () => {
  const polygon=(coords,p)=>{
    const pts=[0,1,2,3].map(i=>coords.slice(i*2,i*2+2));
    const signs=pts.map(([x,y],i)=>{
      const [u,v]=pts[(i+1)%pts.length];return (u-x)*(p[1]-y)-(v-y)*(p[0]-x);
    });
    return signs.every(n=>n>0)||signs.every(n=>n<0);
  };
  const hashes=new Set();
  for(const role of ['soldier','archer','onmyoji','kunoichi']){
    for(let tile=0;tile<=15;tile++){
      const p={role,tile,variant:1}, eyes=fittedPortraitGlasses(p),art=handDrawnGlasses(role,tile);
      if(!eyes){assert.equal(art,null);continue;}
      assert.ok(art && art.rimWidth<1.25 && art.rimWidth>.65);
      const a=eyes.angle*Math.PI/180,dx=eyes.gap/2*Math.cos(a),dy=eyes.gap/2*Math.sin(a);
      assert.ok(polygon(art.left, [(eyes.x-dx)*.625,(eyes.y-dy)*.625]),art.id+' left pupil');
      assert.ok(polygon(art.right,[(eyes.x+dx)*.625,(eyes.y+dy)*.625]),art.id+' right pupil');
      assert.ok(art.bridge[0]>Math.max(art.left[2],art.left[4])-.9,art.id+' nose left');
      assert.ok(art.bridge[0]<Math.min(art.right[2],art.right[4])+.9,art.id+' nose right');
      assert.ok(!art.leftArm[0] || art.leftArm[0]<art.left[0],art.id+' left temple');
      assert.ok(!art.rightArm[0] || art.rightArm[0]>art.right[0],art.id+' right temple');
      hashes.add([art.left,art.right,art.bridge].flat().join(','));
      assert.doesNotMatch(decodeURIComponent(fittedPortraitGlassesUrl(p)), /rotate\(/);
    }
  }
  assert.equal(hashes.size,52);
});
