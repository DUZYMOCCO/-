// Pump-Up waterfront: old Post-Apoc angle/shallows/wave principles remapped to
// the shared painted Pump-Up sky, no render target, readback or new sky assets.
import * as CitySky from '../world_v2/sky_art.mjs?v=32';
import {applyWorldV2Painterly} from '../world_v2/palette.mjs?v=32';
import {createStylizedTrees} from './stylized_trees.mjs?v=32';
import {LAKE_CFG,lakePoint} from './lake_layout.mjs?v=32';

const TAU=2*Math.PI;
const WATER_V=/* glsl */ `
attribute vec2 waterBand;
varying vec2 vBand;
varying vec3 vWaterWorld;
void main(){
  vBand=waterBand;
  vWaterWorld=(modelMatrix*vec4(position,1.)).xyz;
  gl_Position=projectionMatrix*viewMatrix*vec4(vWaterWorld,1.);
}
`;

const WATER_F=/* glsl */ `
uniform float uFlowTime, uStorm, uTwilight, uNightWater, uPaintedMode, elapsed;
uniform sampler2D lofty, horizon, amber;
varying vec2 vBand;
varying vec3 vWaterWorld;
const float TAU=6.283185307;
${CitySky.DAY_SKY_GLSL}
${CitySky.DUSK_SKY_GLSL || ''}
vec3 decodeColor(vec3 c) {
  c = clamp(c, 0., 1.);
  return mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(vec3(.04045),c));
}
void main(){
  vec2 p=vWaterWorld.xz;
  float running=vBand.y;
  float depth=vBand.x;
  float t=uFlowTime;
  vec3 V=normalize(cameraPosition-vWaterWorld);
  // Longitudinal current in the canal; the park lake has slower oblique cat's-paws.
  float waveA=sin(dot(p,mix(vec2(.88,2.52),vec2(2.65,.89),running))-t*mix(.62,1.46,running));
  float waveB=sin(dot(p,mix(vec2(-2.63,4.1),vec2(-4.0,1.89),running))-t*mix(.96,2.61,running));
  float wind=.55+.45*sin(dot(p,vec2(.34,.18))-t*.37);
  float lakeCalm=.33+.22*sin(p.x*.31+p.y*.28-t*.33)*sin(p.y*.43-t*.17);
  float waveGain=mix(lakeCalm,1.,running);
  vec3 N=normalize(vec3(.013*waveA+(.007+.019*running)*waveB,1.,.020*waveA+.012*waveB*wind));
  N=normalize(vec3(N.x*waveGain,N.y,N.z*waveGain));
  vec3 R=reflect(-V,N);
  R.y=max(R.y,.016);
  R=normalize(R);
  float f=1.-clamp(dot(V,N),0.,1.);
  float fresnel=f*f*f;
  float dusk=max(0.,uTwilight)*(1.-uNightWater);
  float warmHeading=smoothstep(.31,.97,dot(R,normalize(vec3(-.74,.20,-.62))));
  vec3 coolSky=mix(vec3(.655,.77,.88),vec3(.14,.38,.71),smoothstep(.04,.62,R.y));
  vec3 warmSky=mix(vec3(.59,.56,.68),vec3(.99,.725,.475),warmHeading);
  vec3 sky=mix(coolSky,warmSky,dusk);
  if(uPaintedMode>.5 && uPaintedMode<1.5)sky=samplePaintedDaySky(R,elapsed*.00042);
  ${CitySky.DUSK_SKY_GLSL ? 'else if(uPaintedMode>1.5)sky=samplePaintedDuskSky(R,elapsed*.00042);' : ''}
  sky=mix(sky,vec3(.191,.255,.41),uNightWater);
  float storm=smoothstep(.02,.94,uStorm);
  sky=mix(sky,vec3(.37,.45,.50),storm*.75);
  vec3 bed=mix(vec3(.345,.445,.369),vec3(.078,.28,.29),smoothstep(.05,.90,depth));
  bed=mix(bed,vec3(.15,.226,.184),running*.35);
  bed*=1.+.075*waveA+.048*waveB*max(0.,1.-depth);
  bed=mix(bed,vec3(.125,.146,.200),dusk*.66);
  bed=mix(bed,vec3(.032,.059,.10),uNightWater);
  float waterEdge=smoothstep(.015,.175,depth);
  float coat=mix(.37,.86,fresnel)*mix(.63,1.,waterEdge);
  vec3 s=mix(bed,sky,coat);
  // Broken specular tracks: compressed toward the horizon, not UV-crossed striping.
  float curl=smoothstep(.49,.96,waveB*.64+waveA*.36);
  float skim=smoothstep(.09,.52,f)*curl*(.51+wind*.49);
  s+=mix(vec3(.14,.158,.162),vec3(.22,.137,.063),dusk)*skim*mix(.23,1.12,running)*(1.-storm*.46)*(1.-uNightWater*.67);
  float smallFoam=running*(1.-smoothstep(.014,.12,depth))*smoothstep(.34,.78,sin(p.y*4.2-t*2.5)+waveA*.28);
  s=mix(s,sky,smallFoam*.24);
  gl_FragColor=vec4(decodeColor(s),1.);
  #include <colorspace_fragment>
}
`;

