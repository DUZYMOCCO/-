import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as THREE from '../vendor/r188/three.module.min.js';
import {GLTFLoader} from '../vendor/r188/GLTFLoader.js';
import {avenueSpots,frontageBounds,streetZ} from '../js/avenue.js';
import {DestructionSim} from '../js/destruction-engine.js';
import {createPavilion,buildFractureShard} from '../js/pavilion.js';
import {makeRoadsideBroadleafStem} from '../js/roadside-scenery.js';
const asset=path=>readFileSync(new URL('../assets/avenue/'+path,import.meta.url));
test('r188 and two BOB models share the loader graph and distinct LOD parts',async()=>{
  assert.equal(THREE.REVISION,'188');
  for(const file of ['spreading.glb','upright.glb']){
    const buf=asset(file), loader=new GLTFLoader();
    assert.ok(loader instanceof THREE.Loader);
    const {scene}=await loader.parseAsync(buf.buffer.slice(buf.byteOffset,buf.byteOffset+buf.byteLength),'');
    const geos=['wood','crown','mid','far'].map(key=>scene.getObjectByName(key).geometry);
    assert.ok(geos.every(g=>g instanceof THREE.BufferGeometry && g.attributes.uv && g.attributes.normal));
    assert.ok(geos[1].index.count>geos[2].index.count && geos[2].index.count>geos[3].index.count);
    for(const g of geos){g.computeBoundingBox();assert.ok(g.boundingBox.max.y>5);}
  }
});
test('bounded data pages exist and street tree bases keep junctions and gate open',()=>{
  const read=key=>JSON.parse(asset(key+'.json'));
  for(const [x,z] of read('arteries').pages){
    const rows=read('cells/r'+x+'_'+z);
    assert.ok(rows.length && rows.every(row=>row.length===5 && row.every(Number.isFinite)));
  }
  for(let i=0;i<6;i++){
    for(const [x,z] of read('cells/a'+i).hedge){
      assert.equal(Math.floor(x/64),i);
      assert.ok(Math.abs(z-streetZ(x))<.01);
    }
  }
  for(const [x,z] of avenueSpots([],384)){
    assert.ok(Math.abs(206-x)>10 && Math.abs(318-x)>8);
    if(z>20)assert.ok(Math.abs(64-x)>6);
  }
});
test('pavilion stages, distance proxy, collision footprint and early reset',()=>{
  const root=new THREE.Group(),sim=new DestructionSim();
  const view=createPavilion(THREE,root,sim,{},()=>{});
  const step=n=>{for(let i=0;i<n;i++){view.update(.05,{x:99,z:18});sim.step(.05);}};
  const initial=view.colliders();
  assert.equal(sim.detonate(99,2,7,14,24).collapsed.length,1);
  step(5);
  assert.equal(view.status().phase,'chipped');
  assert.ok(sim.glassShards.length);
  assert.deepEqual(view.colliders(),initial);
  step(16);
  assert.equal(view.status().phase,'falling');
  assert.equal(view.colliders().length,2);
  step(110);
  assert.equal(sim.dusts.length,0);
  view.update(.05,{x:350,z:18});
  assert.equal(view.status().proxyParts,6);
  step(1);
  assert.equal(view.status().phase,'settled');
  assert.equal(view.status().proxyParts,0);
  for(const at of [0,7,23,42]){
    sim.reset();view.reset();
    sim.detonate(99,2,7,14,24); step(at);
    sim.reset();view.reset();step(85);
    assert.deepEqual(view.colliders(),initial);
    assert.deepEqual(view.drainSounds(),[]);
    assert.equal(view.status().phase,'whole');
    assert.equal(sim.chunks.length+sim.dusts.length+sim.glassShards.length+sim.pileGrid.size,0);
  }
  view.dispose();
});

test('sloping footprint at the east crossing keeps the shoulder passable',()=>{
  const points=[[300.5,25.4],[300.6,28.2],[229.2,28.9],[229.2,26.2]];
  const box={minX:229.2,maxX:300.6,minZ:25.4,maxZ:28.9,bldId:'strip'};
  const bounds=frontageBounds(points,box);
  assert.ok(bounds.length>1 && bounds.every(c=>c.bldId===box.bldId));
  assert.ok(bounds[0].minZ>25.53+.42);
  const sim=new DestructionSim();
  sim.registerBuilding({...box,id:'strip',bounds,cx:265,cz:27});
  const ray=z=>sim.pickTarget(228,1,z,1,0,0,2).building;
  assert.equal(ray(25.53),null);
  assert.equal(ray(26.5).id,'strip');
});

test('roadside broadleaf far canopy reaches its lightweight grounded stem',async()=>{
  const b=asset('spreading.glb');
  const {scene}=await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'');
  const canopy=scene.getObjectByName('far').geometry;
  const stem=makeRoadsideBroadleafStem(THREE);
  canopy.computeBoundingBox(); stem.computeBoundingBox();
  assert.ok(Math.abs(stem.boundingBox.min.y)<1e-6);
  assert.ok(stem.boundingBox.max.y>canopy.boundingBox.min.y);
  stem.dispose();
});


