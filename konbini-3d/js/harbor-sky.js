// Metal Tank field sky, from iron-harbor/03_field/material.js (823b5f36).
// Preserve its background shader, procedural grain, colors and night painting.
import * as T from '../vendor/r188/three.module.min.js';
export const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
export const lerp=(a,b,f)=>a+(b-a)*f;
export function smooth(a,b,x){let f=clamp((x-a)/(b-a));return f*f*(3-2*f)}
export function rng(seed){return ()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)}
const safe=(n,fallback=0)=>Number.isFinite(n)?n:fallback;
const smooth01=(n)=>{const t=clamp(n,0,1);return t*t*(3-2*t);};
export function lightingAt(hour){
  const h=((safe(hour,12)%24)+24)%24;
  const day=h<5.3||h>=20.2?0:h<7.2?smooth01((h-5.3)/1.9):h<17.1?1:1-smooth01((h-17.1)/3.1);
  return {hour:h,day,night:1-day,twilight:4*day*(1-day)};
}

// Packed procedural texture: R = drifting cumulus, G = cut stone & strata,
// B = particulate/microgeometry, A = salt crust. Continuous wrap, native mipmaps.
function grainTexture(){
  const n=384,r=rng(198523),src=Float32Array.from({length:256*256},()=>r());
  const q=(x,y)=>src[((y&255)<<8)+(x&255)];
  function sample(x,y,f){
    let vx=x*f,vy=y*f;const a=Math.floor(vx),b=Math.floor(vy),c=(a+1)%f,d=(b+1)%f;
    vx-=a;vy-=b;const u=vx*vx*(3-2*vx),v=vy*vy*(3-2*vy);
    return lerp(lerp(q(a,b),q(c,b),u),lerp(q(a,d),q(c,d),u),v);
  }
  const pixels=new Uint8Array(n*n*4);
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const k=(i+j*n)*4,x=i/n,y=j/n;
    const a=sample(x,y,4),b=sample(x,y,8),c=sample(x,y,16),d=sample(x,y,32),e=sample(x,y,64),f=sample(x,y,128),g=r();
    const clouds=.38*a+.24*b+.16*c+.108*d+.065*e+.033*f+.014*g;
    const rock=.08*a+.13*b+.22*c+.18*d+.16*e+.14*f+.09*g;
    let nearest=10,second=10;
    const xx=x*22+(d-.5)*.28+(e-.5)*.16+(f-.5)*.09,yy=y*22+(c-.5)*.34+(d-.5)*.24+(f-.5)*.09;
    for(let h=-1;h<=1;h++)for(let m=-1;m<=1;m++){
      const ix=Math.floor(xx)+h,iy=Math.floor(yy)+m,sx=(ix+22)%22,sy=(iy+22)%22;
      const dx=ix+.13+q(sx+24,sy)*.74-xx,dy=iy+.13+q(sx,sy+49)*.74-yy;
      const v=dx*dx+dy*dy;
      if(v<nearest){second=nearest;nearest=v}else if(v<second)second=v;
    }
    pixels[k]=Math.round(255*clouds);pixels[k+1]=Math.round(255*rock);
    pixels[k+2]=Math.round(255*(g*.69+e*.09+f*.22));
    pixels[k+3]=Math.round(255*clamp((second-nearest)*11));
  }
  const tex=new T.DataTexture(pixels,n,n,T.RGBAFormat);
  tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.generateMipmaps=true;
  tex.minFilter=T.LinearMipmapLinearFilter;tex.magFilter=T.LinearFilter;tex.anisotropy=2;
  tex.needsUpdate=true;return tex;
}
const common=`
uniform sampler2D grain;
uniform vec3 sunVector, sunColor, skyTop, skyLow, mistColor, shadeColor;
uniform float daylight, clock, density, thermal, twilight, deepNight;
uniform float tideDawn, tideDusk; // private twilight prototype weights (0 at day, night, infrared)
float sat(float x){return clamp(x,0.,1.);}
vec3 haze(vec3 c,float dist,float height){
  float fog=1.-exp(-density*density*dist*dist);
  float dust=(1.-exp(-dist*.0048))*(.55*exp(-.035*max(0.,height))+.08);
  vec3 air=mix(mistColor,skyLow,clamp(height/265.,0.,.68));
  air*=mix(1.,.30,deepNight); // terrestrial haze; do not dim the sky dome
  return mix(c,air,sat(fog+dust*(1.-fog)*.7));
}
vec3 illumination(vec3 n){
  float lit=max(dot(n,sunVector),0.);
  float amb=.43+.57*sat(n.y*.67+.47);
  // Under the painted sky the ruins absorb almost all indirect light.
  return shadeColor*amb*mix(1.,.135,deepNight)+sunColor*(lit*.85+.045)*mix(1.,.21,deepNight);
}
`;
const skyV=`
varying vec3 ray;
varying vec2 domeUV;
void main(){ ray=position; domeUV=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_Position.z=gl_Position.w*.99999; }
`;
const skyF=common+`
varying vec3 ray;
varying vec2 domeUV;
uniform sampler2D nightPaint;
uniform float nightPaintReady;
void main(){
  vec3 dir=normalize(ray);
  float a=max(.0,dir.y),sun=max(0.,dot(dir,sunVector));
  float light=smoothstep(.035,.37,a);
  vec3 col=mix(skyLow,skyTop,pow(sat(a*2.96),.70));
  vec2 uv=dir.xz/(.12+a);
  vec4 w=texture2D(grain,uv*.069+vec2(.095+clock*.00042,-.04));
  float lower=texture2D(grain,uv*.131+vec2(.43,clock*.00038)).r;
  vec4 thin=texture2D(grain,uv*vec2(.095,.037)+vec2(-clock*.0003,.82));
  float vapour=.7*w.r+.3*lower+(thin.g-.45)*.25;
  float cover=smoothstep(.437,.624,vapour)*smoothstep(.052,.238,a);
  vec3 clouds=mix(mistColor*.71,skyLow*1.18,smoothstep(.50,.82,vapour+thin.g*.13));
  col=mix(col,clouds,cover*.91);
  col=mix(col,skyLow,.26*smoothstep(.49,.77,thin.r)*light);
  col+=sunColor*(pow(sun,7.)*.09+pow(sun,86.)*.35+pow(sun,940.)*.78)*(.94-.67*cover);
  float disk=smoothstep(.99974,.99987,sun);
  col=mix(col,vec3(1.2,1.1,.94),disk*(.87-.72*cover)*daylight);
  if(tideDawn+tideDusk>.0001){
    // Private twilight prototype: a painted dawn and dusk, not an astronomy
    // model. Both layers follow the same sunVector as the water glint below,
    // and the whole block is skipped whenever both weights are zero.
    float sunUp=max(sun,0.),sunNear=sunUp*sunUp;
    if(tideDawn>.0001){
      // Morning: peach-gold stays close to the sun; a cooler blue-violet is
      // added only to the surrounding upper dome and away from that core.
      vec3 paleGold=vec3(1.,.78,.42),coolBlue=vec3(.42,.47,.88);
      float dg=(a-.06)/.085;float lowGold=exp(-dg*dg);
      col=mix(col,coolBlue,sat(tideDawn*(.56*smoothstep(.03,.60,a)+.10*(1.-sunNear))*(1.-.45*sunNear))*(1.-cover*.45));
      col=mix(col,paleGold,sat(tideDawn*lowGold*(.52+.44*sunNear)*(1.-cover*.45)));
      col+=paleGold*tideDawn*(.24*pow(sunUp,26.)+.20*pow(sunUp,140.))*(1.-cover*.55);
    }
    if(tideDusk>.0001){
      // Evening: copper, amber and purple ribbons stretched across the sky.
      vec3 copper=vec3(.62,.16,.055),amber=vec3(1.,.46,.12),purple=vec3(.30,.10,.45);
      vec3 flatSun=normalize(vec3(sunVector.x,1e-4,sunVector.z));
      float side=dot(normalize(vec3(dir.x,1e-4,dir.z)),vec3(-flatSun.z,0.,flatSun.x));
      vec4 ribbon=texture2D(grain,vec2(side*.085+.13+clock*.00011,a*1.9+.21));
      vec4 ribbon2=texture2D(grain,vec2(side*.31-.2,a*4.6+.57));
      float weave=ribbon.r*.62+ribbon2.g*.38;
      float d1=(a-.075-(weave-.5)*.055)/.052,d2=(a-.185-(weave-.5)*.07)/.060,d3=(a-.33-(weave-.5)*.075)/.085;
      float belt=exp(-d1*d1),band=exp(-d2*d2),high=exp(-d3*d3);
      float spread=sat(.26+.74*sunNear);
      float tear=smoothstep(.38,.63,weave*.57+ribbon2.b*.43);
      col=mix(col,purple,sat(tideDusk*(high*.78+band*.46)*spread*(1.-cover*.4)));
      col=mix(col,copper,sat(tideDusk*belt*(.58+.42*spread)*(1.-cover*.4)));
      col+=amber*tideDusk*(band*spread*(.22+.30*tear)+belt*spread*(.15+.22*smoothstep(.5,.72,weave)))*(1.-cover*.5);
    }
  }
  if(daylight<.36&&thermal<.5&&nightPaintReady>.5&&a>.012){
    // Painted dispersion is a background-only layer, occluded by cloud and
    // by the scene depth. It must not modify any lamp, shade, fog or water.
    float night=(1.-smoothstep(.025,.36,daylight))*smoothstep(.016,.108,a);
    vec3 paint=texture2D(nightPaint,vec2(domeUV.x,(1.-domeUV.y)*2.)).rgb;
    col+=paint*paint*night*(1.-cover*.62)*1.07;
  }else if(daylight<.46&&(nightPaintReady<.5||thermal>=.5)){
    // Keep the original thermal view and fall back on an offline load failure.
    vec2 cell=floor(uv*101.);
    float star=fract(sin(dot(mod(cell,171.),vec2(127.1,311.7)))*43758.5453);
    col+=step(.9977,star)*light*(1.-cover)*.26;
  }
  gl_FragColor=vec4(col,1.);
  #include <colorspace_fragment>
}
`;

