import * as THREE from '../vendor/r188/three.module.min.js';
import {createTownLife} from '../js/town-life.js';
import {KonbiniActionGame} from '../js/engine.js';
import {driveStep,sweepBox,sedan} from '../js/drive.js';
import {pathToFileURL} from 'node:url';

export function collision(hz,kmh,offset=0){
  const life=createTownLife(THREE,new THREE.Group(),()=>0);
  const g=new KonbiniActionGame();
  g.startSpectate();g.setTravelMode('drive');g.drainEvents();
  const p=g.player,b=life.traffic[2];
  const ux=Math.sin(b.yaw),uz=Math.cos(b.yaw);
  Object.assign(p,{x:b.x+4.42*ux+offset*uz,z:b.z+4.42*uz-offset*ux,
    carSpeed:kmh/3.6,carYaw:b.yaw+Math.PI});
  g.roadBodies=[b];
  const info={drive:true,x:p.x,z:p.z,car:p};
  let maxDepth=0,atHalf,exitSpeed,hits=0;
  for(let i=0;i<hz;i++){
    driveStep(g,1/hz);
    hits+=g.drainEvents().filter(e=>e.kind==='traffic'&&e.type==='carImpact').length;
    info.x=p.x;info.z=p.z;
    life.update(1/hz,i/hz,info);
    const h=sweepBox({...sedan,x:p.x,z:p.z,yaw:p.carYaw},b,0,0);
    maxDepth=Math.max(maxDepth,h?.depth||0);
    if(i===1)exitSpeed=p.carSpeed*3.6;
    if(i+1===hz/2)atHalf=Math.hypot(b.shiftX,b.shiftZ);
  }
  const result={hz,kmh,offset,atHalf,exitSpeed,maxDepth,atOne:Math.hypot(b.shiftX,b.shiftZ),hits};
  life.restore();life.dispose();
  return result;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  console.log(JSON.stringify([30,60,144].flatMap(hz=>[20,50,70].flatMap(kmh=>[0,1.25].map(x=>collision(hz,kmh,x)))),null,2));
}
