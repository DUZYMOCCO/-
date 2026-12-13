
/* Street-scale reflection proxy. Reuses the real facade albedos already loaded
   by NoirPBRFacades, no duplicate HTTP fetch and no scene re-render. */
const NAMES=['greengrocer_front','office_2f','shutter_front','city_hall_front'];
export const REFLECTION_ATLAS_BYTES=512*128*4;
export function createStreetReflection(T,facades,sky=null){
  const target=typeof document==='undefined'?null:document.createElement('canvas');
  const stub=new T.DataTexture(new Uint8Array([95,103,112,255]),1,1);
  stub.needsUpdate=true;
  const state={atlas:{value:stub},ready:{value:0},weather:{value:new T.Vector3()},cloud:sky?.reflectionUniforms?.lofty??{value:null},cloudReady:{value:0},update,dispose};
  let atlas=null; let t=0;
  function update(dt,clock,wet){
    state.weather.value.set(Math.max(0,Math.min(1,clock?.night||0)),Math.max(0,Math.min(1,clock?.sunset||0)),
      Math.max(0,Math.min(1,wet?.rain||0)));
    state.cloudReady.value=sky?.artReady?1:0;
    if(atlas||!target)return;
    t-=Math.min(.1,dt||0);if(t>0)return;t=.18;
    const pics=NAMES.map(id=>facades?.getObjectByName('NoirFacade_'+id)?.material?.map?.image);
    if(pics.some(p=>!p?.width||!p?.height))return;
    target.width=512;target.height=128;
    const ctx=target.getContext('2d');if(!ctx)return;
    ctx.imageSmoothingQuality='high';
    pics.forEach((p,i)=>ctx.drawImage(p,128*i,0,128,128));
    atlas=new T.CanvasTexture(target);
    atlas.colorSpace=T.NoColorSpace;atlas.minFilter=T.LinearMipmapLinearFilter;
    atlas.magFilter=T.LinearFilter;atlas.generateMipmaps=true;
    state.atlas.value=atlas;state.ready.value=1;
  }
  function dispose(){stub.dispose();atlas?.dispose();}
  return state;
}
export const STREET_REFLECT_GLSL=/* glsl */ `
vec3 mdSRGBToLinear(vec3 c){
  c=max(c,vec3(0.0));
  return mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(vec3(.04045),c));
}
// One projection onto the nearest facade elevation; local detail and true sky
// are kept separate, rather than treating a puddle as a blue opaque polygon.
vec4 mdFacadeMirror(vec3 from,vec3 r,sampler2D atlas,float ready){
  if(ready<.5||abs(r.z)<.123)return vec4(0.0);
  bool north=r.z<0.0;
  float t=((north?-5.94:11.34)-from.z)/r.z;
  if(t<.18||t>46.0)return vec4(0.0);
  vec3 p=from+r*t;
  float tile=-1.0,sx=0.0,h=6.5;
  if(north){
    if(p.x>=-13.0&&p.x<=-6.2){tile=0.0;sx=(p.x+13.0)/6.8;h=6.6;}
    else if(p.x>=-2.0&&p.x<=6.4){tile=1.0;sx=(p.x+2.0)/8.4;h=6.8;}
    else if(p.x>=8.8&&p.x<=14.0){tile=2.0;sx=(p.x-8.8)/5.2;h=6.5;}
  }else{
    if(p.x>=-14.5&&p.x<=-5.5){tile=0.0;sx=1.0-(p.x+14.5)/9.0;h=7.5;}
    else if(p.x>=-3.5&&p.x<=10.5){tile=3.0;sx=1.0-(p.x+3.5)/14.0;h=10.0;}
  }
  float sy=(p.y-.15)/h;
  if(tile<0.0||sy<-.03||sy>1.02)return vec4(0.0);
  vec3 building=texture2D(atlas,vec2((tile+.035+.93*clamp(sx,0.0,1.0))*.25,clamp(sy,.015,.985))).rgb;
  float outline=smoothstep(0.0,.11,min(sx,1.0-sx))*smoothstep(-.03,.12,sy)*(1.0-smoothstep(.84,1.02,sy));
  return vec4(building,outline*(1.0-smoothstep(21.0,46.0,t)));
}
`;
