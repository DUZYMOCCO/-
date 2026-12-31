import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as THREE from '../vendor/r188/three.module.min.js';
import {clipRoadPolygon, createCityRoads} from '../js/city-roads.js';

test('clipping conserves a diagonal ribbon across all four tile edges, with matching UV',()=>{
  const pts=[[-2,2,-2,0,0],[0,3,-3,1,0],[3,5,2,1,1],[1,4,3,0,1]];
  const area=p=>Math.abs(p.reduce((n,a,i)=>{
    const b=p[(i+1)%p.length];
    return n+a[0]*b[2]-a[2]*b[0];
  },0))/2;
  let sum=0;
  const seam=[];
  for(const x of [-4,0])for(const z of [-4,0]){
    const clip=clipRoadPolygon(pts,[x,z,x+4,z+4]);
    sum+=area(clip);
    assert.ok(clip.every(v=>v[0]>=x&&v[0]<=x+4&&v[2]>=z&&v[2]<=z+4));
    if(z===-4)seam.push(clip.filter(v=>v[0]===0).sort((a,b)=>a[2]-b[2]));
  }
  assert.ok(Math.abs(sum-area(pts))<1e-9);
  assert.equal(seam[0].length,seam[1].length);
  for(let i=0;i<seam[0].length;i++)
    assert.ok(seam[0][i].every((v,j)=>Math.abs(v-seam[1][i][j])<1e-12));
});

test('crossing major roads are clipped; queued fine cells restore coarse mesh and surface on eviction',async()=>{
  const originalFetch=globalThis.fetch;
  const parent=new THREE.Group(),resident=new Set();
  const roadMat=new THREE.MeshStandardMaterial(),groundMat=roadMat.clone();
  const requests=[], changes=[], fits=[];
  const fixtures=[[-1,0],[0,0],[3,0]], idx={cells:fixtures,major:[[8,1,-1200,503,1200,503],[7,1,3200,550,3300,550]]};
  globalThis.fetch=async url=>{
    const name=new URL(url).pathname.split('/').at(-1);
    requests.push(name);
    return {ok:true,json:async()=>name==='index.json'?idx:
      name==='c-1_0.json'?[[4,0,-70,511,-20,511]]:[[5,0,42,511,70,511]]};
  };
  const coarse=x=>x*.003;
  const height=(x,z)=>coarse(x)+(resident.has(Math.floor(x/1000)+'_'+Math.floor(z/1000))?
    Math.min(1,Math.abs(x%1000)/24,(1000-Math.abs(x%1000))/24)*.6:0);
  const city=createCityRoads(THREE,parent,height,{roadMat,groundMat,getCoarseGroundY:coarse},
    (...args)=>changes.push(args),undefined,(...args)=>fits.push(args));
  const p={x:-2,z:513,travelMode:'drive'};
  const fine=key=>parent.getObjectByName('city_major_5m_'+key);
  const old=key=>parent.getObjectByName('city_major_coarse_'+key);
  const visibleRoads=key=>fine(key)?.children.find(o=>o.name.startsWith('city_major_5m_roads_'));
  try{
    await new Promise(setImmediate);
    assert.equal(city.isReady(),true);
    assert.equal(old('-1_0')?.visible,true);
    assert.equal(old('0_0')?.visible,true);
    const coarseY=city.sampleRoadSurface(-490,503);
    assert.ok(Number.isFinite(coarseY));
    assert.ok(Math.abs(coarseY-(coarse(-490)+.075))<1e-6);
    assert.deepEqual(changes,[[]]);

    resident.add('-1_0');
    city.refreshCellFor5m('-1_0',-1,0);
    assert.deepEqual(city.getStats().queuedFine,['-1_0']);
    assert.equal(fine('-1_0'),undefined);
    city.update(p);
    assert.ok(fits.some(([x,z])=>x===-1&&z===0));
    assert.equal(old('-1_0').visible,false);
    assert.equal(old('0_0').visible,true);
    assert.deepEqual(city.getStats().fineMajor,['-1_0']);
    assert.ok(city.sampleRoadSurface(-490,503)>coarseY+.4);
    const box=new THREE.Box3().setFromBufferAttribute(visibleRoads('-1_0').geometry.attributes.position);
    assert.equal(box.min.x,-1000);
    assert.equal(box.max.x,0);
    assert.ok(Math.abs(city.sampleRoadSurface(-.001,503)-city.sampleRoadSurface(.001,503))<.005);

    resident.add('0_0');
    city.refreshCellFor5m('0_0',0,0);
    assert.equal(city.getStats().queuedFine.length,2);
    city.update(p);
    assert.equal(city.getStats().queuedFine.length,1,'one 5m build per frame');
    city.update(p);
    assert.equal(city.getStats().queuedFine.length,0);
    const road2=visibleRoads('0_0'), box2=new THREE.Box3().setFromBufferAttribute(road2.geometry.attributes.position);
    assert.equal(box2.min.x,0);
    assert.equal(box2.max.x,1000);
    assert.equal(old('0_0').visible,false);

    await new Promise(setImmediate);
    assert.ok(changes.some(([x,z])=>x===-1&&z===0));
    assert.ok(changes.some(([x,z])=>x===0&&z===0));
    assert.equal(city.getCellRoadsNear(-1,0).length,2);
    assert.equal(city.getCellRoadsNear(3,0).length,0);
    assert.ok(!requests.includes('c3_0.json'));

    let disposed=false;
    visibleRoads('-1_0').geometry.addEventListener('dispose',()=>disposed=true);
    resident.delete('-1_0');
    city.releaseTerrainCell('-1_0',-1,0);
    assert.equal(disposed,true);
    assert.equal(fine('-1_0'),undefined);
    assert.equal(old('-1_0').visible,true);
    assert.ok(Math.abs(city.sampleRoadSurface(-490,503)-coarseY)<1e-9);
    assert.equal(city.getStats().queuedFine.includes('-1_0'),false);
    assert.equal(city.getStats().queuedFine.includes('0_0'),true);
    city.update(p);
    assert.ok(Math.abs(city.sampleRoadSurface(-.001,503)-city.sampleRoadSurface(.001,503))<.005);
  }finally{
    city.dispose();roadMat.dispose();groundMat.dispose();globalThis.fetch=originalFetch;
  }
});

