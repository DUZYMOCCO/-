// A dry side bay in the old watergate cavern, not another area or save slot.
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const ease=x=>{const y=clamp(x,0,1);return y*y*(3-2*y)};
export const SLUICE_Z=-57.25, SLUICE_END=8.77, SLUICE_RAISE=2.28;
export const SLUICE_CARGO='水門の鉄片';
export const SLUICE_RECEIPT='excavation:sluiceAlcove:v1';
const WATERLINE=-1.12;
export const besideSluice=z=>z>=-59.7&&z<=-54.6;
export const sluiceReveal=z=>ease((-z-48)/7.2);
export const startSluice=z=>besideSluice(z)?{kind:'sluice',junction:z,depth:0}:null;
export const canClaimSluice=(room,state,claimedTrip)=>room?.kind==='sluice'&&room.depth>=7.27
  && !state.sluicePaid&&claimedTrip!==state.trip&&!Object.hasOwn(state.cargoGoods,SLUICE_CARGO);

export function takeSluiceScrap(room,state,claimedTrip){
  if(!canClaimSluice(room,state,claimedTrip))return false;
  // Ordinary sortie cargo. No town delivery stamp, restriction, or durable key.
  state.cargoGoods[SLUICE_CARGO]=1;
  return true;
}
export const looseSluiceScrap=goods=>goods?.[SLUICE_CARGO]===1?1:0;

export function walkSluice(room,drive,dt){
  const depth=clamp(room.depth-drive*3.45*dt,0,SLUICE_END);
  return depth===0&&drive>0?null:{...room,depth};
}
export function sluicePosition(room){
  return {x:WATERLINE-room.depth,z:room.junction+(SLUICE_Z-room.junction)*ease(room.depth/3.55),
    blend:ease(room.depth/3)};
}

export function buildSluiceAlcove(b,shutter,floorAt){
  const z=SLUICE_Z,y=floorAt(z)+.025;
  const stone=0x485150,metal=0x4f6665,deep=0x263c3d,turq=0x648b80,
    brass=0xad8152,copper=0x92684b,char=0x2f403b,glass=0x94cbb4;
  const obj=(col,x,h,d,w,t,l,...rot)=>b.box(col,x,y+h,z+d,w,t,l,...rot);
  for(let i=0;i<7;i++)obj(i%2?0x555e54:0x545b52,-1.8-.57*i,.005,0,.56,.16,2.96);
  obj(stone,-8.7,.004,0,7.18,.18,6.73);
  obj(0x3d514b,-8.7,2.93,0,7.20,.25,6.85);
  obj(stone,-12.20,1.47,0,.24,3.04,6.74);
  for(const d of [-3.23,3.23]){
    obj(stone,-8.73,1.43,d,7.20,3.01,.32);
    obj(metal,-8.72,.26,d*.92,7.15,.35,.17);
  }
  for(const d of [-2.19,2.19]){
    obj(metal,-5.17,1.46,d,.32,3.01,2.11);
    obj(deep,-4.96,1.52,d*1.07,.076,2.73,1.69);
    for(let j=0;j<4;j++)obj(turq,-4.906,.45+j*.17,d*1.08,.043,.035,.87);
  }
  obj(char,-5.04,2.53,0,.42,.27,2.28);
  obj(copper,-4.83,2.55,0,.07,.085,2.18);
  for(const d of [-1.13,1.13]){
    obj(brass,-4.93,1.20,d,.18,2.49,.13);
    obj(copper,-4.81,.38,d,.07,.15,.15);
  }
  for(let i=0;i<5;i++)obj(i%2?char:brass,-4.69,.091,-.77+i*.38,.225,.036,.28);
  // Two pipe manifolds and the hand valve on the visible, exterior frame.
  b.beam(metal,[-5.05,y+1.75,z-2.72],[-4.30,y+1.75,z-2.72],.104,.104,1,9);
  b.beam(copper,[-4.30,y+1.75,z-2.72],[-4.30,y+.66,z-2.72],.096,.096,1,9);
  for(let i=0;i<8;i++){
    const p=2*Math.PI*i/8,q=2*Math.PI*(i+1)/8;
    b.beam(brass,[-4.21,y+.98+Math.cos(p)*.24,z-2.72+Math.sin(p)*.24],
      [-4.21,y+.98+Math.cos(q)*.24,z-2.72+Math.sin(q)*.24],.032,.034,1,6);
  }
  // The physical door moves up a short distance; only this small batch moves.
  for(let i=0;i<8;i++){
    shutter.box(i%2?metal:deep,-5.02,y+.143+i*.282,z,.15,.264,2.11);
    shutter.box(copper,-4.929,y+.145+i*.282,z,.026,.031,2.06);
  }
  shutter.box(0xb48456,-4.899,y+.285,z,.092,.075,.29);
  // Old local console, patched rather than futuristic. Repeating diagnostic
  // pixels and grouped cables show work performed here, not a lore monologue.
  obj(deep,-11.84,1.18,.19,.64,2.13,3.04);
  obj(metal,-11.48,1.41,.19,.25,1.57,2.92);
  obj(char,-11.34,1.46,.14,.07,1.24,2.31);
  obj(0x436d61,-11.283,1.61,.14,.034,.80,1.94);
  for(let i=0;i<9;i++){
    const tall=[.13,.11,.29,.15,.39,.22,.12,.20,.10][i];
    obj(glass,-11.253,1.37+tall*.5,-.56+i*.17,.018,tall,.076);
  }
  obj(brass,-11.25,1.93,.80,.03,.09,.13);
  obj(0x827760,-11.19,.90,.16,.54,.13,2.47);
  for(let i=0;i<9;i++)obj(i===4?brass:metal,-10.96,.986,-.68+i*.195,.091,.034,.090);
  b.beam(char,[-11.75,y+2.41,z-.86],[-9.44,y+2.41,z-.86],.066,.061,1,8);
  b.beam(turq,[-11.75,y+2.41,z+.81],[-8.88,y+2.41,z+.81],.092,.092,1,9);
  obj(copper,-8.79,2.19,.81,.12,.52,.14);
  // Optional loose plate, off the walkable strip. The pickup pose doesn't
  // create a prominent permanent beacon or touch the ground render.
  obj(0x785d43,-10.71,.29,1.29,.81,.48,.83);
  obj(brass,-10.75,.553,1.28,.76,.054,.72);
}

// Append these indices last: the static shelf can stay in the existing opaque
// draw when its distinct loose plate is lifted or has already been delivered.
export function buildSluiceLoosePlate(b,floorAt){
  const y=floorAt(SLUICE_Z)+.025;
  b.box(0x263c3d,-10.66,y+.591,SLUICE_Z+1.34,.42,.048,.39,0,.18);
  b.box(0xb08c61,-10.58,y+.626,SLUICE_Z+1.29,.33,.029,.079,0,.18);
}
