
export const SKY_ART_BYTES=489582;
const ASSET_DIR=new URL('../../assets/sky/',import.meta.url);
const cloudName=['lofty-bank.webp','horizon-bank.webp','amber-front.webp'];
const VERT='varying vec3 vSkyRay; void main(){vSkyRay=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}';
export const DAY_SKY_GLSL=/* glsl */ `  float mirror(float u){return abs(2.0*fract(u)-1.0)*.87+.065;}
  float luma(vec3 c){return dot(c,vec3(.24,.64,.12));}
vec3 samplePaintedDaySky(vec3 d,float drift){
    float e=d.y,a=atan(d.x,-d.z)/TAU;
    vec3 C;
      vec3 low=vec3(.675,.815,.944), blue=vec3(.095,.34,.719), zenith=vec3(.040,.13,.47);
      C=mix(low,blue,smoothstep(-.034,.244,e));
      C=mix(C,zenith,smoothstep(.115,.82,e));
      float bankX=mirror(a*2.0+.31+drift*.42);
      vec4 farCloud=texture2D(horizon,vec2(bankX,1.0-clamp(.695-e*1.75,0.0,1.0)));
      vec4 tower=texture2D(lofty,vec2(mirror(a+.76-drift),1.0-clamp(.595-e*1.23+.018*sin(18.0*a+.45),0.0,1.0)));
      float towerLift=smoothstep(.29,.78,luma(tower.rgb));
      vec2 q=vec2(a*42.0,e*34.0);
      float softNoise=sin(q.x+sin(q.y*1.26))*cos(q.y+sin(q.x*1.4));
      float fineCloud=sin(q.x*4.2+q.y*2.8)*sin(q.y*3.9-q.x*1.4);
      float opacity=tower.a*(.94+softNoise*.06);
      float wick=smoothstep(.08,.56,opacity)*(1.0-smoothstep(.68,.98,opacity));
      vec3 ivory=vec3(.967,.962,.933);
      vec3 distant=mix(vec3(.47,.584,.72),ivory,smoothstep(.34,.83,luma(farCloud.rgb)));
      vec3 tall=mix(vec3(.35,.465,.625),ivory,clamp(towerLift+softNoise*.079+fineCloud*.023,0.,1.));
      tall=mix(tall,vec3(.922,.929,.935),wick*.23);
      float atmospheric=1.0-smoothstep(.024,.31,e);
      tall=mix(tall,vec3(.67,.752,.855),atmospheric*.31);
      float lowEdge=smoothstep(-.09,-.014,e);
      float bankWeight=(.68+.23*cos(TAU*(a*3.0+.04)))*lowEdge;
      float towerWeight=(.76+.20*cos(TAU*(a*2.0+.025)))*lowEdge;
      C=mix(C,distant,farCloud.a*bankWeight);
      C=mix(C,tall,smoothstep(.045,.95,opacity)*towerWeight);
      float glint=smoothstep(.91,1.0,dot(d,normalize(vec3(.38,.33,-.84))))*.08;
      C=mix(C,vec3(1.,.975,.84),glint);
    return C;
  }`;