export function createWaterfrontPaint(T, sky) {
  const shared=sky.reflectionUniforms || {};
  const U={
    uFlowTime:{value:0},uStorm:{value:0},uTwilight:{value:.85},uNightWater:{value:0},uPaintedMode:{value:0},
    elapsed:shared.elapsed||{value:0},lofty:shared.lofty||{value:null},horizon:shared.horizon||{value:null},amber:shared.amber||{value:null},
  };
  const mat=new T.ShaderMaterial({uniforms:U,vertexShader:WATER_V,fragmentShader:WATER_F,toneMapped:false,fog:false});
  return {mat,
    update(dt,clock) {
      U.uFlowTime.value=(U.uFlowTime.value+Math.max(0,Math.min(.05,Number(dt)||0)))%3600;
      U.uStorm.value=clock?.weatherRain||0;
      U.uTwilight.value=clock?.sunset||0;
      U.uNightWater.value=clock?.night||0;
      U.uPaintedMode.value=sky.artReady?sky.artMode:0;
    },
    dispose() { mat.dispose(); },
  };
}

function geometry(T,pos,idx,extra=null,colors=null) {
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  if (extra)g.setAttribute('waterBand',new T.Float32BufferAttribute(extra,2));
  if (colors)g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  if (idx)g.setIndex(idx);
  g.computeVertexNormals(); g.computeBoundingSphere();
  return g;
}

export function createCanalWater(T,C,mat) {
  const p=[],d=[],ix=[], xn=10,zn=24;
  const x0=C.x0+.32,x1=C.x1-.32;
  for(let j=0;j<=zn;j++)for(let i=0;i<=xn;i++){
    const a=i/xn, z=C.z0+(C.z1-C.z0)*j/zn;
    p.push(x0+(x1-x0)*a,C.waterY,z);d.push(Math.pow(Math.sin(Math.PI*a),.66),1);
    if(j&&i){
      const v=j*(xn+1)+i;ix.push(v,v-xn-2,v-1,v,v-xn-1,v-xn-2);
    }
  }
  const m=new T.Mesh(geometry(T,p,ix,d),mat);m.name='East Canal - painted sky and northbound current';return m;
}

function makeLakeWater(T,mat) {
  const n=LAKE_CFG.samples, p=[LAKE_CFG.x,LAKE_CFG.waterY,LAKE_CFG.z], d=[1,0], ix=[];
  const bands=[[-.64,.96],[-.27,.82],[-.104,.47],[-.031,.20],[.004,0]];
  bands.forEach(([margin,depth],j)=>{
    for(let i=0;i<n;i++){
      p.push(...lakePoint(TAU*i/n,margin));d.push(depth,0);
      const a=1+j*n+i,b=1+j*n+(i+1)%n;
      if(j)ix.push(a,a-n,b,b,a-n,b-n);else ix.push(0,b,a);
    }
  });
  const water=new T.Mesh(geometry(T,p,ix,d),mat);water.name='East park lake - reflective shallows';return water;
}

