// 炉ノ窪・北の坂 — the compact surface terrain just outside the old town gate.
// Shared, DOM-free description so the height field, surface classification,
// collision furniture, renderer batch and Node tests all use the same numbers.
//
// Layout (x east, z south; the old town and its hidden stair lie south of z=-32):
//   * the graded road keeps x≈0 between z=-33 and z=-60 untouched;
//   * E: an uneven slate-and-scrap bench cut into the east slope, leaving the
//     road at (4.6,-35.2) and returning at (4.6,-57.6);
//   * W: a wooded ridge track on the west shoulder, same two junctions.
// Both tracks sit on raised/cut benches so each approach is a real route with
// its own surface, grade and clearance rather than a painted backdrop.

const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const smooth=(a,b,x)=>{const f=clamp((x-a)/(b-a));return f*f*(3-2*f)};

export const OUTSKIRTS_BOUNDS=Object.freeze({x0:-25,x1:23,z0:-61,z1:-31});

// [x, z, target height of the bench/track centre line]
export const EAST_PATH=Object.freeze([
  Object.freeze([4.6,-35.2,8.28]),
  Object.freeze([9.0,-38.4,9.05]),
  Object.freeze([12.8,-42.2,10.85]),
  Object.freeze([15.6,-46.6,12.35]),
  Object.freeze([15.2,-51.4,13.0]),
  Object.freeze([11.2,-55.4,11.9]),
  Object.freeze([4.6,-57.6,11.78]),
]);
export const WEST_PATH=Object.freeze([
  Object.freeze([-4.8,-36.0,8.32]),
  Object.freeze([-8.3,-39.3,9.35]),
  Object.freeze([-12.6,-42.2,10.95]),
  Object.freeze([-16.0,-46.4,12.95]),
  Object.freeze([-15.2,-50.8,13.3]),
  Object.freeze([-11.0,-55.0,12.2]),
  Object.freeze([-4.6,-57.6,11.78]),
]);

function measure(path){
  let total=0;
  for(let i=1;i<path.length;i++)total+=Math.hypot(path[i][0]-path[i-1][0],path[i][1]-path[i-1][1]);
  return total;
}
const lengths={};
lengths.slate=measure(EAST_PATH);lengths.ridge=measure(WEST_PATH);

export function pathSample(path,x,z){
  let lateral=Infinity,along=0,height=0,acc=0,tx=0,tz=1;
  for(let i=0;i<path.length-1;i++){
    const a=path[i],b=path[i+1];
    const dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);
    const t=clamp(((x-a[0])*dx+(z-a[1])*dz)/(len*len));
    const d=Math.hypot(x-(a[0]+dx*t),z-(a[1]+dz*t));
    if(d<lateral){lateral=d;along=acc+t*len;height=a[2]+(b[2]-a[2])*t;tx=dx/len;tz=dz/len;}
    acc+=len;
  }
  return {lateral,along,height,tx,tz,length:acc};
}

// E: a lower haul shelf cut into the road side of the same ridge. It leaves the
// slate bench at its south shoulder, runs 1.4–1.9 m below it along the bank, and
// then descends back to the graded road at the north junction. Both ends are
// junctions rather than a spur, so the cutting, the shelf and the road form one
// loop with no dead end to reverse out of. The south end takes its height from
// the bench itself, so retuning the bench cannot open a step at the join.
const eastHeight=(x,z)=>pathSample(EAST_PATH,x,z).height;
export const SHELF_PATH=Object.freeze([
  Object.freeze([11.6,-41.0,eastHeight(11.6,-41.0)]),
  Object.freeze([9.0,-43.2,10.15]),
  Object.freeze([8.2,-45.6,10.28]),
  Object.freeze([7.0,-48.0,10.62]),
  Object.freeze([6.1,-50.2,10.98]),
  Object.freeze([5.2,-53.2,11.28]),
  Object.freeze([4.9,-55.4,11.52]),
  Object.freeze([4.6,-57.6,11.78]),
]);
lengths.shelf=measure(SHELF_PATH);
export const PATH_LENGTH=Object.freeze({...lengths});

export const PATHS=Object.freeze({slate:EAST_PATH,ridge:WEST_PATH,shelf:SHELF_PATH});

// Corridor half widths: full authored height inside `inner`, blending to the
// natural slope at `outer`. The west track is a little narrower, and the haul
// shelf is a little narrower again so its retaining banks read above and below.
export const CORRIDOR=Object.freeze({
  slate:Object.freeze({inner:3.05,outer:8.5,surface:3.25}),
  ridge:Object.freeze({inner:2.85,outer:8.0,surface:3.05}),
  shelf:Object.freeze({inner:2.35,outer:6.2,surface:2.62}),
});
// The ridge crest that lifts the west shoulder above the track.
export const CREST=Object.freeze({x:-21.5,z:-48.5,rise:2.4,inner:3.4,outer:9.4});

