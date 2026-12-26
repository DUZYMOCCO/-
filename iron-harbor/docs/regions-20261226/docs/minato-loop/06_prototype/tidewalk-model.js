// Prototype model for the eastern tide walk. Pure data + logic; it reads the
// real world height/terrain/collision functions but never edits them, the
// water material, lighting or saved game data.
import {heightAt,terrainAt,isBlocked,roadDistance,bounds,byId,roads} from '../../../03_field/world.js';
import {SEA_ROUTES} from '../../../03_field/sea-routes.js';
import {
  TIDEWALK_VERSION, TANK, FERRY, QUAY, ENTRY_ROUTE, RETURN_ROUTE, BYPASS_ROUTE,
  DEEP_SPOT, DEEP_SPUR_ROUTE,
  STAGES, LANDMARKS, FAR_BEARING_TOLERANCE_DEG, FINAL_DESIGN, SCOPE, TIDEWALK_ROUTES,
} from './tidewalk-data.js';

const RAD=180/Math.PI;

// World-space colliders for the two harbor pieces (prototype-only; the
// production world.js has no ferry or quay). Layout matches the reference.
let colliderCache=null;
export function landmarkColliders(){
  if(colliderCache)return colliderCache;
  const out=[];
  for(const c of FERRY.colliders)
    out.push(Object.freeze({tag:'derelict-ferry',x:FERRY.x+Math.sin(FERRY.yaw)*c.u,z:FERRY.z+Math.cos(FERRY.yaw)*c.u,r:c.r}));
  for(const c of QUAY.colliders)
    out.push(Object.freeze({tag:'broken-pier',x:QUAY.x+Math.sin(QUAY.yaw)*c.dz,z:QUAY.z+Math.cos(QUAY.yaw)*c.dz,r:c.r}));
  colliderCache=Object.freeze(out);
  return colliderCache;
}

export function cumulative(points){
  const out=[0];
  for(let i=1;i<points.length;i++)
    out.push(out[i-1]+Math.hypot(points[i][0]-points[i-1][0],points[i][1]-points[i-1][1]));
  return out;
}
export function routeLength(route){const c=cumulative(route.points);return c[c.length-1];}
export function anchorDistances(route){
  const c=cumulative(route.points),out={};
  for(const [name,i] of Object.entries(route.anchors||{}))out[name]=c[i];
  return out;
}

// Heading convention shared with the world map pins: 0 = north (-Z), clockwise
// positive, so east is +PI/2 (same direction as the sea-gate portal heading).
export function bearingTo(from,to){
  return Math.atan2(to.x-from.x,-(to.z-from.z));
}
export function bearingDeg(from,to){return bearingTo(from,to)*RAD;}

export function positionOn(route,distance){
  const pts=route.points,c=cumulative(pts),len=c[c.length-1];
  const d=Math.max(0,Math.min(len,Number(distance)||0));
  let i=1;
  while(i<c.length-1&&c[i]<d)i++;
  const a=pts[i-1],b=pts[i],span=c[i]-c[i-1],t=span>0?(d-c[i-1])/span:0;
  const x=a[0]+(b[0]-a[0])*t,z=a[1]+(b[1]-a[1])*t;
  return {x,z,d,segment:i,heading:bearingTo({x:a[0],z:a[1]},{x:b[0],z:b[1]})};
}

// Sample a route at a fixed step, including both ends and every vertex.
export function sampleRoute(route,step=TANK.stepSize){
  const pts=route.points,c=cumulative(pts),out=[];
  const push=(x,z,d)=>{const last=out[out.length-1];if(last&&Math.abs(last.d-d)<1e-9)return;out.push({x,z,d})};
  for(let i=1;i<pts.length;i++){
    const a=pts[i-1],b=pts[i],len=c[i]-c[i-1],n=Math.max(1,Math.ceil(len/step));
    for(let k=0;k<n;k++){const t=k/n;push(a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,c[i-1]+len*t)}
  }
  push(pts[pts.length-1][0],pts[pts.length-1][1],c[c.length-1]);
  return out;
}

function landmarkClearance(x,z){
  let min=Infinity,which=null;
  for(const c of landmarkColliders()){
    const d=Math.hypot(x-c.x,z-c.z)-c.r;
    if(d<min){min=d;which=c.tag}
  }
  return {clearance:min,tag:which};
}

