// Read-only audit of 炉ノ窪's map destinations and transition topology.
// No game routing, rendering state, storage or live asset is changed here.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ROOMS,passage} from '../03_field/hearth-town-routes.js';
import {townLandings,townTransit} from '../03_field/hearth-town-transit.js';
import {thresholds,nearestThreshold} from '../03_field/hearth-thresholds.js';
import {ROAD,DOCKS,DOCK_GAP,wetGate,segment,dockOf,dockAt,newDrive,clearance,routeSigns} from '../03_field/hearth-lake-drive.js';
import {SURFACE_ENTRY} from '../03_field/hearth-defense.js';

// Room depths used only to pin the existing threshold anchors. They mirror the
// `walls` table in 03_field/hearth-town-art.js; a deliberate room resize updates both.
const DEPTH={crossing:12,homes:13,annex:13,garage:17,guild:17,ramp:14,power:12,core:12,lake:16};

const INTERNAL=['crossing','homes','annex','garage','guild','ramp','power','core','lake'];
const EXTERNAL=['hall','garden','bench','sea'];
const MAP_GROUPS={
 garden:'暮らし',hall:'暮らし',crossing:'暮らし',homes:'暮らし',annex:'暮らし',
 garage:'ハンター',guild:'ハンター',bench:'ハンター',ramp:'ハンター',
 lake:'水源・設備',power:'水源・設備',core:'水源・設備'
};
const MAP_LABELS={
 garden:'水耕庭園',hall:'灯の広間',crossing:'旧水路の辻',homes:'長屋・共同食堂',annex:'居住拡張区',
 garage:'共同ガレージ',guild:'ハンターギルド',bench:'少年の工房',ramp:'旧搬入口',
 lake:'地底湖の岸',power:'動力区画',core:'基幹区画'
};
const ROOM_NAMES={
 crossing:'旧水路の辻',homes:'段々長屋と共同食堂',annex:'居住拡張区',garage:'共同ガレージ',
 guild:'ハンターギルド',ramp:'旧搬入口',power:'動力区画',core:'基幹区画',lake:'地底湖の岸',
 hall:'灯の広間',garden:'水耕庭園へ',bench:'少年の工房',sea:'水没洞'
};
// Every distinct undirected on-foot connection in the town graph. `sea` is the
// locked edge at the lake; `garden`/`bench` leave to the surface/garden/shop.
const FOOT_EDGES=[
 'annex-homes','bench-garage','core-crossing','core-power',
 'crossing-garage','crossing-garden','crossing-homes','crossing-lake',
 'garage-guild','garage-ramp','homes-power','lake-sea'
];
const ROAD_IDS=['surface','slope','garage','tunnel','apron','launch'];
const ROAD_LABELS=['旧搬入口','搬入坂','共同ガレージ','旧貨物坑道','地底湖・転回場','進水斜路'];

const edge=(a,b)=>[a,b].sort().join('-');
const allFootEdges=()=>{
 const edges=new Set();
 for(const from of INTERNAL)for(const to of ROOMS[from].links??[])
  if(ROOMS[to]&&!ROOMS[to].external)edges.add(edge(from,to));
 for(const from of INTERNAL)for(const to of ROOMS[from].links??[])
  if(ROOMS[to]?.external)edges.add(edge(from,to));
 return [...edges].sort();
};

test('audit: map destinations are the twelve landings, separate from the sea exit',()=>{
 assert.deepEqual(Object.keys(ROOMS).sort(),[...INTERNAL,...EXTERNAL].sort());
 const stops=townLandings('crossing');
 assert.deepEqual(stops.map(s=>s.id),Object.keys(MAP_GROUPS));
 assert.deepEqual(stops.map(s=>s.group),Object.values(MAP_GROUPS));
 assert.deepEqual(stops.map(s=>s.label),Object.values(MAP_LABELS));
 assert.ok(stops.every(s=>Object.hasOwn(ROOMS,s.id)),'every map stop names an existing ROOMS id');
 assert.ok(stops.every(s=>s.current===(s.id==='crossing')));
 assert.equal(stops.some(s=>s.id==='sea'),false,'the locked sea exit is not a map landing');
 assert.equal(stops.some(s=>s.id==='surface'),false,'surface is not an underground map landing');
 assert.equal(ROOMS.sea.external,true);
 for(const id of EXTERNAL)assert.equal(ROOMS[id].external,true,id);
 for(const id of INTERNAL)assert.equal(!!ROOMS[id].external,false,id);
 assert.ok(ROOMS.crossing.links.includes('garden')&&!ROOMS.garden.links,'garden is reached through crossing, not returned to by links');
 assert.ok(ROOMS.garage.links.includes('bench')&&!ROOMS.bench.links,'bench is reached through garage');
});

