// First meeting at the stockyard. Ren meets PONCO; Rock fixes the chassis and PONCO rebuilds the controls from scrap.
// Nonblocking captions only: no input, no pause, no reward or progress writes.
// Only the short core exchange is kept. A pickup receipt or any other notice at
// the yard wins the caption slot, so the scene is held for the quiet way home
// and starts only on an actual return (stage 'return'), never on the outbound leg.
export const SALVAGE_MEET_KEY='metal-tank-trial-20261226:ponco:first-salvage:v1';
export const SALVAGE_MEET_SEEN='seen';
// Written when the whole core exchange has been shown. The rival scene checks
// this value, so a scene that was only started (or left early) does not unlock it.
export const SALVAGE_MEET_DONE='done';
export const SALVAGE_MEET={
  // The return road from the yard (z=-222) towards the workshop (z=0). A quiet
  // start is accepted until startZ so the three lines finish before the arrival
  // receipt at z=-16 and before the corridor ends even at road top speed.
  // back/side bound the return road; front is the workshop end; drop is how far
  // the car may roll back (wrong way) before the rest of the exchange is dropped.
  x:0,z:-222,back:-236,startZ:-178,side:30,front:-10,drop:14,wait:.55,seconds:2.2,
  lines:[
    {speaker:'レン',text:'鉄塔の下で見つけた。まだ動く車体が。……けど、俺一人じゃ直せない。頼めるか？'},
    {speaker:'ロック',text:'ああ、車体なら俺に任せろ。ポンプは載せ替えた。次は配線だ。'},
    {speaker:'PONCO',text:'制御盤は私が組み直します。ハンドルの遊びも詰めますね。'},
  ],
};
export function createSalvageMeet(storage,key=SALVAGE_MEET_KEY,scene=SALVAGE_MEET){
  let attemptedThisTrip=false,finished=false,age=0,index=-1,suspended=false,floor=null;
  function stored(){try{return storage?.getItem(key)??null;}catch{return null;}}
  // A save reload mid-return can start with only the 'seen' value already stored.
  // Treat that as the same trip: do not replay it until an outbound/salvage leg
  // proves a new trip has begun.
  let deferredSeen=stored()===SALVAGE_MEET_SEEN;
  function alreadyDone(){return finished||stored()===SALVAGE_MEET_DONE;}
  function markSeen(){try{if(stored()===null)storage?.setItem(key,SALVAGE_MEET_SEEN);}catch{}}
  function markDone(){finished=true;try{storage?.setItem(key,SALVAGE_MEET_DONE);}catch{}}
  function leave(){
    // A scene already started will not restart on this return.
    age=0;index=-1;suspended=false;floor=null;
  }
  // Only the actual way home counts. Pinned trips, outbound passes and reversing
  // on the outbound road never start the exchange.
  const returning=pose=>pose?.stage==='return';
  function inStart(pose){
    return Math.abs(pose.x-scene.x)<=scene.side&&pose.z>=scene.back&&pose.z<=scene.startZ;
  }
  function offRoad(pose){return pose.z>scene.front||pose.z<floor;}
  function step(pose,dt,available=true,quiet=true){
    if(!returning(pose)){
      if(pose?.stage==='outbound'||pose?.stage==='salvage'){
        attemptedThisTrip=false;deferredSeen=false;
      }
      leave();return null;
    }
    if(!available){leave();return null;}
    if(index<0&&(attemptedThisTrip||deferredSeen||alreadyDone()))return null;
    if(!quiet){
      // A receipt, battle or other live notice wins the caption slot. Hold the
      // scene without advancing; on resume skip only the interrupted line so it
      // is never read twice.
      if(index<0){age=0;return null;}
      if(offRoad(pose)){leave();return null;}
      if(!suspended){
        suspended=true;age=0;index++;
        if(index>=scene.lines.length){markDone();leave();return null;}
      }
      return null;
    }
    suspended=false;
    if(index<0){
      if(!inStart(pose)){age=0;return null;}
      age+=Math.max(0,dt);
      if(age<scene.wait)return null;
      attemptedThisTrip=true;markSeen();index=0;age=0;floor=pose.z-scene.drop;
      return scene.lines[0];
    }
    if(offRoad(pose)){leave();return null;}
    age+=Math.max(0,dt);
    while(age>=scene.seconds){age-=scene.seconds;index++;}
    if(index>=scene.lines.length){markDone();leave();return null;}
    return scene.lines[index];
  }
  return {step,leave,get active(){return index>=0;}};
}
