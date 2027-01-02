// Painted-game props and soldier poses. No combat calculation here.
// Tracks: hand x/y relative to feet, prop angle in profile, pelvis lean, x and y.
// Three beats share the simulation contact instant, not a cosmetic timer.
const POSES={
  axe:{
    idle:[13,-47,-.83,0,0,0],
    set:[8,-51,-1.18,-.08,-2,1],
    wind:[-4,-61,-2.21,-.23,-6,4],
    contact:[19,-48,.14,.21,5,5],
    follow:[24,-36,.86,.24,7,7],
  },
  hammer:{
    idle:[11,-47,-.88,0,0,0],
    set:[10,-53,-.97,-.12,-3,3],
    wind:[-11,-75,-2.34,-.23,-7,5],
    contact:[21,-34,.49,.30,7,9],
    follow:[20,-32,.81,.38,9,12],
  },
  spear:{
    idle:[14,-49,-.38,0,0,0],
    set:[9,-48,-.17,-.06,-2,3],
    wind:[1,-46,-.06,-.17,-5,4],
    contact:[27,-47,-.024,.16,6,5],
    follow:[18,-47,.025,.08,4,3],
  },
};

const clamp=x=>Math.min(1,Math.max(0,x));
const smooth=t=>t*t*(3-2*t);
const blend=(a,b,t)=>a.map((x,i)=>x+(b[i]-x)*smooth(clamp(t)));

export function soldierWeaponPose(unit,reduced=false) {
  const weapon=unit?.soldierWeapon, track=POSES[weapon];
  if(!track || !Object.hasOwn(POSES,weapon))return null;
  let pose=track.idle, phase='idle';
  const total=unit.meleeWeaponDuration || 0, left=unit.meleeWeaponTime || 0, contact=unit.meleeWeaponContact || 0;
  if(total>0&&left>0&&contact>0&&contact<total){
    const elapsed=total-left;
    // Blade accelerates late in windup; the hammer waits high, then slams.
    if(elapsed<contact){
      const t=clamp(elapsed/contact);
      phase='windup';
      const breakPoint=weapon==='hammer'?.77:weapon==='axe'?.62:.70;
      pose=reduced?track.wind:t<breakPoint?blend(track.set,track.wind,t/breakPoint)
        :blend(track.wind,track.contact,(t-breakPoint)/(1-breakPoint));
    }else{
      const t=clamp((elapsed-contact)/(total-contact));
      phase=t<=.23?'contact':'recovery';
      pose=reduced?(t<.48?track.contact:track.idle)
        :t<.28?blend(track.contact,track.follow,t/.28):blend(track.follow,track.idle,(t-.28)/.72);
    }
  }
  const [x,y,angle,lean,dx,dy]=pose;
  const aim=phase==='idle'||!Number.isFinite(unit.meleeWeaponAngle)?0:
    Math.atan2(Math.sin(unit.meleeWeaponAngle),Math.abs(Math.cos(unit.meleeWeaponAngle)));
  return {weapon,phase,x,y,angle:angle+Math.max(-.35,Math.min(.35,aim*.27)),
    lean,dx,dy,twoHand:weapon!=='axe'};
}

// Only generic sword-base allies assigned the two new specialties need
// replacement art. Old sword/pike, named allies and enemies keep their paint.
export function allyHeavyWeaponPose(unit,reduced=false) {
  if(!unit || unit.isOfficer || unit.isStoryNpc || unit.weapon!=='katana' ||
     (unit.soldierWeapon!=='axe' && unit.soldierWeapon!=='hammer'))return null;
  const p=soldierWeaponPose(unit,reduced);
  return {...p,x:p.x-4,y:p.y+6,dx:p.dx*.78,dy:p.dy*.8};
}

const outline='#251f22';
function polygon(ctx, points, fill, stroke=outline, width=1.6){
  ctx.beginPath();ctx.moveTo(...points[0]);
  for(let i=1;i<points.length;i++)ctx.lineTo(...points[i]);
  ctx.closePath();ctx.fillStyle=fill;ctx.fill();
  if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=width;ctx.stroke();}
}
function line(ctx,points,color,width){
  ctx.strokeStyle=color;ctx.lineWidth=width;ctx.beginPath();ctx.moveTo(...points[0]);
  for(let i=1;i<points.length;i++)ctx.lineTo(...points[i]);ctx.stroke();
}

