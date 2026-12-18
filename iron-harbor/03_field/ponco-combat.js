import {roads,angle,clamp,roadDistance} from './world.js';

// A reversible co-driver on authored roads. No off-road pursuit or automatic fire.
export function combatRide(state){
  let route=null;
  function start(){
    if(state.disabled||state.destination||state.turnTarget!==null||state.hold||roadDistance(state.x,state.z)>4.3)return false;
    let best=Infinity;
    for(const road of roads)for(let i=0;i<road.length-1;i++){
      const [x,z]=road[i], [xx,zz]=road[i+1],dx=xx-x,dz=zz-z,n=Math.hypot(dx,dz);
      const t=clamp(((state.x-x)*dx+(state.z-z)*dz)/(n*n));
      const d=Math.hypot(state.x-x-dx*t,state.z-z-dz*t);
      if(d>4.3)continue;
      for(const dir of [1,-1]){
        const err=Math.abs(angle(Math.atan2(dir*dx,-dir*dz)-state.heading)),k=d+err*4;
        if(err<1.12&&k<best){best=k;route={road,dir,i:dir===1?i+1:i}}
      }
    }
    return !!route;
  }
  return {
    get active(){return !!route},
    start,
    stop(){route=null;},
    input(user){
      if(!route)return user;
      if(user.drive||user.steer||user.brake){route=null;return user}
      if(state.disabled||state.destination||state.hold||state.turnTarget!==null||
        state.blockageTime>.18||state.time-state.lastImpact<.22||roadDistance(state.x,state.z)>5){
        route=null;return {brake:true};
      }
      const {road,dir}=route;
      while(road[route.i]&&Math.hypot(road[route.i][0]-state.x,road[route.i][1]-state.z)<6)route.i+=dir;
      const p=road[route.i];
      if(!p){route=null;return {brake:true}}
      const err=angle(Math.atan2(p[0]-state.x,state.z-p[1])-state.heading);
      return {drive:Math.abs(err)>.65?0:.36,steer:clamp(err*1.42,-1,1)};
    }
  };
}