// Small deterministic unevenness of the slate/scrap bench and the ridge roots.
export function benchBumps(surface,along,lateral,x,z){
  const edge=1-smooth(CORRIDOR[surface].inner*.72,CORRIDOR[surface].inner,lateral);
  if(surface==='slate')
    return edge*(.135*Math.sin(along*1.9+x*.83+z*.41)+.075*Math.sin(along*3.7-z*1.31)+.05*Math.sin(x*3.9+z*2.3));
  if(surface==='shelf')
    return edge*(.09*Math.sin(along*1.55+z*.71)+.055*Math.sin(x*1.7+along*2.9)+.03*Math.sin(z*4.1));
  return edge*(.10*Math.sin(along*1.35+x*.57)+.07*Math.sin(x*1.9-z*.73)+.035*Math.sin(along*3.1+z*2.2));
}

export function crestLift(x,z){
  return CREST.rise*(1-smooth(CREST.inner,CREST.outer,Math.hypot(x-CREST.x,z-CREST.z)));
}

// Returns {add,height,weight,surface} for the authored terrain, or null outside it.
// The caller applies: base += add; if(weight) base += (height-base)*weight;
// `add` is the ridge crest lift outside the corridor, `height` the bench target.
export function outskirtsTerrain(x,z){
  const b=OUTSKIRTS_BOUNDS;
  if(x<b.x0||x>b.x1||z<b.z0||z>b.z1)return null;
  // Never touch the graded road itself (x≈0) or the ground beyond the forks.
  const roadGuard=smooth(3.35,4.55,Math.abs(x));
  const crest=crestLift(x,z);
  let best=null;
  for(const surface of ['slate','ridge','shelf']){
    const cfg=CORRIDOR[surface],path=PATHS[surface],s=pathSample(path,x,z);
    // Fade the authored bench back into the natural slope at both junctions.
    const endFade=Math.min(smooth(-1.2,1.4,s.along),smooth(-1.2,1.4,s.length-s.along));
    const w=(1-smooth(cfg.inner,cfg.outer,s.lateral))*roadGuard*endFade;
    if(w<=0)continue;
    const height=s.height+benchBumps(surface,s.along,s.lateral,x,z);
    if(!best||w>best.weight)best={height,weight:w,surface};
  }
  const add=crest*(1-(best?.weight??0));
  if(add<=1e-5&&!best)return null;
  return {add,height:best?.height??0,weight:best?.weight??0,surface:best?.surface??null};
}

