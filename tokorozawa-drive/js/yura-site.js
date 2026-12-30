// 所沢温泉 湯楽の里 — 大字下富604、広域計画 0570-072。
import { YURAKU_NO_SATO_ZONE as zone } from './reserved-zones.js?v=44';

// The public road lies along u. Positive d leads into the car park. Distances are metres.
export const ROAD = { x:2035.3, z:602.7, yaw:-.248 };
const sn=Math.sin(ROAD.yaw), cs=Math.cos(ROAD.yaw);
export function world(u,d) {
  return { x:ROAD.x+sn*u+cs*d, z:ROAD.z+cs*u-sn*d };
}
export function frame(u,d,a=0) {
  const c=Math.cos(a),s=Math.sin(a);
  return (x,z)=>[u+x*c-z*s,d+x*s+z*c];
}

// The ridge runs diagonally back from the parking lot. All wings share this frame.
export const ANGLE=1.154;
export const house=frame(-2,32,ANGLE);
export const ENTRY=world(2,17.45);
export const YURA_START={...ENTRY,yaw:ROAD.yaw+Math.PI/2+.153};
export const YURA_SPEC={
  schema:1,id:zone.id,name:'所沢温泉 湯楽の里',category:'commercial',
  status:'custom',center:zone.center,yaw:ROAD.yaw-Math.PI/2+ANGLE,
  footprint:{minX:2027,maxX:2136,minZ:531,maxZ:684},
  replaces:{gsiLots:[],planBlocks:[...zone.planBlocks,'118-072'],houseIds:[]},
  destructible:false,mapPin:{label:'湯',color:'#ffc397'},
};

// [id, left, right, front, back, eave, ridge]. Front is towards the parking bays.
// The passage between gate-L and gate-R must stay open, including pedestrian collisions.
export const wings=[
  ['hall',-7.8,9.8,6,37,6.63,9.22],
  ['west',-19,-7.8,8,34,5.95,7.92],
  ['lobby',-7.8,10,3.65,6,3.12,4.1],
  ['store',10,17.5,1.8,12,3.7,5.47],
  ['gate-L',4.6,12,-6.9,-2.35,3.04,4.45],
  ['gate-R',15.8,23.6,-6.9,-2.35,3.04,4.45],
  ['kura',23.7,31.3,-8.7,2.5,5.35,7.1],
];
export const signs=[[-3.95,7.6,1.045],[7.55,7.9,-1.08]];
export const bays=[];
function row(u,d,angle,count,occupied) {
  const f=frame(u,d,angle);
  for(let i=0;i<count;i++) {
    const [x,z]=f(2.58*i,0);
    bays.push({u:x,d:z,angle,car:occupied.includes(i)});
  }
}
row(-49,9.3,.018,16,[1,3,5,6,8,9,11,13,14]);
row(-46,19.85,0,8,[0,2,3,6]);
row(11,9.71,-.039,23,[0,2,3,6,10,13,19,20,22]);
row(13,20.15,-.039,14,[0,2,6,7,12]);
row(28,42.3,-.415,17,[1,2,4,7,11,14,15]);
row(12.2,25,.99,5,[0,2,3]);

// Planting must clear the actual rotated wings and the occupied parking bays.
export function yuraPlantingIsBlocked(u,d,radius) {
  const c=Math.cos(ANGLE),s=Math.sin(ANGLE);
  const hx=(u+2)*c+(d-32)*s, hz=-(u+2)*s+(d-32)*c;
  const hits=(x,z,x0,x1,z0,z1)=>
    Math.max(0,x0-x,x-x1)**2+Math.max(0,z0-z,z-z1)**2 <= radius*radius;
  if(wings.some(([,x0,x1,z0,z1])=>hits(hx,hz,x0,x1,z0,z1)))return true;
  return bays.some(b=>{
    if(!b.car)return false;
    const dx=u-b.u,dz=d-b.d;
    if(Math.abs(dx)>3+radius||Math.abs(dz)>3+radius)return false;
    const cb=Math.cos(b.angle),sb=Math.sin(b.angle);
    return hits(dx*cb+dz*sb,-dx*sb+dz*cb,-.9,.9,-2.03,2.03);
  });
}

export function yuraBounds() {
  const list=[];
  function rect(id,u,d,w,l,angle,kind='solid') {
    const {x,z}=world(u,d);
    const yaw=ROAD.yaw-Math.PI/2+angle;
    const dx=Math.abs(Math.cos(yaw))*w+Math.abs(Math.sin(yaw))*l;
    const dz=Math.abs(Math.sin(yaw))*w+Math.abs(Math.cos(yaw))*l;
    list.push({id:'yura_'+id,kind,x,z,w,l,yaw,minX:x-dx,maxX:x+dx,minZ:z-dz,maxZ:z+dz});
  }
  for(const [name,x0,x1,z0,z1] of wings) {
    // Small cells also approximate the slanted walls for the axis-aligned walking grid.
    const nx=Math.ceil((x1-x0)/1.9),nz=Math.ceil((z1-z0)/1.9);
    const w=(x1-x0)/nx,l=(z1-z0)/nz;
    for(let i=0;i<nx;i++)for(let j=0;j<nz;j++) {
      if(i && j && i<nx-1 && j<nz-1)continue;
      rect(name+'_'+i+'_'+j,...house(x0+(i+.5)*w,z0+(j+.5)*l),w/2,l/2,ANGLE);
    }
  }
  // The foyer ends at the curtain. Keep the covered approach to its left and gate clear.
  rect('curtain',...house(.54,-.16),2.16,.08,ANGLE);
  for (const side of [-1,1])rect('porch_'+side,...house(side*3.06,0),.18,.18,ANGLE);
  for (let i=0;i<4;i++)rect('bamboo_'+i,...house(-15.27+i*2.18,4.25),1.09,1.27,ANGLE);
  bays.forEach(({u,d,angle,car},i)=>{if(car)rect('parked_'+i,u,d,.9,2.03,angle,'metal');});
  signs.forEach(([u,d,a],i)=>rect('sign_'+i,u,d,.76,.18,a));
  return list;
}
