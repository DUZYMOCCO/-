import * as T from './vendor/three.module.min.js';
import {smooth} from './world.js';
import {sites,viewWeight} from './waste-site.js';

function prepare(site,fallback){
  const {stretch}=site;
  const {x,z,dx,dz,length}=stretch;
  const {soil,ruts,limits,light}=site;
  const axis=new T.Vector4(x,z,dx,dz);
  const settings={
    wasteAxis:{value:axis},
    wasteSize:{value:new T.Vector4(length,site.halfWidth,soil.tile,soil.wind)},
    wasteTint:{value:new T.Vector3(...soil.tint)},
    wasteRut:{value:new T.Vector4(ruts.offset,ruts.width,ruts.depth,ruts.pitch)},
    wasteRange:{value:new T.Vector3(limits.near,limits.far,light.metalHaze)},
    wasteLight:{value:new T.Vector2(light.night,light.day)},
    wasteMap:{value:fallback}
  };
  let loaded=false;
  new T.TextureLoader().load(site.grain,tex=>{
    tex.wrapS=tex.wrapT=T.RepeatWrapping;
    tex.anisotropy=1;tex.needsUpdate=true;
    settings.wasteMap.value=tex;loaded=true;
  });
  return {settings,get loaded(){return loaded},amount:0};
}

export function bindWaste(uniforms){
  const entries=sites.map(site=>prepare(site,uniforms.grain.value));
  Object.assign(uniforms,entries[0].settings,{
    wasteIndex:{value:0},wasteView:{value:0},wasteDetail:{value:0}
  });
  return (s,day)=>{
    uniforms.wasteView.value=0;
    for(let i=0;i<sites.length;i++){
      const site=sites[i],entry=entries[i];
      if(entry.loaded)entry.amount=Math.min(1,entry.amount+1/32);
      const w=viewWeight(site,s.x,s.z);
      if(w<=0)continue;
      if(uniforms.wasteIndex.value!==i){
        Object.assign(uniforms,entry.settings);
        uniforms.wasteIndex.value=i;
      }
      uniforms.wasteView.value=w;
      uniforms.wasteDetail.value=smooth(0,1,entry.amount);
      if(!s.thermal)uniforms.density.value+=site.light.dust*w*day;
      break;
    }
  };
}

export const surfaceUniforms=`
uniform sampler2D wasteMap;
uniform float wasteView,wasteDetail;
uniform vec3 wasteRange;
`;
export const groundUniforms=surfaceUniforms+`
uniform vec4 wasteAxis,wasteSize,wasteRut;
uniform vec3 wasteTint;
uniform vec2 wasteLight;
`;

// Use real road coordinates instead of interpolated unsigned road distance.
// Keep contours stationary in world space and retire subpixel cleats early.
export const finishGround=`
  if(wasteView>0. && thermal<.5 && dist<wasteRange.x){
    vec2 rel=uv-wasteAxis.xy;
    float along=dot(rel,wasteAxis.zw);
    float side=dot(rel,vec2(-wasteAxis.w,wasteAxis.z));
    float patchEdge=min(min(along,wasteSize.x-along),wasteSize.y-abs(side));
    float influence=wasteView*smoothstep(0.,9.,patchEdge)*(1.-smoothstep(.62*wasteRange.x,wasteRange.x,dist))*(1.-wet);
    if(influence>0.){
      float sandGrain=(texture2D(wasteMap,uv/wasteSize.z).r-.5)*wasteDetail;
      vec2 gustUV=vec2(side,along+side*.29+mid.r*.8+cut.g*.18);
      float scour=texture2D(grain,gustUV*vec2(.041,.39)).g-.5;
      float drift=(mid.g-.5)*.88+(cut.r-.5)*.44;
      float wind=scour*.9+drift*1.55;
      float center=side+.22*sin(along*.15)+.27*(mid.r-.5)+.11*(cut.r-.5);
      float lateral=abs(center)-wasteRut.x;
      float edgeDist=abs(lateral)/wasteRut.y;
      float rutBed=1.-smoothstep(.43,1.14,edgeDist);
      float lip=1.-smoothstep(.05,.34,abs(edgeDist-1.04));
      float chevron=fract((along+.36*abs(lateral)+.02*cut.r)/wasteRut.w);
      float printMask=(1.-smoothstep(.17,.32,abs(chevron-.5)))*(1.-smoothstep(8.,21.,dist));
      float wear=clamp(.88+1.18*wind+.55*(mid.g-.5),.24,1.);
      vec3 packedSoil=soil*wasteTint*mix(wasteLight.x,wasteLight.y,daylight);
      float berm=smoothstep(2.05,5.4,abs(side)+wind*1.9);
      float driftEdge=smoothstep(.03,.16,wind)*berm;
      packedSoil=mix(packedSoil,vec3(.76,.54,.32),driftEdge*.44);
      packedSoil*=max(.38,1.+sandGrain*1.08+wind*wasteSize.w*3.);
      packedSoil*=1.+wear*(lip*.23-rutBed*wasteRut.z*(.83+printMask*.62));
      packedSoil*=1.-.21*smoothstep(.38,.77,sandGrain+.31)*smoothstep(2.4,5.,abs(side));
      soil=mix(soil,mix(min(soil,packedSoil),packedSoil,daylight),influence);
    }
  }
`;

// Negative surface IDs belong only to the decorative batch. Use the existing
// cliff fade for the entire group, including both ends of its viewing corridor.
export const fadeArt=`
  if(surface<0.){
    float range=surface< -2.5?wasteRange.y:wasteRange.x;
    float d=length(cameraPosition.xz-cliffBounds.xy);
    cliffFade=wasteView*(1.-smoothstep(range*.81,range,d));
    if(surface> -2.5)cliffFade*=smoothstep(.15,2.1,length(offset-u*boom)-cliffBounds.z);
  }
`;
export const finishArt=`
  if(kind<0.){
    vec3 grainSample=texture2D(wasteMap,p*.28).rgb;
    if(kind< -2.5){
      base=paint*(1.+(grainSample.b-.5)*wasteDetail);
    }else if(kind< -1.5){
      base=paint;
    }else{
      base*=1.+(grainSample.g-.5)*1.31*wasteDetail;
    }
  }
`;
