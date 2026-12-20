import assert from 'node:assert/strict';
import {test} from 'node:test';
import * as T from './vendor/three.module.min.js';
import {createPropCrushArt,woodImpactProfile} from './prop-crush-art.js';
import {crushProps,heightAt,isBlocked} from './world.js';
import {makeState,tick} from './travel.js';

test('crate board directions follow its slats and a fast hit ejects a third board',()=>{
  const a=woodImpactProfile({dx:1,dz:0,yaw:.21,speed:12,side:-1});
  const b=woodImpactProfile({dx:0,dz:-1,yaw:.21,speed:4,side:1});
  assert.ok(Math.abs(a.grainYaw-b.grainYaw-Math.PI/2)<1e-8);
  assert.equal(a.boards,3);assert.equal(b.boards,2);
  assert.equal(a.favouredSide,-1);assert.ok(a.chips>b.chips);
});

test('wood leaves a footprint; only a few large boards ground while tiny chips expire',()=>{
 const scene=new T.Scene(),p=crushProps.find(p=>p.kind==='wood'),art=createPropCrushArt(T,scene,()=>0,[p]);
 const mesh=(n)=>scene.getObjectByName(n);
 assert.equal(mesh('crush-intact-wood').count,1);
 assert.equal(art.burst({...p,dx:0,dz:-1,speed:13}),true);
 assert.equal(art.burst({...p,dx:0,dz:-1,speed:13}),false);
 assert.equal(mesh('crush-intact-wood').count,0);
 assert.equal(mesh('crush-wood-remains').count,1);
 const boards=mesh('crate-grounded-boards'),chips=mesh('crate-tiny-splinters');
 assert.equal(boards.count,3);
 assert.ok(chips.count>=7&&chips.count<=12);
 assert.equal(mesh('crush-flying-splinters').count,0);
 for(let i=0;i<89;i++)art.update(1/60);
 assert.equal(chips.count,0);assert.equal(boards.count,3);
 const m=new T.Matrix4(),v=new T.Vector3();
 for(let i=0;i<3;i++){
   boards.getMatrixAt(i,m);v.setFromMatrixPosition(m);
   assert.ok(v.y<.09 && v.y>.02);
 }
 for(let i=0;i<128;i++)art.update(1/60);
 assert.equal(boards.count,0);
 assert.equal(mesh('crush-wood-remains').count,1);
 art.dispose();assert.equal(scene.children.length,0);
});

test('the actual gate crate yields to a tank, emits one event, and does not mint cargo',()=>{
 const p=crushProps.find(p=>p.kind==='wood'&&p.z===-35);
 const s=Object.assign(makeState(),{x:p.x,z:p.z+2.61,y:heightAt(p.x,p.z+2.61),speed:8,heading:0});
 const e=[];
 for(let i=0;i<75;i++)tick(s,{drive:1},1/60,a=>e.push(a));
 assert.equal(e.filter(a=>a.type==='propCrush'&&a.id===p.id).length,1);
 assert.ok(s.z<p.z-4 && s.crushedProps.has(p.id));
 assert.equal(s.cargo,0);
 assert.equal(isBlocked(p.x,p.z,1.75,{treads:true,ignoreRails:true}),false);
});
