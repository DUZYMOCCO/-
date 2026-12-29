import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ROOMS,passage,annexStage} from '../03_field/hearth-town-routes.js';
import {townLandings,townTransit} from '../03_field/hearth-town-transit.js';
import {DOCKS,ROAD,MODEL_BOUND,TEMP_LARGE,newDrive,drive,dockAt,dockOf,dockMargins,routeGuide,routeSigns,clearance,segment,wetGate,VISITED_Z} from '../03_field/hearth-lake-drive.js';
import {HEARTH_TOWN_KEY,hearthTownState,parkedTownVehicle,readHearthTown,writeHearthTown,townDriveStart,canRestoreHearthTown} from './hearth-town-checkpoint.js';

const lakePose={dock:'lake',x:0,z:132.26,a:Math.PI};
const memStorage=(seed={})=>{
 const map=new Map(Object.entries(seed)),writes=[];
 return {map,writes,getItem:k=>map.has(k)?map.get(k):null,setItem:(k,v)=>{writes.push(k);map.set(k,String(v));},removeItem:k=>map.delete(k)};
};
const near=(a,b,eps=1e-9)=>Math.abs(a-b)<=eps;

test('district travel graph: twelve landings, three external exits, the sunken cave stays closed',()=>{
 const stops=townLandings('lake');
 assert.equal(stops.length,12);
 assert.deepEqual(stops.filter(s=>s.current).map(s=>s.id),['lake']);
 assert.ok(stops.every(s=>Object.hasOwn(ROOMS,s.id)));
 for(const [from,to,external] of [['lake','homes',false],['crossing','lake',false],['garden','lake',false],['hall','crossing',false],['lake','bench',true],['crossing','garden',true],['crossing','hall',true]]){
  assert.deepEqual(townTransit(from,to),{ok:true,external,to});
 }
 for(const [from,to] of [['lake','lake'],['sea','lake'],['lake','sea'],['lake','nowhere'],['surface','lake']]){
  assert.equal(townTransit(from,to).ok,false,from+'→'+to);
 }
 assert.equal(passage('crossing','lake').ok,true);
 assert.equal(passage('crossing','garden').external,true);
 assert.equal(passage('crossing','annex').ok,false);
 assert.equal(passage('lake','sea').ok,false);
 assert.equal(passage('lake','crossing',{deepDive:true}).ok,true);
 for(const d of DOCKS)assert.ok(ROOMS[d.room]?.links?.length,d.room+' is a real district');
 assert.deepEqual([0,1,7,8,99].map(annexStage),[0,1,1,2,2]);
});

test('vehicle route: every dock keeps side and headroom for the current and future hulls',()=>{
 for(const d of DOCKS){
  const r=segment(d.z);
  assert.ok(d.z>=r.z&&d.z<r.end,d.room+' dock is on its road segment');
  assert.ok(d.room==='ramp'||d.room==='garage'||d.room==='lake');
  assert.ok(townDriveStart(d.room,null),d.room+' can start a trial');
 }
 assert.ok(DOCKS.every((d,i)=>i===0||d.z-DOCKS[i-1].z>1.75*2),'dock landings never overlap');
 for(const m of dockMargins()){
  assert.ok(m.side>=0&&m.bigSide>=0,m.room+' side margin');
  assert.ok(m.head>0&&m.bigHead>=0,m.room+' headroom');
 }
 for(const g of routeGuide()){
  assert.ok(g.side>=0&&g.headroom>=0,g.id+' wayfinding margin');
  assert.ok(g.ahead===undefined&&g.next===null||'lake'===g.next||DOCKS.some(d=>d.room===g.next));
 }
 const signs=routeSigns();
 assert.equal(signs.length,5);
 for(const s of signs){const r=segment(s.z);assert.ok(s.z>=r.z&&s.z<r.end);assert.ok(s.side>=0&&s.headroom>=0);assert.ok(s.metres>0);}
 assert.ok(wetGate>ROAD.at(-1).z&&wetGate<ROAD.at(-1).end);
});

test('a full trial drive reaches the underground lake and stops inside its dock zone',()=>{
 const dt=1/60;let p=newDrive();
 assert.equal(p.z,0,'the default trial starts on the clear freight-entrance floor');
 for(let i=0;i<4000&&p.z<130;i++){p=drive(p,{gas:1},dt);assert.equal(p.bump,false,'lane is clear at '+p.z.toFixed(2));}
 assert.ok(p.z>=130&&p.z<VISITED_Z+1.2,'reached the lake threshold: '+p.z.toFixed(2));
 assert.equal(p.visited,true);
 for(let i=0;i<4000&&p.v!==0;i++)p=drive(p,{gas:0},dt);
 const d=dockAt(p);
 assert.equal(d?.room,'lake','coasting from the threshold settles on the lake dock, z='+p.z.toFixed(2));
 assert.equal(p.arrived,false);
 assert.ok(clearance(p,MODEL_BOUND));
 const parked=parkedTownVehicle('lake',p);
 assert.ok(parked,'stopped dock pose is a valid checkpoint');
 assert.deepEqual(parked,{dock:'lake',x:p.x,z:p.z,a:Math.atan2(Math.sin(p.a),Math.cos(p.a))});
 const again=townDriveStart('lake',parked);
 assert.ok(again);
 assert.ok(near(again.x,parked.x)&&near(again.z,parked.z)&&near(again.a,parked.a));
 assert.equal(again.v,0);
 assert.equal(again.visited,true);
});