test('audit: pedestrian passages are the physical links; the map menu is a separate complete graph',()=>{
 assert.deepEqual(allFootEdges(),[...FOOT_EDGES].sort());
 for(const from of INTERNAL)for(const to of ROOMS[from].links??[]){
  const back=ROOMS[to];
  if(back&&!back.external)assert.ok(back.links.includes(from),from+'↔'+to+' is symmetric');
  if(to==='sea'){
   assert.equal(passage(from,to,{}).ok,false);
   assert.equal(passage(from,to,{deepDive:true}).ok,false,'deepDive does not unlock the sea in this trial');
  }else{
   const p=passage(from,to,{});
   assert.equal(p.ok,true,from+'→'+to);
   assert.equal(p.external,!!ROOMS[to].external,from+'→'+to+' external flag');
  }
 }
 for(const from of EXTERNAL)for(const to of Object.keys(ROOMS))
  assert.equal(passage(from,to,{}).ok,false,from+'→'+to+' has no outbound passage');
 assert.equal(passage('crossing','hall').ok,false,'hall has no physical door in crossing.links');
 assert.equal(passage('crossing','garden').external,true);
 assert.equal(passage('garage','bench').external,true);
 assert.equal(passage('crossing','annex').ok,false,'non-adjacent rooms are not a physical passage');
 assert.deepEqual(SURFACE_ENTRY,{garden:'crossing',hall:'crossing',bench:'garage',sea:'lake'});
 for(const [outside,inside] of Object.entries(SURFACE_ENTRY)){
  assert.ok(INTERNAL.includes(inside),outside+' enters an internal room');
  assert.ok(ROOMS[outside].external,outside+' is a surface/outside id');
 }
 const unlinked=Object.entries(SURFACE_ENTRY).filter(([outside,inside])=>!ROOMS[inside].links?.includes(outside)).map(([k])=>k);
 assert.deepEqual(unlinked,['hall'],'hall is the one listed surface entry with no matching physical link');
 // Fast-travel reaches every other map landing, including non-adjacent and external stops.
 for(const from of Object.keys(MAP_GROUPS))for(const to of Object.keys(MAP_GROUPS)){
  const t=townTransit(from,to);
  if(from===to)assert.equal(t.ok,false,from+'→'+to);
  else assert.deepEqual(t,{ok:true,external:!!ROOMS[to].external,to},from+'→'+to);
 }
 assert.deepEqual(townTransit('crossing','hall'),{ok:true,external:true,to:'hall'});
 assert.deepEqual(townTransit('hall','annex'),{ok:true,external:false,to:'annex'});
 for(const from of ['sea','surface','nowhere',undefined])assert.equal(townTransit(from,'lake').ok,false,String(from));
 for(const to of ['sea','surface','nowhere',undefined])assert.equal(townTransit('lake',to).ok,false,String(to));
});

test('audit: entry/exit threshold anchors stay on the room graph and the sea gate keeps its anchor',()=>{
 for(const id of INTERNAL){
  assert.deepEqual(thresholds(id,DEPTH[id]).map(t=>t.dest),ROOMS[id].links,id+' thresholds follow links');
 }
 const crossing=Object.fromEntries(thresholds('crossing',DEPTH.crossing).map(t=>[t.dest,t]));
 assert.deepEqual(Object.fromEntries(Object.entries(crossing).map(([k,{x,z,yaw}])=>[k,{x,z,yaw}])),{
  homes:{x:-3.43,z:6.0,yaw:Math.PI/2},garage:{x:3.43,z:1.85,yaw:-Math.PI/2},
  lake:{x:-3.43,z:-2.10,yaw:Math.PI/2},core:{x:3.43,z:-5.95,yaw:-Math.PI/2},
  garden:{x:-3.43,z:-9.75,yaw:Math.PI/2}
 });
 const lake=Object.fromEntries(thresholds('lake',DEPTH.lake).map(t=>[t.dest,t]));
 assert.deepEqual({x:lake.crossing.x,z:lake.crossing.z,yaw:lake.crossing.yaw},{x:-.75,z:9,yaw:Math.PI/2});
 assert.deepEqual({x:lake.sea.x,z:lake.sea.z,yaw:lake.sea.yaw},{x:.75,z:-4.15,yaw:-Math.PI/2});
 const ramp=thresholds('ramp',DEPTH.ramp);
 assert.deepEqual({dest:ramp[0].dest,x:ramp[0].x,z:ramp[0].z,yaw:ramp[0].yaw},{dest:'garage',x:-1.95,z:7,yaw:Math.PI/2});
 const garage=thresholds('garage',DEPTH.garage);
 assert.deepEqual(garage.map(t=>[t.dest,t.x,t.z]),[
  ['crossing',-2.45,6],['guild',2.45,1],['bench',-2.45,-4],['ramp',2.45,-9]
 ]);
 // The nearest-stop helper still resolves the locked lake→sea door anchor.
 const near=nearestThreshold(thresholds('lake',DEPTH.lake),{x:.75,z:-4.15});
 assert.equal(near?.dest,'sea');
});

