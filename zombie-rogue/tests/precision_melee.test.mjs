import test from 'node:test';
import assert from 'node:assert/strict';
import * as r from '../../zombie-tps/js/rules.js';
test('precision bat windows, stop and vertical non-down',()=>{
 const W={...r.meleeStats('bat',1),precision:true};
 assert.equal(typeof r.precisionMeleeStage,'function');
 for(let step=0;step<3;step++){
  const spec=r.precisionMeleeStage(W,step);
  assert.deepEqual([spec.start,spec.active,spec.recovery,spec.stop],[6+step,2,4,8+step]);
  const s=r.newMeleeState();r.meleePress(s,W);s.step=step;
  for(let i=1;i<=spec.start;i++) assert.equal(r.meleeTick(s,W,1/60),i===spec.start?'hit':null);
 }
 assert.equal(r.meleeDown(W,'walker',2),0);
});

test('buffered combo consumes the next stage only after active and follow-through',()=>{
 const W={...r.meleeStats('bat',1),precision:true,combo:3,comboWin:.36};
 const s=r.newMeleeState();r.meleePress(s,W);r.meleePress(s,W);
 for(let i=1;i<=12;i++){
  const ev=r.meleeTick(s,W,1/60);
  if(i<12)assert.equal(s.step,0);
  else assert.equal(ev,'chain');
 }
 assert.equal(s.step,1);
 assert.equal(s.t,0);
 assert.equal(s.n,2);
});
