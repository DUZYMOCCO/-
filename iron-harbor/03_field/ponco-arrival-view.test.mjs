import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {makeState,tick,turnAround} from './travel.js';
import {introRide,startIntroRide} from './ponco-intro.js';
import {fieldRouteHud,fieldRouteDisplay} from './controls.js';
import {byId} from './world.js';

const read=rel=>readFileSync(new URL(rel,import.meta.url),'utf8');

test('PONCO arrival in the main-cannon view never leaves a stale 16 m HUD readout',()=>{
  const s=makeState();
  s.crewView='main';
  const ride=introRide(s,{turn:()=>turnAround(s),notify:()=>{}});
  assert.equal(ride.start(),true);
  const homeDisplays=[];
  for(let i=0;i<60*200&&ride.mode!=='off';i++){
    tick(s,ride.input({}),1/60,()=>{});
    if(s.atHome&&!s.departed&&s.returns>0)homeDisplays.push(fieldRouteDisplay(s));
  }
  assert.equal(ride.mode,'off');
  assert.equal(s.stage,'home');
  assert.equal(s.returns,1);
  assert.deepEqual(s.delivered,{'鉄片':2});
  assert.ok(homeDisplays.length>0,'the arrival HUD is observed after the home receipt');
  for(const display of homeDisplays)
    assert.ok(!(display.active&&display.meters==='16'),`stale 16 m after arrival: ${JSON.stringify(display)}`);
  assert.equal(ride.restartable,true);
  assert.equal(s.crewView,'main');
});

test('home alias (byId.home) uses the stopped workshop arrival instead of residual metres',()=>{
  const home=byId.home,workshop=byId.workshop;
  const stopped={atHome:true,departed:false,speed:0,turnTarget:null,stage:'home',destination:null,evacuationMode:'vehicle'};
  assert.deepEqual(fieldRouteHud(stopped,home,15.6),{arrived:true,goal:'工房に帰着',meters:'到着',unit:false});
  assert.deepEqual(fieldRouteHud(stopped,workshop,15.6),{arrived:true,goal:'工房に帰着',meters:'到着',unit:false});
  const edge=fieldRouteHud(stopped,home,16);
  assert.equal(edge.arrived,true);
  assert.equal(edge.meters,'到着');
  assert.equal(edge.unit,false);
  // Moving inside the radius is still an active manoeuvre, not an early arrival.
  const moving=fieldRouteHud({...stopped,speed:1.5,departed:true,stage:'return',destination:'home'},home,15.6);
  assert.equal(moving.arrived,false);
  assert.equal(moving.goal,'工房に戻る');
  assert.equal(moving.meters,'16');
  assert.equal(moving.unit,true);
  // The saved return path stores destination:'home'; the displayed marker must read as the workshop.
  assert.deepEqual(fieldRouteDisplay({...stopped,stage:'return',destination:'home'}),
    {active:true,marker:home,arrived:true,goal:'工房に帰着',meters:'到着',unit:false});
});

test('main-cannon view leaves the remaining PONCO re-departure and fire controls wired',()=>{
  const s=makeState();
  s.crewView='main';
  const ride=introRide(s,{turn:()=>turnAround(s),notify:()=>{}});
  assert.equal(ride.start(),true);
  for(let i=0;i<60*200&&ride.mode!=='off';i++)tick(s,ride.input({}),1/60,()=>{});
  assert.equal(ride.restartable,true);
  assert.equal(s.crewView,'main');
  assert.equal(s.destination,null);
  assert.equal(s.tier,0);
  assert.equal(Boolean(s.disabled),false);
  assert.equal(startIntroRide(ride,()=>{}),true);
  assert.equal(ride.mode,'running');
  assert.equal(s.crewView,'main'); // re-departure never requests another seat view

  const ponco=read('./ponco-intro.js');
  assert.ok(ponco.includes('b.hidden=s.townSeat||host.paused||(ride.mode===\'off\'&&!ride.restartable);'));
  assert.ok(!ponco.includes('b.hidden=s.townSeat||host.paused||ride.mode===\'off\';'),
    'the arrival button must not be hidden by mode off alone');
  assert.ok(ponco.includes('combatButton.hidden=s.townSeat||host.paused||!!s.tier||!!s.disabled||(!active&&s.crewView===\'drive\');'),
    'the seat PONCO button remains visible outside the drive view');
  const click=ponco.slice(ponco.indexOf("b.addEventListener('click'"),ponco.indexOf('host.setIntroInput'));
  assert.ok(click.includes('startIntroRide(ride'));
  assert.ok(!click.includes('preferPassengerView'));

  const adv=read('../integration/adventure.js');
  assert.ok(adv.includes("const viewLabels={drive:'運転',main:'主砲',secondary:'副砲',turret:'旋回席'};"));
  assert.ok(adv.includes('cameraButton.hidden=!!state.townSeat||!!state.tier||(state.evacuationMode!=null&&state.evacuationMode!==\'vehicle\');'));
  assert.ok(adv.includes('data-seat-name'), 'the current seat name is shown in the HUD');
  assert.ok(adv.includes('data-fire aria-label="撃つ" hidden>撃つ</button>'), 'one current-seat fire button');
  assert.ok(!adv.includes('data-power'), 'per-seat weapon buttons are gone, not merely hidden');
  const showStart=adv.indexOf('function showView()');
  const show=adv.slice(showStart,adv.indexOf('let aimTip=false',showStart));
  assert.ok(show.includes('viewLabels[state.crewView]'));
  assert.ok(show.includes('if(fireButton.hidden!==!action)fireButton.hidden=!action;'),
    'the single fire button follows the current seat action, not disability alone');
  assert.ok(!show.includes("state.crewView==='drive'"),'the seat switch stays available outside the drive view');
});

test('view wiring keeps cycle labels and returns to drive on the breakdown event',()=>{
  const field=read('./field.js');
  assert.ok(field.includes("const list=['drive','main','secondary','turret'];"));
  assert.ok(field.includes("if(host.paused||state.townSeat||state.tier||state.evacuationMode&&state.evacuationMode!=='vehicle')return state.crewView;"));
  const adv=read('../integration/adventure.js');
  const step=adv.slice(adv.indexOf("host.on('step'"),adv.indexOf("host.on('render'"));
  const start=step.indexOf("if(e.type==='breakdown')");
  assert.ok(start>=0);
  const block=step.slice(start,step.indexOf('if(e.type===',start+10));
  assert.ok(block.includes("state.crewView='drive';"));
  assert.ok(block.includes("state.destination='home';"));
});
