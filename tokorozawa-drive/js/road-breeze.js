import { centre, world, SITE } from './rural-site.js?v=67';
import { RURAL_SCENERY_SITES } from './world-scenery-sites.js?v=67';

export const BREEZE_GAP = 82; // Seconds of moving, not time spent parked or in a menu.
export const BREEZE_CAP = 36;
const HALF_SPAN = 23;
const lanes = [
  {id:'mihara-flowers-short',group:'mihara-flowers',kind:0,x:205.2,z:-59,yaw:0,halfWidth:4.9},
  {id:'mihara-flowers-long',group:'mihara-flowers',kind:0,x:299,z:-106.4,yaw:Math.PI/2,halfWidth:4.9},
];
export const BREEZE_SITES=Object.freeze(lanes.concat([SITE,...RURAL_SCENERY_SITES]
  .filter(site=>site.tea?.length)
  .map((site,i)=>{
    const [start,end]=site.tea[0];
    const s=(start+end)*.5;
    return {id:site.id||'shimotomi',group:site.id||'shimotomi',kind:1,...world(s,centre(s,site),site),yaw:site.yaw,halfWidth:4.1};
  })).map(site=>Object.freeze({...site,ux:Math.sin(site.yaw),uz:Math.cos(site.yaw)})));

export function createBreezeGate(sites=BREEZE_SITES) {
  let prev=null, occupied=null, driven=0, last=-Infinity;
  const seen=new Map();
  return (dt,info)=>{
    if(!info?.drive||!Number.isFinite(info.x)||!Number.isFinite(info.z)){
      prev=null;occupied=null;return {stop:true};
    }
    const {x,z}=info;
    let match=null;
    for(const site of sites){
      const dx=x-site.x,dz=z-site.z;
      if(Math.abs(dx)>29||Math.abs(dz)>29)continue;
      if(Math.abs(dx*site.uz-dz*site.ux)<=site.halfWidth&&Math.abs(dx*site.ux+dz*site.uz)<=HALF_SPAN){
        match=site;break;
      }
    }
    const dx=prev?x-prev.x:0,dz=prev?z-prev.z:0;
    const delta=Math.hypot(dx,dz);
    prev={x,z};
    if(delta>15){occupied=null;return {stop:true};}
    if(delta<.004)return null;
    driven+=Math.max(0, Math.min(.05,dt));
    if(!match){occupied=null;return null;}
    const aligned=Math.abs((dx*match.ux+dz*match.uz)/delta)>=.7;
    if(!aligned||Math.abs(info.car?.carSpeed||0)<1.5)return null;
    if(match.id===occupied)return null;
    occupied=match.id;
    if(driven-last<BREEZE_GAP||driven-(seen.get(match.group)??-Infinity)<260)return null;
    last=driven;seen.set(match.group,driven);
    return {match,fx:dx/delta,fz:dz/delta};
  };
}

const VERTEX=`
attribute float pixelSize;
attribute float spin;
attribute vec3 ink;
uniform float density;
varying float vSpin;
varying vec3 vInk;
void main(){
  vec4 mv=modelViewMatrix*vec4(position,1.);
  float depth=-mv.z;
  gl_Position=projectionMatrix*mv;
  gl_PointSize=depth>1.25 ? clamp(pixelSize*density/max(depth,1.)*smoothstep(1.25,3.8,depth),0.,22.) : 0.;
  vSpin=spin; vInk=ink;
}`;
const FRAGMENT=`
uniform float motif;
varying float vSpin;
varying vec3 vInk;
void main(){
  vec2 p=gl_PointCoord-.5;
  float c=cos(vSpin),s=sin(vSpin);
  p=mat2(c,-s,s,c)*p;
  if(motif<.5){
    p.y*=1.48;
    float body=length(p+vec2(.02,0.));
    if(body>.39||length((p-vec2(.385,0.))*vec2(1.,1.9))<.115)discard;
    gl_FragColor=vec4(vInk*(.73+.27*smoothstep(-.28,.32,-p.x+.33*p.y)),1.);
  } else {
    vec2 tuft=(p-vec2(0.,-.07))*vec2(1.,1.4);
    float a=atan(tuft.y,tuft.x),r=length(tuft);
    float radius=.32+.062*sin(a*11.);
    float fluff=r<radius&&tuft.y<.195 ? 1.:0.;
    float seed=abs(p.x-.085*(p.y+.1))<.035&&p.y>-.08&&p.y<.37?1.:0.;
    if(max(fluff,seed)==0.)discard;
    gl_FragColor=vec4(vInk*mix(.64,1.,fluff),1.);
  }
  #include <colorspace_fragment>
}`;