// Validate one route against the real world collision, the prototype landmark
// colliders, terrain height/bounds and the tank clearance budget.
export function checkRoute(route){
  const radius=route.id==='bypass'?TANK.bypassRadius:TANK.radius;
  const samples=sampleRoute(route);
  const worldBlocked=[],landmarkBlocked=[],outOfBounds=[];
  let minHeight=Infinity,maxHeight=-Infinity,maxGrade=0,minClearance=Infinity,clearanceTag=null;
  const terrain={};
  let prev=null;
  for(const s of samples){
    const h=heightAt(s.x,s.z),t=terrainAt(s.x,s.z).type;
    terrain[t]=(terrain[t]||0)+1;
    minHeight=Math.min(minHeight,h);maxHeight=Math.max(maxHeight,h);
    if(prev){const ds=Math.hypot(s.x-prev.x,s.z-prev.z);if(ds>1e-9)maxGrade=Math.max(maxGrade,Math.abs(h-prev.h)/ds)}
    prev={x:s.x,z:s.z,h};
    if(isBlocked(s.x,s.z,radius,{treads:true}))worldBlocked.push([+s.x.toFixed(1),+s.z.toFixed(1)]);
    const lc=landmarkClearance(s.x,s.z);
    if(lc.clearance<minClearance){minClearance=lc.clearance;clearanceTag=lc.tag}
    if(lc.clearance<radius-1e-9)landmarkBlocked.push([+s.x.toFixed(1),+s.z.toFixed(1)]);
    if(s.x<bounds.x0||s.x>bounds.x1||s.z<bounds.z0||s.z>bounds.z1)outOfBounds.push([s.x,s.z]);
  }
  const c=cumulative(route.points);
  let maxGap=0;
  for(let i=1;i<c.length;i++)maxGap=Math.max(maxGap,c[i]-c[i-1]);
  const issues=[];
  if(worldBlocked.length)issues.push(`world blocked at ${worldBlocked.length} sample(s)`);
  if(landmarkBlocked.length)issues.push(`landmark blocked at ${landmarkBlocked.length} sample(s)`);
  if(outOfBounds.length)issues.push('outside world bounds');
  if(maxGap>TANK.maxVertexGap)issues.push(`vertex gap ${maxGap.toFixed(1)}m`);
  if(maxGrade>TANK.maxGrade)issues.push(`grade ${maxGrade.toFixed(2)}`);
  if(minHeight<-0.4)issues.push(`too deep ${minHeight.toFixed(2)}m`);
  return {
    id:route.id,name:route.name,radius,length:+c[c.length-1].toFixed(1),samples:samples.length,
    minHeight:+minHeight.toFixed(2),maxHeight:+maxHeight.toFixed(2),
    maxGrade:+maxGrade.toFixed(3),maxGap:+maxGap.toFixed(1),
    minLandmarkClearance:+minClearance.toFixed(2),clearanceTag,
    terrain,worldBlocked,landmarkBlocked,outOfBounds,issues,ok:issues.length===0,
  };
}

export function routeChecks(){
  const entry=checkRoute(ENTRY_ROUTE),ret=checkRoute(RETURN_ROUTE),bypass=checkRoute(BYPASS_ROUTE);
  return {entry,return:ret,bypass,ok:entry.ok&&ret.ok&&bypass.ok};
}

// Reading of the one deep spot in the shallow flat, from the real heightAt and
// terrainAt. The spot is not carved into the terrain: it is the natural low dip
// already present in the published height data.
export function deepSpotReading(){
  const {x,z,coreRadius,rimRadius}=DEEP_SPOT;
  const t=terrainAt(x,z),center=heightAt(x,z),rim=[];
  for(let i=0;i<16;i++){const a=i*Math.PI/8;rim.push(heightAt(x+rimRadius*Math.cos(a),z+rimRadius*Math.sin(a)));}
  const rimAvg=rim.reduce((s,h)=>s+h,0)/rim.length;
  let nearest=Infinity,nearestRoute=null;
  for(const r of [ENTRY_ROUTE,RETURN_ROUTE,BYPASS_ROUTE])
    for(const s of sampleRoute(r)){
      const d=Math.hypot(s.x-x,s.z-z);
      if(d<nearest){nearest=d;nearestRoute=r.id;}
    }
  const a=anchorDistances(ENTRY_ROUTE),mid=positionOn(ENTRY_ROUTE,(a.shore+a.quay)/2);
  const flatHeight=heightAt(mid.x,mid.z);
  return {
    id:DEEP_SPOT.id,name:DEEP_SPOT.name,x,z,coreRadius,rimRadius,
    terrain:t.type,shallow:+t.shallow.toFixed(2),
    centerHeight:+center.toFixed(3),rimAvgHeight:+rimAvg.toFixed(3),
    belowRim:+(rimAvg-center).toFixed(3),flatHeight:+flatHeight.toFixed(3),
    belowFlat:+(flatHeight-center).toFixed(3),
    status:DEEP_SPOT.status,open:DEEP_SPOT.open,
    underwaterPrototype:DEEP_SPOT.underwaterPrototype,reuse:DEEP_SPOT.reuse,
    required:DEEP_SPOT.required,
    nearestRoute,nearestRouteDistanceM:+nearest.toFixed(1),
    rimClearOfRoutes:nearest>rimRadius,
    note:DEEP_SPOT.note,blockedNote:DEEP_SPOT.blockedNote,
  };
}

