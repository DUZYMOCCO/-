import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../vendor/r188/three.module.min.js';
import {shopPoint,shopPlan,shopBodies} from '../js/shop-plan.js';
import {appendShop,shopBatch} from '../js/shop-mesh.js';
import {driveStep,newDamage} from '../js/drive.js';
import breaks from '../assets/models/shop-breaks.js';

const shop=shopPlan([130000,132000,4300,986,1,2]);
const other=shopPlan([130960,131560,4300,925,2,1]);

function approach(lot,u,speed){
  const masks=new Map();
  const damage=(l,p)=>masks.set(l.id,(masks.get(l.id)||0)|p.bit);
  const roadBodies=[...shopBodies(lot,0,damage),...shopBodies(other,0,damage)];
  const player={...shopPoint(lot,u-1,5.5),carYaw:lot.yaw+Math.PI-.17,carSpeed:speed,damage:newDamage()};
  const game={player,events:[],shakeTimer:0,roadBodies};
  const step=n=>{for(let j=0;j<n;j++)driveStep(game,1/60);};
  const depth=()=>(player.x-lot.x)*Math.sin(lot.yaw)+(player.z-lot.z)*Math.cos(lot.yaw);
  return {masks,player,game,step,depth};
}

test('oblique entry, backing out, neighbouring window and store, near/distant revisit',()=>{
  const {step,masks,player,depth}=approach(shop,shop.parts[0].u,12);
  step(36);
  assert.ok(depth()<0);
  assert.ok(Math.abs(player.carSpeed-12)<1e-8);
  player.carSpeed=-6;
  step(75);
  assert.ok(depth()>5);
  assert.deepEqual([...masks],[[shop.id,1]]);
  const bodies=shopBodies(shop,masks.get(shop.id),assert.fail);
  assert.equal(bodies.filter(b=>b.kind==='shop-glass').length,1);
  for(const far of [true,false]){
    const batch=shopBatch();
    appendShop(T,batch,shop,0,1,far);
    assert.equal(batch.glass.indices.length,6);
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(batch.solid.positions,3));
    geo.setIndex(batch.solid.indices);
    const a=shopPoint(shop,shop.parts[0].u,1.5);
    const ray=new T.Raycaster(new T.Vector3(a.x,1.4,a.z),new T.Vector3(-Math.sin(shop.yaw),0,-Math.cos(shop.yaw)));
    const mesh=new T.Mesh(geo,new T.MeshBasicMaterial({side:T.DoubleSide}));
    const hit=ray.intersectObject(mesh)[0];
    assert.ok(hit.distance>7 && hit.distance<7.5,'only the real back wall behind the opening');
    assert.ok(batch.glass.origin[0]>shop.x,'only right window has an interior shader');
  }
});

test('post withstands a nudge and breaks on a hard ram',()=>{
  for(const speed of [4,21]){
    const {masks,step}=approach(shop,0,speed);
    step(speed===4?64:16);
    assert.equal(Boolean(masks.get(shop.id)&shop.parts[3].bit),speed===21);
  }
});

test('offline BOB concrete mesh retains original panel and post volumes',()=>{
  for(const [name,expected] of [['post',.28*.36*3],['wall',2.8*.18*3]]){
    const [v,f]=breaks[name][0];
    let sum=0;
    for(let i=0;i<f.length;i+=3){
      const [a,b,c]=f.slice(i,i+3).map(k=>new T.Vector3(...v[k]));
      sum+=a.dot(b.cross(c))/6e9;
    }
    assert.ok(Math.abs(sum-expected)<.003,name+' '+sum);
  }
});

test('each broken part builds a complete batch with matching vertex attributes',()=>{
  for(const lot of [shop,shopPlan([0,0,0,1110,4,6])]){
    for(const p of lot.parts){
      const batch=shopBatch();
      appendShop(T,batch,lot,0,p.bit,false);
      const b=batch.solid,count=b.positions.length/3;
      assert.equal(b.glow.length,count);
      assert.equal(b.uv.length,2*count);
      assert.equal(b.colors.length,3*count);
      assert.equal(batch.glass.origin.length,4*batch.glass.positions.length/3);
      assert.ok(b.positions.every(Number.isFinite));
      assert.ok(b.indices.every(i=>i>=0&&i<count));
      assert.equal(shopBodies(lot,p.bit,assert.fail).some(b=>b.id===lot.id+'_'+p.bit),false);
    }
  }
});

import streetRows from '../assets/map/shop-streets.js';
import {isInsideSceneryZone} from '../js/roadside-scenery.js';
import {inShopApron} from '../js/shop-streets.js';

test('all shop shells remain in the start disk and out of protected scenery',()=>{
  const ids=new Set(),rings=new Set(),orientations=new Set();
  for(const row of streetRows){
    const lot=shopPlan(row);
    assert.ok(!ids.has(lot.id));
    ids.add(lot.id);
    rings.add(Math.floor(Math.hypot(lot.x,lot.z-16.8)/1000));
    orientations.add(row[2]);
    assert.ok(inShopApron(lot.x,lot.z));
    for(const u of [-lot.w/2-.1,lot.w/2+.1])for(const v of [-6.1,2.1]){
      const {x,z}=shopPoint(lot,u,v);
      assert.ok(Math.hypot(x,z-16.8)<5000);
      assert.equal(isInsideSceneryZone(x,z),false,lot.id);
    }
  }
  assert.equal(rings.size,5);
  assert.ok(orientations.size>100);
});

test('intact distant shell has no glass and uses fewer than 20 triangles',()=>{
  const b=shopBatch();
  appendShop(T,b,shop,0,0,true);
  assert.equal(b.glass.indices.length,0);
  assert.ok(b.solid.indices.length/3<20);
});

test('awning end impact takes out both supports without touching either window',()=>{
  const removed=[];
  const bodies=shopBodies(shop,0,(lot,part)=>removed.push(part.kind));
  bodies.find(b=>b.kind==='shop-awning').strike({speed:6});
  assert.deepEqual(removed,['awning']);
  assert.deepEqual(bodies.filter(b=>b.broken).map(b=>b.kind),['shop-awning','shop-awning']);
});

test('generated shops leave room for existing roadside landmarks and Shimotomi storefronts', async () => {
  const {default:rows}=await import('../assets/map/shop-streets.js');
  const {SHOP_LANDMARKS}=await import('../js/roadside-shops.js');
  const {PLACE_LANDMARKS}=await import('../js/roadside-places.js');
  const {countryShopColliders}=await import('../js/country-roadside.js');
  const zones=[...SHOP_LANDMARKS,...PLACE_LANDMARKS,...countryShopColliders().map(b=>({id:b.id,footprint:b}))];
  for(const {id,footprint:b} of zones)
    assert.ok(!rows.some(([x,z])=>x/100>b.minX-8&&x/100<b.maxX+8&&z/100>b.minZ-8&&z/100<b.maxZ+8),id);
});