test('parking checkpoint: only a stopped pose inside the lake landing, and no other dock, is accepted',()=>{
 const inside={x:0,z:132.26,a:Math.PI};
 assert.equal(parkedTownVehicle('lake',inside)?.dock,'lake');
 assert.equal(parkedTownVehicle('lake',{...inside,z:135.75})?.dock,'lake','1.75m boundary is inclusive');
 assert.equal(parkedTownVehicle('lake',{...inside,z:135.76}),null,'just outside the upper gap');
 assert.equal(parkedTownVehicle('lake',{...inside,z:132.24}),null,'just outside the lower gap');
 assert.equal(parkedTownVehicle('lake',{...inside,z:132.25})?.dock,'lake');
 assert.equal(parkedTownVehicle('garage',lakePose),null,'lake pose is not a garage park');
 assert.equal(parkedTownVehicle('ramp',lakePose),null);
 assert.equal(parkedTownVehicle('sea',lakePose),null);
 assert.equal(parkedTownVehicle('lake',null),null);
 for(const bad of [{x:NaN,z:132.26,a:0},{x:0,z:134,a:Infinity},{x:0,z:134}])assert.equal(parkedTownVehicle('lake',bad),null);
 assert.deepEqual(parkedTownVehicle('lake',{...inside,v:9}),{dock:'lake',x:0,z:inside.z,a:Math.atan2(Math.sin(inside.a),Math.cos(inside.a))},'snapshot speed is ignored, the saved hull is stationary');
 assert.equal(dockAt({...inside,v:0.25})?.room,'lake');
 assert.equal(dockAt({...inside,v:0.26}),null,'a still moving hull exposes no landing');
 const spin={...inside,a:0};
 assert.ok(parkedTownVehicle('lake',spin),'heading is kept as saved');
});

test('walking after parking keeps the lake hull, and a reload restores district + vehicle together',()=>{
 const storage=memStorage({'iron-harbor:workshop:v2':'existing-profile','iron-harbor:survey:v1':'{"version":1}'});
 const parked=parkedTownVehicle('lake',{x:0,z:132.26,a:Math.PI});
 const parkedAtGate=hearthTownState({place:'lake',atGate:true,parked});
 assert.deepEqual(parkedAtGate,{place:'lake',atGate:true,benchBack:'hall',parked});
 assert.equal(writeHearthTown(storage,parkedAtGate),true);
 assert.deepEqual(storage.writes,[HEARTH_TOWN_KEY],'only the town key is written');
 assert.equal(storage.map.get('iron-harbor:workshop:v2'),'existing-profile');
 assert.equal(storage.map.get('iron-harbor:survey:v1'),'{"version":1}');
 // Walk to another district: place changes, atGate clears, the hull stays parked.
 assert.equal(writeHearthTown(storage,{place:'homes',atGate:false,benchBack:'hall',parked}),true);
 const restored=readHearthTown(storage);
 assert.equal(restored.place,'homes');
 assert.equal(restored.atGate,false);
 assert.equal(restored.parked.dock,'lake');
 assert.ok(near(restored.parked.z,parked.z));
 assert.ok(near(restored.parked.a,Math.PI));
 // The walk to the lake and the disembark are written separately.
 writeHearthTown(storage,{place:'lake',atGate:false,parked});
 writeHearthTown(storage,{place:'lake',atGate:true,parked});
 assert.deepEqual(readHearthTown(storage),{place:'lake',atGate:true,benchBack:'hall',parked});
 // Boarding uses the restored pose with no drift.
 const board=townDriveStart('lake',readHearthTown(storage).parked);
 assert.ok(board&&near(board.z,parked.z)&&near(board.a,parked.a)&&board.v===0);
});

test('checkpoint reader tolerates old, foreign and corrupt data without touching field saves',()=>{
 const storage=memStorage({
  [HEARTH_TOWN_KEY]:JSON.stringify({place:'lake',atGate:true,benchBack:'garage',parked:lakePose,cargo:9,destination:'home',survey:{x:1}}),
 });
 const s=readHearthTown(storage);
 assert.deepEqual(s,{place:'lake',atGate:true,benchBack:'garage',parked:lakePose});
 assert.deepEqual(Object.keys(s),['place','atGate','benchBack','parked'],'only the town fields exist');
 assert.equal(hearthTownState(null).place,'surface');
 assert.equal(hearthTownState({place:'sea',atGate:true}).place,'surface');
 assert.equal(hearthTownState({place:'garden',atGate:true}).atGate,false,'atGate is only for dock rooms');
 assert.equal(hearthTownState({place:'lake',atGate:true}).atGate,true);
 assert.equal(hearthTownState({place:'homes',atGate:true,parked:lakePose}).atGate,false);
 assert.equal(hearthTownState({place:'homes',atGate:false,parked:lakePose}).parked.dock,'lake','walking to another district keeps the hull');
 assert.equal(hearthTownState({place:'bench',benchBack:'garage'}).benchBack,'garage');
 assert.equal(hearthTownState({place:'bench',benchBack:'nonsense'}).benchBack,'hall');
 assert.equal(hearthTownState({place:'homes',parked:{dock:'lake',x:5,z:60,a:0}}).parked,null,'invalid pose is dropped');
 assert.equal(hearthTownState({place:'homes',parked:{dock:'garage',x:0,z:59,a:0}}).parked.dock,'garage');
 const broken=memStorage({[HEARTH_TOWN_KEY]:'{broken'});
 assert.equal(readHearthTown(broken).place,'surface');
 const noKey=memStorage();
 assert.equal(readHearthTown(noKey).place,'surface');
 assert.equal(writeHearthTown(null,{place:'lake'}),false);
 const denied={getItem(){throw new Error('denied')},setItem(){throw new Error('denied')}};
 assert.equal(readHearthTown(denied).place,'surface');
 assert.equal(writeHearthTown(denied,{place:'lake'}),false);
});

