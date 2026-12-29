import {mountView} from './town-watch.js';
// Arcade selection only: a viewing cone with mild assist, not projectile physics.
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const angle=x=>Math.atan2(Math.sin(x),Math.cos(x));
export function seatAim(aim,candidates,heightAt,eye,permitted){
  const {origin,yaw,pitch,manual}=aim;
  let best=null,bestScore=Infinity;
  for(const e of candidates){
    if(!permitted(e))continue;
    const x=e.x-origin.x,z=e.z-origin.z,d=Math.hypot(x,z);
    if(d<.12)continue;
    const y=heightAt(e.x,e.z)+(e.lift??0)+eye(e);
    const h=angle(Math.atan2(x,-z)-yaw),v=Math.atan2(y-origin.y,d)-pitch;
    const score=Math.hypot(h/(manual?.17:.42),v/(manual?.20:.79));
    if(score<=1&&score<bestScore){best=e;bestScore=score}
  }
  return best;
}
export const turretSeat=mode=>mode==='turret';
export const mainSeat=mode=>mode==='main'||turretSeat(mode);
// Current in-vehicle seats map to the weapon the simulation already knows.
// The turret seat keeps its existing main-cannon assignment (town defence
// mounts the same seat). Special has no wired seat/equipment mapping here:
// its battle logic stays in encounters.js, but this prototype does not invent
// a weapon or numbers for it.
export const SEAT_WEAPON=Object.freeze({drive:null,main:'main',secondary:'secondary',turret:'main'});
export const seatWeapon=mode=>Object.hasOwn(SEAT_WEAPON,mode)?SEAT_WEAPON[mode]:null;
// An automatic handover that changed the seat view is temporary. Only the
// drive -> other change is owned; an explicit player choice cancels it, and
// the return never overwrites a view that changed in the meantime.
export function createPassengerViewOwnership(){
  let owned=null;
  return {
    get pending(){return owned?{...owned}:null},
    claim(from,to){
      if(from!=='drive'||!to||to===from)return false;
      owned={from,to};return true;
    },
    cancel(){owned=null;},
    take(current){
      const o=owned;owned=null;
      return o&&current===o.to?o.from:null;
    },
  };
}
export function seatDragYaw(value,mode){return turretSeat(mode)?angle(value):clamp(value,-1.14,1.14);}
// Positive yaw looks right; positive pitch looks up. Screen Y grows down.
export function seatDragAngles(yaw,pitch,dx,dy,mode){
  return {yaw:seatDragYaw(yaw+dx*.006,mode),pitch:clamp(pitch-dy*.006,-.60,1.45)};
}
export function seatView(p,main,heightAt){
  if(p.townSeat)return mountView(p,heightAt);
  const turret=turretSeat(p.crewView);
  const f=Math.sin(p.heading),z=-Math.cos(p.heading),nose=turret?.38:main?1.36:1.6,side=main?0:.65;
  const x=p.x+f*nose-z*side,qz=p.z+z*nose+f*side;
  const y=Math.max(p.y+(p.treadLift||0)+(main?4.15:4.32),heightAt(x,qz)+1.5);
  return {origin:{x,y,z:qz},yaw:p.heading+(p.seatYaw??0),
    pitch:clamp((turret?-.045:Math.atan2(heightAt(p.x+f*15,p.z+z*15)+.65-y,15-nose))+(p.seatPitch??0),-.85,1.10),
    manual:!!p.seatManual};
}