const grain=(k)=>.5+.5*Math.sin(k*122.99+Math.sin(k*12.48)*8.92);
function makeLakeGround(T,mat) {
  const n=LAKE_CFG.samples,p=[],c=[],ix=[];
  const C=LAKE_CFG;
  const colors=[0x686c4c,0x82775a,0x9a8968,0x6a744e,0x9a8a6b,0xada08a,0x707a55,0x616d54];
  const stops=[[-.06,-.54],[.00,C.waterY-.008],[.038,-.20],[C.bankSlope,C.bankY],
    [.157,C.bankY],[.241,C.bankY],[.277,C.bankY],[0,C.bankY]];
  const color=new T.Color();
  stops.forEach(([margin,height],j)=>{
    for(let i=0;i<n;i++){
      const angle=TAU*i/n, x=Math.cos(angle),z=Math.sin(angle);
      if(j===stops.length-1){
        const rx=Math.abs(x)<1e-9?Infinity:(x>0?C.east-C.x:C.west-C.x)/x;
        const rz=Math.abs(z)<1e-9?Infinity:(z>0?C.south-C.z:C.north-C.z)/z;
        const ray=Math.min(rx,rz);
        p.push(C.x+ray*x,height,C.z+ray*z);
      }else p.push(...lakePoint(angle,margin,height));
      color.setHex(colors[j]).multiplyScalar(.84+.25*grain(i*.29+j*3.87));
      c.push(color.r,color.g,color.b);
      if(j){const a=j*n+i,b=j*n+(i+1)%n;ix.push(a,a-n,b,b,a-n,b-n);}
    }
  });
  const mesh=new T.Mesh(geometry(T,p,ix,null,c),mat); mesh.name='Lake landscape and gravel loop';mesh.receiveShadow=true;
  return mesh;
}

function makeShoreDetails(T,mat) {
  const pos=[],c=[];
  const R=new T.IcosahedronGeometry(1,0), B=new T.BoxGeometry(1,1,1).toNonIndexed();
  const dummy=new T.Vector3(), color=new T.Color();
  const add=(g,x,y,z,sx,sy,sz,ry,col)=>{
    const p=g.getAttribute('position'),si=Math.sin(ry),co=Math.cos(ry);
    color.setHex(col);
    for(let i=0;i<p.count;i++){
      dummy.set(p.getX(i)*sx,p.getY(i)*sy,p.getZ(i)*sz);
      pos.push(x+co*dummy.x-si*dummy.z,y+dummy.y,z+si*dummy.x+co*dummy.z);
      const v=.80+Math.max(0,p.getY(i))*.20;
      c.push(color.r*v,color.g*v,color.b*v);
    }
  };
  const rocks=[0x888c79,0x6d715e,0x8e8876,0x686b66,0x878c84];
  for(let i=0;i<95;i++){
    const angle=TAU*(i+(grain(i*7.11)-.5)*.64)/95;
    if(grain(i*3.4)<.34)continue;
    const rockSize=.09+.27*grain(i*5.4);
    const [x,y,z]=lakePoint(angle,.006+.073*grain(i*3.12),-.30+.31*grain(i*3.12));
    add(R,x,y,z,rockSize*1.26,rockSize*.79,rockSize,angle+.82,rocks[i%rocks.length]);
  }
  for(let i=0;i<26;i++){
    const angle=TAU*i/26+.03*grain(i+3);
    if(i===11||i===12||i===13||i===14)continue; // sightline across the open western shore
    const [x,y,z]=lakePoint(angle,.04,-.21);
    for(let j=0;j<9;j++){
      const seed=i*19+j, bx=x+(grain(seed+2.13)-.5)*.47,bz=z+(grain(seed+4.14)-.5)*.49;
      const h=.23+grain(seed*11.22)*.54, w=.031+grain(seed*4.9)*.037;
      const lx=(grain(seed*2.71)-.5)*.31,lz=(grain(seed*3.32)-.5)*.31;
      const shape=[bx-w,y,bz,bx+w,y,bz,bx+lx,y+h,bz+lz,
        bx,y,bz-w,bx,y,bz+w,bx+lx,y+h,bz+lz];
      pos.push(...shape);
      color.setHex(j%3===0?0x9f9a54:j%3===1?0x657b40:0x879355);
      for(let v=0;v<6;v++)c.push(color.r,color.g,color.b);
    }
  }
  for(const a of [1.05,2.54,3.83,5.55]){
    const [x,y,z]=lakePoint(a,.134,LAKE_CFG.bankY);
    const ry=a+Math.PI/2,dx=Math.cos(ry),dz=Math.sin(ry);
    for(const d of [-.69,.69])add(B,x+dx*d,y+.22,z+dz*d,.12,.44,.33,ry,0x45494b);
    for(const d of [-.14,0,.14])add(B,x-dz*d,y+.48,z+dx*d,1.72,.058,.112,ry,0x896a50);
    for(const h of [.67,.81])add(B,x-dz*.19,y+h,z+dx*.19,1.72,.13,.061,ry,0x855e43);
  }
  add(B,34.82,.53,-7.46,.075,1.07,.075,0,0x5d6057);
  add(B,22.4,.62,-7.91,.075,1.08,.075,0,0x5d6057);
  B.dispose();R.dispose();
  const mesh=new T.Mesh(geometry(T,pos,null,null,c),mat);mesh.name='Lake rocks, reed beds and weathered park benches';mesh.receiveShadow=true;return mesh;
}

