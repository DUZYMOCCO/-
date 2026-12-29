import assert from 'node:assert/strict';
import {test} from 'node:test';
import * as T from '../03_field/vendor/three.module.min.js';
import {createRailCrushArt} from '../03_field/rail-crush-art.js';
import {createPropCrushArt} from '../03_field/prop-crush-art.js';
import {createRareAura} from '../03_field/rare-aura.js';
import {CAP,LIFETIME,createDebris} from './debris.js';
import {SALVAGE_MAX,createSalvage} from './scavenge.js';
import {createCannonInk} from './cannon-ink.js';

function assertPoolFinite(mesh,label){
  const capacity=mesh.instanceMatrix.count;
  assert.ok(mesh.count>=0&&mesh.count<=capacity,`${label}: ${mesh.count}/${capacity}`);
  const matrix=new T.Matrix4();
  for(let i=0;i<mesh.count;i++){
    mesh.getMatrixAt(i,matrix);
    assert.ok(matrix.elements.every(Number.isFinite),`${label}[${i}] has a non-finite matrix`);
  }
}

function withMatchMedia(matches,run){
  const hadMatchMedia=Object.prototype.hasOwnProperty.call(globalThis,'matchMedia');
  const previous=globalThis.matchMedia,queries=[];
  globalThis.matchMedia=query=>{
    queries.push(query);
    return {
      matches:Boolean(matches)&&/prefers-reduced-motion\s*:\s*reduce/.test(query),
      media:query,
      addEventListener(){},removeEventListener(){},addListener(){},removeListener(){},
    };
  };
  try{return run(queries);}
  finally{
    if(hadMatchMedia)globalThis.matchMedia=previous;
    else delete globalThis.matchMedia;
  }
}

test('shell debris stress stays within CAP, keeps valid matrices, and drains to hidden',()=>{
  const scene=new T.Scene(),art=createDebris(T,scene,()=>.25);
  const mesh=scene.getObjectByName('Shell fragments');
  assert.ok(mesh);
  assert.equal(mesh.instanceMatrix.count,CAP);
  assert.equal(mesh.count,0);
  assert.equal(art.burst({id:'not-small',kind:'rustling',size:'tideback',x:0,z:0},1,0),false);

  for(let i=0;i<120;i++){
    assert.equal(art.burst({
      id:'shell-'+i,kind:i%2?'skipper':'rustling',size:'small',
      x:(i%13)-6,z:-(i%17)+8,lift:(i%3)*.05,
    },Math.cos(i*.7),Math.sin(i*.7),i%4===0),true);
  }
  const saturated=art.stats();
  assert.equal(saturated.bursts,120);
  assert.equal(saturated.active,CAP);
  assert.equal(saturated.peak,CAP);
  assert.equal(mesh.count,0);
  assert.equal(mesh.visible,false);
  assertPoolFinite(mesh,'Shell fragments');
  for(let i=0;i<12;i++)art.update(1/60);
  assert.equal(art.stats().draws,1);
  assert.equal(mesh.count,CAP);
  assert.equal(mesh.visible,true);
  assertPoolFinite(mesh,'Shell fragments');

  for(let i=0;i<Math.ceil((LIFETIME+.25)*60);i++)art.update(1/60);
  const drained=art.stats();
  assert.equal(drained.active,0);
  assert.equal(drained.draws,0);
  assert.equal(mesh.count,0);
  assert.equal(mesh.visible,false);
  art.dispose();
  assert.equal(scene.children.length,0);
});

