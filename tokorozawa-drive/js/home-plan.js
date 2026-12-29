// Public exterior only. X/Z in metres, from the two existing GSI outlines.
// Heights, subdivisions, court and journey are game art estimates (assets/CREDITS.md).
export const HOME_LOTS=[1591,1586];
export const WINGS=[
  {id:'garden',x:324.4,z:5.9,yaw:Math.PI/2,span:61.5,depth:16.1,bays:9,floors:4,step:5,upper:6},
  {id:'south',x:326.7,z:-55.7,yaw:Math.PI/2,span:45.4,depth:16,bays:7,floors:10},
  {id:'west',x:345.35,z:-93.2,yaw:.1,span:42,depth:16.25,bays:6,floors:7},
];
export const WEST=WINGS[2];
export function sitePoint(w,u,d){
  const c=Math.cos(w.yaw),s=Math.sin(w.yaw);
  return [w.x+c*u+s*d,w.z-s*u+c*d];
}
export function court(u,d){return sitePoint(WEST,u,d);}
export const HOME_GATE=10.5;
const [x,z]=court(HOME_GATE,-6.55);
export const HOME={x,z,yaw:WEST.yaw,pitch:.055};
export const APRON_EDGE=-103.38;
export const HOME_PARK={x:367.6,z:-101.6,yaw:-Math.PI/2};
export const APARTMENT_WING_INDEX=1; // south wing (10 floors)
export const APARTMENT_FLOOR=6;      // 7F
export const APARTMENT_BAY=3;        // center bay (Room 704)
export const APARTMENT_FLOOR_OFFSET=APARTMENT_FLOOR*3.08+0.16;
export function atEntrance(p){
  const dx=p.x-WEST.x,dz=p.z-WEST.z;
  const u=dx*Math.cos(WEST.yaw)-dz*Math.sin(WEST.yaw);
  const d=dx*Math.sin(WEST.yaw)+dz*Math.cos(WEST.yaw);
  return p.z>APRON_EDGE && d<0 && Math.abs(u-HOME_GATE)<4;
}
export function isNearHomeResidence(p){
  if(!p)return false;
  if(atEntrance(p))return true;
  if(Math.hypot(p.x-HOME.x,p.z-HOME.z)<=28)return true;
  if(Math.hypot(p.x-HOME_PARK.x,p.z-HOME_PARK.z)<=28)return true;
  return false;
}
export const COMMUTE_SECONDS=20;
const lerp=(a,b,t)=>a+(b-a)*t;
function ramp(t){
  t=Math.max(0,Math.min(1,t));
  return t*t*(3-2*t);
}

// Compact travel montage. Each shot follows the same roads as sightseeing;
// cuts skip the long straight stretches and the turn around the far block.
export function homeShot(seconds){
  const t=Math.max(0,Math.min(COMMUTE_SECONDS,seconds));
  if(t<3){
    const f=ramp((t-.35)/2.65),a=f*Math.PI*.5;
    return {label:'退勤',x:-3.2-3.65*(1-Math.cos(a)),z:10.05+2.45*ramp(f*2)+3.65*Math.sin(a),
      yaw:Math.PI-a,eye:[-6.28,1.91+t*.2,7.34+t*.14],look:[-3.3-f*2.5,1,10.1+f*6]};
  }
  if(t<6.1){
    const x=27+(t-3)*12.6,z=16.62+(x-27)*.004;
    return {label:'美原小学校前',x,z,yaw:1.566,eye:[x-6.7,2.55,z+.65],look:[x+10,1.4,z-.2]};
  }
  if(t<10.6){
    const x=269+(t-6.1)*14.8,z=16.35-(x-206.2)*2.5/189.4;
    return {label:'所沢美原総合病院前',x,z,yaw:1.584,eye:[x-13.5,13.4,z+7.2],look:[x+6,6,z-7]};
  }
  const k=Math.min(1,(t-10.6)/4.5);
  const x=HOME_PARK.x+18.4*(1-k)**2;
  const z=HOME_PARK.z-4.3*(1-ramp(k/.88));
  const yaw=-Math.PI/2+Math.atan2(k<.88?4.3*6*k/.88*(1-k/.88)/.88:0,Math.max(.01,36.8*(1-k)));
  if(t<15.1){
    return {label:'オハナ新所沢',x,z,yaw,eye:[x+7.8,3.75-1.32*k,-107.9],look:[x-7,1.63+.6*k,-100.3]};
  }
  const f=ramp((t-15.1)/4.9);
  const [cx,cz]=court(HOME_GATE+1.8*(1-f)+.48*f,lerp(-8.9,-5.65,f));
  const [tx,tz]=court(HOME_GATE+.12*f,2.3);
  return {label:'エントランス',x,z,yaw,eye:[cx,1.72+.025*Math.sin(12*Math.PI*f),cz],look:[tx,1.62,tz],
    door:ramp((f-.59)/.32)};
}
