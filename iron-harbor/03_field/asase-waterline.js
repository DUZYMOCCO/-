// Optional textureless roadside storytelling. No routes, rewards, save keys,
// colliders, UI controls, or inputs are created here.
import {Batch} from './geometry.js';

export const ASASE_WATERLINE=Object.freeze({x:373,z:-305.3,yaw:-Math.PI/2});
const SCENE=Object.freeze({enter:22,exit:51,wait:.32,seconds:2.50});
const LINES=Object.freeze([
 Object.freeze({speaker:'レン',text:'矢印まで、水に浸かったのか。'}),
 Object.freeze({speaker:'PONCO',text:'いちばん下の線だけ、何度も刻み直してあります。'}),
]);

// Same batch/paint shader as the surrounding ruins. The panel's lower edge
// follows the old level stains; the lowest line is bare steel, not emission.
export function mountAsaseWaterline(host){
 const {scene,heightAt}=host??{};
 const source=scene?.children?.find(o=>o.name.startsWith('集落・廃構 '));
 if(!source||typeof heightAt!=='function')return ()=>{};
 const {x,z,yaw}=ASASE_WATERLINE,y=heightAt(x,z);
 const b=new Batch().at(x,y,z,yaw);
 b.beam(0x473e35,[-.62,-.24,-.18],[-.47,2.29,-.08],.16,.16);
 b.beam(0x554437,[.57,-.24,-.23],[.51,2.46,-.12],.13,.16);
 b.face(0x524f43,1,[-.77,.74,0],[.80,.79,0],[.75,2.20,0],[-.68,2.12,0]);
 b.face(0x6e5e46,1,[-.71,.84,.01],[.74,.89,.01],[.71,1.27,.01],[-.69,1.25,.01]);
 b.face(0x9b9175,1,[-.56,1.54,.015],[.54,1.55,.015],[.55,1.82,.015],[-.53,1.77,.015]);
 // Stencilled evacuation arrow; the right corner of the face is torn away.
 b.face(0x4a554b,1,[-.39,1.61,.022],[.13,1.61,.022],[.13,1.75,.022],[-.38,1.75,.022]);
 b.face(0x4a554b,1,[.13,1.54,.022],[.34,1.68,.022],[.13,1.83,.022]);
 for(const [i,t,w] of [[0,.99,.50],[1,1.11,.70],[2,1.28,.53]]){
  const edge=.05*i;
  b.face(i===0?0xb8a07b:0x574935,1,[-w,t,.021],[w,t+edge,.021],
    [w,t+.020+edge,.021],[-w,t+.021,.021]);
 }
 b.face(0xbcab88,1,[-.42,.981,.026],[.50,1.005,.026],[.50,1.018,.026],[-.42,.997,.026]);
 b.box(0x3d423b,-.62,2.02,.029,.06,.065,.047);
 b.box(0x3e372d,.64,1.18,.028,.086,.066,.053);
 const mesh=b.mesh(source.material,'アサセ・水位痕の避難標識');
 mesh.userData.asaseWaterline=true;
 scene.add(mesh);
 return ()=>{mesh.removeFromParent();mesh.geometry.dispose();};
}

function lookingToward(s,dx,dz,distance){
 return distance<5||(Number.isFinite(s.heading)&&(Math.sin(s.heading)*dx-Math.cos(s.heading)*dz)/distance>.30);
}

// One short exchange per play session. Interruptions can cut it off, but never
// hold a caption or the car until a new location is reached.
export function createAsaseTraceTalk(){
 let seen=false,age=0,index=-1;
 function leave(){age=0;index=-1;}
 function step(s,dt,{available=true,quiet=true}={}){
  if(!available||!quiet||!s||!Number.isFinite(s.x)||!Number.isFinite(s.z)){leave();return null;}
  const dx=ASASE_WATERLINE.x-s.x,dz=ASASE_WATERLINE.z-s.z,d=Math.hypot(dx,dz);
  const elapsed=Number.isFinite(dt)?Math.min(.15,Math.max(0,dt)):0;
  if(index>=0){
   if(d>SCENE.exit){leave();return null;}
   age+=elapsed;
   if(age>=SCENE.seconds){age-=SCENE.seconds;index++;}
   if(index>=LINES.length){leave();return null;}
   return LINES[index];
  }
  if(seen||d>SCENE.enter||!Number.isFinite(s.speed)||s.speed<.8||!lookingToward(s,dx,dz,d)){age=0;return null;}
  age+=elapsed;
  if(age<SCENE.wait)return null;
  seen=true;age=0;index=0;
  return LINES[index];
 }
 return {step,leave};
}
