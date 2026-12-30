import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/r188/three.module.min.js';
import {STADIUM,inStadiumForest,cedarCards} from '../js/stadium-forest.js';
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

test('cedar cards remain bounded',()=>{
 const near=cedarCards(THREE,3,5.7,1.9,9.65),far=cedarCards(THREE,2,5.7,1.9,9.65);
 assert.equal(near.index.count/3,6);
 assert.equal(far.index.count/3,4);
 near.dispose();far.dispose();
});