test('BOB tracks keep the whole facade identical, move the panels, and preserve stage colliders',()=>{
  const make=baked=>{
    const root=new THREE.Group(), sim=new DestructionSim();
    const view=createPavilion(THREE,root,sim,{},()=>{},{baked,fullRubble:false});
    const batch=root.children[0].children[0];
    const mat=i=>{const m=new THREE.Matrix4();batch.getMatrixAt(i,m);return m.toArray();};
    const blast=()=>sim.detonate(99,2,7,14,24);
    const step=n=>{for(let i=0;i<n;i++)view.update(.05,{x:99,z:18});};
    return {view,sim,mat,blast,step};
  };
  const a=make(true), b=make(false);
  const before=a.mat(2);
  assert.deepEqual(before,b.mat(2));
  a.blast(); b.blast();a.step(25); b.step(25);
  assert.notDeepEqual(a.mat(2),b.mat(2));
  assert.deepEqual(a.view.colliders(),b.view.colliders());
  a.step(40);b.step(40);
  assert.equal(a.view.status().phase,'settled');
  const settled=a.mat(2);
  assert.ok(settled.every(Number.isFinite));
  assert.ok(settled[13]>.08 && settled[13]<1);
  a.step(40);assert.deepEqual(a.mat(2),settled);
  a.sim.reset();a.view.reset();
  assert.deepEqual(a.mat(2),before);
});

test('settled pavilion keeps solid panel volume without closing the center passage',()=>{
  const examine=fullRubble=>{
    const root=new THREE.Group(),sim=new DestructionSim();
    const view=createPavilion(THREE,root,sim,{},()=>{},{fullRubble});
    const batch=root.children[0].children[0];
    const matrix=new THREE.Matrix4();
    const sum=n=>{
      let v=0;
      for(let i=0;i<n;i++){batch.getMatrixAt(i,matrix);v+=matrix.determinant();}
      return v;
    };
    const count=batch.count, whole=sum(count);
    sim.detonate(99,2,7,14,24);
    for(let i=0;i<60;i++)view.update(.05,{x:99,z:18});
    assert.equal(view.status().phase,'settled');
    const cracked=root.getObjectByName('pavilion-fractured-slabs');
    let settled=sum(batch.count-6);
    for(let i=0;i<cracked.count;i++){cracked.getMatrixAt(i,matrix);settled+=matrix.determinant();}
    assert.equal(cracked.count>0,fullRubble);
    const blocks=view.colliders();
    assert.equal(blocks.length,2);
    assert.ok(blocks.every(b=>b.maxX<99||b.minX>99));
    view.dispose();
    return settled/whole;
  };
  const legacy=examine(false), fixed=examine(true);
  assert.ok(legacy<.95,legacy);
  assert.ok(Math.abs(fixed-1)<1e-6,fixed);
});

test('fracture geometry has closed winding and approximately unit physical volume',()=>{
  const g=buildFractureShard(THREE),p=g.getAttribute('position'),lines=new Map();
  const key=v=>v.toArray().map(x=>x.toFixed(5)).join(',');
  let v=0;
  for(let i=0;i<p.count;i+=3){
    const a=new THREE.Vector3().fromBufferAttribute(p,i),b=new THREE.Vector3().fromBufferAttribute(p,i+1),c=new THREE.Vector3().fromBufferAttribute(p,i+2);
    v+=a.dot(b.clone().cross(c))/6;
    for(const [s,t] of [[a,b],[b,c],[c,a]]){
      const x=key(s),y=key(t),k=[x,y].sort().join('/');
      const item=lines.get(k)??[0,0];
      item[0]++;item[1]+=x<y?1:-1;lines.set(k,item);
    }
  }
  assert.ok([...lines.values()].every(([n,d])=>n===2 && d===0));
  assert.ok(Math.abs(v-1)<1e-6,v);
  assert.equal(p.count/3,48);
  g.dispose();
});

test('low pavilion dust uses half the particles, expires, and leaves fragments unchanged',()=>{
  const sims=['standard','low','off'].map(style=>{
    const sim=new DestructionSim();
    sim.landPanel(99,0,3,false,style);
    return sim;
  });
  assert.deepEqual(sims.map(s=>s.dusts.length),[10,5,0]);
  assert.ok(sims[1].dusts.every(d=>d.groundHug && d.life<1.6 && d.vy<.5));
  assert.deepEqual(sims[0].chunks,sims[1].chunks);
  assert.deepEqual(sims[0].chunks,sims[2].chunks);
  for(let i=0;i<40;i++)sims[1].step(.05);
  assert.equal(sims[1].dusts.length,0);
});
