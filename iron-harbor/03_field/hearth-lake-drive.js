// All dimensions in the art pack's world units (metres). This is a town drive
// test, not the field save domain, and ends before the deep water.
export const TEMP_LARGE=[6,10,5]; // future clearance envelope, not an available chassis
export const MODEL_BOUND=[3.80,5.70,2.96]; // union of every current loadout; tested against art
export const ROAD=Object.freeze([
 {id:'surface',label:'旧搬入口',z: -14,end:12,width:16,head:8.2,grade:0},
 {id:'slope',label:'搬入坂',z:12,end:44,width:12,head:7.8,grade:-.075},
 {id:'garage',label:'共同ガレージ',z:44,end:77,width:22,head:9,grade:0},
 {id:'tunnel',label:'旧貨物坑道',z:77,end:119,width:12,head:7.8,grade:-.065},
 {id:'apron',label:'地底湖・転回場',z:119,end:151,width:26,head:9,grade:0},
 {id:'launch',label:'進水斜路',z:151,end:170,width:15,head:9,grade:-.08},
].map(Object.freeze));
export const wetGate=169;
// Doorways between the walking town and this vehicle floor. `z` is the road's own
// coordinate (the same one ROAD uses) and `room` is the town's own room id, so the
// two graphs share one landmark instead of duplicating a second town.
export const DOCKS=Object.freeze([
 {room:'ramp',z:2,a:0,label:'旧搬入口',arch:'surface',town:{x:0,z:-9.2,yaw:Math.PI}},
 {room:'garage',z:59,a:0,label:'共同ガレージ',arch:'garage',town:{x:0,z:-12.2,yaw:Math.PI}},
 {room:'lake',z:134,a:Math.PI,label:'地底湖・転回場',arch:'apron',town:{x:0,z:10.2,yaw:0}},
].map(Object.freeze));
const rootZ=ROAD[0].z;
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
export const segment=z=>ROAD.find(r=>z>=r.z&&z<r.end)||ROAD[z<rootZ?0:ROAD.length-1];
export function roadY(z){
 let y=0;
 for(const a of ROAD) y+=clamp(z-a.z,0,a.end-a.z)*a.grade;
 return y;
}
// Inclusive world corners and side midpoints, plus wall-section slope breaks
// along the convex box. Prevent one corner slipping through a wide-to-narrow throat.
export function footprint(p,[w,l,h]) {
 const s=Math.sin(p.a),c=Math.cos(p.a),x=(w+.40)*.5,z=(l+.46)*.5;
 const poly=[[-x,-z],[x,-z],[x,z],[-x,z]].map(([u,v])=>[p.x+u*c+v*s,p.z-u*s+v*c]);
 const points=[...poly];
 for(const [i,a] of poly.entries()) {
  const b=poly[(i+1)%poly.length];
  for(const r of ROAD)if((r.z-a[1])*(r.z-b[1])<0){const t=(r.z-a[1])/(b[1]-a[1]);const ix=a[0]+(b[0]-a[0])*t; points.push([ix,r.z-.00001],[ix,r.z+.00001]);}
 }
 return points;
}
export function clearance(p,hull=MODEL_BOUND) {
 const floor=roadY(p.z),pitch=Math.atan2(roadY(p.z+1.8)-roadY(p.z-1.8),3.6)*Math.cos(p.a);
 const points=footprint(p,hull);
 return points.every(([x,z])=>{
  if(z<rootZ||z>wetGate)return false;
  const r=segment(z),y=roadY(z);
  const top=floor+.05+hull[2]+Math.abs(Math.sin(pitch))*hull[1]*.5;
  return Math.abs(x)<=r.width*.5&&top+.16<=y+r.head;
 });
}
export function newDrive(z=0,a=0){
 const start=clamp(z,rootZ+1,wetGate-1);
 return {x:0,z:start,a,v:0,odo:0,arrived:false,visited:start>=VISITED_Z,bump:false};
}
// Boarding at the lake already counts as having reached the turning area.
export const VISITED_Z=130;
// Where the walking town meets the floor. A stopped vehicle inside the doorway
// line exposes exactly one landing; it is never inferred from a moving pose.
export const DOCK_GAP=1.75;
export function dockOf(room){return DOCKS.find(d=>d.room===room)||null;}
export function dockAt(p){
 if(!p||Math.abs(p.v)>.25)return null;
 return DOCKS.find(d=>Math.abs(p.z-d.z)<=DOCK_GAP)||null;
}
// Side margin left beside the widest current and hypothetical hull when stopped on
// a landing, so the crew can step out through the doorway. Overhead headroom is
// reported against the taller hypothetical envelope.
export function dockMargins(){
 return DOCKS.map(d=>{
  const r=segment(d.z),half=r.width*.5;
  return {room:d.room,z:d.z,road:d.arch,half,
   side:half-MODEL_BOUND[0]*.5,bigSide:half-TEMP_LARGE[0]*.5,head:r.head,bigHead:r.head-TEMP_LARGE[2]};
 });
}
// Wayfinding for the largest hull this road is designed to admit. Signs, floor
// paint and the header all read this, and the tests re-derive every margin from
// ROAD so a later edit cannot quietly narrow the route. Nothing here enters the
// drivable box: floor paint lies under the wheels and boards hang above the roof.
export const PAINT_LIFT=.014; // metres; thinner than any wheel or hull bottom
export function routeGuide(){
 return ROAD.map(r=>{
  const half=r.width*.5;
  const ahead=DOCKS.filter(d=>d.z>r.z).sort((a,b)=>a.z-b.z)[0]||null;
  return {id:r.id,label:r.label,z:r.z,width:r.width,head:r.head,
   side:half-TEMP_LARGE[0]*.5,headroom:r.head-TEMP_LARGE[2],
   next:ahead?.room??null,metres:ahead?+(ahead.z-r.z).toFixed(1):null};
 });
}
// The next landing a driver meets heading along ±z (the drive's own forward axis).
// The trial header uses it so a long vehicle knows the next doorway by name.
export function nextDock(z,dir=1){
 return DOCKS.filter(d=>dir>=0?d.z>z+.5:d.z<z-.5)
  .sort((a,b)=>dir>=0?a.z-b.z:b.z-a.z)[0]||null;
}
// Boards for the trip out (facing the lake) plus one for the return leg. `y` is
// the board centre relative to the road floor; `metres` is to the next doorway.
export function routeSigns(){
 const lake=dockOf('lake'),out=[];
 for(const r of ROAD){
  if(r.id==='surface'||r.id==='launch')continue;
  const z=r.id==='apron'?lake.z-5.5:r.z+9.5;
  out.push({dir:1,id:r.id,z,y:r.head-.72,next:'lake',metres:Math.round(lake.z-z),
   side:r.width*.5-TEMP_LARGE[0]*.5,headroom:r.head-TEMP_LARGE[2]});
 }
 const apron=ROAD.find(r=>r.id==='apron');
 out.push({dir:-1,id:'apron-return',z:lake.z-5.5,y:apron.head-.72,next:'ramp',
  metres:Math.round(lake.z-7-2),side:apron.width*.5-TEMP_LARGE[0]*.5,headroom:apron.head-TEMP_LARGE[2]});
 return out;
}
// Deterministic surface wear: flat quads only. Every mark is inside the lane and
// at PAINT_LIFT or less, so it cannot reduce the clearance() margins above.
export function surfaceWear(){
 const out=[];
 for(const r of ROAD){
  const half=r.width*.5,end=Math.min(r.end,wetGate)-1.2;
  // Dashed centre guide from the freight entrance to the turning area.
  for(let z=r.z+2.4;z<end;z+=6)out.push({kind:'guide',x:0,z,w:.16,d:2.3,lift:.013});
  // Twin wear beds where the widest current loadout tracks, one per side.
  for(const x of [-1.22,1.22])for(let z=r.z+.8;z<end;z+=2)out.push({kind:'tyre',x,z,w:.32,d:1.95,lift:.008});
  for(let z=r.z+4.5;z<end;z+=9.4){
   out.push({kind:'patch',x:(((Math.round(z*7.3)%7)+7)%7-3)*half*.11,z,w:1.05,d:1.55,lift:.010});
   if(z>r.z+7)out.push({kind:'stain',x:-(half-.42),z:z+1.1,w:.66,d:1.7,lift:.006});
   if(z>r.z+10)out.push({kind:'crack',x:(((Math.round(z*3.7)%5)+5)%5-2)*half*.16,z:z+2.2,w:.075,d:2.6,lift:.011});
  }
  // Drain seepage collecting along the kerb the roof sheds onto.
  for(let z=r.z+6;z<end;z+=13)out.push({kind:'seep',x:half-.30,z,w:.52,d:2.2,lift:.007});
 }
 return out.filter(m=>m.z>=segment(m.z).z&&m.z<=Math.min(segment(m.z).end,wetGate));
}
export function drive(p,{gas=0,steer=0,pivot=0}={},dt,hull=MODEL_BOUND) {
 dt=clamp(dt||0,0,.05);const want=clamp(gas,-1,1)*(gas<0?3.7:8);
 let v=p.v+clamp(want-p.v,-dt*11,dt*11);
 if(!gas&&Math.abs(v)<.04)v=0;
 const s=segment(p.z);
 // Turning in place is the low-speed assist in the open garage/apron only.
 // It cannot snap/warp through geometry.
 const turnIt=pivot&&(s.id==='apron'||s.id==='garage'||s.id==='surface')&&Math.abs(v)<.12;
 // The chase camera looking along +Z sees -X on the right.
 const heading=p.a+(turnIt?pivot*1.3:-steer*v/(hull[1]*1.2))*dt;
 const n={...p,a:heading,x:p.x+Math.sin(heading)*v*dt,z:p.z+Math.cos(heading)*v*dt,v,bump:false};
 if(!clearance(n,hull)){
  // A wall clips only the blocked component. Test the whole hull against
  // both axis candidates, including narrowed sections and the water gate.
  const orientations=heading===p.a?[heading]:[heading,p.a];
  let safe=null;
  for(const a of orientations){
   const candidates=[{...n,a,x:p.x},{...n,a,z:p.z}];
   for(const q of candidates){
    const dist=Math.hypot(q.x-p.x,q.z-p.z);
    if(dist>1e-5&&(!safe||dist>safe.dist)&&clearance(q,hull)) safe={q,dist};
   }
   if(safe)break;
  }
  if(safe){
   Object.assign(n,safe.q,{v:Math.sign(v)*safe.dist/dt,bump:true});
  }else{
   const q={...p,a:heading};
   return {...(clearance(q,hull)?q:p),v:0,bump:true};
  }
 }
 n.odo+=Math.hypot(n.x-p.x,n.z-p.z);n.visited=p.visited||n.z>=VISITED_Z;n.arrived=n.visited&&n.z<3;
 return n;
}
