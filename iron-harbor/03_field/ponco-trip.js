// PONCO round-trip narration. Presentation only: it reads the live journey
// state (and the canonical field events as they are emitted) and produces at
// most one short line per milestone change. It never emits events, moves the
// car, changes cargo/delivery/saves or switches the camera or view.
import {byId} from './world.js';
import {objective} from './travel.js';

// Short label for what the car is carrying right now. Only present goods.
export function tripCargo(s){
 const parts=[];
 if(s.cargo)parts.push('鉄片 ×'+s.cargo);
 for(const [k,n] of Object.entries(s.cargoGoods||{}))if(n>0)parts.push(k+' ×'+n);
 if(s.hasPickedParts)parts.push('車台 ×1');
 for(const [k,n] of Object.entries(s.digCargo||{}))if(n>0)parts.push(k+' ×'+n);
 return parts.join('・');
}
// Additions to the workshop delivery since the trip started.
export function tripDelivered(before,after){
 const parts=[];
 for(const [k,n] of Object.entries(after||{})){const d=(n||0)-(before?.[k]||0);if(d>0)parts.push(k+' ×'+d)}
 return parts.join('・');
}
export function tripState(s,goalId=null){
 const selected=goalId&&byId[goalId]?byId[goalId]:null;
 const goal=s.destination&&byId[s.destination]?byId[s.destination]:selected??objective(s);
 return {goal:goal.id,name:goal.name,stage:s.stage,cargo:tripCargo(s),
  home:!!(s.atHome&&!s.departed),returns:s.returns||0,delivered:{...(s.delivered||{})}};
}
// One line at most per changed snapshot. Return and arrival keep the PONCO
// ride's own notices; this adds destination, encounter and cargo changes that
// would otherwise be silent or repeat stale manual guidance.
export function tripMilestone(prev,now,meet=null){
 if(!prev)return null;
 if(now.stage==='return'&&prev.stage!=='return')return null;
 if(now.cargo!==prev.cargo&&now.cargo)return {key:'cargo:'+now.cargo,text:'積荷：'+now.cargo,ms:1900};
 if(meet&&byId[meet])return {key:'meet:'+meet,text:'遭遇：'+byId[meet].name,ms:1900};
 if(now.goal!==prev.goal)return {key:'goal:'+now.goal,text:'目的地：'+now.name,ms:1900};
 return null;
}
export function createTripNarrator(s,{say=()=>{},goal=null}={}){
 // goal is an optional read-only resolver for an auto-driven leg (the existing
 // PONCO material round-trip). Without it, the old story-goal fallback stays.
 const resolve=typeof goal==='function'?goal:()=>null;
 const snapshot=()=>tripState(s,resolve());
 let prev=snapshot(),key='',meet=null,legNotice=null;
 return {
  begin(){
   const leg=resolve();
   // Start from the round-trip's real leg goal, not the story overlook that
   // PONCO is only passing by.
   prev=leg?tripState(s,leg):snapshot();
   key='';meet=null;legNotice=null;
  },
  // Canonical events are only observed here; they are never changed or re-emitted.
  observe(event){
   if(event?.type==='discover'&&event.marker?.id)meet=event.marker.id;
   if(event?.type==='overlook'&&resolve())legNotice=resolve();
  },
  update(){
   const now=snapshot();
   let line;
   if(legNotice){
    const marker=byId[legNotice];
    line=marker?{key:'goal:'+marker.id,text:'目的地：'+marker.name,ms:1900}:null;
    legNotice=null;
   }else line=tripMilestone(prev,now,meet);
   prev=now;meet=null;
   if(!line||line.key===key)return null;
   key=line.key;say(line.text,line.ms);
   return line.text;
  },
  get lastKey(){return key},
 };
}