test('audit: vehicle floor is one linear lane with three pedestrian dock anchors',()=>{
 assert.deepEqual(ROAD.map(r=>r.id),ROAD_IDS);
 assert.deepEqual(ROAD.map(r=>r.label),ROAD_LABELS);
 assert.deepEqual(ROAD.map(r=>[r.z,r.end]),[[-14,12],[12,44],[44,77],[77,119],[119,151],[151,170]]);
 for(let i=1;i<ROAD.length;i++)assert.equal(ROAD[i].z,ROAD[i-1].end,'road stages are contiguous');
 assert.equal(wetGate,169);
 assert.equal(segment(wetGate).id,'launch');
 assert.ok(wetGate>DOCKS.at(-1).z&&wetGate<ROAD.at(-1).end,'sea gate sits past the last dock');
 assert.equal(DOCK_GAP,1.75);
 assert.deepEqual(DOCKS.map(d=>[d.room,d.z,d.arch,d.label,d.town]),[
  ['ramp',2,'surface','旧搬入口',{x:0,z:-9.2,yaw:Math.PI}],
  ['garage',59,'garage','共同ガレージ',{x:0,z:-12.2,yaw:Math.PI}],
  ['lake',134,'apron','地底湖・転回場',{x:0,z:10.2,yaw:0}]
 ]);
 for(const d of DOCKS){
  assert.ok(ROOMS[d.room]&&!ROOMS[d.room].external,d.room+' is an internal walking district');
  assert.equal(segment(d.z).id,d.arch,d.room+' dock sits on its own road stage');
  assert.equal(dockOf(d.room),d);
  assert.equal(dockAt({x:0,z:d.z,a:0,v:0}),d,'stopped hull on the stop line exposes the dock');
  assert.equal(dockAt({x:0,z:d.z,a:0,v:0.25}),d,'dockAt ignores motion within its threshold');
  assert.equal(dockAt({x:0,z:d.z+DOCK_GAP+.01,a:0,v:0}),null,'dock gap stays bounded');
  assert.ok(d.z>ROAD[0].z&&d.z<wetGate);
 }
 assert.equal(dockOf('sea'),null,'no vehicle dock opens into the sea');
 assert.equal(dockOf('crossing'),null,'foot-only districts have no vehicle dock');
 assert.deepEqual(ROAD.filter(r=>!ROAD_IDS.includes(r.id)),[]);
 const signs=routeSigns();
 assert.equal(signs.length,5);
 assert.ok(signs.every(s=>s.next==='lake'||s.next==='ramp'),'only lake/ramp are signposted destinations');
 assert.equal(signs.some(s=>s.next==='sea'),false);
 assert.equal(signs.some(s=>s.next==='ramp'&&s.dir===-1),true,'return board points to the old entry');
});

test('audit: the lake sea gate stays locked for both pedestrians and the vehicle floor',()=>{
 assert.equal(ROOMS.lake.links.includes('sea'),true,'foot door to the sunken cave remains in the graph');
 assert.deepEqual(passage('lake','sea',{}),{ok:false,reason:'この先は水没洞。遠方の地上で潜航技術を得る必要がある。'});
 assert.deepEqual(passage('lake','sea',{deepDive:true}),{ok:false,reason:'水没洞の先は、まだこの試作の外。'});
 assert.equal(townTransit('lake','sea').ok,false);
 assert.equal(dockOf('sea'),null);
 // The drive clamps to the dry side of wetGate and rejects any footprint beyond it.
 assert.equal(newDrive(1000,0).z,wetGate-1);
 assert.equal(newDrive(-1000,0).z,ROAD[0].z+1);
 assert.equal(clearance({x:0,z:wetGate+.1,a:0}),false,'vehicle cannot enter the wet gate');
 assert.equal(clearance({x:0,z:wetGate-5,a:0}),true,'dry launch slope remains drivable before the gate');
});

test('audit: map labels vs ROOMS names — only homes shortens the room name; garden drops へ',()=>{
 const stops=townLandings();
 for(const stop of stops)assert.equal(stop.label,MAP_LABELS[stop.id]);
 for(const [id,name] of Object.entries(ROOM_NAMES))assert.equal(ROOMS[id].name,name,id+' ROOMS name');
 const normalized=id=>ROOMS[id].name.replace(/へ$/,'');
 const diffs=stops.filter(s=>s.label!==normalized(s.id)).map(s=>s.id);
 assert.deepEqual(diffs,['homes'],'homes is the verified map-vs-ROOMS label mismatch');
 assert.equal(MAP_LABELS.homes,'長屋・共同食堂');
 assert.equal(ROOMS.homes.name,'段々長屋と共同食堂');
 assert.equal(MAP_LABELS.garden,'水耕庭園');
 assert.equal(ROOMS.garden.name,'水耕庭園へ');
 // Same map room id, different physical label on the vehicle floor.
 const dockDiffs=DOCKS.filter(d=>d.label!==ROOMS[d.room].name).map(d=>d.room);
 assert.deepEqual(dockDiffs,['lake'],'lake shore label vs lake turning-area dock label');
 assert.equal(ROOMS.lake.name,'地底湖の岸');
 assert.equal(dockOf('lake').label,'地底湖・転回場');
 // `surface` is a road-stage id, not a separate map/store destination.
 assert.deepEqual({id:ROAD[0].id,label:ROAD[0].label},{id:'surface',label:'旧搬入口'});
 assert.equal(townLandings().some(s=>s.id==='surface'),false);
});
