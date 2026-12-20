import assert from 'node:assert/strict';
import {test} from 'node:test';
import * as T from './vendor/three.module.min.js';
import {createRailCrushArt,railImpactProfile} from './rail-crush-art.js';

test('rail bend reads signed direction and speed rather than using one animation',()=>{
  const front=railImpactProfile({dx:1,dz:0,dir:1,speed:13});
  const peel=railImpactProfile({dx:.4,dz:-.916,dir:1,speed:13});
  assert.equal(front.peel,false);
  assert.equal(front.slideZ,0);
  assert.equal(peel.peel,true);
  assert.ok(peel.slideZ<-.9 && peel.yaw>0 && peel.time>front.time);
  assert.ok(railImpactProfile({dx:-.4,dz:.916,dir:-1,speed:5}).slideZ>.5);
  assert.equal(front.debris,3);
  assert.equal(railImpactProfile({dx:1,dz:0,speed:4}).debris,2);
});

test('front fold flattens; peel lifts one end; few big chips land and expire',()=>{
  const read=(id,dx,dz)=>{
    const scene=new T.Scene(),art=createRailCrushArt(T,scene,()=>0);
    assert.equal(art.burst({id,x:0,z:0,dx,dz,dir:1,speed:13}),true);
    assert.equal(art.burst({id,x:0,z:0,dx,dz,dir:1,speed:13}),false);
    const remnant=scene.getObjectByName('rail-crushed:'+id);
    const large=scene.getObjectByName('rail-steel-fragments');
    assert.equal(large.count,3);
    const initial=new T.Matrix4();
    large.getMatrixAt(0,initial);
    for(let i=0;i<29;i++)art.update(1/60);
    const flying=new T.Matrix4();
    large.getMatrixAt(0,flying);
    assert.notDeepEqual(initial.elements,flying.elements);
    for(let i=0;i<57;i++)art.update(1/60);
    const ground=new T.Vector3().setFromMatrixPosition((large.getMatrixAt(0,flying),flying));
    assert.ok(Math.abs(ground.y-.045)<.005);
    const pos=remnant.children[0].geometry.getAttribute('position');
    const highest=Math.max(...Array.from({length:pos.count},(_,i)=>pos.getY(i)));
    const result={highest,z:remnant.position.z,tilt:remnant.rotation.z,twist:remnant.rotation.y};
    for(let i=0;i<137;i++)art.update(1/60);
    assert.equal(large.count,0);
    art.dispose();
    assert.equal(scene.children.length,0);
    return result;
  };
  const front=read('match',1,0),peel=read('match',.421,-.907);
  assert.equal(front.tilt,0);
  assert.equal(front.z,0);
  assert.ok(peel.z<-.9 && peel.twist>.25);
  assert.ok(peel.highest>front.highest+.28);
});
