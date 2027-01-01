import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../../03_field/vendor/three.module.min.js';
import {createArtPack} from '../../05_art/art-pack.js';
import {P} from '../../05_art/foundry.js';

test('cart-only paint reuses the original geometry, emission channel and sky uniforms',()=>{
  const sky=Object.fromEntries(['skyTop','skyLow','sunVector','sunColor'].map(k=>[k,{value:new T.Vector3()}]));
  const options={onboardCompanion:true,rearDurabilityGauge:true};
  const a=createArtPack(T,options), b=createArtPack(T,{...options,paintSky:sky});
  const meshes=root=>{const m=[];root.traverse(o=>{if(o.isMesh)m.push(o)});return m};
  const painted=[P.enamel,P.teal,P.ochre,P.hull];
  const marked=new Set(), mats=new Set();
  try{
    assert.deepEqual(a.describe(),b.describe());
    for(const key of Object.keys(a.describe().actors)){
      const before=meshes(a[key]),after=meshes(b[key]);
      assert.equal(before.length,after.length);
      for(const [i,mesh] of after.entries()){
        const old=before[i],x=old.geometry,y=mesh.geometry;
        assert.equal(mesh.name,old.name);
        assert.deepEqual(x.index?.array,y.index?.array);
        assert.deepEqual(Object.keys(x.attributes),Object.keys(y.attributes));
        for(const [name,attr] of Object.entries(y.attributes)){
          const original=x.attributes[name].array;
          if(name!=='finish'||!mesh.material.defines.CART_COAT){
            assert.deepEqual(original,attr.array);
            continue;
          }
          mats.add(mesh.material);
          assert.equal(key,'car');
          for(let j=0;j<original.length;j+=4){
            const paint=painted.find(p=>p.slice(1,4).every((v,k)=>Math.fround(v)===original[j+k]));
            for(let k=0;k<3;k++)assert.equal(attr.array[j+k],original[j+k]);
            if(paint)marked.add(paint);
            assert.equal(attr.array[j+3],paint?-1:original[j+3]);
          }
        }
      }
    }
    assert.equal(marked.size,4);
    assert.equal(mats.size,1);
    const shader={...T.ShaderLib.standard,uniforms:{}};
    [...mats][0].onBeforeCompile(shader);
    for(const [name,k] of Object.entries({coatLow:'skyLow',coatTop:'skyTop',coatSun:'sunColor',coatDir:'sunVector'})){
      assert.equal(shader.uniforms[name],sky[k]);
    }
    for(const chassis of ['cart','skiff','cart']){
      b.update({chassis});
      assert.equal(shader.uniforms.coatCart.value,Number(chassis==='cart'));
    }
  }finally{a.dispose();b.dispose()}
});
