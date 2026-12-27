// A main-cannon press inside the town has no shot. Every activation path reads
// this one note so the button always answers instead of staying silent.
import {seatWeapon} from '../04_encounters/seat-aim.js';
export {seatWeapon} from '../04_encounters/seat-aim.js';
export const SEAT_LABELS=Object.freeze({drive:'運転',main:'主砲',secondary:'副砲',turret:'旋回席'});
export const seatLabel=mode=>Object.hasOwn(SEAT_LABELS,mode)?SEAT_LABELS[mode]:SEAT_LABELS.drive;
// One fire button, one key, one answer: the current seat decides the action.
// Driving never exposes a shot. Town defence keeps its fixed main-cannon seat.
export function currentShot(state,{atHome,blocked=false}={}){
  if(!state)return null;
  if(state.townSeat)return blocked||state.tier||(state.evacuationMode!=null&&state.evacuationMode!=='vehicle')?null:'main';
  if(blocked||state.tier||state.disabled)return null;
  if(state.evacuationMode!=null&&state.evacuationMode!=='vehicle')return null;
  const action=seatWeapon(state.crewView);
  if(!action||(atHome??!!state.atHome))return null;
  return action;
}
export function mainShotNote({atHome=false,townSeat=false}={}){
  return atHome&&!townSeat?'町の中では発射できない。出発したら主砲を試そう。':null;
}
// Safari may skip the synthesized click immediately after a captured drag.
// A short touch inside the same button counts once; keyboard and mouse still click.
export function seatTap(button,fn){
  let start=null,lastTouch=-Infinity;
  button.addEventListener('pointerdown',e=>{
    if(e.pointerType==='touch'&&!start)start={id:e.pointerId,x:e.clientX,y:e.clientY};
  });
  function clear(e){if(e.pointerId===start?.id)start=null;}
  button.addEventListener('pointercancel',clear);
  button.addEventListener('lostpointercapture',clear);
  button.addEventListener('pointerup',e=>{
    if(e.pointerId!==start?.id)return;
    const d=Math.hypot(e.clientX-start.x,e.clientY-start.y);start=null;
    if(d>13||!button.contains(document.elementFromPoint(e.clientX,e.clientY)))return;
    lastTouch=performance.now();
    fn();
  });
  button.addEventListener('click',e=>{
    if(e.detail===0||performance.now()-lastTouch>550)fn();
  });
}
// The real cart/hull model names its gun mount and crew/seat hatch. Both
// picks use the existing seat switch; no DOM/CSS hotspot is placed on screen.
// Names are aliases so a later Astra model can keep the same local contracts.
export const HULL_PICK_PARTS=Object.freeze({
  turret:Object.freeze({key:'turret',label:'砲座',names:Object.freeze(['arcade-cannon-mount','arcade-muzzle-socket','turret','砲座'])}),
  hatch:Object.freeze({key:'hatch',label:'ハッチ',names:Object.freeze(['PONCO・車載座席','hatch','ハッチ'])}),
});
export const HULL_PICK_IGNORE=Object.freeze(['接地影']);
function objectVisible(o){
  for(let cur=o;cur;cur=cur.parent)if(cur.visible===false)return false;
  return true;
}
// Classify a raycast hit by walking the actual model's ancestor names. The
// nearest named ancestor wins: the cannon sleeve is under its mount, the
// seat/hatch is under its socket, and the unpainted hull falls back to 車枠.
export function hullPickPart(object){
  for(let cur=object;cur;cur=cur.parent){
    const name=cur.name??'';
    if(!name)continue;
    for(const part of Object.values(HULL_PICK_PARTS))
      if(part.names.some(alias=>name===alias||name.includes(alias)))return part.key;
  }
  return null;
}
// Pick the first visible, non-ground-shadow mesh that belongs to a known part.
export function hullPickCandidate(hits){
  for(const hit of hits??[]){
    const object=hit?.object;
    if(!object||!objectVisible(object))continue;
    if(HULL_PICK_IGNORE.some(name=>object.name===name))continue;
    const part=hullPickPart(object);
    return part?{part,hit}:null;
  }
  return null;
}