// Validate the side path to the deep rim: tank clearance, shallow terrain only,
// starts on the entry fork, stops at the rim without entering the deep core.
export function deepRouteCheck(){
  const check=checkRoute(DEEP_SPUR_ROUTE);
  const samples=sampleRoute(DEEP_SPUR_ROUTE);
  const dists=samples.map(s=>Math.hypot(s.x-DEEP_SPOT.x,s.z-DEEP_SPOT.z));
  const minDistanceToCoreM=Math.min(...dists);
  const overlook=DEEP_SPUR_ROUTE.points[DEEP_SPUR_ROUTE.anchors.rim];
  const overlookDistanceM=Math.hypot(overlook[0]-DEEP_SPOT.x,overlook[1]-DEEP_SPOT.z);
  const fork=ENTRY_ROUTE.points[ENTRY_ROUTE.anchors.deepFork],start=DEEP_SPUR_ROUTE.points[DEEP_SPUR_ROUTE.anchors.fork];
  const forkOnEntry=start[0]===fork[0]&&start[1]===fork[1];
  const allShallow=Object.keys(check.terrain).length===1&&check.terrain.shallow===check.samples;
  const stopsAtRim=overlookDistanceM>=DEEP_SPOT.coreRadius&&overlookDistanceM<=DEEP_SPOT.rimRadius;
  const avoidsCore=minDistanceToCoreM>=DEEP_SPOT.coreRadius;
  const issues=[...check.issues];
  if(!forkOnEntry)issues.push('spur does not start on the entry fork');
  if(!allShallow)issues.push('spur leaves the shallow flat');
  if(!stopsAtRim)issues.push('spur end is not on the deep rim');
  if(!avoidsCore)issues.push('spur enters the deep core');
  return {...check,forkOnEntry,allShallow,stopsAtRim,avoidsCore,
    minDistanceToCoreM:+minDistanceToCoreM.toFixed(2),overlookDistanceM:+overlookDistanceM.toFixed(1),
    issues,ok:issues.length===0};
}

const DEEP_SPUR_STAGE=Object.freeze({id:'deep-spur',name:'深みへの導線',note:'浅瀬の分かれ道から窪みの縁へ寄る。通常の浅瀬ルートとは別の導線。'});
const DEEP_RIM_STAGE=Object.freeze({id:'deep-rim',name:'深みの縁（見晴点）',note:'窪みの縁。ここから先の水中は未開通。潜航設備が必要。'});
const DEEP_BACK_STAGE=Object.freeze({id:'deep-back',name:'分かれ道',note:'浅瀬の本来のルートへ戻った。'});

