import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from './vendor/three.module.min.js';
import {makeHearthGarage} from './hearth-garage-stage.js';
import {thresholds} from './hearth-thresholds.js';
test('the single workshop leaf opens into its recess and shuts after you walk away',()=>{
 const scene=new T.Scene(),frame=thresholds('garage',17).find(s=>s.dest==='bench');
 const garage=makeHearthGarage(scene,{sign(){},workshopDoor:frame});
 const leaf=garage.workshopLeaf;
 assert.ok(leaf?.isMesh);
 const pivot=leaf.position.clone();
 const step=(from,count,pose)=>{for(let i=0;i<count;i++)garage.updateDoor((from+i)/60,pose);};
 step(0,30,{x:0,z:9});assert.equal(leaf.rotation.y,0);
 step(30,45,{x:-1,z:frame.z});assert.ok(leaf.rotation.y<-1.5);
 assert.ok(leaf.position.equals(pivot));
 const edge=new T.Vector3(.13,1,1.208).applyMatrix4((leaf.updateMatrixWorld(),leaf.matrixWorld));
 assert.ok(edge.x<pivot.x && pivot.x<-2.05);
 step(75,52,{x:0,z:9});assert.equal(leaf.rotation.y,0);
 garage.dispose();assert.equal(leaf.parent,null);
});
test('the shared guild scenery does not gain a workshop door',()=>{
 const scene=new T.Scene(),shared=makeHearthGarage(scene,{sign(){}});
 assert.equal(shared.workshopLeaf,null);
 shared.dispose();
});
