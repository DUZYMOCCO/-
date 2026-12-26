// The sea dried up here. A stripped salt lighter is now somebody's night beacon.
import * as T from './vendor/three.module.min.js';
import {rng,heightAt,smooth} from './world.js';
const rust=0x9b4432,lead=0x464044,blue=0x27636a,faded=0x427776,
  white=0xe3cda5,iron=0x342f31,wood=0x8d6347,brass=0xc48842;
const PI=Math.PI;

// Insert into the local shipyard batch. No imported art, extra camera or lights.
export function saltLighter(b){
  const rand=rng(7891);
  b.at(8.8,0,-250,-.48);
  // A list to port. The missing lower plates reveal the frame.
  const cross=[[-6,1.5,2.38],[-4.6,2.43,2.48],[-2,2.73,2.39],[.55,2.8,2.43],[3,2.36,2.58],[5,1.44,2.97],[6.55,.06,3.49]];
  const pt=(i,s,t,extra=0)=>{
    const [z,w,h]=cross[i],x=s*(w*(.65+.35*t)+extra);
    return [x,(-.79+t*(h+.79))-.16*x,z+(i===6?1.31*(t-1):0)];
  };
  for(let i=1;i<cross.length;i++){
    b.face(wood,2,pt(i-1,-1,1),pt(i,-1,1),pt(i,1,1),pt(i-1,1,1));
    for(const s of [-1,1]){
      for(const [u,v,tint] of [[0,.45,rust],[.45,.83,(i+s)%3?blue:faded],[.83,.925,white],[.925,1,rust]]){
        if(i===4&&s===-1&&u===.45)continue;
        b.face(tint,1,pt(i-1,s,u),pt(i-1,s,v),pt(i,s,v),pt(i,s,u));
      }
      b.beam(iron,pt(i-1,s,1),pt(i,s,1),.135,.18);
      b.beam(lead,pt(i,s,.08,.005),pt(i,s,1,.005),.09);
      if(i===4&&s===-1){
        b.beam(rust,pt(i-1,s,.49),pt(i,s,.84),.17);
        b.beam(lead,pt(i-1,s,.85),pt(i,s,.51),.11);
      }
      if(i===2||i===3||i===6)continue;
      const v=pt(i,s,1),t=pt(i-1,s,1);
      b.beam(iron,v,[v[0],v[1]+.65,v[2]],.077);
      b.beam(lead,t,[t[0],t[1]+.65,t[2]],.078);
      b.beam(lead,[t[0],t[1]+.65,t[2]],[v[0],v[1]+.65,v[2]],.076);
    }
  }
  b.face(rust,1,pt(0,-1,0),pt(0,-1,1),pt(0,1,1),pt(0,1,0));
  b.face(iron,1,pt(6,-1,0),pt(6,-1,1),pt(6,1,1),pt(6,1,0));
  b.beam(rust,pt(6,0,0),pt(6,0,1),.23);
  // A patched pilothouse and the disused exhaust trunk.
  b.box(blue,0,2.64,-1.52,4.61,1.02,3.74,0,0,-.16);
  b.box(white,.09,3.48,-1.52,4.14,.97,3.21,0,0,-.16);
  b.box(iron,.26,4.51,-1.52,3.96,1.17,3.14,0,0,-.16);
  for(let k=0;k<5;k++){
    const a=(k-2)*.74;
    b.box(k===1||k===2?0xf69848:0x31505a,.26+a,4.51-.16*a,.07,.619,.82,.105,0,0,-.16,k===1||k===2?4:1);
    b.box(white,.26+a-.364,4.57-.16*a,.13,.085,1.13,.142,0,0,-.16);
  }
  for(let k=0;k<3;k++){
    b.box(k===2?0xffae54:0x355a5f,-1.74,4.87,-2.57+k,.132,.89,.81,0,0,-.16,k===2?4:1);
  }
  b.box(white,.35,5.13,-1.52,4.44,.21,3.65,0,0,-.16);
  b.box(blue,.39,5.31,-1.52,4.71,.19,3.86,0,0,-.16);
  b.cyl(lead,1.24,4.06,-3.97,.51,3.52,10,0,0,-.2);
  for(let k=0;k<3;k++)b.cyl([rust,white,iron][k],1.49+.059*k,5.37+.3*k,-3.97,.544,.31,10,0,0,-.2);
  for(let i=0;i<7;i++)b.box(lead,-2.21,2.49+i*.46,-3.37,.18,.067,.63,0,0,-.16);
  // A sawn-up bracing stockpile under the bow davit.
  for(let i=0;i<9;i++)b.box([rust,lead,faded][i%3],.15+rand()*.32,2.54+i*.091,1.78,2+rand(),.106,1.09,0,rand()*.31,-.15);
  b.cyl(lead,-.22,3.31,4.64,.59,.43,10);
  b.cyl(rust,-.22,3.61,4.64,.34,.24,10);
  b.cyl(iron,-.22,3.78,4.64,.48,.11,10);
  // Mast, yard, ragged orange pennant and salvaged hanging lamp.
  b.beam(iron,[.16,5.14,-1.56],[1.62,9.03,-1.56],.14,.14,1,8);
  b.beam(lead,[-2.16,7.65,-1.56],[2.99,7.42,-1.56],.13);
  b.beam(rust,[-2.09,7.68,-1.56],[1.31,8.37,-1.56],.052);
  b.beam(iron,[1.54,8.82,-1.58],[.03,3.52,6.28],.046);
  b.beam(iron,[1.54,8.82,-1.58],[-1.1,2.71,-5.75],.046);
  b.beam(iron,[-2.03,7.63,-1.56],[-2.03,6.67,-1.56],.053);
  b.cyl(brass,-2.03,6.72,-1.56,.39,.16,8);
  b.cyl(0xffbd5b,-2.03,6.35,-1.56,.236,.59,8,0,0,0,4);
  b.cyl(iron,-2.03,6.05,-1.56,.31,.124,8);
  b.face(0xe26629,3,[1.5,8.91,-1.58],[3.33,8.86,-1.37],[3.19,7.97,-1.61],[1.33,8.12,-1.59]);
  b.face(0xcf5524,3,[3.33,8.86,-1.37],[4.3,8.98,-1.71],[3.19,8.39,-1.51]);
  b.face(0xf78d39,3,[3.19,8.63,-1.44],[4.1,8.03,-1.68],[3.19,7.97,-1.61]);
  // Broken paint and cut-outs along the bow. The 07 was stencilled before she ran aground.
  const a=pt(4,-1,.72,.033),d=pt(5,-1,.72,.033);
  const place=(u,v)=>[a[0]+u*(d[0]-a[0]),a[1]+u*(d[1]-a[1])+v,a[2]+u*(d[2]-a[2])];
  for(const [u,v,p,q] of [[.13,.25,.38,.25],[.38,.25,.38,-.37],[.38,-.37,.13,-.37],[.13,-.37,.13,.25],[.52,.25,.81,.25],[.81,.25,.57,-.37]]){
    b.beam(white,place(u,v),place(p,q),.091);
  }
  b.at();
}