export function drawSoldierProp(ctx,weapon) {
  // Handle runs through (0,0), the front hand; negative shaft is held by rear hand.
  const dims=weapon==='spear'?[-24,49]:weapon==='axe'?[-11,33]:[-16,37];
  line(ctx,[[dims[0],0],[dims[1],0]],'#282024',5.2);
  line(ctx,[[dims[0],0],[dims[1],0]],'#815c3a',3.5);
  line(ctx,[[dims[0]+1,-.65],[dims[1]-1,-.67]],'#c09c6b',1.0);
  for(const n of [-7,-4,1,4])line(ctx,[[n,-1.8],[n+1,1.7]],'#463e32',.9);
  if(weapon==='axe'){
    // Local +y leads the descending swing (wind → contact → follow rotates
    // positively); putting the bevel there keeps the edge leading when mirrored.
    polygon(ctx,[[27,-8],[35,-8],[39,-4],[38,3],[48,11],[45,16],[39,19],
      [30,18],[24,13],[23,9],[29,4],[27,0]],'#747e7d');
    polygon(ctx,[[23,9],[25,11],[31,14],[39,15],[45,12],[48,11],[45,16],
      [39,19],[30,18],[24,13]],'#aeb9b4',null);
    line(ctx,[[48,11],[45,16],[39,19],[30,18],[24,13],[23,9]],'#d7d4ba',1.2);
    line(ctx,[[27,-8],[35,-8],[39,-4]],'#41413f',1.5);
    line(ctx,[[28,2],[36,2]],'#363532',2.4);
  }else if(weapon==='hammer'){
    polygon(ctx,[[29,-13],[49,-13],[53,-8],[52,11],[48,15],[30,15],[25,10],[25,-7]],'#595d61');
    polygon(ctx,[[29,-13],[49,-13],[53,-8],[31,-7],[25,-7]],'#a2a8a5');
    polygon(ctx,[[47,-8],[53,-8],[52,11],[48,15],[47,11]],'#818b89');
    line(ctx,[[30,9],[43,9]],'#312d2e',2.6);
    line(ctx,[[29,-3],[40,-3]],'#bca879',1.1);
  }else{
    polygon(ctx,[[46,-2],[52,-4],[67,0],[53,5],[45,2]],'#939c99');
    polygon(ctx,[[48,-1],[53,-4],[67,0],[51,1]],'#d7d7c9',null);
    line(ctx,[[45,-3],[45,3]],'#36242a',3);
    line(ctx,[[40,2],[42,6],[48,7],[50,2]],'#8b473c',2.4);
  }
}

export function drawSoldierForearm(ctx,elbowX,elbowY,handX,handY,far=false){
  const a=Math.atan2(handY-elbowY,handX-elbowX);
  const d=Math.hypot(handX-elbowX,handY-elbowY);
  ctx.save();ctx.translate(elbowX,elbowY);ctx.rotate(a);
  polygon(ctx,[[-3,-3.6],[4,-4.7],[d-2,-3],[d+1,-2],[d+2,2],[d-1,3],[3,4.2],[-3,3.3]],
    far?'#404b53':'#505e62','#231f22',1.3);
  line(ctx,[[3,-2.5],[d-4,-2]],far?'#706f63':'#919989',1.25);
  for(const f of [.26,.50,.74]){
    const x=Math.max(2,f*d);
    line(ctx,[[x,-2.7],[x+.5,2.5]],'#353b3e',1.05);
  }
  ctx.restore();
}

export function drawSoldierFist(ctx,x,y,angle,far=false){
  ctx.save();ctx.translate(x,y);ctx.rotate(angle-.06);
  polygon(ctx,[[-3.1,-1.8],[-1.2,-3.0],[2.1,-2.7],[3.1,.6],[1.6,2.7],[-2.3,2.4]],
    far?'#a78e70':'#d0b69a','#33282a',1.1);
  line(ctx,[[.6,-1.6],[1.1,1.4]],'#786352',.8);ctx.restore();
}