const wrap=value=>({value});
// The single solar direction shared by the sky dome, the ground shadows, the
// water glint and the twilight prototype. Kept as a pure function for tests.
export function sunVectorAt(hour,out){
  const theta=(hour-12)*Math.PI/12;
  return out.set(-Math.sin(theta),.29+.59*Math.max(0,Math.cos(theta)),.26+.4*Math.cos(theta)).normalize();
}
// Candidate B: while the existing twilight weights are active, lower only the
// elevation of that same solar vector. Its horizontal azimuth is preserved,
// and the legacy vector comes back untouched whenever both weights are zero
// (full day, full night, infrared and scenes without the field clock).
const PEAK_TIDE=.88; // maximum weight returned by twilightGauge()
const MORNING_PEAK_HOUR=6.25,EVENING_PEAK_HOUR=18.65;
const MORNING_PEAK_ELEV=12.55*Math.PI/180,EVENING_PEAK_ELEV=10.5*Math.PI/180;
function peakElevationDrop(hour,target){
  const probe=new T.Vector3();sunVectorAt(hour,probe);
  return Math.asin(probe.y)-target;
}
const MORNING_DROP=peakElevationDrop(MORNING_PEAK_HOUR,MORNING_PEAK_ELEV);
const EVENING_DROP=peakElevationDrop(EVENING_PEAK_HOUR,EVENING_PEAK_ELEV);
export function lowerTwilightSun(out,tide){
  const dawn=clamp(tide?.dawn??0),dusk=clamp(tide?.dusk??0),sum=dawn+dusk;
  if(sum<=.0001)return out;
  const horizontal=Math.hypot(out.x,out.z);
  if(horizontal<1e-6)return out;
  const weight=clamp(sum/PEAK_TIDE);
  const drop=weight*(dawn>=dusk?MORNING_DROP:EVENING_DROP);
  const elevation=Math.max(.001,Math.atan2(out.y,horizontal)-drop);
  const scale=Math.cos(elevation)/horizontal;
  out.x*=scale;out.z*=scale;out.y=Math.sin(elevation);
  return out;
}
export function twilightSunVectorAt(hour,out,tide){
  sunVectorAt(hour,out);
  return lowerTwilightSun(out,tide);
}
// Private twilight-water prototype gauge. Dawn (morning) and dusk (evening)
// are the same smooth curve, visible only while the day is fading in or out:
// exactly zero through the full-day band, the full-night band, the thermal
// view and any scene whose day record is not the field state (open basin).
export function twilightGauge(s){
  if(!s||s.thermal||!Object.prototype.hasOwnProperty.call(s,'fixedHour'))return {dawn:0,dusk:0};
  const {hour,day,twilight}=lightingAt(s.hour);
  const amount=twilight*.88*smooth(.035,.26,day);
  return {dawn:hour<12?amount:0,dusk:hour>=12?amount:0};
}

