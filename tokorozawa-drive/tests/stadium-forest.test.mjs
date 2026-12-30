import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/r188/three.module.min.js';
import {STADIUM,inStadiumForest,cedarCards,windLeaves,FOREST_LEAVES_MAX} from '../js/stadium-forest.js';
import {stadiumGrove} from '../js/roadside-scenery.js';

test('stadium hill infill is bounded, ordered, and clear of the road',()=>{
 const major=[{width:8,points:[[-4600,STADIUM.z],[-4010,STADIUM.z]]}];
 const layout={pines:[],broadleaves:[]};
 const grove=stadiumGrove(-5,-4,major,[],()=>7,layout);
 assert.ok(grove.length>0&&grove.length<=66);
 assert.deepEqual(grove,stadiumGrove(-5,-4,major,[],()=>7,layout));
 assert.equal(stadiumGrove(-3,-3,major,[],()=>7,layout).length,0);
 assert.ok(grove.every(p=>inStadiumForest(p.x,p.z)&&p.y===7&&Math.abs(p.z-STADIUM.z)>=37));
});

test('cedar card geometry and leaf gust stay bounded and clean up',()=>{
 const near=cedarCards(THREE,3,5.7,1.9,9.65),far=cedarCards(THREE,2,5.7,1.9,9.65);
 assert.equal(near.index.count/3,6);
 assert.equal(far.index.count/3,4);
 near.dispose();far.dispose();
 const scene=new THREE.Scene(), gust=windLeaves(THREE,scene),start={x:STADIUM.x,z:STADIUM.z,drive:true};
 const tree={x:start.x+6,z:start.z,y:2};
 gust.update(1/60,start,()=>tree);
 assert.equal(scene.children.length,0);
 let peak=0;
 for(let i=1;i<=100;i++){
   gust.update(1/60,{...start,z:start.z+i*.15},()=>tree);
   peak=Math.max(peak,scene.children[0]?.count||0);
 }
 assert.ok(peak>0&&peak<=FOREST_LEAVES_MAX);
 gust.update(1/60,{...start,drive:false},()=>tree);
 assert.equal(scene.children[0].visible,false);
 gust.dispose();
 assert.equal(scene.children.length,0);
});
