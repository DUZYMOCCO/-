import {markers,byId,roads,angle,distance,clamp,lerp,heightAt,terrainAt,isBlocked,obstacles,bounds} from './world.js';
import {lightingAt} from './observation.js';

export const surfaces=Object.freeze({
  road:{name:'轍',speed:1,turn:1,traction:1},
  sand:{name:'砂地',speed:.66,turn:.85,traction:.74},
  forest:{name:'林床',speed:.72,turn:1.15,traction:.8},
  snow:{name:'雪原',speed:.58,turn:.62,traction:.45},
  shallow:{name:'浅瀬',speed:.39,turn:.71,traction:.63},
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
// Choose the nearest road segment rather than the nearest settlement before routing.
export function pathTo(p,goal){
  if(!goal||distance(p,goal)<34)return goal?[goal]:[];
  let best=Infinity,entry;
  for(const a of points)for(const b of a.next){
    const dx=b.x-a.x,dz=b.z-a.z;
    const u=clamp(((p.x-a.x)*dx+(p.z-a.z)*dz)/(dx*dx+dz*dz));
    const t={x:a.x+u*dx,z:a.z+u*dz};
    const d=distance(p,t);
    if(d<best){best=d;entry={...t,next:[a,b]}}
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
  while(c){if(distance(c,p)>8)result.unshift({x:c.x,z:c.z});c=prev.get(c)}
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
    lastImpact:-10,destination:null,visited:['home'],excavated:[],sourced:[],delivered:{},cargoGoods:{},discovered:['home']};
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
  const m=nearby(s);
  if(!m)return null;
  if(m.type==='workshop')return {marker:m,type:'workshop',label:'工房へ'};
  if(m.type==='salvage'&&s.cargo===0&&!s.sourced.includes(m.id))return {marker:m,type:'salvage',label:'鉄片を回収'};
  if(m.type==='ruin'&&!s.excavated.includes(m.id))return {marker:m,type:'ruin',label:m.id==='relay'?'車台を発掘':'ろ過網を回収'};
  if(m.type==='town'&&!s.sourced.includes(m.id))return {marker:m,type:'town',label:m.good+'を積む'};
  return null;
}
export function interact(s,emit){
  const a=actionFor(s);if(!a)return false;
  const {marker:m,type}=a;
  s.speed=0;s.drift=0;s.turnTarget=null;s.hold=null;
  if(type==='workshop'){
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
  s.turnTarget=angle(a);s.speed=0;s.drift=0;s.hold=null;
}
export function setHour(s,value){
  s.fixedHour=value==null||!Number.isFinite(value)?null:((value%24)+24)%24;
  if(s.fixedHour!==null)s.hour=s.fixedHour;s.day=lightingAt(s.hour).day;
}
export function navigate(s,id){
  const m=byId[id];if(!m||m.type==='giant')return false;
  s.destination=m.id==='workshop'?'home':m.id;s.hold=null;return true;
}
const approach=(current,target,limit)=>current+clamp(target-current,-limit,limit);
const factor=v=>Number.isFinite(v)?clamp(v,.22,2.5):1;
function journey(s,emit){
  const h=Math.hypot(s.x,s.z),m=nearby(s);
  s.atHome=h<=byId.home.r;
  if(h>20&&!s.departed){
    s.departed=true;s.trip++;if(s.stage==='home')s.stage='outbound';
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
    const hasCargo=s.cargo>0||Object.keys(s.cargoGoods).length>0||s.hasPickedParts;
    s.departed=false;s.passed=false;
    if(hasCargo){
      s.returns++;s.stage='home';s.destination=null;s.speed=0;s.drift=0;s.hold='workshop';s.turnTarget=null;
      if(s.cargo)s.delivered['鉄片']=(s.delivered['鉄片']||0)+s.cargo;
      for(const [k,n] of Object.entries(s.cargoGoods))s.delivered[k]=(s.delivered[k]||0)+n;
      emit({type:'return',marker:byId.workshop,cargo:s.cargo,goods:{...s.cargoGoods}});
      s.cargo=0;s.cargoGoods={};s.sourced=[];
    }else{s.stage='outbound';emit({type:'arrive',marker:byId.home})}
  }
  if(m&&m.type!=='workshop'&&!s.discovered.includes(m.id)){s.discovered.push(m.id);emit({type:'discover',marker:m})}
  if(s.destination&&distance(s,byId[s.destination])<=byId[s.destination].r){
    if(s.destination==='home')s.destination=null;
  }
}
export function tick(s,input,dt,emit=()=>{}){
  if(!(dt>0))return;
  s.time+=dt;s.hour=s.fixedHour??((s.hour+dt*24/900)%24);s.day=lightingAt(s.hour).day;
  const steer=clamp(input.steer||0,-1,1),drive=clamp(input.drive||0,-1,1);
  const key=terrainAt(s.x,s.z).type,t=surfaces[key],p=s.driveProfile||{};
  const m=factor(p.terrain?.[key]);s.surface=key;
  const limit=21*t.speed*factor(p.speed)*m,acc=11.5*factor(p.accel)*Math.sqrt(t.traction*m);
  const turn=1.68*factor(p.turn)*t.turn*clamp(Math.sqrt(m),.82,1.32);
  s.steering=approach(s.steering,steer,dt*6.5);
  if(s.turnTarget!==null){
    const a=angle(s.turnTarget-s.heading),rate=3.22*clamp(factor(p.turn),.75,1.4)*dt;
    if(Math.abs(a)<rate){s.heading=s.turnTarget;s.turnTarget=null}
    else s.heading=angle(s.heading+Math.sign(a)*rate);
    s.speed=0;s.drift=0;
  }else{
    if(s.hold&&(!drive||Math.abs(steer)>.1||drive<0))s.hold=null;
    const braking=!drive||drive*s.speed<0||input.brake;
    const aim=s.hold||input.brake?0:drive>0?drive*limit:drive*limit*.55;
    s.speed=approach(s.speed,aim,(braking?18.6*clamp(t.traction*m,.51,1.48):acc)*dt);
    const rot=s.steering*turn*(1-.38*clamp(Math.abs(s.speed)/23))*(s.speed<-.5?-1:1);
    s.heading=angle(s.heading+rot*dt);
    s.drift=lerp(s.drift,-rot*s.speed*(1-t.traction)*.24,clamp(4.5*dt));
  }
  const sx=Math.sin(s.heading),cz=Math.cos(s.heading);
  const x=s.x+(sx*s.speed+cz*s.drift)*dt,z=s.z+(-cz*s.speed+sx*s.drift)*dt;
  const oldX=s.x,oldZ=s.z;
  if(x!==s.x||z!==s.z){
    if(!isBlocked(x,z,1.75)){s.x=x;s.z=z}
    else{
      if(!isBlocked(x,s.z,1.75))s.x=x;else if(!isBlocked(s.x,z,1.75))s.z=z;
      if(s.time-s.lastImpact>1.45&&Math.abs(s.speed)>2.6){
        s.lastImpact=s.time;const edge=x<bounds.x0+2||x>bounds.x1-2||z<bounds.z0+2||z>bounds.z1-2;
        emit({type:'impact',edge,speed:Math.abs(s.speed)});
      }
      s.speed*=.42;s.drift=0;
    }
    s.distance+=Math.hypot(s.x-oldX,s.z-oldZ);
  }
  s.y=heightAt(s.x,s.z);s.slope=Math.atan2(heightAt(s.x+sx*1.9,s.z-cz*1.9)-heightAt(s.x-sx*1.9,s.z+cz*1.9),3.8);
  if(s.stage!=='return'&&!s.sourced.includes('salvage')&&(!s.destination||s.destination==='salvage')){
    // The guided line enters the salvage marker once. Reuse its normal one-shot receipt.
    const d=distance(s,byId.salvage);
    if(d<=6.6&&Math.hypot(oldX-byId.salvage.x,oldZ-byId.salvage.z)>6.6&&drive>0&&actionFor(s)?.type==='salvage')interact(s,emit);
  }
  journey(s,emit);
}