const HOURS = {morning: 6.25, noon: 12, evening: 18.65, night: 22};

export function createHarborSky() {
  const grain = grainTexture();
  const dir = new T.Vector3(), temp = new T.Color();
  const uniforms = {
    grain: wrap(grain), sunVector: wrap(dir), sunColor: wrap(new T.Color()),
    skyTop: wrap(new T.Color()), skyLow: wrap(new T.Color()),
    mistColor: wrap(new T.Color()), shadeColor: wrap(new T.Color()),
    daylight: wrap(1), deepNight: wrap(0), density: wrap(.00139),
    clock: wrap(0), thermal: wrap(0), twilight: wrap(0),
    tideDawn: wrap(0), tideDusk: wrap(0),
    nightPaint: wrap(null), nightPaintReady: wrap(0),
  };
  const mat = new T.ShaderMaterial({uniforms,vertexShader:skyV,fragmentShader:skyF,depthWrite:false,side:T.BackSide});
  const mesh = new T.Mesh(new T.SphereGeometry(1230,34,20),mat);
  mesh.frustumCulled = false;
  mesh.name = 'Metal Tank field sky';
  mesh.renderOrder = -500;
  let disposed = false;
  const nightTexture = new T.TextureLoader().load(
    new URL('../assets/textures/harbor-painted-night-sky.webp', import.meta.url).href,
    tex => {
      if (disposed) {tex.dispose(); return;}
      tex.flipY=false; tex.wrapS=T.RepeatWrapping;
      tex.minFilter=T.LinearMipmapLinearFilter; tex.needsUpdate=true;
      uniforms.nightPaint.value=tex; uniforms.nightPaintReady.value=1;
    }, undefined, () => {}
  );
  function ramp(key,dark,day,dusk,light,f) {
    return uniforms[key].value.setHex(dark).lerp(temp.setHex(day),light).lerp(temp.setHex(dusk),f);
  }
  function setPreset(id) {
    const {hour,day,twilight}=lightingAt(HOURS[id] ?? HOURS.evening), t=twilight*.88;
    uniforms.daylight.value=day;
    uniforms.twilight.value=twilight;
    uniforms.deepNight.value=hour>=20.2?smooth(20.2,22.,hour):1.-smooth(3.8,5.3,hour);
    const tide=twilightGauge({hour,fixedHour:null});
    uniforms.tideDawn.value=tide.dawn;
    uniforms.tideDusk.value=tide.dusk;
    twilightSunVectorAt(hour,dir,tide);
    ramp('skyTop',0x101c31,0x76a0b6,0x615882,day,t);
    ramp('skyLow',0x283855,0xf3e3c8,0xffaf75,day,t);
    ramp('mistColor',0x202d45,0xe4ccb3,0xd79574,day,t);
    ramp('sunColor',0x607695,0xfedbad,0xffac69,day,t);
    ramp('shadeColor',0x394867,0xabbad2,0x867eaa,day,t);
  }
  setPreset('evening');
  return {
    mesh, setPreset,
    setClock(t) { uniforms.clock.value=t; },
    dispose() {
      disposed=true;
      mesh.removeFromParent();
      mesh.geometry.dispose();
      mat.dispose();
      grain.dispose();
      nightTexture.dispose();
    },
  };
}
