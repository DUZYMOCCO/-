import * as T from './vendor/three.module.min.js';
import {clamp,lerp,rng,smooth,byId} from './world.js';import {EAST_PATH,WEST_PATH,SHELF_PATH} from './hearth-outskirts.js';
import {lightingAt} from './observation.js';
import {prepareShadows} from './shadows.js';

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
const terrainV=`
attribute vec4 zone;
attribute float ao;
varying vec4 mask;
varying vec3 wp,N;
varying float occ;
void main(){
  wp=position;mask=zone;N=normal;occ=ao;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}
`;
const terrainF=common+`
uniform sampler2D localShade,yardShade;
uniform vec3 shadeBox,yardShadeBox,yardLampA,yardLampB;
uniform vec4 track,lamps;
uniform vec2 outEast[7],outWest[7],outShelf[8];
float boxDist(vec2 p,vec2 dim){vec2 u=abs(p)-dim;return length(max(vec2(0.),u))+min(max(u.x,u.y),0.);}
float outsLat(vec2 p,vec2 a,vec2 b){vec2 ab=b-a;float t=clamp(dot(p-a,ab)/dot(ab,ab),0.,1.);return length(p-a-ab*t);}
varying vec3 wp,N;
varying vec4 mask;
varying float occ;
void main(){
  vec3 eye=cameraPosition-wp;float dist=length(eye);eye/=dist;
  vec2 uv=wp.xz;
  vec4 macro=texture2D(grain,uv/93.);
  vec4 mid=texture2D(grain,vec2(uv.x*.027+uv.y*.011,uv.y*.043+uv.x*.006));
  vec4 cut=texture2D(grain,uv*.135+vec2(.381,.482));
  vec4 grit=texture2D(grain,vec2(uv.x+uv.y*.275,uv.y-uv.x*.275)*.57);
  float broad=(macro.r-.5)*.74+(mid.g-.5)*.66+(cut.g-.5)*.31;
  float snow=smoothstep(.185,.89,mask.z+.62*(macro.r-.5)+.42*(mid.g-.5));
  float forest=smoothstep(.15,.85,mask.w+(macro.r-.5)*.6);
  float slope=smoothstep(.08,.43,1.-normalize(N).y);
  float q=mask.x+(cut.g-.52)*.7+(mid.r-.5)*1.65;
  float road=1.-smoothstep(3.25,5.65,q);
  float wheel=1.-smoothstep(.31,.81,abs(q-1.34));
  float tire=wheel*(.85+.15*sin(uv.y*22.+uv.x*5.));
  float splotch=smoothstep(.37,.84,mid.r+.30*(grit.g-.5)+.34*(cut.r-.5));
  vec3 stone=mix(vec3(.32,.167,.1),vec3(.58,.388,.238),sat(.4+broad*2.8));
  vec3 pale=mix(vec3(.526,.335,.196),vec3(.849,.631,.383),sat(.44+broad*3.55));
  vec3 sand=mix(pale,stone,sat(.08+slope*.85+splotch*.71));
  sand=mix(sand,vec3(.192,.178,.08)*(.74+broad*1.7),forest*.93);
  sand=mix(sand,vec3(.81,.87,.9)*(.95+broad*.8),snow*.96);
  vec3 dirt=mix(vec3(.30,.166,.088),vec3(.594,.403,.26),sat(mid.g*.69+macro.r*.4+cut.g*.4-.27));
  dirt*=.75+splotch*.53+.10*tire;
  dirt=mix(dirt,vec3(.295,.255,.19),forest*.78);
  dirt=mix(dirt,vec3(.472,.503,.516),snow*.72);
  vec3 soil=mix(sand,dirt,road*(.72+.27*cut.g));
  float scuff=1.-smoothstep(.024,.078,abs(q-1.65));
  float crust=(1.-cut.a)*smoothstep(.32,.67,mid.g)*(.85-.42*snow);
  soil*=1.-.29*tire-.12*scuff-.56*crust;
  float silt=mask.y+.52*(mid.g-.5)+.18*(cut.r-.53);
  float wet=smoothstep(.26,.49,silt);
  float rut=smoothstep(.64,.75,(mid.r*.66+cut.g*.34)+.09*tire);
  float pool=clamp(max(wet,rut*road*.89),0.,1.);
  float edge=smoothstep(.08,.41,silt)+.44*road*rut;
  soil=mix(soil,vec3(.182,.116,.075),sat(.8*edge+.25*pool));
  // Tidal salt left at the dry edge of the causeway into 潮敷.
  // Reuse grain / water exclusion; no shore change or gloss override.
  if(abs(uv.x-301.)<47.&&abs(uv.y+339.)<34.&&q<7.&&pool<.24){
    float gate=(1.-smoothstep(24.,47.,abs(uv.x-301.)))*(1.-smoothstep(16.,34.,abs(uv.y+339.)));
    float bank=(1.-smoothstep(.24,1.12,abs(q-4.42)))*smoothstep(.17,.66,cut.g+.25*broad);
    soil=mix(soil,soil*vec3(.71,.82,.88),gate*road*.70);
    soil=mix(soil,vec3(.68,.575,.429),gate*bank*(1.-pool*4.)*.74);
  }
  // On the bend before the timber town, wheels have worn the wet moss
  // down to warmer ochre earth. Use the same road and tread; only its paint.
  if(thermal<.5&&q<5.65&&pool<.24&&abs(uv.x+224.)<47.&&abs(uv.y+314.)<34.){
    float timberBend=(1.-smoothstep(30.,47.,abs(uv.x+224.)))*(1.-smoothstep(19.,34.,abs(uv.y+314.)));
    vec3 pressed=soil*vec3(1.21,1.035,.80)*(1.-.14*tire);
    soil=mix(soil,pressed,timberBend*road);
  }
  // Damp roadbed at the entrance to the north pass. Preserve the texture,
  // headlights, water reflection and the dark surrounding cliffs at night.
  if(daylight<.31&&thermal<.5&&abs(uv.x-35.)<37.&&abs(uv.y+525.)<33.&&q<6.&&pool<.46){
    float cutIn=(1.-smoothstep(21.,37.,abs(uv.x-35.)))*(1.-smoothstep(19.,33.,abs(uv.y+525.)));
    soil=mix(soil,soil*vec3(.62,.72,.88),cutIn*road*(1.-smoothstep(.03,.31,daylight))*.96);
  }
  // 炉ノ窪・北の坂: cool slate bench cut into the east slope, the worn ridge
  // track, and the compacted haul shelf that runs below the cutting.
  if(abs(uv.x)<23.&&uv.y<-31.&&uv.y>-61.&&thermal<.5){
    float latE=12.,latW=12.,latS=12.,d;
    for(int i=0;i<6;i++){d=outsLat(uv,outEast[i],outEast[i+1]);if(d<latE)latE=d;}
    for(int i=0;i<6;i++){d=outsLat(uv,outWest[i],outWest[i+1]);if(d<latW)latW=d;}
    for(int i=0;i<7;i++){d=outsLat(uv,outShelf[i],outShelf[i+1]);if(d<latS)latS=d;}
    float guard=smoothstep(3.35,4.55,abs(uv.x))*(1.-road);
    float e=(1.-smoothstep(3.05,8.5,latE))*guard;
    float w=(1.-smoothstep(2.85,8.0,latW))*guard;
    float s=(1.-smoothstep(2.35,6.2,latS))*guard;
    float chip=smoothstep(.34,.7,cut.g*.6+mid.g*.55);
    vec3 shale=mix(vec3(.235,.265,.315),vec3(.43,.47,.535),sat(.3+broad*2.2));
    shale=mix(shale,vec3(.40,.25,.16),smoothstep(.55,.8,grit.g*.62+mid.r*.5)*.5);
    shale*=1.-.18*chip;
    soil=mix(soil,shale,e*(.72+.24*chip));
    // The shelf reads warmer and dustier: crushed stone pressed into earth,
    // with the same fine wear the treads leave on the cutting above it.
    vec3 crushed=mix(vec3(.30,.285,.235),vec3(.47,.44,.375),sat(.32+broad*2.4));
    crushed=mix(crushed,vec3(.38,.36,.32),smoothstep(.46,.78,mid.b*.6+cut.b*.5)*.6);
    crushed*=1.-.1*tire;
    soil=mix(soil,crushed,s*(.68+.2*chip));
    vec3 mossbed=mix(vec3(.17,.18,.105),vec3(.38,.36,.215),sat(.36+broad*2.5));
    mossbed=mix(mossbed,vec3(.30,.235,.15),smoothstep(.5,.76,cut.r*.55+mid.g*.5)*.55);
    soil=mix(soil,mossbed,w*(.62+.22*splotch));
  }
  float micro=(grit.b-.5)*.15+(grit.g-.5)*.29+(cut.b-.5)*.36+(cut.g-.5)*.48+(mid.b-.5)*.2;
  float flecks=smoothstep(.69,.88,grit.b)*smoothstep(.5,.7,cut.r);
  soil*=max(.32,1.+micro+broad*.78+flecks*.55);
  vec3 n=normalize(N+vec3((grit.g-.5)*.59+(cut.g-.5)*.47,0.,(cut.b-.5)*.24+(grit.b-.5)*.14));
  vec3 c=soil*illumination(n)*occ;
  if(pool>.01){
    vec2 fluid=uv*vec2(.12,.65)+vec2(clock*.017,clock*.038);
    float wave=texture2D(grain,fluid).r;
    vec3 waterNormal=normalize(vec3((wave-.5)*.2,1.,(cut.g-.5)*.38+(wave-.51)*.36));
    float fresnel=pow(1.-sat(dot(waterNormal,eye)),3.);
    float glint=pow(sat(dot(reflect(-eye,waterNormal),sunVector)),68.);
    vec3 farSky=mix(skyLow,skyTop,sat(eye.y*.81));
    vec3 water=mix(vec3(.115,.125,.109)*illumination(n),farSky,.18+fresnel*.78);
    // The first tidal shelf on the way east: preserve the existing reflected
    // sky and highlights, but let the cool wet bed show through the shallows.
    if(daylight>0.&&thermal<.5&&wet>.02&&abs(uv.x-53.)<43.&&abs(uv.y+261.)<47.){
      float reach=(1.-smoothstep(21.,43.,abs(uv.x-53.)))*(1.-smoothstep(22.,47.,abs(uv.y+261.)));
      float bed=reach*wet*(.36+.17*(1.-fresnel))*min(1.,2.*daylight);
      water=mix(water,water*vec3(.45,.82,.98),bed);
    }
    water+=sunColor*glint*.92;water*=.93+.2*(wave-.45);
    c=mix(c,water*occ,pool*.94);
  }
  vec2 atlas=(uv-shadeBox.xy)*shadeBox.z;
  vec2 st=atlas+.5;float sh=1.-texture2D(localShade,st).r;
  sh*=1.-smoothstep(.36,.5,max(abs(atlas.x),abs(atlas.y)));
  float lengthShade=max(.12,daylight*(1.-.4*twilight));
  c*=1.-sh*vec3(1.01,1.,.88)*(.37+.75*lengthShade);
  vec2 delta=uv-track.xy;
  vec2 local=vec2(dot(delta,vec2(track.z,track.w)),dot(delta,vec2(track.w,-track.z)));
  vec2 shiftUV=delta-lamps.xy*1.25;
  vec2 carcast=vec2(dot(shiftUV,vec2(track.z,track.w)),dot(shiftUV,vec2(track.w,-track.z)));
  float rig=1.-smoothstep(-.31,.36,boxDist(carcast,vec2(1.35,2.21)));
  float contact=1.-smoothstep(-.42,.43,boxDist(local,vec2(1.49,2.41)));
  c*=1.-.45*contact;
  c*=1.-.46*rig*lengthShade;
  if(lamps.w>.01){
    vec2 west=uv-yardLampA.xy,east=uv-yardLampB.xy;
    vec2 gatePools=exp(-vec2(dot(west,west)*yardLampA.z,dot(east,east)*yardLampB.z));
    vec2 yardUV=(uv-yardShadeBox.xy)*yardShadeBox.z+.5;
    if(all(greaterThan(yardUV,vec2(0.)))&&all(lessThan(yardUV,vec2(1.)))){
      gatePools*=texture2D(yardShade,yardUV).rg;
    }
    float gate=gatePools.x+gatePools.y;
    // Crushed salt ahead catches the weak tips of the two existing beams.
    // Only the dark coast stretch; wet ground, day and infrared are unchanged.
    vec2 coastAt=abs(track.xy-vec2(157.,-308.));
    float coast=(1.-smoothstep(74.,123.,coastAt.x))*(1.-smoothstep(47.,82.,coastAt.y));
    float returnGlow=coast*road*(1.-smoothstep(.10,.32,pool))*(1.-smoothstep(.18,.73,daylight));
    float headlights=smoothstep(1.75,3.1,local.y)*(1.-smoothstep(4.8+2.4*returnGlow,18.+9.*returnGlow,local.y))*exp(-.96*pow(abs(abs(local.x)-1.29)/max(.31,local.y*.31),2.));
    c+=vec3(.77,.412,.131)*lamps.w*soil*(gate*.51+.94*headlights)*(.51+.49*occ);
  }
  if(thermal>.5)c=vec3(.134,.319,.327)*(.2+.65*dot(c,vec3(.315,.52,.165))+.09*micro+.052*road)*occ;
  gl_FragColor=vec4(haze(c,dist,wp.y),1.);
  #include <colorspace_fragment>
}
`;

