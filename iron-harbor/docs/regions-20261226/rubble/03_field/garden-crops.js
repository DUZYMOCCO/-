import * as T from './vendor/three.module.min.js';
import {Batch} from './geometry.js';

// Bespoke, deterministic foliage; every blade is a curled, lit mesh, not a card.
export const GARDEN_BEDS=Object.freeze([
  [5.5,.05,2.88,'butterhead'],
  [1.1,-8,-3,'salad'],[5.5,-8,-3,'tomato'],
  [1.1,-15,-10,'chard'],[5.5,-15,-10,'butterhead'],
  [1.1,-21,-17,'tomato'],[5.5,-21,-17,'salad'],
  [1.1,-1.98,.86,'chard'],
].map(([x,far,near,crop])=>Object.freeze({x,far,near,w:2.16,crop,spout:[x+.31,.28,near+.19]})));

const TAU=Math.PI*2;
const palettes={
  butterhead:[0x4c771a,0x84af34,0xbbdc60,0x71ac34],
  salad:[0x275c20,0x589c29,0xaac947,0x71ac35],
  chard:[0x1c5930,0x497f38,0x87b853,0x466c41],
  tomato:[0x244e1d,0x4a7829,0x80ab43,0x316b2c],
};
const crust=[0x49615d,0x5b716a,0x687970,0x526c65,0x6b7768];
const paint=[0x53766f,0x4a655d,0x56675c,0x658272];
const iron=0x373d37, bronze=0x815b36, rust=0x8d4d36, warm=0xb68a61;

