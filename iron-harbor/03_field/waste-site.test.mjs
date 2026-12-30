import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from './vendor/three.module.min.js';
import {Batch} from './geometry.js';
import {roads,obstacles,terrainAt,byId,fieldGarage} from './world.js';
import {sites,frameFor,viewWeight,insideShoulder} from './waste-site.js';
import {addWasteArt,scatter,surveys} from './waste-art.js';

const site=sites.find(s=>s.id==='kazaki');
test('Kazaki uses the existing straight before the salvage junction, with smooth approaches',()=>{
  assert.strictEqual(site.from,roads[0][2]);
  assert.strictEqual(site.to,roads[0][4]);
  assert.equal(site.stretch.length,106);
  assert.deepEqual(site.stretch.at(106,0),[0,-201]);
  for(const {x,z} of Object.values(byId).filter(p=>p.type==='town'||p.id==='salvage')){
    assert.equal(viewWeight(site,x,z),0);
    assert.equal(insideShoulder(site,x,z),false);
  }
  for(const [x,z] of [[0,-70],[0,-216],[215.6,-346.4],[414,-312],[420,-300],[470,-304],[41,-127]]){
    assert.equal(viewWeight(site,x,z),0);
  }
  assert.equal(viewWeight(site,0,-125),1);
  for(let z=-220;z<-68;z+=.37)
    assert.ok(Math.abs(viewWeight(site,0,z)-viewWeight(site,0,z+.37))<.025);
});

test('placement and budget are deterministic and exclude traffic, water, props and garage',()=>{
  for(const {site,stones,grass} of surveys){
    assert.deepEqual(scatter(site),{stones,grass});
    assert.ok(stones.length<=site.limits.rocks&&grass.length<=site.limits.tufts);
    for(const {x,z,r} of [...stones,...grass]){
      assert.ok(insideShoulder(site,x,z));
      assert.ok(terrainAt(x,z).road>=5.1+r);
      assert.equal(terrainAt(x,z).type,'sand');
      assert.ok(Math.hypot(x-fieldGarage.x,z-fieldGarage.z)>=6+r);
      assert.ok(obstacles.every(o=>Math.hypot(x-o.x,z-o.z)>=o.r+r+.45));
    }
  }
  const empty=scatter({...site,limits:{...site.limits,triangles:0}});
  assert.deepEqual(empty,{stones:[],grass:[]});
});

test('a different bearing, terrain and local survey work without a copied layout',()=>{
  const stretch=frameFor({from:[0,-222],to:[80,-281]});
  const [x,z]=stretch.at(27,-11);
  assert.ok(Math.abs(stretch.along(x,z)-27)<1e-9);
  assert.ok(Math.abs(stretch.across(x,z)+11)<1e-9);
  const different=scatter({...site,stretch,pockets:[[27,-11,2]],landmark:null});
  assert.ok(different.stones.length>0);
  assert.ok(different.stones.every(o=>Math.abs(o.x-x)<=2&&Math.abs(o.z-z)<=2));
});

test('one bounded static mesh, finite BOB vertices, no world registration or draw outside view',()=>{
  const scene=new T.Scene(),count=obstacles.length;
  const uniforms={wasteView:{value:0},wasteIndex:{value:sites.indexOf(site)}};
  const update=addWasteArt(scene,new T.ShaderMaterial({uniforms}),Batch);
  assert.equal(scene.children.length,sites.length);
  update();
  assert.ok(scene.children.every(m=>!m.visible));
  uniforms.wasteView.value=1;update();
  const visible=scene.children.filter(m=>m.visible);
  assert.equal(visible.length,1);
  const {geometry:g,material:m}=visible[0];
  assert.ok(m.forceSinglePass&&m.transparent);
  assert.equal(g.attributes.position.count,g.attributes.cliffBounds.count);
  assert.ok(g.index.count/3<=site.limits.triangles);
  assert.ok(g.attributes.position.array.every(Number.isFinite));
  assert.equal(g.attributes.surface.array.filter(v=>v===-3).length,site.landmark.shape.faces.length);
  assert.equal(obstacles.length,count);
  for(const mesh of scene.children){mesh.geometry.dispose();mesh.material.dispose()}
});
