import test from 'node:test';
import assert from 'node:assert/strict';
import {cannonArc} from './cannon-ink.js';
import {createShotArt,resolveCannonEnd} from './shot-art.js';
import {buildCart} from '../05_art/cart.js';
import {forge} from '../05_art/foundry.js';
import * as T from '../03_field/vendor/three.module.min.js';
import {hullPickPart} from './seat-controls.js';

const aim={origin:{x:0,y:4,z:0},yaw:0,pitch:0};
const flat={heightAt:()=>0};

test('main sight and shell share the assisted target and follow it up to contact',()=>{
  const target={x:2,y:1,z:-12};
  const {end,landed,locked}=resolveCannonEnd(aim,target,flat);
  assert.ok(landed&&locked);
  assert.deepEqual(end,target);
  const shots=createShotArt(),arrivals=[];
  shots.fire({duration:.35,to:end,track:()=>target,impact:p=>arrivals.push(p)});
  shots.update(.2);
  assert.equal(arrivals.length,0);
  target.x=3;
  shots.update(.16);shots.update(1);
  assert.deepEqual(arrivals,[{x:3,y:1,z:-12}]);
});

test('a ground hit, a low obstacle and an open sight line are distinct',()=>{
  const ground=resolveCannonEnd({...aim,pitch:-Math.PI/6},null,flat);
  assert.ok(ground.landed&&!ground.locked);
  assert.equal(ground.end.y,.14);
  assert.ok(Math.abs(ground.end.z+8*Math.cos(Math.PI/6))<1e-6);
  const wall=resolveCannonEnd({...aim,origin:{x:0,y:1,z:0}},null,
    {...flat,isBlocked:(x,z)=>z<=-7});
  assert.deepEqual(wall,{landed:true,locked:false,end:{x:0,y:1,z:-7}});
  const miss=resolveCannonEnd(aim,null,flat);
  assert.deepEqual(miss,{landed:false,locked:false,end:{x:0,y:4,z:-24}});
});

test('the drawn arc joins the muzzle and sight centre with the requested rise',()=>{
  const a={x:300,y:400},b={x:150,y:250};
  assert.deepEqual(cannonArc(a,b,28,0),a);
  assert.deepEqual(cannonArc(a,b,28,.5),{x:225,y:297});
  assert.deepEqual(cannonArc(a,b,28,1),b);
});

test('the cart turret remains pickable and only the tube and socket recoil',()=>{
  const kit=forge(T),material=new T.MeshBasicMaterial();
  const {car}=buildCart(kit,material,{passenger:true});
  const mount=car.getObjectByName('arcade-cannon-mount');
  const tube=mount.getObjectByName('arcade-cannon-sleeve');
  const tip=tube.getObjectByName('arcade-muzzle-socket');
  assert.equal(hullPickPart(tube),'turret');
  assert.equal(hullPickPart(mount.children.find(child=>child!==tube)),'turret');
  assert.ok(tip.position.z<tube.geometry.boundingBox.min.z);
  const before=tip.getWorldPosition(new T.Vector3()),centre=mount.getWorldPosition(new T.Vector3());
  tube.position.z=.3;
  assert.ok(Math.abs(tip.getWorldPosition(new T.Vector3()).distanceTo(before)-.3)<1e-6);
  assert.deepEqual(mount.getWorldPosition(new T.Vector3()),centre);
  car.traverse(o=>o.geometry?.dispose());material.dispose();kit.clear();
});
