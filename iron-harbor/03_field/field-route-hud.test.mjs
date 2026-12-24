import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fieldRouteHud} from './controls.js';

const workshop={id:'workshop',r:16,name:'炉ノ窪工房'};

test('normal driving keeps distance and direction arrow',()=>{
 const s={atHome:false,departed:true,speed:6,turnTarget:null};
 assert.deepEqual(fieldRouteHud(s,workshop,42),{arrived:false,goal:'工房に戻る',meters:'42',unit:true});
 // Inside the arrival radius but still moving: do not claim arrival yet.
 Object.assign(s,{atHome:true,speed:1.5});
 const r=fieldRouteHud(s,workshop,15.6);
 assert.equal(r.arrived,false);
 assert.equal(r.goal,'工房に戻る');
 assert.equal(r.meters,'16');
 assert.equal(r.unit,true);
});

test('stopped workshop arrival shows arrived instead of residual metres',()=>{
 const s={atHome:true,departed:false,speed:0,turnTarget:null,stage:'home'};
 assert.deepEqual(fieldRouteHud(s,workshop,15.6),{arrived:true,goal:'工房に帰着',meters:'到着',unit:false});
 const edge=fieldRouteHud(s,workshop,16);
 assert.equal(edge.arrived,true);
 assert.equal(edge.meters,'到着');
 assert.equal(edge.unit,false);
 // Turning in place is still an active manoeuvre, not a stopped arrival.
 assert.equal(fieldRouteHud({...s,turnTarget:0},workshop,15.6).arrived,false);
});

test('other destinations keep the existing arrival readout',()=>{
 const town={id:'timber',r:31,name:'風切峠'};
 const s={atHome:false,departed:true,speed:3,turnTarget:null};
 assert.deepEqual(fieldRouteHud(s,town,12),{arrived:true,goal:'目的地に到着',meters:'12',unit:true});
 assert.deepEqual(fieldRouteHud(s,town,88),{arrived:false,goal:'風切峠へ',meters:'88',unit:true});
});