// Surface type for terrainAt(). The road wins before this is consulted.
export function outskirtsSurface(x,z){
  const b=OUTSKIRTS_BOUNDS;
  if(x<b.x0||x>b.x1||z<b.z0||z>b.z1||Math.abs(x)<4.3)return null;
  for(const surface of ['slate','ridge','shelf']){
    const cfg=CORRIDOR[surface],s=pathSample(PATHS[surface],x,z);
    if(s.lateral<=cfg.surface&&s.along>0.35&&s.along<s.length-.35)return surface;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Seeded furniture. world.js registers these trunks and solid blocks so the
// terrain AO, collision checks and art all agree on the same positions.

export const OUTSKIRT_TREES=Object.freeze([
  // A small cedar/birch grove along the west ridge shoulder and its crag.
  Object.freeze({x:-19.6,z:-42.8,s:.82,kind:'TreeCedar'}),
  Object.freeze({x:-23.2,z:-45.4,s:.92,kind:'TreeCedar'}),
  Object.freeze({x:-19.4,z:-53.2,s:.78,kind:'TreeCedar'}),
  Object.freeze({x:-17.2,z:-55.6,s:.72,kind:'TreeCedar'}),
  Object.freeze({x:-10.6,z:-48.4,s:.66,kind:'TreeCedar'}),
  Object.freeze({x:-13.8,z:-38.6,s:.70,kind:'TreeBirch'}),
  Object.freeze({x:-22.6,z:-41.2,s:.74,kind:'TreeBirch'}),
  Object.freeze({x:-17.4,z:-53.6,s:.62,kind:'TreeBirch'}),
  Object.freeze({x:-15.0,z:-36.6,s:.60,kind:'TreeBirch'}),
  Object.freeze({x:-17.6,z:-40.6,s:.82,kind:'TreeDead'}),
  Object.freeze({x:-24.0,z:-52.2,s:.90,kind:'TreeDead'}),
]);

// Solid rock pieces that shape the route (never on a path centre line).
export const OUTCROPS=Object.freeze([
  // Fallen rock beside the ridge track.
  Object.freeze({x:-18.6,z:-44.3,r:1.10,h:1.55,tag:'outcrop',rock:'boulder'}),
  Object.freeze({x:-19.6,z:-46.9,r:0.95,h:1.35,tag:'outcrop',rock:'boulder'}),
  // Slate ribs standing above the east cutting.
  Object.freeze({x:18.8,z:-44.8,r:1.15,h:1.85,tag:'outcrop',rock:'slate'}),
  Object.freeze({x:18.4,z:-40.2,r:0.90,h:1.30,tag:'outcrop',rock:'slate'}),
]);

// Grounded, readable landmarks at the forks and along each surface route.
export const LANDMARKS=Object.freeze({
  forkPost:Object.freeze({x:8.9,z:-33.4,r:.22,h:2.25,tag:'waymark'}),
  gateWall:Object.freeze({x:6.34,z:-31.9,yaw:.10,length:2.9}),
  slateStack:Object.freeze({x:18.5,z:-51.3,r:.92,h:1.25,tag:'slate-stack'}),
  scrapCart:Object.freeze({x:8.6,z:-52.8,r:.78,h:1.1,tag:'scrap-cart'}),
  shelfMark:Object.freeze({x:11.5,z:-46.5,r:.24,h:2.05,tag:'shelf-mark'}),
  shelfWinch:Object.freeze({x:11.0,z:-49.0,r:.34,h:.95,tag:'shelf-winch'}),
  cairn:Object.freeze({x:-20.4,z:-45.4,r:.55,h:1.35,tag:'cairn'}),
  fallenTrunk:Object.freeze({x:-18.6,z:-52.8,yaw:.25,length:5.2}),
});

// A tiny hand-tended tulip bed in the lee of the broken churchyard wall.
// Its west edge tucks under the wall's east face (x≈6.66), so the flowers stay
// hidden from the gate approach and are only found by rounding the broken end.
// Decoration only: no collider, light, marker or route is added.
export const TULIP_BED=Object.freeze({x:7.25,z:-32.15,yaw:.10,width:.52,length:.82});
export const TULIP_BLOOMS=Object.freeze([
  Object.freeze({u:-.16,v:-.26,h:.17,kind:'red'}),
  Object.freeze({u:.04,v:-.31,h:.20,kind:'pink'}),
  Object.freeze({u:.16,v:-.13,h:.16,kind:'red'}),
  Object.freeze({u:-.12,v:.03,h:.19,kind:'pink'}),
  Object.freeze({u:.13,v:.15,h:.21,kind:'red'}),
  Object.freeze({u:-.18,v:.27,h:.15,kind:'cream'}),
  Object.freeze({u:.15,v:.32,h:.18,kind:'cream'}),
]);
export function tulipPoint(u,v){
  const {x,z,yaw}=TULIP_BED,co=Math.cos(yaw),si=Math.sin(yaw);
  return {x:x+u*co+v*si,z:z-u*si+v*co};
}


export const OUTSKIRT_BLOCKS=Object.freeze([
  ...OUTCROPS.map(o=>Object.freeze({x:o.x,z:o.z,r:o.r,h:o.h,tag:o.tag})),
  // The broken churchyard wall beside the east fork.
  Object.freeze({x:6.22,z:-32.55,r:.62,h:2.05,tag:'outskirts-wall'}),
  Object.freeze({x:6.42,z:-31.15,r:.50,h:1.25,tag:'outskirts-wall'}),
  Object.freeze({x:LANDMARKS.forkPost.x,z:LANDMARKS.forkPost.z,r:LANDMARKS.forkPost.r,h:LANDMARKS.forkPost.h,tag:'waymark'}),
  Object.freeze({x:LANDMARKS.slateStack.x,z:LANDMARKS.slateStack.z,r:LANDMARKS.slateStack.r,h:LANDMARKS.slateStack.h,tag:'slate-stack'}),
  Object.freeze({x:LANDMARKS.scrapCart.x,z:LANDMARKS.scrapCart.z,r:LANDMARKS.scrapCart.r,h:LANDMARKS.scrapCart.h,tag:'scrap-cart'}),
  Object.freeze({x:LANDMARKS.shelfMark.x,z:LANDMARKS.shelfMark.z,r:LANDMARKS.shelfMark.r,h:LANDMARKS.shelfMark.h,tag:'shelf-mark'}),
  Object.freeze({x:LANDMARKS.shelfWinch.x,z:LANDMARKS.shelfWinch.z,r:LANDMARKS.shelfWinch.r,h:LANDMARKS.shelfWinch.h,tag:'shelf-winch'}),
  Object.freeze({x:LANDMARKS.cairn.x,z:LANDMARKS.cairn.z,r:LANDMARKS.cairn.r,h:LANDMARKS.cairn.h,tag:'cairn'}),
  // The fallen trunk on the upper slope beside the ridge track.
  ...[-2.0,-.9,.2,1.3,2.4].map(u=>{
    const a=LANDMARKS.fallenTrunk.yaw;
    return Object.freeze({x:LANDMARKS.fallenTrunk.x+Math.sin(a)*u,z:LANDMARKS.fallenTrunk.z+Math.cos(a)*u,r:.42,h:.72,tag:'fallen-trunk'});
  }),
]);

// A point at (along, lateral) relative to a path, for placing ground dressing.
export function pathPoint(surface,along,lateral){
  const path=PATHS[surface];let acc=0;
  for(let i=0;i<path.length-1;i++){
    const a=path[i],b=path[i+1],dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);
    if(along<=acc+len||i===path.length-2){
      const t=clamp((along-acc)/len),nx=dz/len,nz=-dx/len;
      return {x:a[0]+dx*t+nx*lateral,z:a[1]+dz*t+nz*lateral,height:a[2]+(b[2]-a[2])*t,tx:dx/len,tz:dz/len};
    }
    acc+=len;
  }
  return null;
}
