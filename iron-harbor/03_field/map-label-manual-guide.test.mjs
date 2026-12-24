import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fieldHint,mapPoint,mapHereInfo,mapLabelSide} from './controls.js';
import {WRECK_TYPE_NAME} from '../integration/outlaw-salvage.js';
import {makeState,tick,turnAround,actionFor,objective,pathTo} from './travel.js';
import {angle} from './world.js';
import {introRide} from './ponco-intro.js';

const car={destination:null,tier:0,disabled:false,evacuationMode:'vehicle',blockageTime:0};

// At home the ▲ sits exactly on the 炉ノ窪 pin. Only the pin label moves aside.
test('current-location triangle keeps its point and the 炉ノ窪 label moves above it',()=>{
  const info=mapHereInfo({x:0,z:0,heading:0,evacuationMode:'vehicle'});
  assert.deepEqual({x:info.here.x,z:info.here.z},mapPoint(0,0));
  assert.equal(mapLabelSide(info.here,{x:0,z:0}),'above');
  assert.equal(mapLabelSide(info.here,{x:0,z:-222}),'');
  assert.equal(mapLabelSide(null,{x:0,z:0}),'');
  const css=readFileSync(new URL('./field.css',import.meta.url),'utf8');
  assert.match(css,/button\.label-above\{transform:translate\(-50%,-155%\)\}/);
  assert.match(css,/button\.label-below\{transform:translate\(-50%,55%\)\}/);
  const src=readFileSync(new URL('./controls.js',import.meta.url),'utf8');
  assert.ok(src.includes('mapLabelSide(marks.here,m)'));
});

test('a pin in the upper half moves its label downward instead',()=>{
  const s={x:-208,z:-628,heading:0,evacuationMode:'vehicle'};
  const info=mapHereInfo(s);
  assert.deepEqual({x:info.here.x,z:info.here.z},mapPoint(-208,-628));
  assert.equal(mapLabelSide(info.here,{x:-208,z:-628}),'below');
});

// PONCO's own return turn is auto-driving. The manual W guide is only for the
// player's turn, and it stays exactly as before while driving by hand.
test('manual turn keeps the W guide and PONCO auto return names its own turn',()=>{
  const turning={...car,stage:'return',turnTarget:1,speed:0};
  assert.equal(fieldHint(turning,{arrow:0}).next,'方向転換中。そのまま W を長押し');
  const autoTurn=fieldHint(turning,{arrow:0,autoDriving:true}).next;
  assert.match(autoTurn,/PONCO/);
  assert.doesNotMatch(autoTurn,/W を|切り返し/);

  const waiting={...car,stage:'return',turnTarget:null,speed:0,hold:'salvage'};
  assert.equal(fieldHint(waiting,{arrow:Math.PI/2}).next,'切り返し（Q）で工房の方へ');
  assert.match(fieldHint(waiting,{arrow:Math.PI/2,autoDriving:true}).next,/PONCO/);

  const stopped={...car,stage:'return',turnTarget:null,speed:0,hold:null};
  assert.equal(fieldHint(stopped,{arrow:0}).next,'W を長押しで工房へ戻ろう');
  assert.equal(fieldHint({...stopped,hold:'salvage'},{arrow:0}).next,'W を押し直して工房へ');
  const autoStopped=fieldHint({...stopped,hold:'salvage'},{arrow:0,autoDriving:true}).next;
  assert.match(autoStopped,/PONCO/);
  assert.doesNotMatch(autoStopped,/W を/);
});

test('a full PONCO round trip never re-sets the manual W guide while it drives',()=>{
  const s=makeState();
  const ride=introRide(s,{turn:()=>turnAround(s),notify:()=>{}});
  assert.equal(ride.start(),true);
  const hints=[];
  for(let i=0;i<60*200&&ride.mode!=='off';i++){
    const auto=ride.mode==='running';
    tick(s,ride.input({}),1/60,()=>{});
    const goal=objective(s),waypoint=pathTo(s,goal)[0]||goal;
    const arrow=angle(Math.atan2(waypoint.x-s.x,s.z-waypoint.z)-s.heading);
    const next=fieldHint(s,{arrow,actionNow:actionFor(s),autoDriving:auto}).next;
    if(auto){assert.doesNotMatch(next,/W を|切り返し/,`auto hint at frame ${i}: ${next}`);hints.push(next)}
  }
  assert.equal(ride.mode,'off');
  assert.equal(s.stage,'home');
  assert.ok(hints.some(h=>/PONCO/.test(h)));
});

test('only the enemy label 无法者 is corrected to 無法者',()=>{
  assert.equal(WRECK_TYPE_NAME,'無法者の遺棄車体');
  assert.doesNotMatch(WRECK_TYPE_NAME,/无/);
});
