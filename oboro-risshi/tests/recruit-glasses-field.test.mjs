import test from 'node:test';
import assert from 'node:assert/strict';
import { drawPortraitFrame } from '../js/recruit-glasses-field.js?v=2';
import { portraitFrameStyle } from '../js/recruit-glasses-fit.js?v=2';

test('field eyewear matches portrait style but uses the supplied world sprite pupil locations',()=>{
  const calls=[];
  const ctx=new Proxy({},{
    get:(target,key)=>target[key] || ((...args)=>calls.push([key,...args])),
    set:(target,key,val)=>{calls.push([key,val]);target[key]=val;return true;}
  });
  const p={role:'archer',tile:9,variant:1},l={x:3,y:30},r={x:7,y:27};
  assert.equal(portraitFrameStyle(p.role,p.tile),'vermilion');
  assert.ok(drawPortraitFrame(ctx,l,r,p,true));
  assert.deepEqual(calls.find(a=>a[0]==='translate'),['translate',5,28.5]);
  assert.deepEqual(calls.find(a=>a[0]==='scale'),['scale',5,5]);
  assert.deepEqual(calls.find(a=>a[0]==='strokeStyle'),['strokeStyle','#973c46']);
  assert.equal(calls.filter(a=>a[0]==='stroke').length,5);
  assert.equal(drawPortraitFrame(ctx,l,l,p),false);
  assert.equal(drawPortraitFrame(ctx,l,r,{role:'shinobi',tile:0}),false);
});
