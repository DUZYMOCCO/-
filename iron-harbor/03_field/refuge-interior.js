import * as T from './vendor/three.module.min.js';
import {Batch} from './geometry.js';

// 炉ノ窪 | Old underground freight vault, occupied a second time.
// Two static batches, no depth/shadow pass, reused output renderer.
export function makeRefugeInterior(){
  const scene=new T.Scene();
  scene.background=new T.Color(0x181d24);
  scene.fog=new T.FogExp2(0x2b251f,.035);
  const camera=new T.PerspectiveCamera(55,1,.13,62);
  const geo=new Batch(),lamps=new Batch(),pools=new Batch();
  const masonry=[0x605851,0x716154,0x5e514b,0x7d6b59,0x514840,0x65564b,0x8a7260];
  const iron=0x302e30,verdigris=0x496765,oak=0x6e4930,brass=0xb58349,rust=0x9a5035,linen=0xb6a180;
  let seed=371;
  function r(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;}
  const stone=()=>masonry[(r()*masonry.length)|0];
  const box=(...a)=>geo.box(...a),pipe=(c,a,b,radius)=>geo.beam(c,a,b,radius,radius,1,8);
  scene.add(new T.HemisphereLight(0x8497bc,0x68462d,1.48));
  function pool(x,z,radius,tint,amount){
    const y=.016;
    for(let j=0;j<20;j++){
      const a=j*Math.PI/10,b=(j+1)*Math.PI/10;
      // Shared center/intermediate/outer bands, separate opacity attribute.
      const vertex=(s,t)=>[x+radius*s*Math.cos(t),y,z+radius*s*.74*Math.sin(t)];
      const start=pools.k.length;
      pools.face(tint,amount,[x,y,z],vertex(.44,b),vertex(.44,a));
      pools.face(tint,0,vertex(.44,a),vertex(.44,b),vertex(1,b),vertex(1,a));
      pools.k[start+1]=pools.k[start+2]=pools.k[start+3]=pools.k[start+4]=amount*.61;
    }
  }
  function lamp(x,y,z,set,tint=0xffb96f){
    pipe(iron,[x,y,z],[x,y+.54,z],.038);
    geo.cyl(iron,x,y+.07,z,.21,.105,8);
    geo.cyl(brass,x,y+.12,z,.30,.085,8);
    geo.cyl(iron,x,y-.31,z,.188,.074,8);
    for(let k=0;k<4;k++){
      const a=k*Math.PI/2+.7;
      geo.beam(iron,[x+.16*Math.cos(a),y+.10,z+.16*Math.sin(a)],[x+.16*Math.cos(a),y-.31,z+.16*Math.sin(a)],.020);
    }
    lamps.cyl(tint,x,y-.10,z,.147,.34,8);
    if(set){
      const l=new T.PointLight(tint,23,10.6,1.7);l.position.set(x,y-.26,z);scene.add(l);
    }
    pool(x,z,y*1.9,tint,.18);
  }
  function arch(z,rib=false){
    const n=rib?18:22,R=6.19;
    for(let i=0;i<n;i++){
      const a=i*Math.PI/n,b=(i+1)*Math.PI/n,m=(a+b)*.5;
      box(rib&&i===n/2?0xa38569:stone(),R*Math.cos(m),1.24+R*.75*Math.sin(m),z,rib?.40:.33,2*R*Math.tan((b-a)/2)*.9,rib?.48:2,0,0,Math.atan2(Math.sin(m)/.75,Math.cos(m)));
    }
  }
  box(0x373333,0,-.23,-9,12.8,.43,36);
  // Individual vault panels and iron ribs at old station intervals.
  for(let j=0;j<17;j++){
    const z=7.1-2*j;
    arch(z);
    if(j%2===0)arch(z+.62,true);
    for(const s of [-1,1]){
      box(stone(),s*6.24,.64,z,.47,1.35,2.05);
      for(let k=0;k<3;k++){
        box(stone(),s*6.00,.29+k*.36,z+.46*(k%2),.28,.35,1.76);
      }
      if(j%2===0){
        box(0x66544b,s*5.98,.76,z+.62,.52,1.53,.55);
        box(0x846959,s*5.98,1.24,z+.62,.65,.19,.64);
      }
    }
    for(let col=-3;col<=3;col++){
      if(r()<.035)continue;
      box(stone(),col*1.65+(j%2?.11:-.10),-.049+r()*.012,z+(r()-.5)*.06,1.62,.104,1.94,0,(r()-.5)*.026,0);
    }
  }
  for(const x of [-1.42,1.42]){
    box(0x363944,x,-.004,-9,.082,.047,34);
    box(0x817b6d,x,.014,-9,.038,.023,34);
    for(let j=0;j<16;j++)box(0x443d37,x,-.005,5.25-j*1.97,.41,.026,.138,0,(r()-.5)*.2,0);
  }
  // Broken loading machinery above: an old return pipe, tied up with scavenged straps.
  for(const [x,y,c] of [[-3.84,4.51,verdigris],[4.19,4.18,rust]]){
    pipe(c,[x,y,7],[x,y,-22],.19);
    for(let k=0;k<8;k++){
      const z=5-k*3.8;
      pipe(brass,[x,y,z-.06],[x,y,z+.06],.247);
      pipe(iron,[x,y,z],[x,y+.84,z],.061);
    }
  }
  // Entry stair and hand rails, screen transition arrives looking downhill.
  for(let i=0;i<6;i++)box(stone(),0,.09+i*.138,6.7+i*.43,2.8,.34+i*.236,.44);
  for(const s of [-1,1]){
    pipe(iron,[s*1.51,1.02,6.2],[s*1.51,2.03,9.2],.038);
    for(const z of [6.2,7.55,9.1])pipe(iron,[s*1.51,.1,z],[s*1.51,1.02+(z-6.2)*.34,z],.034);
  }
  function crate(x,y,z,c=oak,w=.76){
    box(c,x,y+.31,z,w,.62,.56);
    for(const t of [-1,1]){
      box(0x4d4033,x+t*.31*w,y+.31,z+.282,.065,.63,.045);
      box(brass,x+t*.31*w,y+.48,z+.313,.036,.036,.027);
    }
    box(0x514033,x,y+.51,z+.287,w,.045,.037);
  }
  function table(x,z,w,d=.87,c=oak){
    box(c,x,1,z,w,.13,d);
    for(const s of [-1,1])for(const t of [-1,1]){
      box(0x47382d,x+s*(w*.5-.16),.48,z+t*(d*.5-.12),.14,.96,.12,0,0,s*.02);
    }
    box(iron,x,.57,z+d*.46,w-.2,.055,.06);
  }
  function cloth(x,z,w,d,y,colors){
    for(let i=0;i<9;i++){
      const x0=x-w/2+w*i/9,x1=x0+w/9, q=[x0,y,z],u=[x1,y,z],v=[x1,y-.33+.065*Math.cos(i*1.32),z+d],v0=[x0,y-.33+.065*Math.cos((i-1)*1.32),z+d];
      // Standard material is two-sided, so both canopy surfaces share the same batch.
      geo.face(colors[i%colors.length],1,q,u,v,v0);
      geo.face(colors[i%colors.length],1,v0,v,[x1,v[1]-.25-Math.sin(i)*.035,z+d+.043],[x0,v0[1]-.25-Math.sin(i-1)*.035,z+d+.043]);
    }
    for(const s of [-1,1]){
      pipe(iron,[x+s*w*.508,.08,z+d],[x+s*w*.508,y-.33,z+d],.043);
      pipe(iron,[x+s*w*.508,.08,z],[x+s*w*.508,y,z],.043);
    }
  }
  // Conserved parcels and bowls in a covered market stall.
  cloth(-3.75,-2.88,3.2,1.5,2.79,[0x476e71,0xa89270,0x527777,0x63726c]);
  table(-3.79,-1.86,2.83);
  for(let k=0;k<5;k++){
    const x=-4.76+k*.43,z=-1.72+r()*.30;
    geo.cyl(0x664b35,x,1.10,z,.18,.10,10);
    for(let j=0;j<6;j++){
      const color=[0xa47240,0xb78d49,0xb1523e,0xc2864e][k%4],q=r()*6.28;
      geo.cyl(color,x+.1*Math.cos(q),1.17+r()*.04,z+.11*Math.sin(q),.066+r()*.033,.094,6,.22*r(),q);
    }
  }
  crate(-4.67,0,-.65);crate(-5.26,.13,-3.50,0x776047);
  cloth(3.58,-6.05,3.28,1.42,3.02,[0xa57453,0x785145,0xb4936d,0x906549]);
  table(3.59,-5.02,2.74);
  geo.cyl(iron,4.23,1.21,-4.99,.39,.35,14);
  geo.cyl(0x8a7562,4.23,1.40,-4.99,.43,.075,12);
  geo.cyl(brass,4.23,1.48,-4.99,.082,.11,8);
  for(const s of [-1,1])pipe(iron,[4.23+s*.36,1.32,-5],[4.23+s*.55,1.34,-5],.044);
  for(let i=0;i<3;i++){
    const x=2.72+i*.34;
    geo.cyl(0x827058,x,1.104,-4.91,.153,.10,10);
    geo.cyl(linen,x,1.133,-4.91,.109,.052,10);
  }
  // Bunk, mattress, patched quilt and washing line in the other recess.
  box(oak,-4.56,.30,-8.04,1.52,.52,2.32);
  box(0x8e8c70,-4.56,.63,-8.04,1.41,.19,2.17);
  box(0xaaa18a,-4.56,.78,-8.76,1.05,.145,.48);
  for(let i=0;i<8;i++)box(i%2?0x6b7871:0x7e574f,-4.56,.756,-7.79+i*.143,1.48,.074,.138,0,0,.025*(i%3));
  for(let i=0;i<3;i++){
    pipe(iron,[-5.85+i*.97,2.54-(i%2)*.17,-8.68],[-4.88+i*.97,2.54-((i+1)%2)*.17,-8.68],.019);
    box(i%2?0xa58663:0x688d82,-5.44+i*.90,2.11,-8.69,.58,.70,.035,0,-.05,(i-1)*.12);
  }
  // Workshop. Amber and teal frame, a broad roller door and actual handwheels.
  box(0x504f52,0,2.24,-19.62,11.85,4.52,.62);
  box(0x222934,0,1.72,-19.28,5.39,3.46,.09);
  for(let j=0;j<17;j++)box(j%4?0x546b67:0x647772,0,.10+j*.19,-19.20,5.04,.175,.12);
  for(const x of [-2.73,2.73]){
    box(verdigris,x,1.90,-19.14,.35,3.8,.37);
    pipe(brass,[x,1.5,-18.94],[x,3.76,-18.94],.078);
    for(let i=0;i<4;i++)box(brass,x,1.9+i*.37,-18.948,.22,.11,.083,0,0,-.46);
  }
  box(iron,0,3.52,-19.03,5.37,.29,.38);
  box(brass,0,3.50,-18.80,2.78,.081,.077);
  lamps.box(0xffc179,0,3.63,-18.887,3.16,.10,.081);
  // Forged maker's plate: wrench silhouette, legible from doorway without copy.
  box(iron,0,4.13,-19.20,1.10,.61,.082,0,0,-.021);
  geo.beam(0xac9270,[-.32,3.98,-19.146],[.23,4.28,-19.146],.083,.047);
  geo.beam(0xac9270,[.16,4.20,-19.146],[.34,4.19,-19.146],.071,.04);
  geo.beam(0xac9270,[.17,4.28,-19.146],[.267,4.42,-19.146],.071,.04);
  table(-3.75,-16.59,2.0,1.04,0x705743);
  box(iron,-3.44,1.20,-16.72,.50,.39,.30);
  pipe(brass,[-3.44,1.23,-16.75],[-3.44,1.23,-16.22],.043);
  for(let i=0;i<5;i++)crate(3.42+(i%2)*.88,(i>1?.635:0)+(i===4?.635:0),-17.41,0x695340);
  for(let i=0;i<7;i++){
    const x=-2.14+i*.68;
    box(i%2?0x857448:0x4b4643,x,.033,-18.57,.61,.023,.29,0,0,-.01);
  }
  lamp(-2.36,3.04,-1.03,true);
  lamp(2.08,3.11,-4.32,true);
  lamp(-2.50,3.11,-9.42,false,0xffd58b);
  lamp(2.25,3.15,-13.55,true,0xff9e54);
  lamp(-1.98,3.85,-18.03,true);
  lamp(2.64,3.50,-18.30,false);
  lamp(-3.07,4.11,1.78,false);
  const entry=new T.PointLight(0x8c9db7,17,9,2);entry.position.set(0,3.11,7.63);scene.add(entry);

  function mesh(batch,material,name){
    const m=batch.mesh(material,name);
    m.geometry.setAttribute('color',m.geometry.getAttribute('pigment'));return m;
  }
  const mat=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
  // Two scales of stone/paint grain without a texture lookup or another draw.
  mat.onBeforeCompile=shader=>{
    shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vaultPos;')
      .replace('#include <begin_vertex>','#include <begin_vertex>\nvaultPos=(modelMatrix*vec4(position,1.)).xyz;');
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
      varying vec3 vaultPos;
      float grit(vec3 p){
        p=fract(p*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);
      }`)
      .replace('#include <color_fragment>',`#include <color_fragment>
        float g=grit(floor(vaultPos*36.));
        float chips=grit(floor(vaultPos*8.));
        float erosion=.5+.5*sin(vaultPos.x*5.1+vaultPos.z*2.2+3.*sin(vaultPos.y*3.4));
        diffuseColor.rgb*=.88+g*.135+chips*.083+erosion*.076;`);
  };
  const emit=new T.MeshBasicMaterial({vertexColors:true});
  scene.add(mesh(geo,mat,'石造地下駅・炉ノ窪'),mesh(lamps,emit,'地下灯火'));
  // A broad, static ellipse is cheaper than shadows / screen-space glow.
  const poolMat=new T.ShaderMaterial({side:T.DoubleSide,transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:'attribute vec3 pigment; attribute float surface; varying vec3 tint; varying float alpha; void main(){tint=pigment;alpha=surface;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`varying vec3 tint; varying float alpha; void main(){gl_FragColor=vec4(tint,alpha);
    #include <colorspace_fragment>
    }`});
  scene.add(mesh(pools,poolMat,'暖色の地面光'));
  // Upright, clothed stylised residents; different bodies, hats and occupations.
  const actors=[];
  function resident(x,z,h,heading,style){
    const body=new Batch(),util=new Batch();
    const colors=[0x486c72,0x946149,0x648176,0x74667b],skin=[0xd89970,0x9d6a51,0xc78e67,0xb38063];
    const shirt=colors[style],face=skin[style],pants=[0x36383d,0x4c4743,0x413c39,0x464650][style];
    body.box(pants,0,.76,0,.47,.26,.30);
    const torso=new T.CylinderGeometry(.35,.23,.56,7);
    body.primitive(torso,shirt,0,1.17,0,1,1,.68);torso.dispose();
    body.box(style===0?0xb4865b:0x705041,0,.916,0,.53,.10,.31);
    body.box(brass,.092,.916,-.17,.097,.066,.028);
    body.cyl(face,0,1.56,0,.104,.169,8);
    const head=new T.SphereGeometry(.235,11,8);
    body.primitive(head,face,0,1.744,-.021,.88,1.06,.88);
    body.primitive(head,0x56413b,0,1.79,.035,.97,.89,.79);
    head.dispose();
    for(const sign of [-1,1]){
      body.box(iron,sign*.086,1.753,-.210,.057,.027,.019);
      body.box(0x4c3a37,sign*.071,1.80,-.204,.098,.022,.016,0,0,sign*.06);
      body.cyl(pants,sign*.141,.487,.017,.105,.624,8,0,0,sign*.03);
      body.box(0x534436,sign*.15,.152,-.068,.223,.227,.36,0,0,sign*.035);
    }
    body.box(face,0,1.711,-.215,.070,.081,.063,.14);
    if(style===0){
      body.cyl(0x52645d,0,1.961,-.019,.256,.145,10);
      body.box(0x52645d,-.01,1.912,-.19,.45,.054,.29,.09);
      body.box(0xb5a585,0,1.22,-.225,.36,.39,.055);
      body.box(0xa09278,0,.671,-.189,.43,.56,.064,.08);
    }else if(style===2){
      body.cyl(0x644837,0,1.954,-.024,.312,.057,10);
      body.cyl(0x785d45,0,2.018,-.019,.194,.151,10);
      body.box(0xbb8551,0,1.467,-.13,.45,.15,.24);
      body.box(0x8d633e,-.19,1.23,-.19,.09,.40,.074,0,0,-.22);
    }else if(style===3){
      body.cyl(0x9a8667,0,1.952,-.015,.22,.075,9);
      body.cyl(0xa48d6c,0,1.991,-.017,.186,.073,9);
      body.box(0xa69473,0,1.493,0,.381,.18,.38);
      body.box(linen,-.22,1.373,-.127,.192,.32,.164,0,0,.32);
    }else{
      body.box(0xab8261,0,1.49,-.096,.431,.095,.29);
      body.box(0xe1bd8d,-.124,1.34,-.18,.102,.16,.054,0,0,-.2);
      body.box(0x5c4738,.253,1.05,-.05,.23,.30,.22);
    }
    const group=new T.Group();group.position.set(x,.015,z);group.rotation.y=heading;group.scale.setScalar(h);
    group.add(mesh(body,mat,'住人'));
    for(const s of [-1,1]){
      const back=s<0&&style===2;
      const a=[s*.266,1.37,0], b=[s*.356,1.10,back?.11:-.13], c=[s*.298,.990,back?.15:-.29];
      util.beam(shirt,a,b,.075,.075,1,7);
      util.beam(face,b,c,.065,.061,1,7);
      util.cyl(face,...c,.070,.113,7,.15);
    }
    if(style!==2){
      util.cyl(style===0?0x744937:0x8b6c4d,.298,1.012,-.34,.094,.139,9);
      util.cyl(0xcbb287,.298,1.09,-.34,.092,.031,9);
    }
    const arms=mesh(util,mat,'手元');group.add(arms);
    scene.add(group);
    actors.push({group,arms,yaw:heading,phase:style*1.7});
    // Contact oval stays still while the cloth and breathing move.
    const oval=new T.Mesh(new T.CircleGeometry(1,16),new T.MeshBasicMaterial({color:0x211f21,opacity:.28,transparent:true,depthWrite:false}));
    oval.position.set(x,.012,z);oval.rotation.x=-Math.PI/2;oval.scale.set(.49,.40,1);scene.add(oval);
  }
  resident(-1.89,-2.62,.96,2.42,0);
  resident(2.15,-5.24,1.02,-2.02,1);
  resident(-1.94,-11.10,1.10,2.76,2);
  resident(1.82,-15.06,.89,-2.38,3);

  return {
    draw(renderer,aspect,seconds){
      const t=T.MathUtils.smoothstep(seconds,0,.95);
      const targetFov=aspect<.83?66:52;
      if(camera.aspect!==aspect||camera.fov!==targetFov){camera.aspect=aspect;camera.fov=targetFov;camera.updateProjectionMatrix();}
      camera.position.set(.09+.25*(1-t),1.86+1.40*(1-t),5.32+3.15*(1-t));
      camera.lookAt(0,1.69,-12.4);
      for(const a of actors){a.group.rotation.y=a.yaw+.07*Math.sin(seconds*.89+a.phase);a.arms.position.y=.019*Math.sin(seconds*1.85+a.phase);}
      renderer.render(scene,camera);
    },
    dispose(){
      const geometries=new Set(),materials=new Set();
      scene.traverse(o=>{if(o.geometry)geometries.add(o.geometry);if(o.material)materials.add(o.material);});
      for(const g of geometries)g.dispose();for(const m of materials)m.dispose();
    }
  };
}
