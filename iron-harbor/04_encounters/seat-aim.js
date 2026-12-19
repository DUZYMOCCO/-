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
export function seatDragYaw(value,mode){return turretSeat(mode)?angle(value):clamp(value,-1.14,1.14);}
export function seatView(p,main,heightAt){
  if(p.townSeat)return mountView(p,heightAt);
  const turret=turretSeat(p.crewView);
  const f=Math.sin(p.heading),z=-Math.cos(p.heading),nose=turret?.38:main?1.36:1.6,side=main?0:.65;
  const x=p.x+f*nose-z*side,qz=p.z+z*nose+f*side;
  const y=Math.max(p.y+(main?4.15:4.32),heightAt(x,qz)+1.5);
  return {origin:{x,y,z:qz},yaw:p.heading+(p.seatYaw??0),
    pitch:clamp((turret?-.045:Math.atan2(heightAt(p.x+f*15,p.z+z*15)+.65-y,15-nose))+(p.seatPitch??0),-.85,1.10),
    manual:!!p.seatManual};
}