test('existing field saves win over the town checkpoint restore',()=>{
 const home={atHome:true,destination:null,cargo:0,cargoGoods:{scrap:0},digCargo:{},rescuePassenger:0,evacuationMode:null};
 assert.equal(canRestoreHearthTown(home),true);
 assert.equal(canRestoreHearthTown({...home,evacuationMode:'vehicle'}),true);
 for(const [label,patch] of Object.entries({
  'not at home':{atHome:false},
  'destination pinned':{destination:'home'},
  'loose cargo':{cargo:2},
  'town goods':{cargoGoods:{resin:1}},
  'dig cargo':{digCargo:{shell:1}},
  'rescued passenger':{rescuePassenger:1},
  'stranded on foot':{evacuationMode:'foot'},
  'downed':{evacuationMode:'down'},
  'missing field':null,
 }))assert.equal(canRestoreHearthTown(label==='missing field'?null:{...home,...patch}),false,label);
 const pendingPile={atHome:false,destination:'home',cargo:2,cargoGoods:{},digCargo:{},rescuePassenger:0};
 assert.equal(canRestoreHearthTown(pendingPile),false);
});

test('boarding never invents or pulls a vehicle from another landing',()=>{
 for(const d of DOCKS){
  const start=townDriveStart(d.room,null);
  assert.ok(start,d.room);
  assert.equal(start.v,0);
  assert.equal(dockAt(start),null,'fresh trial start is near, not on, the dock');
  assert.notEqual(dockAt(start),d,'the trial begins outside the dock gap');
  assert.ok(start.z<wetGate&&clearance(start));
  assert.equal(townDriveStart(d.room,{dock:d.room==='ramp'?'garage':'ramp',x:0,z:d.z,a:0}),null,'mismatched parking dock is refused');
  const bad=townDriveStart(d.room,{dock:d.room,x:0,z:0,a:0});
  assert.ok(bad,'an invalid pose falls back to the default start');
  assert.ok(near(bad.z,d.z+2.4*Math.cos(d.a)));
 }
 assert.equal(townDriveStart('sea',null),null);
 assert.equal(townDriveStart(undefined,null),null);
});


test('lake road steering follows the chase camera in both travel directions',()=>{
 for(const a of [0,Math.PI]){
  for(const steer of [-1,1]){
   for(const gas of [-1,1]){
    const start=newDrive(59,a);
    let p=start;
    for(let i=0;i<15;i++)p=drive(p,{gas,steer},.05);
    const screenRight=-(p.x-start.x)*Math.cos(a)+(p.z-start.z)*Math.sin(a);
    assert.ok(screenRight*steer>0,'rear camera lateral displacement matches the steering button');
    assert.ok((p.a-start.a)*steer*gas<0,'reversing changes the heading response, not the steering wheel');
   }
  }
 }
});


test('wall contact keeps the safe along-wall motion without letting the hull through',()=>{
 for(const side of [-1,1]){
  for(const gas of [-1,1]){
   const a=side*gas*.42;
   let p={...newDrive(95,a),x:side*2.65,v:gas*3};
   assert.ok(clearance(p));
   let slid=0,contact=0;
   for(let i=0;i<35;i++){
    const prior=p;
    p=drive(p,{gas},1/60);
    assert.ok(clearance(p),'the complete hull stays inside the road');
    if(p.bump){contact++;slid+=Math.abs(p.z-prior.z);}
   }
   assert.ok(contact>5,'the vehicle actually touches the wall');
   assert.ok(slid>.65,'the vehicle continues along the wall');
  }
 }
});

test('wall sliding does not pass the closed water gate or push a stalled car',()=>{
 const start={...newDrive(wetGate-3.1),v:3};
 assert.ok(clearance(start));
 const p=drive(start,{gas:1},.05);
 assert.equal(p.bump,true);
 assert.equal(p.z,start.z);
 assert.equal(p.v,0);
 assert.equal(p.odo,0);
 assert.ok(drive(p,{gas:-1},.05).z<p.z,'reverse gets the vehicle off the barrier');
});
