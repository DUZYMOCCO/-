// First meeting at the stockyard. Rock fixes the vehicle; PONCO rebuilds the controls.
// Nonblocking captions only: no input, no pause, no reward or progress writes.
export const SALVAGE_MEET_KEY='iron-harbor:ponco:first-salvage:v1';
export const SALVAGE_MEET={
  x:0,z:-222,enter:13,exit:17,wait:.55,seconds:4,
  lines:[
    {speaker:'ロック',text:'ポンプは載せ替えた。次は配線だ。'},
    {speaker:'PONCO',text:'制御盤を組み直します。ハンドルの遊びも詰めますね。'},
    {speaker:'ロック',text:'よし、回った。……廃車の山から拾った部品で、よく走る。'},
    {speaker:'PONCO',text:'まだ使える部品でしたから。……PONCOです。運転、任せてください。'},
  ],
};
export function createSalvageMeet(storage,key=SALVAGE_MEET_KEY,scene=SALVAGE_MEET){
  let heard=false,inside=false,age=0,index=-1;
  function alreadySeen(){try{return storage?.getItem(key)==='seen';}catch{return false;}}
  function markSeen(){try{storage?.setItem(key,'seen');}catch{}}
  function leave(){
    // Lines heard before leaving stay missed; a scene not yet started can retry.
    if(index>=0)heard=true;
    inside=false;age=0;index=-1;
  }
  function step(pose,dt,available=true,quiet=true){
    if(heard)return null;
    if(!available||!quiet){leave();return null;}
    const distance=Math.hypot(pose.x-scene.x,pose.z-scene.z);
    if(index<0){
      if(distance>scene.enter){inside=false;age=0;return null;}
      if(!inside&&alreadySeen()){heard=true;return null;}
      inside=true;
      age+=Math.max(0,dt);
      if(age<scene.wait)return null;
      markSeen();index=0;age=0;
      return scene.lines[0];
    }
    if(distance>scene.exit){leave();return null;}
    age+=Math.max(0,dt);
    while(age>=scene.seconds){age-=scene.seconds;index++;}
    if(index>=scene.lines.length){leave();return null;}
    return scene.lines[index];
  }
  return {step,leave,get active(){return index>=0;}};
}
