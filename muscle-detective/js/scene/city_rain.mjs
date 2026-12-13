
import {DAY_SKY_GLSL,DUSK_SKY_GLSL} from '../world_v2/sky_art.mjs?v=32';
import {STREET_REFLECT_GLSL} from './street_reflection.mjs?v=32';
const sat=x=>Math.max(0,Math.min(1,x));
const lerp=(a,b,t)=>a+(b-a)*t;
const smooth=(a,b,x)=>{const k=sat((x-a)/(b-a));return k*k*(3-2*k);};
export const WEATHER_MODES=Object.freeze(['dry','rain','after']);
// The puddles are reserved patches on the live street. Boxes, steps, interior,
// bridge and steel do not acquire puddles merely because the weather is wet.
export const PUDDLES=Object.freeze([
  [10.85,3.15,3.10,1.20,.66],[14.66,5.72,2.28,.95,1.24],
  [4.9,5.05,2.82,1.17,2.7],[-1.8,3.42,2.15,.96,1.7],
  [-8.7,1.80,2.8,1.16,4.46],[-15.45,4.3,2.22,1.17,2.87],
  [15.7,-.01,2.32,1.18,1.32],[4.18,-.02,2.05,.93,4.67],
  [-18.8,9.00,1.42,.81,3.0],[-1.73,-3.59,1.48,.78,5.0],
  [1.19,-2.47,.76,.58,2.14],[11.38,-3.72,1.38,.53,4.9],[-43.8,3.12,2.18,1.42,1.31],
  [-48.0,-.18,2.4,1.17,2.5],[-54.0,4.88,2.94,.88,5.13]
].map(Object.freeze));
const EAVES=Object.freeze([
  [-11.5,2.85,-4.88],[-10.27,2.79,-4.91],[-8.9,2.87,-4.87],[-7.7,3.0,-4.86],
  [-.58,2.63,-5.2],[.85,2.61,-5.20],[2.61,2.69,-5.25],[3.84,2.72,-5.26],[5.51,2.72,-5.2],
  [9.07,6.48,-6.47],[10.5,6.52,-6.49],[11.9,6.5,-6.50],[13.1,6.47,-6.47],
  [-10.5,2.87,10.64],[-8.95,2.85,10.63],[2.75,6.54,10.23],[6.17,6.58,10.24],
  [-52.6,3.10,-5.2],[-49.9,3.43,-5.2],[-46.45,3.28,-5.26]
].map(Object.freeze));
export const MAX_RAIN_STREAKS=380;
export const MAX_EAVE_STREAKS=EAVES.length;
export function createRainWeather(){return {mode:'dry',rain:0,wet:0,drip:0,age:0};}
export function selectRainWeather(s,mode){
  if(!WEATHER_MODES.includes(mode)||s.mode===mode)return false;
  s.mode=mode;s.age=0;return true;
}
export function stepRainWeather(s,dt){
  const h=Math.max(0,Math.min(.10,Number(dt)||0));
  s.age+=h;
  const after=s.mode==='after', falling=s.mode==='rain';
  const r=falling?1:0, w=falling?1:after?lerp(.98,.72,smooth(80,210,s.age)):0;
  const d=falling?.95:after?lerp(.69,.08,smooth(5,37,s.age)):0;
  s.rain=lerp(s.rain,r,1-Math.exp(-h*(falling?3.6:2.8)));
  s.wet=lerp(s.wet,w,1-Math.exp(-h*(falling?1.4:after?2.4:1.1)));
  s.drip=lerp(s.drip,d,1-Math.exp(-h*(falling?2.4:after?1.65:1.90)));
  if(s.rain<.008&&r===0)s.rain=0;
  if(s.wet<.008&&w===0)s.wet=0;
  if(s.drip<.008&&d===0)s.drip=0;
  return s;
}
export function puddleEdge(x,z,phase){
  const theta=Math.atan2(z,x);
  return .78+.090*Math.sin(3*theta+phase)+.053*Math.cos(5*theta-phase*1.37)+.019*Math.sin(8*theta+phase*.8);
}
export function puddleCoverageAt(x,z,wet,puddles=PUDDLES){
  if(!Number.isFinite(x)||!Number.isFinite(z)||!(wet>.02))return 0;
  let amount=0;
  for(const [px,pz,rx,rz,phase] of puddles){
    const u=(x-px)/rx,v=(z-pz)/rz;
    if(Math.abs(u)>1||Math.abs(v)>1)continue;
    const r=Math.hypot(u,v),edge=puddleEdge(u,v,phase);
    amount=Math.max(amount,1-smooth(edge-.095,edge+.018,r));
  }
  return amount*smooth(.05,.69,wet);
}
export function wetImpactFactor(x,z,wet,puddles=PUDDLES){return 1-.12*puddleCoverageAt(x,z,wet,puddles);}
export function withWetSurface(base,x,z,wet,puddles=PUDDLES){
  if(!base||base.hardness!=='hard'||!['asphalt','concrete'].includes(base.material))return base;
  const f=wetImpactFactor(x,z,wet,puddles);
  return f>=.9999?base:{...base,puddle:true,impactFactor:f};
}
const WATER_V=/* glsl */ `
attribute float aShape;
varying vec2 vP;
varying vec3 vW;
varying float vPhase;
void main(){
  vP=position.xz;
  vPhase=aShape;
  vec4 p=modelMatrix*instanceMatrix*vec4(position,1.0);
  vW=p.xyz;
  gl_Position=projectionMatrix*viewMatrix*p;
}
`;
const WATER_F=/* glsl */ `
uniform float wet,storm,drip,weatherTime,skyOk,skyLight,elapsed;
uniform sampler2D lofty,horizon,facadeAtlas,amber;
uniform float skyArtMode;
uniform float facadeReady;
uniform vec4 splash;
varying vec2 vP;
varying vec3 vW;
varying float vPhase;
const float TAU=6.2831853;
${DAY_SKY_GLSL}
${DUSK_SKY_GLSL}
${STREET_REFLECT_GLSL}
vec3 puddleToLinear(vec3 c){
  c=clamp(c,0.0,1.0);
  return mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(vec3(.04045),c));
}
float ring(vec2 q,vec2 p,float phase){
  float t=fract(weatherTime*.72+phase);
  float dis=length(q-p);
  float d=abs(dis-(.04+t*.58));
  float line=1.0-smoothstep(.009,.028,d);
  float fade=sin(3.14159265*t);
  return line*fade*(1.0-t);
}
void main(){
  float theta=atan(vP.y,vP.x);
  float edge=.78+.090*sin(3.0*theta+vPhase)+.053*cos(5.0*theta-vPhase*1.37)+.019*sin(8.0*theta+vPhase*.8);
  float r=length(vP);
  float asphaltSpeckle=sin(vW.x*68.0+sin(vW.z*15.6))*sin(vW.z*61.2);
  float aa=1.0-smoothstep(.7,3.3,fwidth(vW.x*68.0+vW.z*61.2));
  edge+=asphaltSpeckle*.015*aa;
  float mask=1.0-smoothstep(edge-.125,edge+.015,r);
  float halo=(1.0-smoothstep(edge-.03,edge+.177,r))*.26;
  if(halo+mask<.004)discard;
  vec3 eye=normalize(cameraPosition-vW);
  vec3 N=normalize(vec3(.014*sin(vW.x*4.3+vW.z*5.1-weatherTime*3.9),
    1.0,.014*cos(vW.x*3.2-vW.z*5.4+weatherTime*3.0)));
  vec3 refl=reflect(-eye,N);
  float grazing=1.0-clamp(eye.y,0.0,1.0);
  vec3 blue=vec3(.33,.54,.77);
  if(skyOk>.5){
    vec3 skyRay=normalize(vec3(refl.x,refl.y+.035,refl.z));
    if(skyArtMode>1.5)blue=samplePaintedDuskSky(skyRay,elapsed*.00042);
    else blue=samplePaintedDaySky(skyRay,elapsed*.00042);
  }
  vec4 hitWall=mdFacadeMirror(vW,refl,facadeAtlas,facadeReady);
  vec3 mirrorWall=mix(vec3(.23,.245,.27),hitWall.rgb,.64);
  if(skyArtMode>1.5)mirrorWall*=mix(vec3(.79,.75,.82),vec3(1.04,.90,.72),mdDuskForward(refl));
  blue=mix(blue,mirrorWall,hitWall.a*.87);
  blue=mix(blue,vec3(.43,.49,.54),smoothstep(.04,.94,storm)*.62);
  blue=mix(blue,vec3(dot(blue,vec3(.25,.65,.10))),.14+.25*(1.0-mask));
  blue=mix(vec3(.24,.235,.30),blue,skyLight);
  float shimmer=.98+.025*sin(vW.x*8.7+vW.z*6.1+weatherTime*1.6)*sin(vW.x*5.9-vW.z*9.4);
  vec3 C=mix(vec3(.074,.104,.141),blue,.24+pow(grazing,.79)*.68);
  C*=shimmer*(.98+asphaltSpeckle*.036*aa);
  float ringw=ring(vP,vec2(-.22,-.19),vPhase)+ring(vP,vec2(.25,.26),.47+vPhase)
             +ring(vP,vec2(.19,-.36),.78+vPhase);
  ringw*=max(storm,drip*.39)*.21;
  float gap=weatherTime-splash.z;
  if(splash.w>0.0&&gap>0.0&&gap<.7){
    float realRing=abs(length(vW.xz-splash.xy)-(.06+gap*.95));
    ringw+=(1.0-smoothstep(.017,.061,realRing))*(1.0-gap/.7)*splash.w*.58;
  }
  C=mix(C,vec3(.825,.92,1.0),clamp(ringw,0.0,.60));
  C=mix(vec3(.076,.081,.089),C,mask);
  gl_FragColor=vec4(puddleToLinear(C),wet*max(halo,mask*(.58+.285*grazing)));
  #include <colorspace_fragment>
}
`;
const STREAK_V=/* glsl */ `
uniform vec3 eyes;
uniform float storm,drip,weatherTime;
attribute vec2 aSeed;
attribute float aKind,aEnd;
varying float vAlpha;
varying float vKind;
void main(){
  vec3 p=position;
  if(aKind<.5){
    float loop=fract(aSeed.x+weatherTime*(.88+aSeed.y*.59));
    p.x+=floor(eyes.x/5.0)*5.0+.42*loop;
    p.z+=floor(eyes.z/5.0)*5.0+.18*loop;
    p.y=.22+13.8*(1.0-loop);
    p+=aEnd*vec3(-.050,.34+aSeed.y*.32,-.043);
    float nearFade=smoothstep(.6,2.2,length(p-eyes));
    vAlpha=storm*nearFade*(.105+.26*aSeed.y);
  }else{
    float cycle=fract(aSeed.x+weatherTime*(.76+aSeed.y*.58));
    float f=clamp((cycle-.11)/.72,0.0,1.0);
    p.y-=max(.0,p.y-.20)*f*f;
    p.y+=aEnd*(.091+.20*f);
    p.z+=.04*f;
    float gating=smoothstep(.09,.135,cycle)*(1.0-smoothstep(.80,.88,cycle));
    vAlpha=drip*gating*(.38+.47*aSeed.y);
  }
  if(p.y<.12)vAlpha=0.0;
  vKind=aKind;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.0);
}
`;
const STREAK_F=/* glsl */ `
varying float vAlpha,vKind;
void main(){
  if(vAlpha<.003)discard;
  gl_FragColor=vec4(mix(vec3(.54,.72,.88),vec3(.74,.89,.98),vKind),vAlpha);
  #include <colorspace_fragment>
}
`;

