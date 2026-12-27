import {roads,angle,clamp,roadDistance,obstacles,isRollOver} from './world.js';

const TREAD_RADIUS=1.75;
const offsets=[0,1.4,-1.4,2.7,-2.7,3.8,-3.8];
const brake=()=>({brake:true});
const solid=o=>!o.railRun&&!o.propId&&!isRollOver(o);

function lane(road,dir,i){
  const points=dir>0?road:[...road].reverse(), spans=[];
  let total=0;
  for(let j=1;j<points.length;j++){
    const [x,z]=points[j-1],dx=points[j][0]-x,dz=points[j][1]-z,len=Math.hypot(dx,dz);
    if(!len)continue;
    spans.push({x,z,dx:dx/len,dz:dz/len,len,at:total});total+=len;
  }
  return {spans,total,j:dir>0?i:points.length-2-i,offset:0,blockedSince:null};
}
function project(s,p){return clamp((s.x-p.x)*p.dx+(s.z-p.z)*p.dz,0,p.len);}
function ahead(route,at,offset=0){
  const p=route.spans.find(p=>at<=p.at+p.len)||route.spans.at(-1);
  const t=clamp(at-p.at,0,p.len);
  return {x:p.x+p.dx*t-p.dz*offset,z:p.z+p.dz*t+p.dx*offset};
}

// A swept corridor with the same solid/rollable distinction as vehicle movement.
// A car already alongside a wall can leave it instead of failing on the margin.
function clear(s,points,near){
  let x=s.x,z=s.z;
  for(const b of points){
    const dx=b.x-x,dz=b.z-z,n=dx*dx+dz*dz;
    if(n<1e-5)continue;
    for(const o of near){
      const ox=o.x-x,oz=o.z-z;
      const p=clamp((ox*dx+oz*dz)/n);
      const r=o.r+TREAD_RADIUS;
      const margin=Math.min(r+.22,Math.max(r,Math.hypot(o.x-s.x,o.z-s.z)-.005));
      if((ox-p*dx)**2+(oz-p*dz)**2<margin*margin)return false;
    }
    x=b.x;z=b.z;
  }
  return true;
}

// A reversible co-driver on authored roads; no off-road pursuit or action input.
export function combatRide(state,{network=roads,roadGap=roadDistance,blockers=obstacles,topDrive=.45}={}){
  let route=null;
  function findRoute(){
    if(state.disabled||state.destination||state.turnTarget!==null||state.hold||state.tier||state.evacuationMode&&state.evacuationMode!=='vehicle'||
      roadGap(state.x,state.z)>4.3)return null;
    let best=Infinity,found=null;
    for(const road of network)for(let i=0;i<road.length-1;i++){
      const [x,z]=road[i],[xx,zz]=road[i+1],dx=xx-x,dz=zz-z,n=Math.hypot(dx,dz);
      if(!n)continue;
      const t=clamp(((state.x-x)*dx+(state.z-z)*dz)/(n*n));
      const d=Math.hypot(state.x-x-dx*t,state.z-z-dz*t);
      if(d>4.3)continue;
      for(const dir of [1,-1]){
        const err=Math.abs(angle(Math.atan2(dir*dx,-dir*dz)-state.heading)),k=d+err*4;
        if(err<1.12&&k<best){best=k;found=lane(road,dir,i)}
      }
    }
    return found;
  }
  function start(){
    if(route)return false;
    const found=findRoute();
    if(!found)return false;
    route=found;
    return true;
  }
  const stop=()=>{route=null;}
  return {
    get active(){return !!route},
    canStart(){return !route&&!!findRoute()},
    start,stop,
    input(user){
      if(!route)return user;
      if(user.drive||user.steer||user.brake){stop();return user}
      if(state.disabled||state.destination||state.hold||state.turnTarget!==null||state.tier||state.evacuationMode&&state.evacuationMode!=='vehicle'||
        state.blockageTime>.18||roadGap(state.x,state.z)>5.6){stop();return brake()}
      const {spans,total}=route;
      let p=spans[route.j], t=project(state,p);
      while(route.j+1<spans.length&&t>=p.len-.55){p=spans[++route.j];t=project(state,p)}
      const at=p.at+t, remaining=total-at;
      if(remaining<1.05||Math.hypot(state.x-ahead(route,total).x,state.z-ahead(route,total).z)<1.35){
        stop();return brake();
      }
      const speed=Math.abs(state.speed||0);
      const lead=4.7+.58*speed, horizon=lead+5;
      const near=blockers.filter(o=>solid(o)&&Math.hypot(o.x-state.x,o.z-state.z)<horizon+o.r+5);
      const laneOffsets=offsets.slice().sort((a,b)=>Math.abs(a)+Math.abs(a-route.offset)*1.2-
        Math.abs(b)-Math.abs(b-route.offset)*1.2);
      // While avoiding, prefer the same side, but return to center as soon as
      // the full lookahead is clear and the return does not cross the object.
      if(route.offset&&clear(state,[ahead(route,at+lead,0),ahead(route,at+horizon,0)],near)){
        laneOffsets.splice(laneOffsets.indexOf(0),1);laneOffsets.unshift(0);
      }
      let target,chosen;
      for(const o of laneOffsets){
        const first=ahead(route,at+lead,o),far=ahead(route,at+horizon,o);
        if(roadGap(first.x,first.z)>4.35||roadGap(far.x,far.z)>4.35)continue;
        if(clear(state,[first,far],near)){target=first;chosen=o;break}
      }
      if(!target){
        route.blockedSince??=state.time;
        if(state.time-route.blockedSince>.9)stop();
        return brake();
      }
      route.offset=chosen;route.blockedSince=null;
      const err=angle(Math.atan2(target.x-state.x,state.z-target.z)-state.heading);
      const upcoming=spans[route.j+1];
      const bend=upcoming&&p.len-t<horizon?
        Math.abs(angle(Math.atan2(upcoming.dx,-upcoming.dz)-Math.atan2(p.dx,-p.dz))):0;
      const slow=clamp(1-.75*Math.abs(err)-.38*bend-.06*Math.abs(chosen),.22,1);
      const finish=clamp(remaining/10,.16,1);
      const tapped=state.blockageTime>.12||state.time-state.lastImpact<.22;
      return {drive:Math.abs(err)>.8?0:topDrive*slow*finish*(tapped?.42:1),
        steer:clamp(err*(1.52+.36*(1-clamp(speed/10))),-1,1)};
    }
  };
}
