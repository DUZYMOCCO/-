import * as T from '../vendor/r188/three.module.min.js';
import { randomStream } from './rural-site.js?v=67';

const { sin,cos,PI } = Math;
function paper(w,h) {
  const el=document.createElement('canvas');
  el.width=w; el.height=h;
  const map=new T.CanvasTexture(el);
  map.colorSpace=T.SRGBColorSpace;
  map.anisotropy=4;
  return [el.getContext('2d'),map];
}

export function tuft(b,s,y,t,height,width,tile,angle,light=1) {
  const u=tile%4*.25,v=tile<4?.5:0;
  const dx=width*.5*cos(angle),dz=width*.5*sin(angle);
  b.quad([s-dx,y,t-dz],[s+dx,y,t+dz],[s+dx+.03,y+height,t+dz],[s-dx+.03,y+height,t-dz],
    '#ffffff',.72*light,1.18*light,[u+.001,v+.002,u+.249,v+.498]);
}

// Small tonal shifts break up the banks and gravel strips without spawning more grass.
export function meadowGrain(){
  const [c,map]=paper(128,128),rng=randomStream(731);
  c.fillStyle='#ededdd';
  c.fillRect(0,0,128,128);
  for(let i=0;i<6400;i++){
    c.fillStyle=i%2 ? '#73817468' : '#fffffbb0';
    c.fillRect(rng()*128,rng()*128,1+rng()*2,1+rng()*3);
  }
  return map;
}

// Broad penumbra and a tighter, rounded contact core under the wheels.
export function contactTexture(){
  const [c,map]=paper(128,256);
  c.fillStyle='#071025';
  for(let i=0;i<36;i++){
    c.globalAlpha=.062;
    const w=61-i*.88,h=123-i*1.42;
    c.beginPath();
    c.roundRect(64-w,128-h,2*w,2*h,Math.max(4,26-i*.43));
    c.fill();
  }
  return map;
}

export function shadeTexture(){
  const [c,map]=paper(256,256), rng=randomStream(6656);
  function patch(x,y,r,o) {
    const grad=c.createRadialGradient(x,y,0,x,y,r);
    grad.addColorStop(0,'rgba(6,20,30,'+o+')');
    grad.addColorStop(.69,'rgba(11,22,37,'+o*.63+')');
    grad.addColorStop(1,'rgba(15,30,46,0)');
    c.fillStyle=grad;c.fillRect(x-r,y-r,2*r,2*r);
  }
  patch(128,128,126,.58);
  for(let j=0;j<220;j++){
    const t=j*2.4,r=97*Math.sqrt(rng());
    patch(128+cos(t)*r,128+sin(t)*r,6+25*rng(),.24+rng()*.34);
  }
  return map;
}