function makeParkPathSign(T) {
  const canvas=document.createElement('canvas');canvas.width=512;canvas.height=256;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#484d41'; ctx.fillRect(0,0,512,256);
  ctx.fillStyle='#1e3e3a'; ctx.fillRect(12,12,488,232);
  ctx.strokeStyle='#dfd6ab';ctx.lineWidth=3;ctx.strokeRect(25,25,462,206);
  ctx.fillStyle='#f6e8c8';ctx.textAlign='center';
  ctx.font='bold 40px sans-serif';ctx.fillText('東の湖公園　→',256,103);
  ctx.font='bold 28px sans-serif';ctx.fillText('EAST LAKE PARK',256,158);
  ctx.font='19px sans-serif';ctx.fillText('PUMP-UP CITY WATERFRONT',256,195);
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;
  const mat=new T.MeshBasicMaterial({map,side:T.DoubleSide});
  const geo=new T.PlaneGeometry(1.12,.56);
  const sign=new T.Mesh(geo,mat);
  sign.name='Wayfinding sign: East Lake Park';sign.position.set(34.82,1.3,-7.44);sign.rotation.y=-.69;
  return {sign,dispose(){geo.dispose();mat.dispose();map.dispose();}};
}

// Post-Apoc's world-space terrain dapple, restricted to a single bank pocket.
function addBenchDapple(T,mat){
  const U={amount:{value:0},sun:{value:new T.Vector3(-.74,.25,-.62).normalize()}};
  const motion=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches?0:1;
  const old=mat.onBeforeCompile,key=mat.customProgramCacheKey();
  mat.onBeforeCompile=(prog,renderer)=>{
    old.call(mat,prog,renderer);
    prog.uniforms.uBenchDapple=U.amount;prog.uniforms.uBenchSun=U.sun;
    prog.fragmentShader=prog.fragmentShader.replace('#include <common>',
       '#include <common>\nuniform float uBenchDapple;\nuniform vec3 uBenchSun;');
    prog.fragmentShader=prog.fragmentShader.replace('#include <tonemapping_fragment>',`
      if(uBenchDapple>.002){
        vec2 ray=normalize(uBenchSun.xz);
        vec2 xy=vV2WPos.xz-(vec2(40.68,-11.54)-uBenchSun.xz*mix(1.23,2.6,1.0-smoothstep(.23,.63,uBenchSun.y)));
        vec2 p=vec2(dot(xy,ray),dot(xy,vec2(-ray.y,ray.x)));
        float edge=dot(p/vec2(1.82,1.23),p/vec2(1.82,1.23));
        if(edge<1.0){
          float soft=(1.0-smoothstep(.25,.99,edge))*uBenchDapple;
          vec2 a=p*vec2(1.0,1.22);
          float t=uV2ArtTime*.32*${motion.toFixed(1)};
          a+=vec2(sin(a.y*4.1+t),sin(a.x*3.8-t*.7))*.103;
          float curl=sin(a.x*9.10+a.y*1.53+t*.32)
              +sin(a.y*9.75-a.x*5.3+t*.41)*.85
              +sin(dot(a,vec2(14.9,11.8))-t*.29)*.41;
          float bleed=max(.10,fwidth(curl)*.68);
          float variation=sin(a.x*3.45+a.y*5.62)*.36;
          float open=smoothstep(.77-bleed+variation,1.16+bleed+variation,curl);
          // Do not put bright gaps back over the opaque trunk's own shadow.
          vec2 away=vV2WPos.xz-vec2(40.3,-12.0);
          float across=abs(dot(away,vec2(-ray.y,ray.x))),down=dot(away,-ray);
          float bole=smoothstep(.0,.32,down)*(1.0-smoothstep(3.5,5.1,down));
          open*=1.0-bole*(1.0-smoothstep(.15,.29,across));
          vec3 warm=mix(vec3(.60,.58,.39),vec3(.64,.38,.13),1.0-smoothstep(.25,.72,uBenchSun.y));
          gl_FragColor.rgb=mix(gl_FragColor.rgb,gl_FragColor.rgb*vec3(.86,.90,.99),soft*.67);
          gl_FragColor.rgb+=warm*open*soft*.027;
        }
      }
      #include <tonemapping_fragment>`);
  };
  mat.customProgramCacheKey=()=>key+'|lake-bench-dapple-v1';
  mat.needsUpdate=true;
  return U;
}

