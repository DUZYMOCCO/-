import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/r188/three.module.min.js';
import {createHeightRegionEditor} from '../js/height-region.js';
import {generateRoadsideLayout,indexRoadsideArterials} from '../js/roadside-scenery.js';
import {createRoadMap} from '../js/road-map.js';

test('regional terrain edits match full normals, do not replace the mesh or upload distant vertices',()=>{
  const geometry=new THREE.PlaneGeometry(1000,1000,50,50).rotateX(-Math.PI/2);
  geometry.computeBoundingSphere();
  const pos=geometry.attributes.position;
  const farY=pos.getY(pos.count-1);
  const region=createHeightRegionEditor(geometry,{normals:true});
  const height=(x,z)=>x*.04-z*.025;
  const box=[-95,95,-70,70];
  const change=region(...box,height,edit=>edit.setY(0,9));
  assert.equal(change.visited,63);
  assert.ok(change.changed<change.visited+1&&change.changed>0);
  assert.equal(pos.getY(0),9);
  assert.equal(pos.getY(pos.count-1),farY);
  assert.equal(geometry.attributes.position,pos);
  assert.ok(pos.updateRanges.reduce((n,r)=>n+r.count,0)<pos.array.length/2);
  const reference=geometry.clone();
  reference.computeVertexNormals();
  const a=geometry.attributes.normal.array,b=reference.attributes.normal.array;
  for(let i=0;i<a.length;i++)assert.ok(Math.abs(a[i]-b[i])<2e-6,i);
  const next=region(...box,height);
  assert.equal(next.changed,0);
  geometry.dispose();reference.dispose();
});

test('roadside arterial index keeps exactly the original prop order and geometry',()=>{
  const roads=[
    {points:[[-1200,1520],[-20,1520],[1200,1520]],width:8,cls:1},
    {points:[[150,900],[150,2400]],width:8,cls:2},
    {points:[[-82,800],[-82,1980],[20,2150]],width:5,cls:0},
    {points:[[4000,4100],[5200,4120]],width:7,cls:1},
  ];
  const idx=indexRoadsideArterials(roads);
  for(const [x,z] of [[-1,1],[0,1],[1,1],[0,2],[3,3]]){
    const y=(x,z)=>Math.sin(.002*x)*12+z*.025;
    assert.deepEqual(
      generateRoadsideLayout(x,z,idx.get(x+'_'+z)||[],[],y),
      generateRoadsideLayout(x,z,roads,[],y)
    );
  }
  assert.ok(idx.get('0_1').length<roads.length);
});

test('the closed minimap does not build the world road list until reopened',()=>{
  const ctx=new Proxy({},{get:()=>()=>{}});
  const style={};
  const el={style,getContext:()=>ctx,append(){},addEventListener(k,v){this[k]=v;},removeEventListener(){},setAttribute(){},remove(){},blur(){}};
  const ownerDocument={
    defaultView:{devicePixelRatio:1,addEventListener(){},removeEventListener(){}},
    createElement:()=>({...el,style:{}}),
  };
  let button;
  const map=createRoadMap({ownerDocument,clientWidth:960,clientHeight:540,append(v){button=v;}});
  const p={x:0,z:0,carYaw:0};
  let calls=0;
  const read=()=>{calls++;return {roads:[{points:[[0,0],[2,3]],width:4}]}};
  map.update(null,read);assert.equal(calls,0);
  map.update(p,read);assert.equal(calls,1);
  button.click();map.update(p,read);assert.equal(calls,2);
  button.click();map.update(p,read);assert.equal(calls,2);
  button.click();map.update(p,read);assert.equal(calls,3);
  map.dispose();
});
