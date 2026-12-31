import assert from 'node:assert/strict';
import {test} from 'node:test';
import * as T from '../vendor/r188/three.module.min.js';
import {createTerrain5m,TERRAIN_5M_BYTES} from '../js/terrain-5m.js';
import {createCityRoads} from '../js/city-roads.js';

test('warping away cancels in-flight terrain and road requests before building the old cells',async()=>{
  const oldFetch=globalThis.fetch, pending=new Map();
  globalThis.fetch=async(url,opts={})=>{
    const path=new URL(url).pathname;
    if(path.includes('index.json')){
      const cells=path.includes('terrain-5m')
        ?[-5,4].map(gx=>({gx,gz:-4,key:gx+'_-4'}))
        :[[-5,-4],[4,-4]];
      return {ok:true,json:async()=>({cells,major:[]})};
    }
    const signal=opts.signal;
    return await new Promise((resolve,reject)=>{
      pending.set(path.split('/').at(-1),{signal,resolve});
      signal.addEventListener('abort',()=>reject(new DOMException('Gone','AbortError')),{once:true});
    });
  };
  const root=new T.Group(),m=new T.MeshStandardMaterial();
  const terrain=createTerrain5m(T,root,{getCoarseGroundY:()=>0});
  const roads=createCityRoads(T,root,()=>0,{roadMat:m,groundMat:m});
  const west={x:-4500,z:-3500,travelMode:'drive'},east={...west,x:4500};
  const frame=async here=>{terrain.update(here);roads.update(here);await new Promise(setImmediate);};
  try{
    await new Promise(setImmediate);
    await frame(west);
    assert.equal(pending.get('t-5_-4.bin').signal.aborted,false);
    assert.equal(pending.get('c-5_-4.json').signal.aborted,false);
    await frame(east);
    assert.equal(pending.get('t-5_-4.bin').signal.aborted,true);
    assert.equal(pending.get('c-5_-4.json').signal.aborted,true);
    await frame(east);
    pending.get('t4_-4.bin').resolve({ok:true,arrayBuffer:async()=>new ArrayBuffer(TERRAIN_5M_BYTES)});
    pending.get('c4_-4.json').resolve({ok:true,json:async()=>[[5,0,4400,-3500,4510,-3500]]});
    await new Promise(setImmediate);
    assert.deepEqual(terrain.getStats().resident,['4_-4']);
    assert.deepEqual(roads.getStats().resident,['4_-4']);
  }finally{terrain.dispose();roads.dispose();m.dispose();globalThis.fetch=oldFetch;}
});