test('rail crush stress saturates steel, spark and dust pools without leaking remnants',()=>{
  const scene=new T.Scene(),art=createRailCrushArt(T,scene,()=>0);
  const pools=['rail-steel-fragments','rail-sparks','rail-dust'].map(name=>scene.getObjectByName(name));
  for(const pool of pools){
    assert.ok(pool);
    assert.ok(pool.instanceMatrix.count>0);
    assert.equal(pool.count,0);
  }
  assert.equal(art.burst({id:null,x:0,z:0}),false);
  assert.equal(art.burst({id:'bad-x',x:NaN,z:0}),false);
  assert.equal(art.burst({id:'bad-z',x:0,z:Infinity}),false);

  for(let i=0;i<64;i++){
    const dir=i%3===0?-1:1;
    assert.equal(art.burst({
      id:'rail-'+i,x:(i%9)-4,z:-(i%7)+3,length:1.2+(i%10)*.8,
      dx:i%2?.42:-.3,dz:i%2?-.9:.95,dir,speed:3+(i%12),
    }),true);
    if(i===0)assert.equal(art.burst({id:'rail-0',x:0,z:0}),false);
  }
  for(const pool of pools){
    assert.equal(pool.count,pool.instanceMatrix.count,pool.name);
    assertPoolFinite(pool,pool.name);
  }
  const root=scene.getObjectByName('rail-crush-art');
  assert.ok(root);
  assert.equal(root.children.filter(child=>child.name.startsWith('rail-crushed:')).length,18);
  for(let step=0;step<60;step++){
    art.update(1/60);
    if(step%10===0)for(const pool of pools)assertPoolFinite(pool,pool.name);
  }
  for(const pool of pools)assertPoolFinite(pool,pool.name);

  for(let i=0;i<60;i++)art.update(.12);
  for(const pool of pools){
    assert.equal(pool.count,0,pool.name);
    assert.equal(pool.visible,false,pool.name);
  }
  assert.equal(root.children.filter(child=>child.name.startsWith('rail-crushed:')).length,18);
  art.dispose();
  assert.equal(art.burst({id:'after-dispose',x:0,z:0}),false);
  art.update(1/60);
  assert.equal(scene.children.length,0);
});

test('prop crush stress caps board, chip and airborne fragment pools at their fixed limits',()=>{
  const scene=new T.Scene();
  const pallets=Array.from({length:20},(_,i)=>({id:'pallet-'+i,kind:'pallet',x:(i%8)-4,z:-12-i*.5,yaw:i*.09,s:1}));
  const woods=Array.from({length:40},(_,i)=>({id:'wood-'+i,kind:'wood',x:(i%8)-4,z:-i*.6,yaw:i*.11,s:1}));
  const drums=Array.from({length:40},(_,i)=>({id:'drum-'+i,kind:'drum',x:(i%8)-4,z:8+i*.6,yaw:i*.07,s:1}));
  const places=[...pallets,...woods,...drums];
  const art=createPropCrushArt(T,scene,()=>0,places);
  const mesh=name=>scene.getObjectByName(name);

  for(const p of pallets){
    assert.equal(art.burst({...p,dx:-.4,dz:-.9,speed:8,side:1}),true);
  }
  for(const p of woods){
    assert.equal(art.burst({...p,dx:p.x%2?-1:1,dz:p.z%3?0:1,speed:4+(Math.abs(p.x)%12),side:p.x%2?1:-1}),true);
  }
  for(const p of drums){
    assert.equal(art.burst({...p,dx:-.4,dz:-.9,speed:3+(Math.abs(p.z)%10),side:1}),true);
  }
  assert.equal(art.burst(woods[0]),false);

  const names=['crush-flying-splinters','crush-flying-lids','crush-flying-seams','crate-grounded-boards','crate-tiny-splinters'];
  for(const name of names){
    const pool=mesh(name);
    assert.ok(pool,name);
    assert.ok(pool.count>0,name);
    assert.equal(pool.count,pool.instanceMatrix.count,name);
    assertPoolFinite(pool,name);
  }
  assert.equal(mesh('crush-intact-wood').count,0);
  assert.equal(mesh('crush-intact-drum').count,0);
  assert.equal(mesh('crush-wood-remains').count,0);
  assert.equal(mesh('crush-drum-remains').count,16);

  art.update(1/60);
  for(const name of names)assertPoolFinite(mesh(name),name);
  for(let i=0;i<40;i++)art.update(.12);
  for(const name of names)assert.equal(mesh(name).count,0,name);
  assert.equal(mesh('crush-drum-remains').count,16);
  art.dispose();
  assert.equal(scene.children.length,0);
});