test('stadium retains one detailed road ribbon, close to ground when its 5m tile is ready',async()=>{
  const file=new URL('../assets/map/city-roads/index.json',import.meta.url);
  const {major}=JSON.parse(readFileSync(file,'utf8'));
  const rows=major.filter(row=>row[1]>0&&row.slice(2).some((x,i)=>
    i%2===0&&x>-4390&&x<-4050&&row[i+3]>-3810&&row[i+3]<-3520));
  const originalFetch=globalThis.fetch;
  const parent=new THREE.Group(),m=new THREE.MeshStandardMaterial();
  const coarse=(x,z)=>5+(x+4274.1)*.17+(z+3708.2)*.04;
  globalThis.fetch=async()=>({ok:true,json:async()=>({cells:[],major:rows})});
  const city=createCityRoads(THREE,parent,coarse,{roadMat:m,groundMat:m,getCoarseGroundY:coarse});
  try{
    await new Promise(setImmediate);
    city.refreshCellFor5m('-5_-4',-5,-4);
    city.update({x:-4260,z:-3700,travelMode:'drive'});
    const g=parent.getObjectByName('city_major_5m_-5_-4');
    assert.ok(g?.getObjectByName('city_major_5m_lines_-5_-4'));
    assert.ok(city.getStats().fineMajor.includes('-5_-4'));
    for(const [x,z] of [[-4306,-3742.5],[-4242.2,-3673.8],[-4229.1,-3655.7],[-4216.2,-3620.5]]){
      const y=city.sampleRoadSurface(x,z);
      assert.ok(y!=null);
      assert.ok(Math.abs(y-coarse(x,z)-.032)<.004,`stadium pavement diff ${x},${z}: ${y-coarse(x,z)}`);
    }
  }finally{city.dispose();m.dispose();globalThis.fetch=originalFetch;}
});
