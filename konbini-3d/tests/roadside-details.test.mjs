import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from '../vendor/r188/three.module.min.js';
import {buildRoadsideDetails,planRoadside} from '../js/roadside-details.js';

const data=JSON.parse(readFileSync(new URL('../assets/map/mihara_1km.json',import.meta.url),'utf8'));
const roads=data.r.map(([w,cls,...a])=>({
  width:w/10,points:Array.from({length:a.length/2},(_,i)=>[a[i*2]/10,a[i*2+1]/10])
}));
const buildings=data.b.map(([type,h,...a])=>{
  const x=a.filter((_,i)=>!(i%2)),z=a.filter((_,i)=>i%2);
  return {minX:Math.min(...x)/10,minZ:Math.min(...z)/10,maxX:Math.max(...x)/10,maxZ:Math.max(...z)/10};
});

test('Mihara road furniture has deterministic IDs, source labels and clear feet',()=>{
  const all=planRoadside({roads},buildings);
  assert.equal(all.length,16);
  assert.equal(new Set(all.map(f=>f.id)).size,all.length);
  assert.equal(all.filter(f=>f.type==='guide').length,3);
  assert.ok(all.every(f=>f.gap-f.w>.29 && f.source.fixtures.includes('創作') && f.source.directions.includes('推定')));
  assert.deepEqual(planRoadside({roads:roads.slice().reverse()},buildings),all);
  const blocked=[...buildings,{x:193,z:13.32,w:.15,l:.15}];
  assert.deepEqual(planRoadside({roads},blocked),all.filter(f=>f.id!=='roadside_mihara-namiki'));
  assert.equal(planRoadside({roads:[]}).length,0);
});

test('Roadside meshes share one atlas, cull by page and dispose without retaining geometry',t=>{
  const labels=[];
  const canvasContext=new Proxy({
    createLinearGradient:()=>({addColorStop(){}}),
    fillText:s=>labels.push(s),
  },{get:(obj,k)=>obj[k]??(()=>{})});
  const previous=globalThis.document;
  globalThis.document={createElement:()=>({getContext:()=>canvasContext})};
  t.after(()=>{if(previous)globalThis.document=previous;else delete globalThis.document;});
  const group=new T.Group(),registry=[];
  const view=buildRoadsideDetails(T,group,registry,(x,z)=>x*.01+z*.02,{roads},buildings);
  assert.equal(registry.length,1);
  assert.equal(new Set(group.children.map(m=>m.material)).size,1);
  assert.ok(group.children.length<=4);
  for(const name of ['美原町二丁目','美原町三丁目','並木五丁目','美原小学校']){
    assert.ok(labels.includes(name) && data.landmarks.some(l=>l.name.endsWith(name)));
  }
  let released=0,faces=0;
  for(const mesh of group.children){
    const g=mesh.geometry;
    assert.ok(Object.values(g.attributes).every(a=>a.array.every(Number.isFinite)));
    assert.ok(g.attributes.uv.array.every(n=>n>=0 && n<=1));
    assert.ok(g.index.array.every(i=>i<g.attributes.position.count));
    assert.equal(mesh.userData.parts.reduce((n,r)=>n+r.count,0),g.index.count);
    faces+=g.index.count/3;
    g.addEventListener('dispose',()=>released++);
  }
  const n=group.children.length;
  t.diagnostic(n+' pages, '+faces+' triangles');
  assert.ok(faces<4000);
  view.update(1800,1800);
  assert.ok(group.children.every(m=>!m.visible));
  view.update(195,16);
  assert.ok(group.children.some(m=>m.visible));
  view.dispose();
  assert.equal(group.children.length,0);
  assert.equal(released,n);
  registry[0].dispose();
});
