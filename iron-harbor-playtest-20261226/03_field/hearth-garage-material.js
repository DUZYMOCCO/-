import * as T from './vendor/three.module.min.js';

// Native surface shading: no downloaded textures, reflection buffer or shadow pass.
export const GARAGE_LAMPS=Object.freeze([[-3.9,3.4,4.4],[4.8,3.6,-1.3],[-1.57,3.86,-5.7],[3.7,3.46,-10.2]]);
const lampDefs=GARAGE_LAMPS.map(p=>'vec3('+p.map(n=>n.toFixed(2)).join(',')+')');
export function garageSurface({workLights=true}={}){
 const mat=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
 mat.onBeforeCompile=s=>{
  s.vertexShader=s.vertexShader.replace('#include <common>',
    '#include <common>\nattribute float surface; varying vec3 vGarage; varying vec3 vGarageNormal; varying float vFinish;')
   .replace('#include <begin_vertex>',
    '#include <begin_vertex>\nvGarage=position;vGarageNormal=normal;vFinish=surface;');
  s.fragmentShader=s.fragmentShader.replace('#include <common>',`
#include <common>
varying vec3 vGarage; varying vec3 vGarageNormal; varying float vFinish;
float gHash(vec3 p){p=fract(p*.1031);p+=dot(p,p.yxz+33.33);return fract((p.x+p.y)*p.z);}
float gV(vec3 v){
 vec3 p=floor(v),f=fract(v);f=f*f*(3.-2.*f);
 return mix(mix(mix(gHash(p),gHash(p+vec3(1,0,0)),f.x),mix(gHash(p+vec3(0,1,0)),gHash(p+vec3(1,1,0)),f.x),f.y),
 mix(mix(gHash(p+vec3(0,0,1)),gHash(p+vec3(1,0,1)),f.x),mix(gHash(p+vec3(0,1,1)),gHash(p+vec3(1,1,1)),f.x),f.y),f.z);
}
float gOval(vec2 q, vec2 ctr, vec2 radii){return exp(-dot((q-ctr)/radii,(q-ctr)/radii));}
float gSpec(vec3 p, vec3 ray, vec3 light, float r){
 vec3 h=p+ray*(light.y-p.y)/max(.051,ray.y);
 vec2 d=(h.xz-light.xz)*vec2(1.83,.54);
 return exp(-dot(d,d)*r)*smoothstep(.03,.20,ray.y);
}
`)
   .replace('#include <color_fragment>',`
#include <color_fragment>
vec3 gp=vGarage,gn=normalize(vGarageNormal);
float damp=0.;
if(vFinish<1.5){
 // Worn poured driving strip. Broken grit at tyre paths, broader water seepage.
 float cloud=gV(gp*vec3(1.14,6.,.84)),mottle=gV(gp*vec3(4.8,9.,5.7));
 float sand=gHash(floor(gp*91.));
 damp=clamp(max(gOval(gp.xz,vec2(.3,2.7),vec2(2.4,6.0)),max(gOval(gp.xz,vec2(-3.9,-3.5),vec2(2.1,3.1)),gOval(gp.xz,vec2(2.3,-10.2),vec2(3.1,3.6))))*(.63+cloud*.56)-.18+mottle*.32,0.,1.);
 damp*=smoothstep(.06,.34,damp);
 float churn=max(exp(-pow(abs(gp.x-1.27)*3.6,2.)),exp(-pow(abs(gp.x+1.12)*3.9,2.)))*(.44+mottle*.34);
 float roughNoise=mottle*.16+sand*.10+cloud*.28;
 diffuseColor.rgb*=.75+roughNoise-.23*damp-.16*churn;
 vec2 s=abs(fract(gp.xz/vec2(4.42,5.90)-vec2(.5,.10))-.5);
 float seam=smoothstep(.485,.499,max(s.x,s.y));
 diffuseColor.rgb*=1.-seam*.32;
 float scrape=smoothstep(.7,.93,gV(gp*vec3(27.,9.,2.9)))*smoothstep(.47,.82,cloud);
 diffuseColor.rgb+=scrape*vec3(.078,.071,.050)*(1.-damp*.72);
}else if(vFinish<2.5){
 // Rock and mortar. Seepage changes slowly in the vertical direction.
 float broad=gV(gp*1.7), pores=gV(gp*12.2), dust=gHash(floor(gp*62.));
 float runoff=smoothstep(.48,.76,gV(gp*vec3(5.9,.28,5.9)));
 float tide=1.-smoothstep(.22,1.34,gp.y+(broad-.5)*.7);
 float ridge=abs(0.54-broad+pores*.21);
 diffuseColor.rgb*=.61+.33*broad+.30*pores+.115*dust-.28*runoff-.14*tide;
 diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.13,.14,.10)*(.58+pores*.46),tide*.27);
 diffuseColor.rgb-=max(0.,.065-ridge)*.23;
}else if(vFinish<3.5){
 float patches=gV(gp*vec3(7.7,3.8,9.0)),fleck=gHash(floor(gp*65.)),paint=gV(gp*1.65);
 float oxide=smoothstep(.57,.88,patches+paint*.15);
 diffuseColor.rgb*=.72+.27*patches+.11*fleck;
 diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.18,.095,.055)*(.43+patches),oxide*.49);
 float scratch=smoothstep(.72,.94,gV(gp*vec3(37.,6.2,29.)))*smoothstep(.44,.75,paint);
 diffuseColor.rgb+=scratch*vec3(.083,.073,.055);
}
`)
  .replace('#include <opaque_fragment>',`
if(${workLights?'true':'false'} && vFinish<1.5 && gn.y>.5){
 vec3 ray=reflect(normalize(gp-cameraPosition),vec3(0.,1.,0.));
 float r0=gSpec(gp,ray,${lampDefs[0]},2.5),r1=gSpec(gp,ray,${lampDefs[1]},2.0),r2=gSpec(gp,ray,${lampDefs[2]},1.8),r3=gSpec(gp,ray,${lampDefs[3]},1.8);
 vec2 uv=gp.xz;
 float pool=gOval(uv,${lampDefs[0]}.xz,vec2(3.6,2.4))+
   gOval(uv,${lampDefs[1]}.xz,vec2(3.2,2.8))*.88+
   gOval(uv,${lampDefs[2]}.xz,vec2(2.8,2.7))*.88+
   gOval(uv,${lampDefs[3]}.xz,vec2(3.2,2.6))*.77;
 float rear=gOval(uv,vec2(.0,-12.4),vec2(6.8,2.9));
 float broken=.28+.72*gV( gp*vec3(13.2,22.,12.0));
 outgoingLight+=diffuseColor.rgb*(vec3(.77,.44,.21)*pool+vec3(.43,.32,.22)*rear);
 outgoingLight+=vec3(.76,.43,.19)*(r0+.79*r1+1.31*r2+.72*r3)*damp*broken*1.17;
}
#include <opaque_fragment>`);
 };
 mat.customProgramCacheKey=()=>workLights?'hearth-garage-surfaces-v1':'hearth-garage-surface-no-worklight-v1';
 return mat;
}