export function makeGardenCrops(scene){
  let seed=1975321;
  const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const jitter=a=>(rand()-.5)*a;
  const metal=new Batch(),detail=new Batch();
  const bladeP=[],bladeC=[],bladeI=[];
  const leafColor=new T.Color(),tint=new T.Color(),veinBright=new T.Color(0xb9ce70),veinChard=new T.Color(0xb7ca77);
  const loPolyFruit=new T.SphereGeometry(1,8,5);
  function leaf(x,y,z,a,length,width,lift,bend,crop,close,tintOffset=0){
    const big=crop==='butterhead';
    const rows=close?(big?8:6):4,cols=close&&big?6:4;
    const phase=rand()*TAU,cs=Math.cos(a),sn=Math.sin(a);
    const base=bladeP.length/3,mid=cols*.5,cul=palettes[crop];
    leafColor.setHex(cul[(rand()*cul.length)|0]).multiplyScalar(.87+rand()*.25+tintOffset);
    for(let i=0;i<=rows;i++){
      const u=i/rows,v=Math.sin(Math.PI*u);
      const silhouette=(big?Math.pow(v,.58)*(.68+.32*u):Math.pow(v,.82)*(.96-.22*u));
      for(let j=0;j<=cols;j++){
        const s=(j-mid)/mid,e=Math.abs(s);
        const profile=width*(.009+silhouette)*(1+e*.12*Math.sin(u*TAU*(big?3.25:2.45)+phase+s*3));
        const rib=Math.pow(1-e,3)*v;
        const ripple=Math.sin(u*(big?23:17)-e*3.7+phase)*e*e*v*width*(big?.29:.19);
        const cupping=(big?.45:-.13)*width*Math.pow(e,1.9)*v;
        const sideways=s*profile+u*u*Math.sin(phase)*width*.35;
        const advance=length*u-width*.22*e*v;
        const h=lift*u+bend*v+cupping+ripple+width*.13*rib;
        bladeP.push(x+advance*cs-sideways*sn,y+h,z+advance*sn+sideways*cs);
        tint.copy(leafColor).multiplyScalar(.58+.49*Math.sqrt(u)+.23*rib+.065*e*Math.sin(u*32-e*3));
        if(j===mid&&u>.09)tint.lerp(crop==='chard'
          ?veinChard:veinBright,.115*(1-u));
        bladeC.push(tint.r,tint.g,tint.b);
      }
    }
    for(let i=0;i<rows;i++)for(let j=0;j<cols;j++){
      const a=base+i*(cols+1)+j,b=a+cols+1;
      bladeI.push(a,a+1,b,a+1,b+1,b);
    }
  }
  function rosette(x,z,crop,close){
    const y=.569,r=.84+rand()*.39,off=rand()*TAU,s=rand();
    const type=crop==='salad'&&s>.70?'butterhead':crop;
    const chard=type==='chard',big=type==='butterhead';
    const n=(close?9:7)+(big?2:0);
    for(let i=0;i<n;i++){
      const inner=i>(n*.58),p=off+i*2.39996+jitter(.24);
      const span=(chard?.43:big?.40:.39)*r*(.79+rand()*.32)*(inner?.61:1);
      const w=span*(chard?.37:big?.57:.43);
      const lift=r*(chard?(inner?.50:.37):(inner?.36:.112))+jitter(.066);
      const bend=r*(inner?.055:(big?.16:.147))+jitter(.039);
      const root=inner?.04:.065;
      leaf(x+Math.cos(p)*root,y+(inner?.05:0),z+Math.sin(p)*root,p,span,w,lift,bend,type,close,inner?.18:0);
      if(chard&&i%2===0)detail.beam(i%3?0xaab373:0x914d4b,[x,y,z],[x+Math.cos(p)*span*.28,y+lift*.4,z+Math.sin(p)*span*.28],.016,.015,1,5);
    }
  }
  function tomato(x,z,front){
    const lean=jitter(.23),yh=.92+rand()*.40;
    const sway=jitter(.23);
    detail.beam(0x6f6547,[x+.11,.52,z+.09],[x+.10,1.69,z+.08],.018,.017,1,5);
    detail.beam(0x49662b,[x,.55,z],[x+lean,yh,z+sway],.021,.019,1,6);
    const a0=rand()*TAU;
    for(let t=0;t<4;t++){
      const k=t/4,a=a0+t*2.24,br=.28+rand()*.18;
      const py=.77+k*(yh+.18-.77),px=x+lean*k,pz=z+sway*k;
      const dx=Math.cos(a),dz=Math.sin(a);
      detail.beam(0x58783e,[px,py,pz],[px+br*dx,py+.10,pz+br*dz],.012,.010,1,5);
      for(let i=1;i<=5;i++){
        const u=i/5,az=a+(i===5?0:i%2?-1:1)*(1.13-.4*u),p=i===5?u:u*.84,F=.17+rand()*.07;
        leaf(px+br*p*dx,py+.10*p,pz+br*p*dz,az,F,F*.29,.045+jitter(.064),.04,'tomato',front);
      }
      if(t===1||t===2&&rand()>.5){
        for(let j=0;j<3;j++){
          const sz=.053+rand()*.041;
          const cx=px+br*.64*dx+jitter(.14),cy=py-.03-rand()*.11,cz=pz+br*.64*dz+jitter(.18);
          const red=[0xcc4f29,0xb13520,0xad762f,0xce6335,0xa64b26][(rand()*5)|0];
          detail.primitive(loPolyFruit,red,cx,cy,cz,sz,.88*sz,sz);
          detail.beam(0x506a2d,[cx,cy+sz*.65,cz],[cx+jitter(.05),py+.08,cz+jitter(.05)],.008,.007,1,5);
          for(let s=0;s<4;s++){
            const q=s*TAU/4,rx=Math.cos(q)*sz*.58,rz=Math.sin(q)*sz*.58;
            detail.face(0x567040,1,[cx,cy+sz*.90,cz],[cx+rx,cy+sz*.73,cz+rz],[cx+rx*.46-rz*.35,cy+sz*.84,cz+rz*.46+rx*.35]);
          }
        }
      }
    }
    detail.box(0xaa8649,x+.10,.91,z+.08,.057,.023,.05,0,.4,.15);
    detail.box(0x82906b,x+.101,1.27,z+.08,.061,.022,.046,0,.26,-.24);
    leaf(x+lean,yh,z+sway,a0,.20,.055,.13,.06,'tomato',front);
  }
  function trough({x,far,near,w,crop,spout},idx){
    const z=(far+near)*.5,d=near-far,half=w*.5;
    const lip=.577,legs=.30;
    // A broad recirculating reservoir below an interrupted salvaged raft.
    metal.box(0x293b36,x,.190,z,w-.018,.10,d-.022);
    metal.box(0x283b35,x,.493,z,w-.06,.06,d-.05);
    for(const sign of [-1,1]){
      const wallX=x+sign*half;
      metal.box(iron,wallX,.378,z,.065,.35,d);
      metal.box(0x829186,wallX,lip,z,.095,.041,d+.095);
      metal.box(0x354b43,wallX,.270,z,.079,.060,d+.028);
      for(let i=0,n=Math.ceil(d/.82);i<n;i++){
        const pitch=d/n,z0=far+i*pitch;
        const c=crust[(rand()*crust.length)|0];
        metal.box(c,wallX+sign*.041,.425,z0+pitch*.5,.028,.270,pitch-.018);
        metal.box(paint[(idx+i)%paint.length],wallX+sign*.056,.491+jitter(.035),z0+pitch*.52,.010,.096+rand()*.069,pitch*(.47+rand()*.43),0,0,jitter(.018));
        for(const rz of [z0+.056,z0+pitch-.056]){
          for(const ry of [.318,.525]){
            metal.cyl(ry>.4?0xa7a192:0x83654e,wallX+sign*.062,ry,rz,.019,.012,near<-8?4:5,0,0,Math.PI*.5);
          }
        }
      }
      for(let j=0;j<3;j++){
        const zz=far+.22+j*(d-.44)*.5;
        metal.box(iron,wallX-sign*.13,.099,zz,.079,legs,.088,0,0,sign*.11);
        metal.box(bronze,wallX-sign*.13,.007,zz,.19,.035,.166);
        metal.box(0x657065,wallX+sign*.043,.353,zz,.08,.27,.091);
        if(j!==2)metal.box(0x575f52,wallX+sign*.046,.370,zz+.059,.083,.26,.026);
      }
    }
    for(const zn of [near,far]){
      metal.box(crust[(idx+2)%crust.length],x,.385,zn,w,.375,.081);
      metal.box(0x677d74,x,lip,zn,w+.073,.042,.085);
      metal.box(0x4b6057,x,.298,zn,w+.029,.044,.096);
      for(let k=-3;k<=3;k++){
        metal.cyl(k%3?0x879183:bronze,x+k*.294,.527,zn+(zn===near?.048:-.048),.016,.014,5,Math.PI*.5);
      }
    }
    for(let i=1,n=Math.ceil(d/.73);i<n;i++){
      const zz=far+i*d/n;
      metal.box(i%2===0?0x445b4b:0x637359,x,.533,zz,w-.13,.041,.61);
      metal.box(0x405448,x,.555,zz-.30,w-.11,.016,.024);
    }
    // Flanged inspection tap and a flattened drain mouth into the race.
    const [sx,sy,sz]=spout;
    metal.cyl(rust,sx,sy+.037,near+.049,.165,.049,12,Math.PI*.5);
    metal.cyl(0x5f6758,sx,sy+.037,near+.074,.125,.034,12,Math.PI*.5);
    metal.beam(bronze,[sx,sy+.037,near+.088],[sx,sy-.011,sz+.15],.082,.093,1,9);
    metal.box(0x667970,sx,sy-.016,sz+.166,.189,.072,.082,-.27);
    metal.box(0x1f3735,sx,sy-.020,sz+.210,.152,.030,.013,-.27);
    metal.cyl(bronze,sx,sy+.19,near+.131,.038,.245,7);
    const wheel=new T.TorusGeometry(.084,.013,5,12);
    metal.primitive(wheel,0xa36c45,sx,sy+.29,near+.131,1,1,1,-Math.PI*.5);wheel.dispose();
    metal.box(warm,sx,sy+.29,near+.131,.148,.024,.023,0,Math.PI*.25);
    const tar=near-((idx%4)+.3);
    metal.box(0x887456,x-.52,.429,near+.047,.281,.112,.013,0,0,jitter(.17));
    metal.box(0x694b3a,x-.52,.400,near+.056,.233,.011,.005,0,0,-.05);
    for(let i=0;i<3;i++)metal.box(0xa08a72,x-.43-i*.070,.445,near+.056,.023,.042,.006,0,0,.39);
    const rows=Math.round(d/(near<-8?.75:.64));
    for(let row=0;row<rows;row++){
      const pz=near-.30-(d-.60)*row/Math.max(1,rows-1);
      for(let c=0;c<3;c++){
        const px=x+(c-1)*.66+jitter(.135),zz=pz+jitter(.15);
        if(crop==='tomato'&&row%3!==1&&c!==1){
          if(row%2===c%2)tomato(px,zz,near>-4);
          else rosette(px,zz,'chard',near>-4);
        }else rosette(px,zz,crop==='tomato'?'salad':crop,near>-4);
        detail.cyl(0x384538,px,.545,zz,.129,.056,near<-8?4:7);
      }
    }
    // One stray wire ties a repaired plate to the plinth.
    metal.beam(0x535448,[x-half,.322,tar],[x-half-.025,.474,tar-.17],.012);
  }
  GARDEN_BEDS.forEach(trough);
  loPolyFruit.dispose();
  const foliage=new T.BufferGeometry();
  foliage.setAttribute('position',new T.Float32BufferAttribute(bladeP,3));
  foliage.setAttribute('color',new T.Float32BufferAttribute(bladeC,3));
  foliage.setIndex(bladeI);foliage.computeVertexNormals();foliage.computeBoundingSphere();
  const leaves=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide,emissive:0x27381a,emissiveIntensity:.21});
  const cropMesh=new T.Mesh(foliage,leaves);cropMesh.name='Hydroponics • sculpted crop leaves';
  const steel=new T.MeshLambertMaterial({vertexColors:true});
  steel.onBeforeCompile=s=>{
    s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 ckPos;')
      .replace('#include <begin_vertex>','#include <begin_vertex>\nckPos=position;');
    s.fragmentShader=s.fragmentShader.replace('#include <common>',`#include <common>
      varying vec3 ckPos;
      float ckNoise(vec3 p){p=fract(p*.1031);p+=dot(p,p.yxz+33.33);return fract((p.x+p.y)*p.z);}
      float ckPat(vec3 v){
        vec3 p=floor(v),u=fract(v);u=u*u*(3.-2.*u);
        float a=mix(ckNoise(p),ckNoise(p+vec3(1,0,0)),u.x);
        float b=mix(ckNoise(p+vec3(0,0,1)),ckNoise(p+vec3(1,0,1)),u.x);
        return mix(a,b,u.z)*(.77+.23*sin(v.y*1.52));
      }`).replace('#include <color_fragment>',`#include <color_fragment>
      float scratches=ckPat(vec3(ckPos.x*39.,ckPos.y*.7,ckPos.z*61.));
      float scale=ckPat(vec3(ckPos.x*7.,ckPos.y*11.,ckPos.z*7.));
      float runoff=1.-smoothstep(.29,.555,ckPos.y);
      float patches=smoothstep(.46,.71,scale+runoff*.16);
      diffuseColor.rgb*=.77+.22*scratches+.20*scale;
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.20,.075,.036),patches*.55);`);
  };
  steel.customProgramCacheKey=()=> 'hearth-trough-patina-1';
  const props=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
  const batch=(data,mat,name)=>{
    const m=data.mesh(mat,name),g=m.geometry;
    g.setAttribute('color',g.getAttribute('pigment'));g.deleteAttribute('pigment');g.deleteAttribute('surface');
    return m;
  };
  const frames=batch(metal,steel,'Hydroponics • patchwork recirculating troughs');
  const stakes=batch(detail,props,'Hydroponics • stakes, baskets, and fruit');
  scene.add(frames,cropMesh,stakes);
  return {triangles:(foliage.index.count+frames.geometry.index.count+stakes.geometry.index.count)/3,draws:3};
}