// Warm broken reflection below the hanging lamp. A tiny depth-tested sheet
// follows the existing height grid: no new material cost over the rest of the sea.
export function saltGlint(scene){
  const coords=[],uv=[],indices=[];
  for(let j=0;j<=20;j++)for(let i=0;i<=8;i++){
    const x=7.75+(i-4)*.48,z=-244+j*.57;
    coords.push(x,heightAt(x,z)+.026,z);uv.push(i/8,j/20);
    if(i&&j){const k=j*9+i;indices.push(k-10,k-1,k,k-10,k,k-9)}
  }
  const geo=new T.BufferGeometry();geo.setIndex(indices);
  geo.setAttribute('position',new T.Float32BufferAttribute(coords,3));geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  const uniforms={tick:{value:0},glow:{value:0}};
  const mat=new T.ShaderMaterial({uniforms,transparent:true,depthWrite:false,blending:T.AdditiveBlending,
   vertexShader:`varying vec2 coord;void main(){coord=uv;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`,
   fragmentShader:`varying vec2 coord;uniform float tick,glow;
     void main(){
       float v=coord.y;
       float wobble=.095*sin(46.*v+tick)+.034*sin(75.*v-tick*.7);
       float stripe=smoothstep(.2,.85,.57+.26*sin(143.*v+tick*1.25)+.34*sin(257.*v-tick));
       float u=abs(coord.x-.5+wobble);
       float taper=smoothstep(0.,.13,v)*(1.-smoothstep(.48,1.,v));
       float gleam=(.14+.86*stripe)*(1.-smoothstep(.025,.29,u));
       gl_FragColor=vec4(1.,.54,.19,glow*taper*gleam);
     }`
  });
  const obj=new T.Mesh(geo,mat);obj.name='塩溜・泊火の映り込み';scene.add(obj);
  return (s,cam)=>{
    const reach=Math.hypot(cam.position.x-8.8,cam.position.z+250);
    const angle=smooth(0,18,cam.position.z+250);
    const strength=(1-s.day)*(1-smooth(52,90,reach))*angle;
    obj.visible=!s.thermal&&strength>.005;
    uniforms.tick.value=s.time;uniforms.glow.value=.79*strength;
  };
}