// Explicit side trip to the deep rim and back. It never advances into the
// water: attemptDeep() only reports 未開通. Nothing calls it from the normal
// tide walk, so running the shallows cannot force an entry.
export function createDeepDetour(){
  const len=routeLength(DEEP_SPUR_ROUTE),overlook=DEEP_SPUR_ROUTE.points[DEEP_SPUR_ROUTE.anchors.rim];
  let phase='toDeep',distance=0,blockedAttempts=0;
  const stageOf=()=>phase==='atRim'?DEEP_RIM_STAGE:phase==='back'?DEEP_BACK_STAGE:DEEP_SPUR_STAGE;
  const snapshot=extra=>({
    version:TIDEWALK_VERSION,routeId:DEEP_SPUR_ROUTE.id,phase,
    distance:+distance.toFixed(2),length:+len.toFixed(2),progress:+(distance/len).toFixed(3),
    stage:stageOf(),position:positionOn(DEEP_SPUR_ROUTE,distance),
    atRim:phase==='atRim',canAttemptDeep:phase==='atRim',canReturn:phase==='atRim',
    underwater:false,blockedAttempts,
    deep:{
      id:DEEP_SPOT.id,name:DEEP_SPOT.name,status:DEEP_SPOT.status,open:DEEP_SPOT.open,
      required:DEEP_SPOT.required,note:DEEP_SPOT.note,blockedNote:DEEP_SPOT.blockedNote,
      center:{x:DEEP_SPOT.x,z:DEEP_SPOT.z},
      overlookDistanceM:+Math.hypot(overlook[0]-DEEP_SPOT.x,overlook[1]-DEEP_SPOT.z).toFixed(1),
    },
    ...extra,
  });
  function advance(meters){
    const events=[];let moved=0;
    if(phase==='atRim'||phase==='back')return snapshot({moved,events});
    const step=Math.max(0,Number(meters)||0);
    if(step<=0)return snapshot({moved,events});
    if(phase==='toDeep'){
      const next=Math.min(len,distance+step);moved=next-distance;distance=next;
      if(distance>=len-1e-9){distance=len;phase='atRim';
        events.push({type:'deep-rim',stage:'deep-rim',name:DEEP_RIM_STAGE.name,note:DEEP_RIM_STAGE.note});}
    }else{
      const next=Math.max(0,distance-step);moved=distance-next;distance=next;
      if(distance<=1e-9){distance=0;phase='back';
        events.push({type:'deep-returned',name:DEEP_BACK_STAGE.name,note:'浅瀬の分かれ道へ戻った。'});}
    }
    return snapshot({moved:+moved.toFixed(2),events});
  }
  function attemptDeep(){
    if(phase!=='atRim')return snapshot({ok:false,reason:'not-at-rim',underwater:false,entered:false,events:[]});
    blockedAttempts++;
    return snapshot({ok:false,reason:'not-open',status:DEEP_SPOT.status,underwater:false,entered:false,
      events:[{type:'deep-blocked',name:DEEP_SPOT.name,status:DEEP_SPOT.status,note:DEEP_SPOT.blockedNote}]});
  }
  function startReturn(){
    if(phase!=='atRim')return snapshot({ok:false,reason:'not-at-rim',events:[]});
    phase='returning';distance=len;
    return snapshot({ok:true,moved:0,
      events:[{type:'deep-return-start',name:'帰路',note:'深みの縁から分かれ道へ戻る。'}]});
  }
  function reset(){
    phase='toDeep';distance=0;blockedAttempts=0;
    return snapshot({moved:0,events:[]});
  }
  return Object.freeze({advance,attemptDeep,startReturn,reset,snapshot:()=>snapshot({})});
}

// Bearings from a point to every landmark, for the preview HUD and tests.
export function landmarkReadings(from){
  return LANDMARKS.map(l=>({
    id:l.id,name:l.name,range:l.range,
    bearingDeg:+bearingDeg(from,l).toFixed(1),
    distanceM:+Math.hypot(l.x-from.x,l.z-from.z).toFixed(1),
  }));
}

// Far landmarks should keep nearly the same direction seen from the mirror
// shoreline and from the sea-gate entrance.
export function landmarkAlignment(){
  const shore=ENTRY_ROUTE.points[ENTRY_ROUTE.anchors.shore];
  const gate=SEA_ROUTES['wreck-sea'].portal;
  const fromShore={x:shore[0],z:shore[1]},fromGate={x:gate.x,z:gate.z};
  const rows=LANDMARKS.filter(l=>l.range==='far').map(l=>{
    const a=bearingDeg(fromShore,l),b=bearingDeg(fromGate,l);
    let delta=Math.abs(((a-b)%360+540)%360-180);
    return {id:l.id,name:l.name,fromShoreDeg:+a.toFixed(1),fromGateDeg:+b.toFixed(1),
      driftDeg:+delta.toFixed(1),distanceFromGateM:+Math.hypot(l.x-gate.x,l.z-gate.z).toFixed(1)};
  });
  return {toleranceDeg:FAR_BEARING_TOLERANCE_DEG,rows,ok:rows.every(r=>r.driftDeg<=FAR_BEARING_TOLERANCE_DEG)};
}