test('salvage stress bounds in-flight cargo fragments at SALVAGE_MAX without dropping pickup credit',()=>{
  const scene=new T.Scene(),clanks=[];
  const art=createSalvage(T,scene,()=>0,()=>false,scale=>clanks.push(scale));
  const mesh=scene.getObjectByName('Cargo fragments');
  assert.ok(mesh);
  assert.equal(mesh.instanceMatrix.count,SALVAGE_MAX);
  const drops=Array.from({length:120},(_,i)=>({
    id:'drop-'+i,x:(i%14)-7,z:-(i%9),visible:true,
    materials:{scrap:i%2,shell:i%3===0?1:0,coil:i%4===0?1:0},
  }));
  for(const drop of drops)art.spawned(drop);
  art.sync(drops);
  for(const drop of drops)assert.equal(art.claim(drop.id),true);
  assert.equal(art.claim(drops[0].id),false);
  let snapshot=art.stats();
  assert.equal(snapshot.cached,0);
  assert.equal(snapshot.picked,drops.length);
  assert.equal(snapshot.inFlight,SALVAGE_MAX);
  assert.equal(snapshot.peak,0);

  const player={x:0,z:0,heading:0};
  art.update(1/60,player);
  snapshot=art.stats();
  assert.ok(snapshot.inFlight<=SALVAGE_MAX);
  assert.equal(snapshot.peak,SALVAGE_MAX);
  assert.equal(mesh.count,SALVAGE_MAX);
  assert.equal(snapshot.draws,2);
  assertPoolFinite(mesh,'Cargo fragments');

  for(let i=0;i<60;i++)art.update(.12,player);
  snapshot=art.stats();
  assert.equal(snapshot.inFlight,0);
  assert.equal(mesh.count,0);
  assert.equal(mesh.visible,false);
  assert.equal(snapshot.draws,0);
  art.dispose();
  assert.equal(scene.children.length,0);
});

test('reduced motion holds the rare aura steady without its arrival burst',()=>{
  const scene=new T.Scene();
  const aura=withMatchMedia(true,queries=>{
    const update=createRareAura(scene,{id:'reduced',x:0,y:1,z:-4});
    assert.deepEqual(queries,['(prefers-reduced-motion: reduce)']);
    return update;
  });
  const mesh=scene.getObjectByName('rare-aura:reduced');
  const camera={position:new T.Vector3(0,1,0)};
  const state={thermal:false,time:10};

  for(const time of [10,10.2,10.85,12]){
    state.time=time;
    aura(state,camera,false);
    assert.equal(mesh.visible,true);
    assert.equal(mesh.material.uniforms.strength.value,.97);
    assert.equal(mesh.material.uniforms.burst.value,0);
  }
  state.thermal=true;
  aura(state,camera,false);
  assert.equal(mesh.visible,false);
  state.thermal=false;
  aura(state,camera,true);
  assert.equal(mesh.visible,false);
  aura(state,camera,false);
  assert.equal(mesh.visible,true);
  camera.position.set(40,1,0);
  aura(state,camera,false);
  assert.equal(mesh.visible,false);
  scene.remove(mesh);
  mesh.geometry.dispose();
  mesh.material.dispose();
});

test('normal motion still gives the rare aura a decaying arrival burst and a pulse',()=>{
  const scene=new T.Scene();
  const aura=withMatchMedia(false,queries=>{
    const update=createRareAura(scene,{id:'full-motion',x:0,y:1,z:-4});
    assert.deepEqual(queries,['(prefers-reduced-motion: reduce)']);
    return update;
  });
  const mesh=scene.getObjectByName('rare-aura:full-motion');
  const camera={position:new T.Vector3(0,1,0)};
  const state={thermal:false,time:5};

  aura(state,camera,false);
  const startStrength=mesh.material.uniforms.strength.value;
  assert.ok(Math.abs(startStrength-.91)<1e-12);
  assert.equal(mesh.material.uniforms.burst.value,1);

  state.time=5.4;
  aura(state,camera,false);
  const midBurst=mesh.material.uniforms.burst.value;
  const midStrength=mesh.material.uniforms.strength.value;
  assert.ok(midBurst>0&&midBurst<1);
  assert.notEqual(midStrength,startStrength);
  assert.ok(midStrength>=.82&&midStrength<=1);

  state.time=8;
  aura(state,camera,false);
  assert.equal(mesh.material.uniforms.burst.value,0);
  assert.ok(Math.abs(mesh.material.uniforms.strength.value-(.91+.09*Math.sin(3*2.8)))<1e-12);
  scene.remove(mesh);
  mesh.geometry.dispose();
  mesh.material.dispose();
});