export function createRoadBreeze(T,scene,ground){
  if(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches)return {update(){},dispose(){}};
  const gate=createBreezeGate();
  const uniforms={motif:{value:0},density:{value:480}};
  let points=null,geo=null,mat=null,gust=null,primed=false;
  const pos=new Float32Array(BREEZE_CAP*3), sizes=new Float32Array(BREEZE_CAP),
    ink=new Float32Array(BREEZE_CAP*3), spins=new Float32Array(BREEZE_CAP);
  const color=new T.Color();
  const palettes=[['#ffb8c8','#fff4ee','#f994ac','#ffd4dc'],['#fff3d0','#fffdf0','#ebdcbc','#fcf3dc']];
  function init(){
    geo=new T.BufferGeometry();
    for(const [name,array,stride] of [['position',pos,3],['pixelSize',sizes,1],['ink',ink,3],['spin',spins,1]]){
      geo.setAttribute(name,new T.BufferAttribute(array,stride).setUsage(T.DynamicDrawUsage));
    }
    mat=new T.ShaderMaterial({uniforms,vertexShader:VERTEX,fragmentShader:FRAGMENT});
    points=new T.Points(geo,mat);
    points.name='district-road-breeze';points.frustumCulled=false;points.visible=false;
    scene.add(points);
  }
  const hide=()=>{if(points){points.visible=false;geo.setDrawRange(0,0);}gust=null;};
  return {
    primeForFrame(){
      if(primed||gust)return null;
      primed=true;
      if(!points)init();
      // Dispatch a single clipped point; actual gust timing and particles are unchanged.
      pos[1]=-1e7;
      geo.setDrawRange(0,1);
      points.visible=true;
      return ()=>{points.visible=false;geo.setDrawRange(0,0);pos[1]=0;};
    },
    update(dt,info,cam,renderer,tod){
      const trigger=gate(dt,info);
      if(trigger?.stop){hide();return;}
      if(trigger?.match && tod!=='night'){
        if(!points)init();
        const {match,fx,fz}=trigger;
        const lead=Math.max(7,Math.min(20,Math.abs(info.car?.carSpeed||0)*1.05));
        const x=info.x+fx*lead,z=info.z+fz*lead,y=ground(x,z);
        if(!Number.isFinite(y))return;
        gust={x,z,y,fx,fz,age:0,kind:match.kind};
        uniforms.motif.value=match.kind;
        uniforms.density.value=(renderer.domElement.height*.5)*cam.projectionMatrix.elements[5];
        for(let i=0;i<BREEZE_CAP;i++)color.set(palettes[match.kind][i%4]).toArray(ink,i*3);
        geo.attributes.ink.needsUpdate=true;
      }
      if(!gust)return;
      gust.age+=dt;
      if(gust.age>2.6){hide();return;}
      const cap=gust.kind===0?36:27;
      let n=0;
      for(let i=0;i<cap;i++){
        const t=gust.age-(i%11)*.044;
        if(t<0||t>2.12)continue;
        const a=i*2.39996, along=Math.sin(a)*3.2+t*.65;
        const across=-4.5+t*(4.1+(i%7)*.2)+.44*Math.cos(a+t*2);
        const lift=1.05+(i%9)*.19+.34*Math.sin(a+t*2.5)-t*.27;
        const k=n*3;
        pos[k]=gust.x+gust.fx*along+gust.fz*across;
        pos[k+1]=gust.y+lift;
        pos[k+2]=gust.z+gust.fz*along-gust.fx*across;
        sizes[n]=(.115+(i%6)*.018)*(gust.kind===0?1:.83)*Math.min(1,t*6,(2.12-t)*4);
        spins[n++]=a+t*(1.6+i%3);
      }
      for(const a of ['position','pixelSize','spin'])geo.attributes[a].needsUpdate=true;
      geo.setDrawRange(0,n);points.visible=n>0;
    },
    dispose(){points?.removeFromParent();geo?.dispose();mat?.dispose();gust=null;}
  };
}
