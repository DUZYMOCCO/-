import {RELAY,nearLine} from './linebox.js';
import {digInteraction} from './dig-gallery.js';
import {saltCacheInteraction} from './salt-cache.js';
import {dryRuinAction} from './dry-ruin.js';
import {RESCUE_PER_TRIP} from './hearth-arrivals.js';
import {markers,byId,fieldGarage,roads,angle,distance,clamp,lerp,heightAt,terrainAt,isBlocked,guardrailHits,eachCrushedProp,isRollOver,trackBumpAt,obstacles,bounds} from './world.js';
import {lightingAt} from './observation.js';
import {clockRunning,CLOCK_DAY_SECONDS} from './clock-pause.js';

export const surfaces=Object.freeze({
  road:{name:'轍',speed:1,turn:1,traction:1},
  sand:{name:'砂地',speed:.66,turn:.85,traction:.74},
  forest:{name:'林床',speed:.72,turn:1.15,traction:.8},
  snow:{name:'雪原',speed:.58,turn:.62,traction:.45},
  shallow:{name:'浅瀬',speed:.39,turn:.71,traction:.63},
  slate:{name:'頁岩と鉄屑',speed:.61,turn:.8,traction:.64},
  ridge:{name:'尾根の林道',speed:.71,turn:1.06,traction:.78},
  shelf:{name:'石切りの下段',speed:.67,turn:.94,traction:.71},
});
const links=new Map(),points=[];
for(const road of roads){
  let prev=null;
  for(const [x,z] of road){
    const k=x+':'+z;let node=links.get(k);
    if(!node){node={x,z,next:[]};links.set(k,node);points.push(node)}
    if(prev){node.next.push(prev);prev.next.push(node)}prev=node;
  }
}
// Physical clearance for the first road rejoin cue. Compare against the same
// vehicle envelope as movement, not the camera ray or center-of-rock distance.
function clearFirstRejoin(p,q){
  const dx=q.x-p.x,dz=q.z-p.z,span=dx*dx+dz*dz;
  if(!span)return true;
  for(const o of obstacles){
    if(o.propId||isRollOver(o))continue;
    const x=o.x-p.x,z=o.z-p.z,t=(x*dx+z*dz)/span;
    if(t<=0)continue; // already beside the object and leaving it
    const u=Math.min(t,1),r=o.r+1.75;
    // Preserve clearance for players who are already stopped next to a rock.
    const margin=Math.min(r+.30,Math.max(r,Math.hypot(x,z)-.005));
    if((x-u*dx)**2+(z-u*dz)**2<margin*margin)return false;
  }
  return true;
}
// Choose the nearest road segment rather than the nearest settlement before routing.
export function pathTo(p,goal){
  const rejoining=goal?.id==='overlook'&&p.stage==='outbound'&&!p.returns&&!p.destination&&Math.abs(p.x)>4&&Math.abs(p.x)<66&&p.z<-25&&p.z>=-127;
  const near=goal&&distance(p,goal)<34;
  if(!goal||near&&(!rejoining||clearFirstRejoin(p,goal)))return goal?[goal]:[];
  let best=Infinity,entry;
  for(const a of points)for(const b of a.next){
    const dx=b.x-a.x,dz=b.z-a.z;
    const u=clamp(((p.x-a.x)*dx+(p.z-a.z)*dz)/(dx*dx+dz*dz));
    const t={x:a.x+u*dx,z:a.z+u*dz};
    const d=distance(p,t);
    if(d<best){best=d;entry={...t,next:[a,b]}}
  }
  // A first-time detour can place a roadside rock between the car and the
  // nearest projection. Keep the route, but indicate a free point a little
  // farther along that exact segment rather than pointing through the rock.
  let beforeRoad=null;
  if(rejoining&&!clearFirstRejoin(p,entry)){
    const [a,b]=entry.next,dx=b.x-a.x,dz=b.z-a.z,span=Math.hypot(dx,dz);
    const u=((entry.x-a.x)*dx+(entry.z-a.z)*dz)/(span*span);
    let chosen=null;
    for(const meter of [6,10,15,22]){
      for(const sign of [-1,1]){
        const t=clamp(u+sign*meter/span),q={x:a.x+t*dx,z:a.z+t*dz};
        if(clearFirstRejoin(p,q)&&(!chosen||distance(q,goal)<distance(chosen,goal)))chosen=q;
      }
      if(chosen){entry={...chosen,next:entry.next};break}
    }
    if(!chosen){
      // If already stopped against an obstacle, a short parallel leg can
      // put it to the rear before pointing back toward the same road.
      for(const meter of [5,9]){
        for(const sign of [-1,1]){
          const t=clamp(u+sign*meter/span),q={x:p.x+(t-u)*dx,z:p.z+(t-u)*dz};
          const rejoin={x:a.x+t*dx,z:a.z+t*dz};
          if(t===u||!clearFirstRejoin(p,q)||!clearFirstRejoin(q,rejoin))continue;
          if(!beforeRoad||distance(rejoin,goal)<distance(entry,goal)){
            beforeRoad=q;entry={...rejoin,next:entry.next};
          }
        }
        if(beforeRoad)break;
      }
    }
  }
  const target=links.get(goal.x+':'+goal.z);if(!target)return [goal];
  const dist=new Map([[entry,0]]),prev=new Map(),queue=[entry];
  while(queue.length){
    queue.sort((a,b)=>dist.get(b)-dist.get(a));const a=queue.pop();
    if(a===target)break;
    for(const b of a.next){
      const d=dist.get(a)+distance(a,b);
      if(d<(dist.get(b)??Infinity)){dist.set(b,d);prev.set(b,a);queue.push(b)}
    }
  }
  const result=[goal];let c=prev.get(target);
  while(c){
    // The stockyard's inside shoulders obstruct premature turns in either direction.
    // Keep only the verified coast and sawmill turns pinned to the junction.
    const nextX=result[0]?.x??c.x;
    const namedTurn=(goal.id==='tide'&&nextX>c.x)||(goal.id==='timber'&&nextX<c.x);
    const stockyardFork=c.x===byId.salvage.x&&c.z===byId.salvage.z&&namedTurn;
    if(distance(c,p)>(c===entry&&near&&rejoining?1:stockyardFork?2:8))result.unshift({x:c.x,z:c.z});
    c=prev.get(c);
  }
  if(beforeRoad)result.unshift(beforeRoad);
  return result;
}
export function objective(s){
  if(s.destination&&byId[s.destination])return byId[s.destination];
  return byId[s.stage==='salvage'?'salvage':s.stage==='return'?'workshop':s.stage==='home'?'workshop':'overlook'];
}
export function makeState(){
  return {x:0,z:0,y:heightAt(0,0),heading:0,speed:0,steering:0,drift:0,time:0,distance:0,stage:'outbound',
    cargo:0,returns:0,trip:0,atHome:true,departed:false,passed:false,hold:null,turnTarget:null,
    fixedHour:null,hour:15.1,day:1,tier:0,thermal:false,driveProfile:null,surface:'road',slope:0,
    // 救助者は「乗せている」だけで、受け入れは工房へ戻った時に数える
    // (hearth-arrivals.js)。rescueAvailable は受け入れ区画に空きがあるか。
    rescuePassenger:0,rescueAvailable:true,
    lastImpact:-10,blockageTime:0,crushedRails:new Set(),crushedProps:new Set(),destination:null,visited:['home'],excavated:[],sourced:[],delivered:{},cargoGoods:{},discovered:['home'],homeArrival:false};
}
export function nearby(s){
  let closest=null,best=Infinity;
  for(const m of markers){
    if(m.type==='giant'||m.id==='home'||m.type==='overlook')continue;
    const d=distance(s,m);
    if(d<=m.r&&d<best){closest=m;best=d}
  }return closest;
}
export function actionFor(s){
  if(s.evacuationMode==='down')return null;
  if(s.partnerRecoverable)return {marker:null,type:'recover-partner',label:'ポンコを回収'};
  if(s.evacuationMode==='foot'){
    const m=byId.workshop;
    return distance(s,m)<=m.r?{marker:m,type:'workshop',label:'地下の町へ避難'}:null;
  }
  if(nearLine(s))return {marker:RELAY,type:'cache',label:'導線を拾う'};
  const digging=digInteraction(s);if(digging)return digging;
  const shallowFind=saltCacheInteraction(s);if(shallowFind)return shallowFind;
  const dryRuin=dryRuinAction(s);if(dryRuin)return dryRuin;
  // 廃ガレージの待避者。停まった時だけ乗せられる。乗車は仮記録し、
  // 工房へ戻った時にだけ受け入れる（hearth-arrivals.js）。
  if(s.rescueAvailable&&!(s.rescuePassenger>0)&&Math.abs(s.speed)<1.2&&s.turnTarget===null&&distance(s,fieldGarage)<=fieldGarage.r)
    return {marker:fieldGarage,type:'rescue',label:'廃ガレージの救助者を乗せる'};
  if(!s.disabled&&s.turnTarget===null&&Math.abs(s.speed)<1.2&&distance(s,fieldGarage)<=fieldGarage.r)
    return {marker:fieldGarage,type:'field-garage',label:'廃ガレージで整備'};
  const m=nearby(s);
  if(!m)return null;
  if(m.type==='workshop')return {marker:m,type:'workshop',label:s.fastTravelDockPending?'納品して地下街へ':'廃屋の階段を下りる'};
  if(m.type==='salvage'&&s.cargo===0&&!s.sourced.includes(m.id))return {marker:m,type:'salvage',label:'鉄片を回収'};
  if(m.type==='ruin'&&!s.excavated.includes(m.id))return {marker:m,type:'ruin',label:m.id==='relay'?'車台を発掘':'ろ過網を回収'};
  if(m.type==='town'&&!s.sourced.includes(m.id))return {marker:m,type:'town',label:m.good+'を積む'};
  return null;
}
export function hasTravelCargo(s){
  return Boolean(s.cargo>0||Object.keys(s.cargoGoods).length||s.hasPickedParts||Object.values(s.digCargo??{}).some(n=>n>0));
}
function deliverAtWorkshop(s,emit){
  s.returns++;s.stage='home';s.destination=null;s.speed=0;s.drift=0;s.hold='workshop';s.turnTarget=null;
  s.fastTravelDockPending=false;
  const delivered={...s.delivered};
  if(s.cargo)s.delivered['鉄片']=(s.delivered['鉄片']||0)+s.cargo;
  for(const [k,n] of Object.entries(s.cargoGoods))s.delivered[k]=(s.delivered[k]||0)+n;
  const unload={type:'return',marker:byId.workshop,cargo:s.cargo,goods:{...s.cargoGoods}};
  emit(unload);
  if(unload.deferDelivery){
    s.returns--;s.delivered=delivered;s.fastTravelDockPending=true;return;
  }
  // Presentation-only, non-persisted: a real unload at the workshop just
  // completed. Cleared by a map destination, driving or turning.
  s.homeArrival=true;
  s.cargo=0;s.cargoGoods={};s.sourced=[];
  // Return callbacks see the live tag; after unloading no restriction can linger.
  if(s.specialCargo)s.specialCargo={};
}
export function interact(s,emit,roadCargoGate=null){
  const a=actionFor(s);if(!a)return false;
  const {marker:m,type}=a;
  if(type==='recover-partner'){emit({type});return true;}
  if((type==='town'||type==='cache'||type==='salvage')&&roadCargoGate?.(type,m)===false)return false;
  if(type==='salt-cache-found'||type==='dry-ruin-find'){emit({type,marker:m});return true;}
  if(type==='excavation-open'||type==='underground-enter'){
    emit({type,marker:m,dungeonId:m.dungeonId,entryOpen:!!s.digGalleryOpen});
    return true;
  }
  if(type==='cache'){
    // Drive-by, even while holding a pedal. Keep the route, speed, and iron tutorial intact.
    s.excavated.push(m.id);s.cargoGoods[m.good]=1;
    emit({type,marker:m});return true;
  }
  if(type==='field-garage'){
    // Only the explicit action opens service; it doesn't complete a field leg,
    // deliver cargo, set a town hold, or promote the site onto the survey.
    s.speed=0;s.drift=0;emit({type,marker:m});return true;
  }
  s.speed=0;s.drift=0;s.turnTarget=null;s.hold=null;
  if(type==='rescue'){
    // 乗せるだけ。地下街への受け入れは工房へ戻った時だけ数える。
    s.rescuePassenger=RESCUE_PER_TRIP;
    emit({type,marker:m,count:s.rescuePassenger});return true;
  }
  if(type==='workshop'){
    if(s.fastTravelDockPending){
      s.fastTravelDockPending=false;
      if(hasTravelCargo(s))deliverAtWorkshop(s,emit);
      if(s.fastTravelDockPending)return true;
    }
    emit({type,marker:m});return true;
  }
  if(type==='salvage'){s.cargo+=2;s.sourced.push(m.id)}
  else if(type==='ruin'){s.excavated.push(m.id);s.cargoGoods[m.good]=1}
  else if(type==='town'){s.sourced.push(m.id);s.cargoGoods[m.good]=1}
  if(!s.visited.includes(m.id))s.visited.push(m.id);
  s.stage='return';s.destination=null;s.hold=m.id;emit({type,marker:m});return true;
}
export function turnAround(s){
  if(s.turnTarget!==null)return;
  const goal=objective(s);
  let a=s.heading+Math.PI;
  if((s.stage==='return'&&Math.abs(s.x)<18&&s.z<0&&s.z>=-260&&!s.destination)||s.atHome&&!s.destination){
    // Snap the steering target, never the position. Returning from the straight scout road
    // needs only one thumb. Other junctions can be steered or selected on the folded survey.
    a=s.atHome?0:Math.atan2(-s.x,s.z);
  }else if(s.stage==='return'||s.destination){
    const t=pathTo(s,goal)[0]||goal;a=Math.atan2(t.x-s.x,s.z-t.z);
  }
  if(Math.abs(angle(a-s.heading))<.02&&!(s.stage==='return'||s.destination))a=s.heading+Math.PI;
  s.homeArrival=false;s.turnTarget=angle(a);s.speed=0;s.drift=0;s.hold=null;
}
export function setHour(s,value){
  s.fixedHour=value==null||!Number.isFinite(value)?null:((value%24)+24)%24;
  if(s.fixedHour!==null)s.hour=s.fixedHour;s.day=lightingAt(s.hour).day;
}
export function navigate(s,id){
  const m=byId[id];if(!m||m.type==='giant'||m.type==='garage')return false;
  const destination=m.id==='workshop'?'home':m.id;
  // A changed route must not finish a turn that was ordered for the old one.
  if(s.destination!==destination)s.turnTarget=null;
  s.destination=destination;s.hold=null;s.homeArrival=false;return true;
}
const approach=(current,target,limit)=>current+clamp(target-current,-limit,limit);
const factor=v=>Number.isFinite(v)?clamp(v,.22,2.5):1;
function journey(s,emit){
  const h=Math.hypot(s.x,s.z),m=nearby(s);
  s.atHome=h<=byId.home.r;
  if(s.stage!=='home')s.homeArrival=false;
  if(h>20&&!s.departed){
    s.departed=true;s.fastTravelDockPending=false;s.trip++;s.homeArrival=false;if(s.stage==='home')s.stage='outbound';
    emit({type:'depart',marker:byId.home});
  }
  if(!s.passed&&distance(s,byId.overlook)<=byId.overlook.r){
    s.passed=true;
    if(s.stage==='outbound')s.stage='salvage';
    if(s.destination==='overlook')s.destination=null;
    emit({type:'overlook',marker:byId.overlook});
  }
  if(s.stage==='outbound'&&s.z<-127)s.stage='salvage';
  if(s.departed&&s.atHome){
    s.departed=false;s.passed=false;
    if(hasTravelCargo(s))deliverAtWorkshop(s,emit);
    else{s.stage='outbound';emit({type:'arrive',marker:byId.home})}
  }
  if(m&&m.type!=='workshop'&&!s.discovered.includes(m.id)){s.discovered.push(m.id);emit({type:'discover',marker:m})}
  if(s.destination&&distance(s,byId[s.destination])<=byId[s.destination].r){
    if(s.destination==='home')s.destination=null;
  }
}
const nonRailClearance=Object.freeze({treads:true,ignoreRails:true});
// Sweep the round hull to first contact, then spend the remaining frame
// moving along that surface. The same calculation is used in reverse.
const hullRadius=1.75, contactSkin=.001, glancingMin=.13;
// Round objects can deflect the tracks to either side. Never help steer
// around a wall, gate, objective, building, or the edge of the map.
const deflectors=new Set(['rock','wreck','log','pile','cable','waymark','shelf-mark']);
function firstTankContact(x,z,dx,dz){
  const span=dx*dx+dz*dz,absX=Math.abs(dx),absZ=Math.abs(dz);
  if(x<bounds.x0+hullRadius||x>bounds.x1-hullRadius||z<bounds.z0+hullRadius||z>bounds.z1-hullRadius)
    return {overlap:true};
  let hit=null,first=1;
  const plane=(t,nx,nz)=>{
    if(t>=-1e-9&&t<first){first=Math.max(0,t);hit={t:first,nx,nz,edge:true}}
  };
  if(dx>0)plane((bounds.x1-hullRadius-x)/dx,-1,0);
  else if(dx<0)plane((bounds.x0+hullRadius-x)/dx,1,0);
  if(dz>0)plane((bounds.z1-hullRadius-z)/dz,0,-1);
  else if(dz<0)plane((bounds.z0+hullRadius-z)/dz,0,1);
  for(const o of obstacles){
    if(o.propId||o.railRun||isRollOver(o))continue;
    const u=x-o.x,v=z-o.z,r=o.r+hullRadius;
    if(Math.abs(u)>r+absX||Math.abs(v)>r+absZ)continue;
    const c=u*u+v*v-r*r;
    const along=u*dx+v*dz;
    if(along>=0)continue;
    const discriminant=along*along-span*c;
    if(discriminant<=0)continue;
    // A save exactly on the boundary can have a tiny rounding overlap.
    const t=Math.max(0,(-along-Math.sqrt(discriminant))/span);
    if(t>=first)continue;
    const a=u+dx*t,b=v+dz*t,len=Math.hypot(a,b);
    if(len>1e-8){first=t;hit={t,nx:a/len,nz:b/len,edge:false,deflect:deflectors.has(o.tag)}}
  }
  return hit;
}
function tankContact(x,z,dx,dz,allowSlide,powered,steer){
  let scrape=false,stop=false,edge=false,grazingRetain=1;
  for(let i=0;i<3;i++){
    const span=Math.hypot(dx,dz);
    if(span<1e-7)break;
    const h=firstTankContact(x,z,dx,dz);
    if(!h){x+=dx;z+=dz;break}
    if(h.overlap){
      if(i===0)return null;
      break;
    }
    edge||=h.edge;
    const safe=Math.max(0,h.t-contactSkin/span);
    x+=dx*safe;z+=dz*safe;
    let tangent=dz*h.nx-dx*h.nz;
    // Spend part of the blocked travel along the actual tangent. A centred
    // hit picks one shoulder, then the normal keeps us on that same side.
    // Sweep again so a neighbouring wall can still stop the slide.
    if(i===0&&h.deflect&&powered&&Math.abs(tangent)<.62*span){
      const side=Math.abs(tangent)>.015*span?Math.sign(tangent):steer<0?1:-1;
      tangent=side*.62*span;
    }
    const ratio=Math.abs(tangent)/span;
    if(!allowSlide||ratio<glancingMin){stop=true;break}
    scrape=true;grazingRetain=Math.min(grazingRetain,ratio);
    dx=-h.nz*tangent*(1-h.t);dz=h.nx*tangent*(1-h.t);
  }
  return {x,z,scrape,stop,edge,grazingRetain};
}
export function tick(s,input,dt,emit=()=>{},roadCargoGate=null){
  if(!(dt>0))return;
  s.railJolt=Math.max(0,(s.railJolt??0)-dt);
  // Simulation time always advances; only the displayed hour pauses at rest.
  s.time+=dt;
  if(s.fixedHour!=null)s.hour=s.fixedHour;
  else if(clockRunning(s,input))s.hour=(s.hour+dt*24/CLOCK_DAY_SECONDS)%24;
  s.day=lightingAt(s.hour).day;
  if(input.drive||input.steer)s.homeArrival=false;
  if(s.evacuationMode==='down'){s.speed=s.drift=0;journey(s,emit);return;}
  const foot=s.evacuationMode==='foot';
  const steer=clamp(input.steer||0,-1,1),drive=clamp(input.drive||0,-1,1);
  const key=terrainAt(s.x,s.z).type,t=surfaces[key],p=s.driveProfile||{};
  const m=factor(p.terrain?.[key]);s.surface=key;
  const limit=foot?4.4*Math.max(.5,t.speed):21*t.speed*factor(p.speed)*m;
  const acc=foot?15:11.5*factor(p.accel)*Math.sqrt(t.traction*m);
  const turn=foot?3.2:1.68*factor(p.turn)*t.turn*clamp(Math.sqrt(m),.82,1.32);
  const radius=foot?.38:1.75;
  s.steering=approach(s.steering,steer,dt*6.5);
  if(s.turnTarget!==null){
    const a=angle(s.turnTarget-s.heading),rate=3.22*clamp(factor(p.turn),.75,1.4)*dt;
    if(Math.abs(a)<rate){s.heading=s.turnTarget;s.turnTarget=null}
    else s.heading=angle(s.heading+Math.sign(a)*rate);
    s.speed=0;s.drift=0;
  }else{
    if(s.hold&&(!drive||Math.abs(steer)>.1||drive<0))s.hold=null;
    const braking=!drive||drive*s.speed<0||input.brake;
    // Forward pedal in the player-controlled rotating/main view follows its
    // world bearing. The view counter-rotates locally so it never swings
    // past the point the player was looking at as the chassis catches up.
    const follow=input.manualDrive&&!foot&&!s.townSeat&&!s.tier&&!s.disabled&&!s.hold&&!input.brake
      &&drive>0&&Math.abs(steer)<.06&&(s.crewView==='turret'||s.crewView==='main');
    const offset=follow?angle(s.seatYaw??0):0;
    const forwardScale=follow?clamp(1-Math.abs(offset)/(Math.PI*.56)):1;
    const aim=s.hold||input.brake?0:drive>0?drive*limit*forwardScale:drive*limit*.55;
    const slowing=braking||(follow&&s.speed>aim);
    s.speed=approach(s.speed,aim,(slowing?18.6*clamp(t.traction*m,.51,1.48):acc)*dt);
    const manualRot=s.steering*turn*(1-.38*clamp(Math.abs(s.speed)/23))*(s.speed<-.5?-1:1);
    const rate=2.45*clamp(factor(p.turn)*t.turn,.55,1.45);
    const rot=follow?Math.sign(offset)*Math.min(Math.abs(offset)/dt,Math.max(.15,3.6*Math.abs(offset)),rate):manualRot;
    s.heading=angle(s.heading+rot*dt);
    if(follow)s.seatYaw=angle(offset-rot*dt);
    s.drift=lerp(s.drift,-rot*s.speed*(1-t.traction)*.24,clamp(4.5*dt));
  }
  const sx=Math.sin(s.heading),cz=Math.cos(s.heading);
  const x=s.x+(sx*s.speed+cz*s.drift)*dt,z=s.z+(-cz*s.speed+sx*s.drift)*dt;
  const oldX=s.x,oldZ=s.z;
  let pressingObstacle=false,obstacleScraping=false;
  const crushed=s.crushedRails??(s.crushedRails=new Set());
  const broken=s.crushedProps??(s.crushedProps=new Set());
  const clearance=foot?{destroyedRails:crushed,destroyedProps:broken}:nonRailClearance;
  const wreck=foot?s.evacuationSnapshot?.wreck:null;
  const blocked=(px,pz)=>{
    if(isBlocked(px,pz,radius,clearance))return true;
    if(!wreck)return false;
    const d=Math.hypot(px-wreck.x,pz-wreck.z),before=Math.hypot(s.x-wreck.x,s.z-wreck.z);
    return d<2.25&&d<before;
  };
  if(x!==s.x||z!==s.z){
    const motion=foot?null:tankContact(oldX,oldZ,x-oldX,z-oldZ,!input.brake,drive*s.speed>0,steer);
    if(motion){
      s.x=motion.x;s.z=motion.z;
      if(motion.stop){
        if(s.time-s.lastImpact>1.45&&Math.abs(s.speed)>2.6){
          s.lastImpact=s.time;
          emit({type:'impact',edge:motion.edge,speed:Math.abs(s.speed)});
        }
        pressingObstacle=!motion.edge&&!input.brake&&drive>0&&s.speed>0;
        s.speed*=.42;s.drift=0;
      }else if(motion.scrape){
        // Retain most speed in a shallow scrape. A steep scrape loses more,
        // without reapplying the normal-impact brake every frame.
        s.speed*=Math.exp(-(.85+.60*(1-motion.grazingRetain))*dt);
        s.drift=0;obstacleScraping=true;
        if(!s.obstacleScraping&&s.time-(s.lastScrape??-10)>1.1){
          s.lastScrape=s.time;emit({type:'obstacleScrape'});
        }
      }
    }else if(!blocked(x,z)){s.x=x;s.z=z}
    else{
      // Walking and legacy positions outside the map keep axis recovery.
      if(!blocked(x,oldZ))s.x=x;
      else if(!blocked(oldX,z))s.z=z;
      const edge=x<bounds.x0+2||x>bounds.x1-2||z<bounds.z0+2||z>bounds.z1-2;
      if(s.time-s.lastImpact>1.45&&Math.abs(s.speed)>2.6){
        s.lastImpact=s.time;
        emit({type:'impact',edge,speed:Math.abs(s.speed)});
      }
      pressingObstacle=!edge&&!input.brake&&drive>0&&s.speed>0;
      s.speed*=.42;s.drift=0;
    }
    const moved=Math.hypot(s.x-oldX,s.z-oldZ);
    // Only committed movement can crush a segment. A hard wall in front
    // never disappears, even when it is placed beside a rail.
    if(!foot&&moved>1e-5){
      const impactSpeed=Math.max(Math.abs(s.speed),moved/dt);
      eachCrushedProp(s.x,s.z,radius,broken,p=>{
        broken.add(p.id);
        s.speed*=p.kind==='wood'||p.kind==='tree'?.984:p.kind==='car'?.92:.963;
        if(p.kind==='car'||p.kind==='tree')s.railJolt=Math.max(s.railJolt,p.kind==='car'?.26:.14);
        const dx=(s.x-oldX)/moved,dz=(s.z-oldZ)/moved;
        emit({type:'propCrush',...p,dx,dz,speed:Math.abs(s.speed),side:Math.sign((p.x-s.x)*dz-(p.z-s.z)*dx)});
      });
      const hits=guardrailHits(s.x,s.z,radius,crushed);
      if(hits.length){
        s.speed*=.86;s.railJolt=.26;
        for(const hit of hits){
          crushed.add(hit.id);
          emit({type:'railCrush',...hit,dir:Math.abs(s.x-oldX)>.001?Math.sign(s.x-oldX):Math.sign(hit.x-oldX)||1,
            dx:(s.x-oldX)/moved,dz:(s.z-oldZ)/moved,speed:impactSpeed});
        }
      }
    }
    s.distance+=moved;
  }
  s.obstacleScraping=obstacleScraping;
  // HUD only: low-speed contact often makes no impact event. Clear on release or movement.
  const stalled=pressingObstacle&&Math.hypot(s.x-oldX,s.z-oldZ)<.2*dt;
  s.blockageTime=stalled?Math.min(.5,(s.blockageTime||0)+dt):0;
  if(!foot){
  // Sample the belly too: a narrow stone can pass between all four patches.
  const bx=s.x,bz=s.z;
  const fl=trackBumpAt(bx+sx*1.5-cz*1.02,bz-cz*1.5-sx*1.02);
  const fr=trackBumpAt(bx+sx*1.5+cz*1.02,bz-cz*1.5+sx*1.02);
  const rl=trackBumpAt(bx-sx*1.5-cz*1.02,bz+cz*1.5-sx*1.02);
  const rr=trackBumpAt(bx-sx*1.5+cz*1.02,bz+cz*1.5+sx*1.02);
  const settle=1-Math.exp(-12*dt),front=Math.max(fl,fr),rear=Math.max(rl,rr);
  const rise=Math.max(trackBumpAt(bx,bz),.65*Math.max(front,rear),.5*(front+rear));
  s.treadLift=lerp(s.treadLift||0,rise,1-Math.exp(-(rise>s.treadLift?24:12)*dt));
  s.treadPitch=lerp(s.treadPitch||0,clamp(Math.atan2(front-rear,3),-.34,.34),settle);
  s.treadRoll=lerp(s.treadRoll||0,clamp(Math.atan2(Math.max(fr,rr)-Math.max(fl,rl),2.04),-.19,.19),settle);
  }else{s.treadLift=s.treadPitch=s.treadRoll=0;}
  s.y=heightAt(s.x,s.z);s.slope=Math.atan2(heightAt(s.x+sx*1.9,s.z-cz*1.9)-heightAt(s.x-sx*1.9,s.z+cz*1.9),3.8);
  if(!foot&&s.stage!=='return'&&!s.sourced.includes('salvage')&&(!s.destination||s.destination==='salvage')){
    // Reuse the one-shot receipt, including when the player picks/resumes this route inside the radius.
    const d=distance(s,byId.salvage);
    if(d>6.6||drive<=0)s.pileWaitForRelease=false;
    else if(!s.pileWaitForRelease&&actionFor(s)?.type==='salvage'){
      // A blocked save should not retry sixty times per second while a pedal is held.
      if(!interact(s,emit,roadCargoGate))s.pileWaitForRelease=true;
    }
  }
  journey(s,emit);
}

