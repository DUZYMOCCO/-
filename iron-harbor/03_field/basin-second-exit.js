import {Batch} from './geometry.js';
import {hasRoadReturnCargo} from './fast-travel.js';
import {ROUTES} from './survey.js';

export const snowAnchor=Object.freeze({x:-249.8,z:-555.5,heading:.49,r:2.65});
export const woodsAnchor=Object.freeze({x:-348,z:-415,heading:-1.79,r:2.6});

export function shortcutHoldReason(s,extra){
  if(s.disabled)return '故障中は、新しい抜け道を使えません。';
  if(s.driveProfile?.overload>0)return '過積載のため、新しい抜け道は使えません。';
  if(extra?.rescuePassenger||s.rescuePassenger)return '救出者を乗せている間は、既存の道で戻ってください。';
  if(hasRoadReturnCargo(s)||extra?.deliveryMission||s.deliveryMission
    ||Object.values(ROUTES).some(row=>s.cargoGoods?.[row.good]>0))
    return '陸送品がある間は、既存の道で戻ってください。';
  return '';
}

export function safeAnchor(host,p){
  return !host.isBlocked(p.x,p.z,1.8)
    && !host.isBlocked(p.x+Math.sin(p.heading)*2.8,p.z-Math.cos(p.heading)*2.8,1.8);
}
export function putAtAnchor(host,p){
  if(!safeAnchor(host,p))return false;
  const {x,z,heading}=p;
  Object.assign(host.state,{x,z,heading,y:host.heightAt(x,z),surface:host.terrainAt(x,z).type,
    speed:0,steering:0,drift:0,turnTarget:null,slope:0,blockageTime:0});
  return true;
}

export function buildSnowMouth(host,paint){
  if(!paint)return ()=>{};
  const batch=new Batch(),x=-253.65,z=-558.2,y=host.heightAt(x,z);
  batch.at(x,y,z,-.79);
  // Angled broken rock and a paint-worn road plate, one shared settlement batch.
  const tint=[0x8c8075,0x766d68,0x9c8e80,0x8e877e];
  for(const [i,[u,v,w,h,l,a]] of [[-1.38,.08,.82,1.28,.86,.10],[1.38,-.28,.76,1.34,.80,-.13],
    [-1.22,-1.08,.90,2.06,.86,.24],[1.23,-1.46,1.01,1.92,1.05,-.27]].entries()){
    const rings=[[1,-.2],[1.05,.21],[.84,.66],[.54,.92]].map(([r,k])=>Array.from({length:7},(_,j)=>{
      const t=(j+.18*i)*Math.PI*2/7,q=r*(1+.18*Math.sin(j*6.28+i*3.7));
      return [u+a*k+Math.cos(t)*w*q,h*(k+.067*Math.sin(j*2.4+i)),v-a*k+Math.sin(t)*l*q];
    }));
    for(let k=1;k<rings.length;k++)for(let j=0;j<7;j++){
      const n=(j+1)%7;batch.face(tint[(i+j+k)%4],0,rings[k-1][j],rings[k-1][n],rings[k][n]);
      batch.face(tint[(i+j+k)%4],0,rings[k-1][j],rings[k][n],rings[k][j]);
    }
    batch.face(i%2?0xcdc6bc:0xbeb5a9,0,...rings.at(-1).slice().reverse());
  }
  batch.box(0x60514a,.54,.68,.84,.116,1.40,.14,0,0,.06,1);
  batch.box(0x4e6a62,.63,1.23,.90,1.00,.35,.11,0,0,.06,3);
  batch.box(0xc2a76b,.61,1.23,.966,.64,.045,.026,0,0,.06,3);
  const g=batch.mesh(paint,'雪道側の旧切通し');host.scene.add(g);g.visible=false;
  return (open)=>{g.visible=open&&Math.hypot(host.camera.position.x-x,host.camera.position.z-z)<98;};
}