function runCannonInk(reduced){
  const hadDocument=Object.prototype.hasOwnProperty.call(globalThis,'document');
  const previousDocument=globalThis.document;
  const hadMatchMedia=Object.prototype.hasOwnProperty.call(globalThis,'matchMedia');
  const previousMatchMedia=globalThis.matchMedia;
  const hadWindow=Object.prototype.hasOwnProperty.call(globalThis,'window');
  const previousWindow=globalThis.window;
  globalThis.window={devicePixelRatio:1};
  const world={clientWidth:390,clientHeight:844,attached:null,after(node){this.attached=node;}};
  const queries=[];
  const fakeContext=()=>{
    const gradient={addColorStop(){}};
    return {
      save(){},restore(){},translate(){},rotate(){},drawImage(){},clearRect(){},setTransform(){},
      beginPath(){},moveTo(){},lineTo(){},closePath(){},fill(){},stroke(){},
      ellipse(){},arc(){},createRadialGradient(){return gradient;},fillRect(){},
      createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)};},putImageData(){},
      fillStyle:'',strokeStyle:'',lineWidth:1,globalAlpha:1,lineCap:'butt',
    };
  };
  const fakeCanvas=()=>({
    width:0,height:0,id:'',hidden:false,style:{},removed:false,
    setAttribute(){},getContext(){return fakeContext();},remove(){this.removed=true;},
  });
  globalThis.document={
    querySelector(selector){assert.equal(selector,'#field-view');return world;},
    createElement(tag){assert.equal(tag,'canvas');return fakeCanvas();},
  };
  globalThis.matchMedia=query=>{
    queries.push(query);
    return {
      matches:Boolean(reduced)&&/prefers-reduced-motion\s*:\s*reduce/.test(query),
      media:query,
      addEventListener(){},removeEventListener(){},addListener(){},removeListener(){},
    };
  };
  try{
    const camera=new T.PerspectiveCamera(60,390/844,.1,500);
    camera.position.set(0,1,0);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
    const host={state:{crewView:'drive',tier:0,disabled:false},paused:false,camera};
    const sleeve={position:{z:.8},getObjectByName(){return null;}};
    const car={getObjectByName:name=>name==='arcade-cannon-sleeve'?sleeve:null};
    const ink=createCannonInk(T,host,car);
    ink.launch({x:0,y:1,z:-1},{x:0,y:1,z:-6},.5);
    ink.update(.01);
    const first=sleeve.position.z;
    ink.update(.06);
    const second=sleeve.position.z;
    ink.update(.6);
    const settled=sleeve.position.z;
    ink.dispose();
    return {
      first,second,settled,queries,attached:world.attached,
      removed:world.attached?.removed===true,afterDispose:sleeve.position.z,
    };
  }finally{
    if(hadWindow)globalThis.window=previousWindow;
    else delete globalThis.window;
    if(hadDocument)globalThis.document=previousDocument;
    else delete globalThis.document;
    if(hadMatchMedia)globalThis.matchMedia=previousMatchMedia;
    else delete globalThis.matchMedia;
  }
}

test('reduced motion suppresses cannon ink recoil while normal motion keeps the kick',()=>{
  const reduced=runCannonInk(true);
  assert.equal(reduced.first,0);
  assert.equal(reduced.second,0);
  assert.equal(reduced.settled,0);
  assert.ok(reduced.queries.includes('(prefers-reduced-motion: reduce)'));
  assert.ok(reduced.attached);
  assert.equal(reduced.removed,true);
  assert.equal(reduced.afterDispose,0);

  const full=runCannonInk(false);
  assert.ok(full.first>0&&full.first<.2,`first ${full.first}`);
  assert.ok(full.second>full.first,`${full.second} <= ${full.first}`);
  assert.ok(full.second<.34);
  assert.ok(full.queries.includes('(prefers-reduced-motion: reduce)'));
  assert.ok(full.attached);
  assert.equal(full.removed,true);
  assert.equal(full.afterDispose,0);
});
