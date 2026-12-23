// A session-only town encounter. It never owns inventory, workshop state, vehicle HP or travel.
export const POST=Object.freeze({x:4.6,z:-4.5,eye:3.48,heading:-.19});
export function canBoard(s){return !s.tier&&(!s.disabled||s.evacuationMode==='foot')&&s.evacuationMode!=='down'&&
  Math.hypot(s.x-POST.x,s.z-POST.z)<=14.5;}
export function mountView(s,ground){return {origin:{x:POST.x,y:ground(POST.x,POST.z)+POST.eye,z:POST.z},
  yaw:POST.heading+(s.seatYaw??0),pitch:Math.max(-.85,Math.min(1.10,-.075+(s.seatPitch??0))),manual:!!s.seatManual};}
export const CREW=Object.freeze([
 {role:'resident',x:2.1,z:-10.8,id:'signal'}, {role:'hunter',x:.7,z:-15.3,id:'hunter-a'}, {role:'hunter',x:5.2,z:-17,id:'hunter-b'}]);
const random=w=>{w.seed=(Math.imul(1664525,w.seed)+1013904223)>>>0;return w.seed/4294967296;};
export function createWatch(seed){
 const counter={seed};const wait=75+random(counter)*70;
 return {seed:counter.seed,phase:'quiet',wait,wave:0,age:0,next:0,count:0,
   playerHits:0,allyHits:0,residentHits:0};
}
export function stepWatch(w,enemies,p,dt,makeEnemy,emit){
 const near=Math.hypot(p.x,p.z)<43;
 if(w.phase==='quiet'&&!near)return;
 w.wait-=dt;
 if(w.phase==='quiet'){
  if(w.wait>0)return;
  w.phase='warning';w.wait=6;w.wave++;w.age=0;w.playerHits=w.allyHits=w.residentHits=0;
  emit('watch-warning');return;
 }
 if(w.phase==='clear'){
  if(w.wait<=0){w.phase='quiet';w.wait=150+random(w)*165;}
  return;
 }
 if(w.phase==='warning'){
  if(w.wait>0)return;
  w.phase='raid';w.age=0;w.next=2.8;w.count=0;
  for(let i=enemies.length-1;i>=0;i--)if(enemies[i].townRaider)enemies.splice(i,1);
  for(let i=0;i<3;i++){
   const x=1.2+(i-1)*3.1,z=-24.6-i*.8;
   const e=makeEnemy({id:'watch:'+i,kind:i===1?'skipper':'rustling',x,z,heading:Math.PI},w.wave);
   e.townRaider=true;e.slot=i;e.hp=e.maxHp=3;enemies.push(e);
  }
  emit('watch-raid');return;
 }
 w.age+=dt;
 const alive=enemies.filter(e=>e.townRaider&&e.hp>0);
 if(!alive.length){
  w.phase='clear';w.wait=7;emit('watch-clear');return;
 }
 for(const e of alive){
  e.age+=dt;e.alert=true;e.pose='roam';e.heading=Math.PI;
  e.x=e.homeX+Math.sin(e.age*1.12+e.slot)*.95;
  e.z=Math.min(-13.2-e.slot,e.homeZ+e.age*.54);
  e.lift=e.kind==='skipper'?.55*Math.abs(Math.sin(3.2*e.age)):0;
 }
 w.next-=dt;if(w.next>0)return;
 const actor=CREW[w.count%3],target=alive[(w.count>>1)%alive.length];w.count++;
 w.next=3.5+random(w)*1.2;target.hp=Math.max(0,target.hp-1);target.flash=.18;w.allyHits++;
 if(actor.role==='resident')w.residentHits++;
 if(!target.hp)target.pose='down';
 emit('watch-help',{actor:actor.id,id:target.id,x:target.x,z:target.z,lift:target.lift,down:!target.hp});
}