// One sun vector for the evening sky, warm air, street lighting and puddles.
export const DUSK_SUN=Object.freeze([-.74,.25,-.62]);
export const DUSK_SUN_GLSL=`
vec3 mdDuskSun(){return normalize(vec3(${DUSK_SUN.join(',')}));}
float mdDuskForward(vec3 d){return max(0.0,dot(d,mdDuskSun()));}
`;
export const DUSK_SKY_GLSL=`
${DUSK_SUN_GLSL}
vec3 samplePaintedDuskSky(vec3 d,float drift){
  float e=d.y,a=atan(d.x,-d.z)/TAU;
  float forward=mdDuskForward(d);
  float horizon=1.0-smoothstep(.02,.55,e);
  float nearSun=smoothstep(.66,.997,forward);
  vec3 C=mix(vec3(.325,.32,.495),vec3(.78,.60,.61),horizon);
  C=mix(C,vec3(.997,.807,.631),nearSun*horizon*.82);
  vec4 bank=texture2D(amber,vec2(mirror(a*2.0+.56+drift*.50),1.0-clamp(.57-e*.99,0.0,1.0)));
  float pulse=sin(31.0*a+24.0*e)*sin(11.0*a-16.0*e);
  float crest=clamp(smoothstep(.25,.85,luma(bank.rgb))+pulse*.048,0.0,1.0);
  vec3 cloudShade=mix(vec3(.49,.402,.53),vec3(.665,.475,.478),nearSun);
  vec3 cloudLight=mix(vec3(.92,.668,.578),vec3(1.,.823,.629),nearSun);
  C=mix(C,mix(cloudShade,cloudLight,crest),bank.a*.66*smoothstep(-.066,-.014,e));
  // Tapered long veil and an overlapping soft solar glow, entirely world aligned.
  float heightD=e-mdDuskSun().y;
  float wave=.69+.16*sin(a*29.0+e*51.0)+.15*sin(a*13.0-e*43.0);
  float warmVeil=(1.0-smoothstep(.018,.26,abs(heightD+.09+.035*pulse)))
    *smoothstep(.54,.977,forward);
  C=mix(C,vec3(1.,.838,.652),warmVeil*.61*wave);
  float threadHeight=e-.165-.038*sin(a*17.0+.4)-.009*sin(a*73.0-e*11.0);
  float thread=(1.0-smoothstep(.020,.107,abs(threadHeight)))
    *smoothstep(.63,.982,forward);
  C=mix(C,vec3(.985,.742,.563),thread*.29*(.73+.27*sin(65.0*a+e*33.0)));
  C=mix(C,vec3(1.0,.851,.645),smoothstep(.91,.994,forward)*.74);
  C=mix(C,vec3(1.0,.941,.788),smoothstep(.972,.9995,forward)*.83);
  C=mix(C,vec3(1.0,.989,.909),smoothstep(.994,.99999,forward)*.80);
  return mix(C,vec3(1.,.999,.961),smoothstep(.99961,.99989,forward));
}
`;
const FRAG=/* glsl */ `
  varying vec3 vSkyRay;
  uniform float mode,elapsed,rain;
  uniform sampler2D lofty,horizon,amber;
  const float TAU=6.2831853;
  vec3 toLinear(vec3 c){
    c=clamp(c,0.0,1.0);
    return mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(vec3(.04045),c));
  }
${DAY_SKY_GLSL}
${DUSK_SKY_GLSL}
  void main(){
    vec3 d=normalize(vSkyRay);
    float e=d.y,a=atan(d.x,-d.z)/TAU;
    float drift=elapsed*.00042;
    vec3 C;
    if(mode<1.5){
      C=samplePaintedDaySky(d,drift);
    }else{
      C=samplePaintedDuskSky(d,drift);
    }
    float storm=smoothstep(.025,1.0,rain);
    float density=.50+.36*smoothstep(.05,.55,e);
    vec3 stormTint=mix(vec3(.54,.62,.67),vec3(.14,.20,.28),density);
    C=mix(C,stormTint+vec3(.12)*luma(C),storm*.88);
    gl_FragColor=vec4(toLinear(C),1.0);
    #include <colorspace_fragment>
  }
`;
export function selectSkyArt(clock){
  if((Number(clock?.night)||0)>.50)return 0;
  const preset=clock?.moodOverride??clock?.preset;
  if(preset==='afternoon')return 1;
  if(preset==='evening')return 2;
  return 0;
}
export function createSkyArt(T){
  const U={mode:{value:0},elapsed:{value:0},rain:{value:0},lofty:{value:null},horizon:{value:null},amber:{value:null}};
  // Portrait and landscape use the same world-aligned artwork. No screen overlay.
  const mat=new T.ShaderMaterial({name:'Pump-Up expressive sky',uniforms:U,vertexShader:VERT,fragmentShader:FRAG,side:T.BackSide,depthWrite:false,fog:false,toneMapped:false});
  let ready=false,disposed=false;
  const textures=[];
  const still=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches===true;
  const loader=new T.TextureLoader();
  Promise.all(cloudName.map((n)=>loader.loadAsync(new URL(n,ASSET_DIR).href).then(tex=>{
    if(disposed){tex.dispose();return null;}
    textures.push(tex);
    const img=tex.image;
    // Release the browser image after resizing the uploaded source for WebGL2.
    // No offscreen render pass, no texture decode per frame.
    const baked=document.createElement('canvas');
    baked.width=1280;
    baked.height=n==='amber-front.webp'?640:512;
    const ctx=baked.getContext('2d');
    if(ctx&&img?.width){
      ctx.imageSmoothingQuality='high';ctx.drawImage(img,0,0,baked.width,baked.height);tex.image=baked;
    }
    tex.colorSpace=T.NoColorSpace;tex.wrapS=T.ClampToEdgeWrapping;tex.wrapT=T.ClampToEdgeWrapping;
    tex.generateMipmaps=false;tex.minFilter=T.LinearFilter;tex.magFilter=T.LinearFilter;tex.needsUpdate=true;
    return tex;
  }))).then(([a,b,c])=>{
    if(disposed||!(a&&b&&c))return;
    U.lofty.value=a;U.horizon.value=b;U.amber.value=c;ready=true;
  }).catch(err=>{if(!disposed)console.warn('Sky art texture unavailable; retaining original sky.',err);});
  return {mat,reflectionUniforms:{lofty:U.lofty,horizon:U.horizon,amber:U.amber,skyArtMode:U.mode,elapsed:U.elapsed}, get ready(){return ready;},
    update(dt,clock,frozenTime=null){
      U.elapsed.value=Number.isFinite(frozenTime)?frozenTime:(U.elapsed.value+(still?0:Math.max(0,Math.min(.08,dt||0))))%86400;
      U.mode.value=ready?selectSkyArt(clock):0;
      U.rain.value=Math.max(0,Math.min(1,Number(clock?.weatherRain)||0));
      return U.mode.value;
    },
    dispose(){disposed=true;mat.dispose();for(const tex of textures)tex.dispose();}
  };
}
