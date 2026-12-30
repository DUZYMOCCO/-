import lift from './assets/ore-lift.js';
import {roads, smooth} from './world.js';

// Local art direction. Endpoints follow existing road vertices, never edit them.
// Distances in metres. Lateral coordinates are positive to the driver's right.
const kazaki = {
  id:'kazaki',
  from: roads[0][2], to: roads[0][4], trimEnd:21, halfWidth:27, feather:14,
  grain:new URL('./assets/kazaki-grain.webp',import.meta.url).href,
  soil:{tint:[.91,.84,.73], tile:4.6, wind:.27},
  ruts:{offset:1.34, width:.52, depth:.43, pitch:.33},
  // Site survey: local distance along, signed shoulder offset, radius of scatter.
  pockets:[[14,12,4],[27,-10,3],[37,7.8,2.7],[48,-16,5],[57,10,3],[83,-8,2.4],[95,-16,3]],
  seed:3049, rocks:3, tufts:6,
  landmark:{shape:lift, x:88, z:-420, yaw:.34, scale:.82, tint:0x59423a},
  light:{day:1, night:.81, dust:.00053, metalHaze:.48},
  limits:{near:72, far:432, rocks:20, tufts:32, triangles:2400}
};

export function frameFor({from:[x,z],to:[endX,endZ],trimEnd=0}){
  const d=Math.hypot(endX-x,endZ-z),dx=(endX-x)/d,dz=(endZ-z)/d;
  return {x,z,dx,dz,length:d-trimEnd,
    at:(u,v)=>[x+dx*u-dz*v,z+dz*u+dx*v],
    along:(a,b)=>(a-x)*dx+(b-z)*dz,
    across:(a,b)=>(b-z)*dx-(a-x)*dz};
}
// Supply a new profile for each surveyed stretch. Keep their view fades disjoint.
export const sites=[kazaki].map(site=>({...site,stretch:frameFor(site)}));
export function insideShoulder({stretch,halfWidth},x,z){
  const u=stretch.along(x,z);
  return u>=0&&u<=stretch.length&&Math.abs(stretch.across(x,z))<halfWidth;
}
export function viewWeight(site,x,z){
  const {stretch}=site;
  const u=stretch.along(x,z), v=Math.abs(stretch.across(x,z)), f=site.feather;
  return smooth(-f,10,u)*(1-smooth(stretch.length-f,stretch.length+f,u))
    *(1-smooth(site.halfWidth*.62,site.halfWidth+f,v));
}