// Adapt the old forest's soft additive shafts to one local canopy gap.
// Camera-facing ribbons are still anchored in 3D and depth-tested by the scene.
function addCanopyShafts(T, parent, dapple){
  const pos=[], uv=[], params=[], idx=[];
  const rays=[
    [40.24,3.17,-12.24, .47,.86,6.00],
    [39.81,2.88,-12.24, .29,.57,5.05],
  ];
  for(const [x,y,z,width,strength,length] of rays){
    const k=pos.length/3;
    for(const [u,v] of [[0,0],[1,0],[0,1],[1,1]]){
      pos.push(x,y,z);uv.push(u,v);params.push(width,strength,length);
    }
    idx.push(k,k+2,k+1,k+1,k+2,k+3);
  }
  const geometry=new T.BufferGeometry();
  geometry.setIndex(idx);
  geometry.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geometry.setAttribute('aBeam',new T.Float32BufferAttribute(params,3));
  const u={sun:dapple.sun,amount:{value:0},time:{value:0},dusk:{value:0}};
  const mat=new T.ShaderMaterial({
    uniforms:u,transparent:true,side:T.DoubleSide,depthWrite:false,depthTest:true,
    blending:T.AdditiveBlending,toneMapped:false,
    vertexShader:`
      attribute vec3 aBeam;
      uniform vec3 sun;
      varying vec2 vBeam;
      varying vec2 vPower;
      void main(){
        vec3 top=(modelMatrix*vec4(position,1.0)).xyz;
        vec3 dir=-normalize(sun);
        float len=min(aBeam.z,(top.y-.065)/max(.16,-dir.y));
        vec3 p=top+dir*(uv.y*len);
        vec3 gaze=normalize(cameraPosition-p);
        vec3 n=cross(dir,gaze);
        float edge=length(n);
        vec3 across=n/max(.001,edge);
        p+=across*(uv.x-.5)*aBeam.x*(.77+.64*uv.y);
        vPower=vec2(aBeam.y,smoothstep(.08,.42,edge));
        vBeam=uv;
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.0);
      }
    `,
    fragmentShader:`
      uniform float amount,time,dusk;
      varying vec2 vBeam;
      varying vec2 vPower;
      void main(){
        float d=abs(vBeam.x-.5)*2.0;
        float side=(1.0-smoothstep(.1,.99,d));
        side*=side;
        float ends=smoothstep(.005,.165,vBeam.y)*(1.0-smoothstep(.48,1.0,vBeam.y));
        float bands=.88+.086*sin(9.0*vBeam.y-11.0*vBeam.x+.51*time)
                        +.034*cos(18.0*vBeam.x+5.0*vBeam.y-.37*time);
        float alpha=min(.23,amount*side*ends*bands*vPower.x*vPower.y*.335);
        if(alpha<.003)discard;
        vec3 c=mix(vec3(.84,.86,.64),vec3(.98,.69,.37),dusk);
        gl_FragColor=vec4(c,alpha);
        #include <colorspace_fragment>
      }
    `,
  });
  const mesh=new T.Mesh(geometry,mat);
  mesh.name='East lake canopy gap sun streaks';mesh.frustumCulled=false;mesh.renderOrder=12;mesh.visible=false;
  parent.add(mesh);
  const meshLook=new T.Vector3(42.0,1.6,-10.9);
  const still=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
  return {get strength(){return u.amount.value;},
    update(camera,clock,elapsed,enabled){
      const range=camera?.position?.distanceToSquared?.(meshLook)??Infinity;
      const gate=range>=576?0:1-Math.max(0,Math.min(1,(range-256)/320));
      const storm=Math.max(0,Math.min(1,clock?.weatherRain??0));
      const twilight=clock?.sunset??0;
      u.dusk.value=Math.max(0,Math.min(1,twilight));
      u.amount.value=enabled&&((clock?.night??0)<.45)?gate*(1-storm)**2*(.68+u.dusk.value*.32):0;
      u.time.value=still?0:elapsed;
      mesh.visible=u.amount.value>.016;
    },
    dispose(){mesh.removeFromParent();geometry.dispose();mat.dispose();}
  };
}

