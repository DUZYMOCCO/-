// First roadside meeting with the red-car rival (the rookie "紅の新米").
// Caption only: no input, no pause, no reward or progress writes.
// It waits for the stockyard core exchange to be finished (SALVAGE_MEET_DONE,
// not merely seen) and it only meets Ren on an actual way home: never on the
// outbound leg and never while reversing there. No sky talk and no rank lecture.
import {SALVAGE_MEET_KEY,SALVAGE_MEET_DONE} from './salvage-meet.js';
export const RIVAL_MEET_KEY='metal-tank-trial-20261226:rival:first-meet:v1';
export const RIVAL_MEET={
  // Start at z=-203 on the way home so the three lines finish before the workshop's arrival receipt at z=-16.
  // drop is how far the car may roll back (wrong way) before the rest is dropped.
  x:0,z:-190,enter:13,exit:185,front:-10,drop:14,wait:.4,seconds:2.0,
  lines:[
    {speaker:'紅の新米',text:'……あんたがレン？'},
    {speaker:'レン',text:'積み場の帰りだ。……何の用だ？'},
    {speaker:'紅の新米',text:'夜の道なら、あたしのほうが走ってる。……工房で又会おう。'},
  ],
};
export function createRivalMeet(storage,key=RIVAL_MEET_KEY,scene=RIVAL_MEET,afterKey=SALVAGE_MEET_KEY){
  let heard=false,inside=false,age=0,index=-1,suspended=false,floor=null;
  function seen(k){try{return storage?.getItem(k)==='seen';}catch{return false;}}
  function coreDone(){try{return storage?.getItem(afterKey)===SALVAGE_MEET_DONE;}catch{return false;}}
  function markSeen(){try{storage?.setItem(key,'seen');}catch{}}
  function leave(){
    // Lines heard before leaving stay missed; a scene not yet started can retry.
    if(index>=0)heard=true;
    inside=false;age=0;index=-1;suspended=false;floor=null;
  }
  // Only the actual way home counts. Outbound passes, pinned trips and reversing
  // on the outbound road never start the meeting.
  const returning=pose=>pose?.stage==='return';
  function offRoad(pose,distance){return distance>scene.exit||pose.z>scene.front||pose.z<floor;}
  function step(pose,dt,available=true,quiet=true){
    if(heard)return null;
    // The earlier PONCO core exchange must be complete. Without the completion
    // value (or with readable storage missing) the rival stays silent rather
    // than risking a repeat or jumping ahead of an unfinished core.
    if(index<0&&!coreDone())return null;
    if(!available||!returning(pose)){leave();return null;}
    const distance=Math.hypot(pose.x-scene.x,pose.z-scene.z);
    if(!quiet){
      // A receipt, battle or other live notice wins the caption slot. Hold the
      // scene without advancing; on resume skip only the interrupted line so it
      // is never read twice.
      if(index<0){inside=false;age=0;return null;}
      if(offRoad(pose,distance)){leave();return null;}
      if(!suspended){
        suspended=true;age=0;index++;
        if(index>=scene.lines.length){leave();return null;}
      }
      return null;
    }
    suspended=false;
    if(index<0){
      if(distance>scene.enter){inside=false;age=0;return null;}
      if(!inside&&seen(key)){heard=true;return null;}
      inside=true;
      age+=Math.max(0,dt);
      if(age<scene.wait)return null;
      markSeen();index=0;age=0;floor=pose.z-scene.drop;
      return scene.lines[0];
    }
    if(offRoad(pose,distance)){leave();return null;}
    age+=Math.max(0,dt);
    while(age>=scene.seconds){age-=scene.seconds;index++;}
    if(index>=scene.lines.length){leave();return null;}
    return scene.lines[index];
  }
  return {step,leave,get active(){return index>=0;}};
}
