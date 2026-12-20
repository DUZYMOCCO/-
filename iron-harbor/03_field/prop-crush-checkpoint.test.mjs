import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from './vendor/three.module.min.js';
import {crushProps,heightAt,isBlocked} from './world.js';
import {makeState,tick} from './travel.js';
import {createPropCrushArt} from './prop-crush-art.js';
import {propCrushCheckpoint,PROP_CRUSH_SAVE} from './prop-crush-checkpoint.js';

const w=crushProps.find(p=>p.kind==='wood'),d=crushProps.find(p=>p.kind==='drum');
function memory(){
 const values=new Map();
 return {getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)};
}
function cross(saved,place,checkpoint){
 const x=place.x+1,z=place.z+4;
 const state=Object.assign(makeState(),{x,z,y:heightAt(x,z),heading:0,speed:5,crushedProps:new Set(saved)});
 const events=[];
 for(let j=0;j<60;j++)tick(state,{drive:.32},1/60,e=>{
  if(e.type==='propCrush'){events.push(e.id);checkpoint?.remember(state.crushedProps)}
 });
 return {state,events};
}
test('crush writes once; crossing the same spot after reload never plays it twice or adds cargo',()=>{
 const store=memory(),checkpoint=propCrushCheckpoint(crushProps,store);
 const first=cross([],w,checkpoint);
 assert.equal(first.events.filter(id=>id===w.id).length,1);
 assert.ok(isBlocked(w.x,w.z,.38));
 assert.ok(!isBlocked(w.x,w.z,.38,{destroyedProps:first.state.crushedProps}));
 assert.deepEqual(checkpoint.restore(),[w.id]);
 const second=cross(propCrushCheckpoint(crushProps,store).restore(),w);
 assert.deepEqual(second.events,[]);
 assert.equal(second.state.cargo,0);
 assert.deepEqual(second.state.cargoGoods,{});
 assert.ok(second.state.z<w.z-2);
});
test('reload restores grounded remains, does not replay any flying pieces',()=>{
 const scene=new T.Scene(),live=createPropCrushArt(T,scene,heightAt,crushProps);
 const n=scene.getObjectByName('crush-intact-wood').count;
 live.dispose();
 const restored=createPropCrushArt(T,scene,heightAt,crushProps,[w.id,d.id,'unknown']);
 try{
  assert.equal(scene.getObjectByName('crush-intact-wood').count,n-1);
  assert.equal(scene.getObjectByName('crush-wood-remains').count,1);
  assert.equal(scene.getObjectByName('crush-drum-remains').count,1);
  assert.equal(restored.burst(w),false);
  for(const name of ['splinters','lids','seams'])assert.equal(scene.getObjectByName('crush-flying-'+name).count,0);
  for(const mesh of ['crate-grounded-boards','crate-tiny-splinters'])assert.equal(scene.getObjectByName(mesh).count,0);
 }finally{restored.dispose();}
});
test('damaged saves are ignored, duplicate/unknown ids are dropped, tab wins merge',()=>{
 const store=memory(),first=propCrushCheckpoint(crushProps,store),second=propCrushCheckpoint(crushProps,store);
 store.setItem(PROP_CRUSH_SAVE,'{');
 assert.deepEqual(first.restore(),[]);
 store.setItem(PROP_CRUSH_SAVE,JSON.stringify([w.id,w.id,'unknown',null]));
 assert.deepEqual(first.restore(),[w.id]);
 second.remember([d.id]);
 assert.deepEqual(first.restore(),[w.id,d.id]);
});
test('blocked storage never raises into gameplay',()=>{
 const no={getItem(){throw Error()},setItem(){throw Error()}};
 const c=propCrushCheckpoint(crushProps,no);
 assert.deepEqual(c.restore(),[]);
 assert.doesNotThrow(()=>c.remember([w.id]));
});
