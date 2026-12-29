import assert from 'node:assert/strict';
import {test} from 'node:test';
import * as T from './vendor/three.module.min.js';
import {crushProps,heightAt} from './world.js';
import {createPropCrushArt} from './prop-crush-art.js';
import {createRailCrushArt} from './rail-crush-art.js';

test('crate reload after a live burst restores only grounded footprints and disposes every resource',()=>{
  const wood=crushProps.find(p=>p.kind==='wood'),drum=crushProps.find(p=>p.kind==='drum'),pallet=crushProps.find(p=>p.kind==='pallet');
  const scene=new T.Scene(),live=createPropCrushArt(T,scene,heightAt,crushProps);
  assert.equal(live.burst({...wood,dx:0,dz:-1,speed:13}),true);
  for(let i=0;i<12;i++)live.update(1/60);
  assert.ok(scene.getObjectByName('crate-grounded-boards').count>0);
  live.dispose();
  assert.equal(scene.children.length,0);

  const restored=createPropCrushArt(T,scene,heightAt,crushProps,[wood.id,drum.id,pallet.id]);
  assert.equal(scene.children.length,1);
  assert.equal(scene.getObjectByName('crush-intact-wood').count,crushProps.filter(p=>p.kind==='wood').length-1);
  assert.equal(scene.getObjectByName('crush-intact-drum').count,crushProps.filter(p=>p.kind==='drum').length-1);
  assert.equal(scene.getObjectByName('crush-wood-remains').count,2);
  assert.equal(scene.getObjectByName('crush-drum-remains').count,3);
  for(const name of ['splinters','lids','seams'])assert.equal(scene.getObjectByName('crush-flying-'+name).count,0);
  for(const name of ['crate-grounded-boards','crate-tiny-splinters'])assert.equal(scene.getObjectByName(name).count,0);

  const geometries=new Set(),materials=new Set();
  scene.traverse(o=>{if(!o.isMesh)return;geometries.add(o.geometry);materials.add(o.material)});
  const disposed={geometry:new Map(),material:new Map()};
  for(const g of geometries){disposed.geometry.set(g,0);g.addEventListener('dispose',()=>disposed.geometry.set(g,disposed.geometry.get(g)+1));}
  for(const m of materials){disposed.material.set(m,0);m.addEventListener('dispose',()=>disposed.material.set(m,disposed.material.get(m)+1));}
  restored.dispose();
  assert.equal(scene.children.length,0);
  for(const n of disposed.geometry.values())assert.equal(n,1);
  for(const n of disposed.material.values())assert.equal(n,1);
});

test('guardrail remains stay capped, evicted panels are disposed, and dispose clears active effects',()=>{
  const scene=new T.Scene(),art=createRailCrushArt(T,scene,()=>0);
  const tracked=[];
  const track=id=>{
    const panel=scene.getObjectByName('rail-crushed:'+id).children[0];
    const entry={id,geometry:panel.geometry,disposed:0};
    panel.geometry.addEventListener('dispose',()=>entry.disposed++);
    tracked.push(entry);
  };
  for(let i=0;i<18;i++){
    const id='rail-'+i;
    assert.equal(art.burst({id,x:0,z:0,dx:1,dz:0,dir:1,speed:13}),true);
    track(id);
  }
  const root=scene.getObjectByName('rail-crush-art');
  assert.equal(root.children.length,21);
  assert.equal(art.burst({id:'rail-18',x:0,z:0,dx:1,dz:0,dir:1,speed:13}),true);
  track('rail-18');

  assert.equal(tracked[0].disposed,1);
  assert.equal(scene.getObjectByName('rail-crushed:rail-0'),undefined);
  assert.equal(root.children.length,21);
  assert.equal(scene.getObjectByName('rail-steel-fragments').count,40);
  assert.equal(scene.getObjectByName('rail-sparks').count,26);
  assert.equal(scene.getObjectByName('rail-dust').count,14);

  art.update(1/60);
  art.dispose();
  assert.equal(scene.children.length,0);
  for(const entry of tracked)assert.equal(entry.disposed,1);
  assert.doesNotThrow(()=>art.dispose());
  assert.equal(art.burst({id:'after-dispose',x:0,z:0,dx:1,dz:0,dir:1,speed:13}),false);
  assert.doesNotThrow(()=>art.update(1/60));
  for(const entry of tracked)assert.equal(entry.disposed,1);
});