const RETURN_STAGE=Object.freeze({id:'return',name:'帰路',note:'入口から東端の道へ戻り、シオの塩工房前へ。'});
const DONE_STAGE=Object.freeze({id:'done',name:'帰着',note:'シオへ戻った。最初からやり直せる。'});

function entryStageAt(route,distance){
  const a=anchorDistances(route);
  if(distance<a.shore)return STAGES[0];
  if(distance<a.quay)return STAGES[1];
  if(distance<a.eastBend)return STAGES[2];
  return STAGES[3];
}

// One small continuous walkthrough: entry -> 浅瀬 -> ミナト -> 入口, then return.
// Positions only move along the frozen route data; nothing here drives the
// production vehicle or writes save data.
export function createTideWalk(){
  let phase='outbound',route=ENTRY_ROUTE,distance=0,stage=entryStageAt(ENTRY_ROUTE,0);
  const visited=[];
  const enterStage=next=>{
    if(!next||next.id===stage.id)return null;
    stage=next;visited.push({id:next.id,name:next.name});
    return {type:'stage',stage:next.id,name:next.name,note:next.note};
  };
  // A single large advance still reports every stage it passes, in order.
  const enterUpTo=next=>{
    const events=[],from=STAGES.findIndex(s=>s.id===stage.id),to=STAGES.findIndex(s=>s.id===next.id);
    if(to!==-1&&to>from)for(let i=from+1;i<=to;i++){stage=STAGES[i];visited.push({id:stage.id,name:stage.name});events.push({type:'stage',stage:stage.id,name:stage.name,note:stage.note});}
    return events;
  };
  const snapshot=extra=>({
    version:TIDEWALK_VERSION,phase,routeId:route.id,distance:+distance.toFixed(2),
    length:+routeLength(route).toFixed(2),progress:+(distance/routeLength(route)).toFixed(3),
    stage:{id:stage.id,name:stage.name,note:stage.note},
    position:positionOn(route,distance),landmarks:landmarkReadings(positionOn(route,distance)),
    canReturn:phase==='atGate',returned:phase==='done',visited:[...visited],
    finalDesign:FINAL_DESIGN,scope:SCOPE,...extra,
  });
  function advance(meters){
    const events=[];let moved=0;
    if(phase==='done'||phase==='atGate')return snapshot({moved,events});
    const step=Math.max(0,Number(meters)||0),limit=routeLength(route);
    const next=Math.min(limit,distance+step);
    moved=next-distance;
    if(moved<=0)return snapshot({moved,events});
    distance=next;
    if(phase==='outbound'){
      events.push(...enterUpTo(entryStageAt(route,distance)));
      if(distance>=limit){phase='atGate';events.push({type:'gate',name:stage.name,note:'ここから先（瓦礫の海）は未実装。帰路へ切り替えられる。'});}
    }else if(phase==='return'){
      if(distance>=limit){phase='done';const ev=enterStage(DONE_STAGE);if(ev)events.push(ev);events.push({type:'returned',name:'シオ',note:'元の道まで戻った。'});}
    }
    return snapshot({moved:+moved.toFixed(2),events});
  }
  function startReturn(){
    if(phase!=='atGate')return snapshot({ok:false,reason:'gate-not-reached',events:[]});
    route=RETURN_ROUTE;distance=0;phase='return';
    const events=[{type:'stage',stage:RETURN_STAGE.id,name:RETURN_STAGE.name,note:RETURN_STAGE.note}];
    stage=RETURN_STAGE;visited.push({id:stage.id,name:stage.name});
    return snapshot({ok:true,events,moved:0});
  }
  function reset(){
    phase='outbound';route=ENTRY_ROUTE;distance=0;stage=entryStageAt(route,0);visited.length=0;
    return snapshot({moved:0,events:[]});
  }
  return Object.freeze({advance,startReturn,reset,snapshot:()=>snapshot({})});
}

export {
  TIDEWALK_VERSION,TANK,FERRY,QUAY,ENTRY_ROUTE,RETURN_ROUTE,BYPASS_ROUTE,DEEP_SPOT,DEEP_SPUR_ROUTE,
  STAGES,LANDMARKS,FAR_BEARING_TOLERANCE_DEG,FINAL_DESIGN,SCOPE,TIDEWALK_ROUTES,
  SEA_ROUTES,byId,roads,bounds,heightAt,terrainAt,isBlocked,roadDistance,
};
