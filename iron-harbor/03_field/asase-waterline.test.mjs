import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from './vendor/three.module.min.js';
import {ASASE_WATERLINE,createAsaseTraceTalk,mountAsaseWaterline} from './asase-waterline.js';
import {heightAt,roadDistance,isBlocked} from './world.js';

const drive={x:356,z:-314,heading:Math.PI/2,speed:12,stage:'salvage',cargo:3,destination:null};
const pulse=(m,p,frames,options)=>Array.from({length:frames},()=>m.step(p,.05,options));
const scenes=(m,p,frames,options)=>[...new Set(pulse(m,p,frames,options).filter(Boolean))];

test('passing the sign triggers exactly two short optional lines, once; pose is untouched',()=>{
 const m=createAsaseTraceTalk(),before=structuredClone(drive);
 const lines=scenes(m,drive,140);
 assert.deepEqual(lines.map(o=>o.speaker),['レン','PONCO']);
 assert.equal(lines.every(o=>o.text.length<29),true);
 assert.equal(lines.some(o=>/船|港|旅/.test(o.text)),false);
 assert.deepEqual(drive,before);
 assert.deepEqual(scenes(m,drive,140),[]);
});
test('stopped, looking away, off shore edge, or busy gets no opening line',()=>{
 for(const p of [
  {...drive,speed:0},{...drive,heading:-Math.PI/2},{...drive,x:290},
  {...drive,z:-250},{...drive,x:NaN},
 ])assert.deepEqual(scenes(createAsaseTraceTalk(),p,25),[]);
 assert.deepEqual(scenes(createAsaseTraceTalk(),drive,30,{quiet:false}),[]);
 assert.deepEqual(scenes(createAsaseTraceTalk(),drive,30,{available:false}),[]);
});
test('a higher-priority notice instantly removes the line without resuming it too late',()=>{
 const m=createAsaseTraceTalk();
 assert.equal(scenes(m,drive,12).length,1);
 assert.equal(m.step(drive,.05,{quiet:false}),null);
 assert.deepEqual(scenes(m,drive,30),[]);
});
test('driving past before its line ends or losing the page cannot retain the caption',()=>{
 const a=createAsaseTraceTalk();
 assert.equal(scenes(a,drive,12).length,1);
 assert.equal(a.step({...drive,x:445},.05),null);
 const b=createAsaseTraceTalk();
 assert.equal(scenes(b,drive,12).length,1);
 b.leave();assert.equal(b.step(drive,.05),null);
});
test('the old sign is off the main road, ground-seated, uses one mesh and only existing paint',()=>{
 const {x,z}=ASASE_WATERLINE;
 assert.ok(roadDistance(x,z)>6);
 assert.equal(isBlocked(x,z,1.15,{treads:true}),false);
 const scene=new T.Scene(),original=new T.Mesh(new T.BoxGeometry(),new T.MeshBasicMaterial());
 original.name='集落・廃構 reference';scene.add(original);
 const dispose=mountAsaseWaterline({scene,heightAt});
 const trace=scene.children.find(m=>m.userData.asaseWaterline);
 assert.equal(scene.children.length,2);
 assert.equal(trace.material,original.material);
 assert.ok(trace.geometry.boundingSphere.radius>0);
 assert.ok(Math.abs(trace.geometry.boundingSphere.center.x-x)<.8);
 let destroyed=false;trace.geometry.addEventListener('dispose',()=>destroyed=true);
 dispose();assert.equal(destroyed,true);assert.deepEqual(scene.children,[original]);
});