export function createCityLake(T,scene,uniforms,waterMaterial) {
  const group=new T.Group();group.name='East Lake Park';
  const groundMat=applyWorldV2Painterly(new T.MeshStandardMaterial({vertexColors:true,roughness:.92}),uniforms,{tag:'lake-shore',rimScale:.31});
  const dapple=addBenchDapple(T,groundMat);
  const shafts=addCanopyShafts(T,group,dapple);
  const detailMat=applyWorldV2Painterly(new T.MeshStandardMaterial({vertexColors:true,roughness:.91,side:T.DoubleSide}),uniforms,{tag:'lake-props',rimScale:.45});
  const water=makeLakeWater(T,waterMaterial),ground=makeLakeGround(T,groundMat),details=makeShoreDetails(T,detailMat), sign=makeParkPathSign(T);
  const pathGeo=new T.PlaneGeometry(6.5,3.5);
  const path=new T.Mesh(pathGeo,groundMat.clone());path.material.vertexColors=false;path.material.color.setHex(0xa3957c);
  path.name='Footbridge to lake path';path.rotateX(-Math.PI/2);path.position.set(35.55,.042,-5.75);path.receiveShadow=true;
  // Play-space on the previously empty east bank, not an isolated display plane.
  const bankGeo=new T.PlaneGeometry(6.6,43);
  const bankMat=path.material.clone();bankMat.color.setHex(0x7f895f);
  const bank=new T.Mesh(bankGeo,bankMat);bank.rotateX(-Math.PI/2);bank.position.set(35.0,.038,-2.5);bank.receiveShadow=true;
  const bridgeSign=sign.sign.clone();bridgeSign.position.set(22.4,1.36,-7.91);bridgeSign.rotation.y=-.37;
  bridgeSign.name='East Lake Park sign before bridge';
  group.add(water,ground,details,bank,path,sign.sign,bridgeSign);
  const trees=createStylizedTrees(T,group,uniforms,[
    {id:'lake_west',x:40.3,y:.04,z:-12.0,rotY:.99,scale:.89},
    {id:'lake_north_a',x:47.0,y:.04,z:-15.3,rotY:2.2,scale:.76},
    {id:'lake_north_b',x:60.2,y:.04,z:-17.1,rotY:5.2,scale:1.09},
    {id:'lake_east_a',x:72.7,y:.04,z:-9.5,rotY:4.2,scale:.84},
    {id:'lake_east_b',x:73.9,y:.04,z:1.2,rotY:2.9,scale:1.11},
    {id:'lake_south_a',x:63.7,y:.04,z:11.1,rotY:2.5,scale:.91},
    {id:'lake_south_b',x:50.0,y:.04,z:10.8,rotY:4.1,scale:.85},
  ]);
  scene.add(group);
  return {group,water,trees,get dappleAmount(){return dapple.amount.value;},get shaftStrength(){return shafts.strength;},
    update(camera,player,clock,sun,enabled=true) {
      const day=(clock?.night??0)<.45;
      dapple.amount.value=!enabled||!day?0:(1-Math.min(1,clock?.weatherRain??0))*.86;
      if(sun)dapple.sun.value.copy(sun.position).sub(sun.target.position).normalize();
      shafts.update(camera,clock,uniforms.uTime.value,enabled);
      // Budget the new district out when it's too distant to appreciably see.
      group.visible=Math.max(camera?.position.x ?? -Infinity,player?.x ?? -Infinity)>12;
    },
    dispose(){
      group.removeFromParent();sign.dispose();trees?.dispose();shafts.dispose();
      water.geometry.dispose();ground.geometry.dispose();details.geometry.dispose();pathGeo.dispose();bankGeo.dispose();
      groundMat.dispose();detailMat.dispose();path.material.dispose();bankMat.dispose();
    },
  };
}