const paintV=`
attribute vec3 pigment;
attribute float surface;
varying vec3 wp,N,paint;
varying float kind;
void main(){
  wp=(modelMatrix*vec4(position,1.)).xyz;
  N=normalize(mat3(modelMatrix)*normal);paint=pigment;kind=surface;
  gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
}
`;
const paintF=common+`
varying vec3 wp,N,paint;
varying float kind;
void main(){
  vec3 v=cameraPosition-wp;float dist=length(v);v/=dist;
  vec3 n=normalize(N);if(!gl_FrontFacing)n=-n;
  vec3 an=abs(n);
  vec2 p=an.y>.72?wp.xz:an.x>an.z?wp.zy:wp.xy;
  vec4 a=texture2D(grain,p*.067);
  vec4 b=texture2D(grain,p*.341);
  vec4 q=texture2D(grain,p*1.49);
  float flecks=.9*(a.g-.5)+.39*(b.g-.5)+.25*(q.b-.5);
  vec3 base=paint;
  if(kind<.5){
    float band=wp.y*.83+.045*wp.x+.074*wp.z+(a.r-.5)*1.24+(b.r-.5)*.58;
    float seam=1.-smoothstep(.018,.126,abs(fract(band*.72)-.54));
    float strata=.85+.12*sin(band*2.4)+.023*cos(28.*band)-seam*.23;
    base*=strata*(1.+1.31*flecks-.22*(1.-a.a)*b.g);
  }else if(kind<1.5){
    float streaks=texture2D(grain,p*vec2(.61,.052)).r;
    float rust=smoothstep(.555,.724,.55*b.g+.25*a.g+.2*q.b+(streaks-.49)*.57);
    base=mix(base,vec3(.284,.09,.037),rust*.74);
    base*=.95+flecks+.25*(streaks-.5);
  }else if(kind<2.5){
    float ridge=texture2D(grain,p*vec2(.045,1.2)).r;
    base*=.96+.72*flecks+.53*(ridge-.49);
  }else if(kind<3.5)base*=1.+.38*flecks;
  vec3 c=base*illumination(n);
  if(kind>.5&&kind<1.5){
    float spec=pow(sat(dot(n,normalize(v+sunVector))),32.);
    c+=sunColor*(spec*.082+.019*pow(1.-sat(dot(n,v)),3.));
  }
  if(kind>3.5&&kind<4.5)c=base*(1.+(1.-daylight)*.9);
  if(thermal>.5)c=kind>4.5?mix(vec3(.416,.119,.026),vec3(1.,.796,.29),sat(n.y*.47+.38)):
    kind>3.5?vec3(.903,.41,.113):vec3(.08,.213,.241)*(.14+.52*sat(n.y*.5+.5)+dot(base,vec3(.23,.45,.13)))*(.88+.39*flecks);
  gl_FragColor=vec4(haze(c,dist,wp.y),1.);
  #include <colorspace_fragment>
}
`;
const wrap=value=>({value});
export function makeMaterials(scene){
  const grain=grainTexture(),dir=new T.Vector3();
  const uniforms={grain:wrap(grain),sunVector:wrap(dir),sunColor:wrap(new T.Color()),skyTop:wrap(new T.Color()),
    skyLow:wrap(new T.Color()),mistColor:wrap(new T.Color()),shadeColor:wrap(new T.Color()),daylight:wrap(1),deepNight:wrap(0),
    density:wrap(.00139),clock:wrap(0),thermal:wrap(0),twilight:wrap(0),
    outEast:{value:EAST_PATH.map(p=>new T.Vector2(p[0],p[1]))},outWest:{value:WEST_PATH.map(p=>new T.Vector2(p[0],p[1]))},
    outShelf:{value:SHELF_PATH.map(p=>new T.Vector2(p[0],p[1]))}};
  const updateShadow=prepareShadows(uniforms);
  const shader=(v,f,extra={})=>new T.ShaderMaterial({uniforms,vertexShader:v,fragmentShader:f,...extra});
  const sky=new T.Mesh(new T.SphereGeometry(1230,34,20),shader(skyV,skyF,{depthWrite:false,side:T.BackSide}));
  sky.frustumCulled=false;sky.name='斑雲・風上の光';sky.renderOrder=-500;scene.add(sky);
  // Local-only asset; one sample using the existing camera-relative dome.
  const skyUniforms={...uniforms,nightPaint:wrap(null),nightPaintReady:wrap(0)};
  sky.material.uniforms=skyUniforms;
  new T.TextureLoader().load(new URL('./assets/painted-night-sky.webp',import.meta.url).href,tex=>{
    tex.flipY=false;tex.wrapS=T.RepeatWrapping;
    tex.minFilter=T.LinearMipmapLinearFilter;
    tex.needsUpdate=true;
    skyUniforms.nightPaint.value=tex;skyUniforms.nightPaintReady.value=1;
  },undefined,()=>{});
  const land=shader(terrainV,terrainF),paint=shader(paintV,paintF,{side:T.DoubleSide});
  const haze=new T.FogExp2(0xd6c2a4,.00135);scene.fog=haze;
  const hemi=new T.HemisphereLight(0xd7e4ee,0x897465,1.73),sun=new T.DirectionalLight(0xffddbb,2.7);
  scene.add(hemi,sun);
  const temp=new T.Color();
  function ramp(key,dark,day,dusk,light,f){
    return uniforms[key].value.setHex(dark).lerp(temp.setHex(day),light).lerp(temp.setHex(dusk),f);
  }
  function update(s,camera){
    sky.position.copy(camera.position);
    const {hour,day,twilight}=lightingAt(s.hour),ir=s.thermal,t=twilight*.88;
    const dark=ir?0:hour>=20.2?smooth(20.2,22.,hour):1.-smooth(3.8,5.3,hour);
    uniforms.deepNight.value=dark;
    uniforms.daylight.value=day;uniforms.twilight.value=twilight;
    uniforms.clock.value=s.time;uniforms.thermal.value=ir?1:0;
    const theta=(s.hour-12)*Math.PI/12;
    dir.set(-Math.sin(theta),.29+.59*Math.max(0,Math.cos(theta)),.26+.4*Math.cos(theta)).normalize();
    ramp('skyTop',0x101c31,0x76a0b6,0x615882,day,t);
    ramp('skyLow',0x283855,0xf3e3c8,0xffaf75,day,t);
    ramp('mistColor',0x202d45,0xe4ccb3,0xd79574,day,t);
    ramp('sunColor',0x607695,0xfedbad,0xffac69,day,t);
    ramp('shadeColor',0x394867,0xabbad2,0x867eaa,day,t);
    // A cool pocket of twilight in the snowy valley. Keep the late sun and
    // the warm windows; only scattered sky and shade fade with distance.
    const snowTwilight=ir?0:twilight*(1-smooth(31,112,Math.hypot(s.x-byId.steam.x,s.z-byId.steam.z)));
    if(snowTwilight>.001){
      uniforms.skyLow.value.lerp(temp.setHex(0xc3b4cc),.52*snowTwilight);
      uniforms.mistColor.value.lerp(temp.setHex(0x849cbe),.54*snowTwilight);
      uniforms.shadeColor.value.lerp(temp.setHex(0x758dbb),.28*snowTwilight);
    }
    // A momentary cool scatter as the dry-sea basin opens up. The near
    // road's light, night vision, the towns and the existing pass stay intact.
    const basin=ir?0:smooth(115,137,-s.z)*(1-smooth(161,194,-s.z))*(1-smooth(18,66,Math.abs(s.x)));
    const scatter=basin*(.25*day+.47*twilight);
    if(scatter>.001){
      uniforms.mistColor.value.lerp(temp.setHex(0xa1a0af),scatter*.78);
      uniforms.skyLow.value.lerp(temp.setHex(0xdfb6a1),scatter*.38);
    }
    uniforms.density.value=ir?.00113:.00138+.0014*(1-day)+.00014*twilight;
    if(ir){
      uniforms.skyTop.value.setHex(0x091a26);uniforms.skyLow.value.setHex(0x224051);
      uniforms.mistColor.value.setHex(0x284957);uniforms.sunColor.value.setHex(0x8ebfc3);
      uniforms.shadeColor.value.setHex(0x7aabac);
    }
    updateShadow(s);
    haze.color.copy(uniforms.mistColor.value).multiplyScalar(1.-.70*dark);haze.density=uniforms.density.value;
    hemi.color.copy(uniforms.shadeColor.value);hemi.groundColor.setHex(ir?0x265763:0x987f72);
    hemi.intensity=ir?1.31:(1.12+day*.88)*(1.-.865*dark);
    sun.position.copy(dir).multiplyScalar(66);sun.color.copy(uniforms.sunColor.value);
    sun.intensity=ir?1.2:(.93+1.85*day)*(1.-.79*dark);
  }
  return {land,paint,sky,uniforms,update};
}

