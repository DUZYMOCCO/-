import {ROOMS} from './hearth-town-routes.js';

const crossing={
 homes:{x:-3.43,z:6.0,yaw:Math.PI/2,tint:0xba885c},
 garage:{x:3.43,z:1.85,yaw:-Math.PI/2,tint:0xe1aa68},
 lake:{x:-3.43,z:-2.10,yaw:Math.PI/2,tint:0x78a2b4},
 core:{x:3.43,z:-5.95,yaw:-Math.PI/2,tint:0x95ab9b},
 garden:{x:-3.43,z:-9.75,yaw:Math.PI/2,tint:0x9ab477}
};
export function thresholds(id,D){
 const links=ROOMS[id].links;
 return links.map((dest,i)=>{
  if(id==='crossing')return {dest,...crossing[dest]};
  const side=i%2?1:-1,z=id==='guild'?-D+2.2:id==='lake'?(i===0?9:-4.15):id==='ramp'?7:6-i*(Math.min(15,D+3)/Math.max(links.length-1,1));
  return {dest,z,x:side*(id==='lake'?.75:id==='garage'?2.45:1.95),yaw:-side*Math.PI*.5,side,tint:0x9fa28a};
 });
}
export function nearestThreshold(stops,p){
 let closest=null,dist=Infinity;
 for(const s of stops){
  const d=Math.hypot((p.x-s.x)*.22,p.z-s.z);
  if(d<dist&&d<1.44){closest=s;dist=d;}
 }return closest;
}
// A physical tour through the junction returns you at the matching door.
// The list remains a shortcut; direct state resets/test camera are not changed.
export function thresholdArrival(stops,from,roomClamp){
 const spot=stops.find(a=>a.dest===from);
 if(!spot)return null;
 const [x,z,y]=roomClamp(spot.x*.42,spot.z+.32);
 return {x,y,z,yaw:0,pitch:.015};
}
