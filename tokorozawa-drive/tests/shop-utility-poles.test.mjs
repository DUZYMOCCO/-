import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/r188/three.module.min.js';
import {buildShopUtilityPoles} from '../js/exterior-scenery.js';
import {driveStep,newDamage} from '../js/drive.js';
import {SHOP_POLES} from '../js/store-layout.js';

test('startup utility pole parts fall together, cables and lights restore only when supported',()=>{
  let clock=0;
  const root=new THREE.Group(),m=new THREE.MeshBasicMaterial(),halo=new THREE.SpriteMaterial();
  const power=[];
  const poles=buildShopUtilityPoles(THREE,root,SHOP_POLES,{
    concrete:m,steel:m,bulb:m,halo,now:()=>clock,onPower:(i,on)=>power.push([i,on])
  });
  try {
    assert.deepEqual(poles.fixtures.map(f=>f.id),SHOP_POLES.map((_,i)=>'ext_pole_'+i));
    assert.ok(poles.fixtures.every(f=>f.breakaway));
    const game={events:[],shakeTimer:0,roadBodies:poles.fixtures,
      player:{x:-15,z:12.72,carYaw:Math.PI/2,carSpeed:6,damage:newDamage()}};
    for(let i=0;i<35;i++)driveStep(game,1/60);
    assert.equal(poles.fixtures[0].broken,true);
    assert.ok(game.player.x> -12.2 && game.player.carSpeed>4);
    assert.equal(poles.powered(0),false);
    assert.equal(poles.powered(1),true);
    assert.equal(root.getObjectByName('shop_wire_0_1').visible,false);
    assert.equal(root.getObjectByName('shop_wire_1_2').visible,true);
    const group=root.getObjectByName('shop_utility_pole_0');
    clock=800;
    poles.update();
    assert.ok(group.position.x> -12.2);
    const up=new THREE.Vector3(0,1,0).applyQuaternion(group.quaternion);
    assert.ok(up.x>.99 && Math.abs(up.y)<.04);
    assert.equal(group.children.at(-1).visible,false);
    poles.fixtures[1].strike({nx:-1,nz:0,speed:4,strength:.1});
    poles.fixtures[0].reset();
    assert.equal(root.getObjectByName('shop_wire_0_1').visible,false);
    poles.fixtures[1].reset();
    assert.equal(root.getObjectByName('shop_wire_0_1').visible,true);
    assert.deepEqual(group.position.toArray(),[-12.2,0,12.72]);
    assert.deepEqual(group.quaternion.toArray(),[0,0,0,1]);
    assert.deepEqual(power,[[0,false],[1,false],[0,true],[1,true]]);
  }finally{poles.dispose();m.dispose();halo.dispose();}
});