export function createCityRain(T,scene,{sky={},streetReflection,heightAt,inside=()=>false}={}){
  const S=createRainWeather(), entries=[];
  const H=(x,z)=>(heightAt?.(x,z,.16)??.04);
  for(const row of PUDDLES){
    const [x,z,rx,rz]=row, y=H(x,z);
    // Do not even render a patch over a curb or a solid obstacle level.
    if(Math.abs(H(x+rx*.9,z)-y)>.03 || Math.abs(H(x-rx*.9,z)-y)>.03 ||
       Math.abs(H(x,z+rz*.9)-y)>.03 || Math.abs(H(x,z-rz*.9)-y)>.03)continue;
    entries.push(row);
  }
  const U={wet:{value:0},storm:{value:0},drip:{value:0},weatherTime:{value:0},skyOk:{value:0},
    skyLight:{value:1},eyes:{value:new T.Vector3()},lofty:{value:null},horizon:{value:null},amber:{value:null},skyArtMode:{value:0},
    elapsed:{value:0},facadeAtlas:streetReflection?.atlas??{value:null},facadeReady:streetReflection?.ready??{value:0},splash:{value:new T.Vector4(1e4,1e4,-10,0)}};
  if(sky.reflectionUniforms)Object.assign(U,sky.reflectionUniforms);
  const puddleGeo=new T.PlaneGeometry(2,2);puddleGeo.rotateX(-Math.PI/2);
  puddleGeo.setAttribute('aShape',new T.InstancedBufferAttribute(Float32Array.from(entries.map(x=>x[4])),1));
  const waterMat=new T.ShaderMaterial({uniforms:U,vertexShader:WATER_V,fragmentShader:WATER_F,transparent:true,
    depthWrite:false,fog:false,toneMapped:false,polygonOffset:true,polygonOffsetFactor:-4,polygonOffsetUnits:-5});
  const water=new T.InstancedMesh(puddleGeo,waterMat,entries.length);
  water.name='Shallow street puddles only';water.visible=false;water.renderOrder=8;water.frustumCulled=false;
  const matrix=new T.Matrix4(),scale=new T.Vector3(),p=new T.Vector3(),q=new T.Quaternion();
  entries.forEach(([x,z,rx,rz],i)=>water.setMatrixAt(i,matrix.compose(p.set(x,H(x,z)+.018,z),q,scale.set(rx,1,rz))));
  scene.add(water);
  const A=[],pos=[],kind=[],end=[];
  let seed=41129;
  const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  for(let i=0;i<MAX_RAIN_STREAKS;i++){
    const x=(rand()-.5)*31,z=(rand()-.5)*22,a=rand(),b=rand();
    for(let j=0;j<2;j++){pos.push(x,0,z);A.push(a,b);kind.push(0);end.push(j);}
  }
  for(const [x,y,z] of EAVES){
    const a=rand(),b=rand();
    for(let j=0;j<2;j++){pos.push(x,y,z);A.push(a,b);kind.push(1);end.push(j);}
  }
  const rainGeo=new T.BufferGeometry();
  rainGeo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  rainGeo.setAttribute('aSeed',new T.Float32BufferAttribute(A,2));
  rainGeo.setAttribute('aKind',new T.Float32BufferAttribute(kind,1));
  rainGeo.setAttribute('aEnd',new T.Float32BufferAttribute(end,1));
  const lineMat=new T.ShaderMaterial({uniforms:U,vertexShader:STREAK_V,fragmentShader:STREAK_F,
    depthWrite:false,transparent:true,fog:false,toneMapped:false});
  const streaks=new T.LineSegments(rainGeo,lineMat);
  streaks.name='Rain and roof drips batch';streaks.frustumCulled=false;streaks.visible=false;streaks.renderOrder=15;
  scene.add(streaks);
  const result={state:S,entries,water,streaks,
    select:mode=>selectRainWeather(S,mode),
    distill:dt=>stepRainWeather(S,dt),
    resolveSurface(base,x,z){return withWetSurface(base,x,z,S.wet,entries);},
    splashAt(x,z,strength=1){
      if(puddleCoverageAt(x,z,S.wet,entries)<=.02)return false;
      U.splash.value.set(x,z,U.weatherTime.value,Math.max(.35,Math.min(1.25,strength)));
      return true;
    },
    update(dt,camera,player,clock){
      const eye=camera?.position;
      const playerInside=!!(player&&inside(player.x,player.z));
      // Keep nearby drops out of room shots, but street puddles can be seen through the door.
      const viewInside=!!(eye&&inside(eye.x,eye.z));
      const distant=!!(player&&(player.x<-70||player.x>35||player.z>19||player.z<-18));
      U.weatherTime.value+=Math.min(.05,Math.max(0,dt||0));
      U.storm.value=S.rain;U.drip.value=S.drip;U.wet.value=S.wet;
      U.skyOk.value=sky.artReady?1:0;
      U.skyLight.value=clock?.night>.5?.28:clock?.preset==='evening'?(U.skyArtMode.value>1.5?.89:.66):1;
      if(eye)U.eyes.value.copy(eye);
      water.visible=!distant&&S.wet>.025;
      streaks.visible=!distant&&!viewInside&&!playerInside&&(S.rain>.014||S.drip>.015);
    },
    stats:()=>({rain:S.rain,wet:S.wet,drip:S.drip,mode:S.mode,puddles:entries.length,
      drawBudget:Number(water.visible)+Number(streaks.visible),streaks:MAX_RAIN_STREAKS,eaves:EAVES.length}),
    dispose(){water.removeFromParent();streaks.removeFromParent();puddleGeo.dispose();rainGeo.dispose();waterMat.dispose();lineMat.dispose();water.dispose?.();}
  };
  return result;
}
