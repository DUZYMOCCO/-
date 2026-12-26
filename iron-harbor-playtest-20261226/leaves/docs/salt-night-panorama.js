// 非公開・独立試作「塩原・夜の水鏡」。
// メタルタンク本編・既存固定敵・セーブ・音・公開データ・既存の朝夕見本には触れず、
// 別入口の観察シーンとして「夜だけ」の空と静かな水鏡を重ねる。
//
// - 空と水の土台は既存の共有空シェーダー（03_field/material.js の skyRadiance）と
//   採用済みの既存星空素材（03_field/assets/painted-night-sky.webp、共有 uniform
//   nightPaint）をそのまま使う。新しい空・雲・星のテクスチャ・uniform・描画パスはない。
// - 鏡面の足場・観察位置・前景の塩畝は既存の開けた水鏡（./salt-open-panorama.js）の
//   関数を読み取り専用で再利用する（朝夕の見本モジュールは変更しない）。
// - 夜の新層は NIGHT_GLSL の一枚だけ。墨藍(.020,.036,.105)から青紫(.105,.078,.265)へ
//   低い所ほど沈む帯を既存の skyRadiance の後ろに混ぜ、星の帯は nightPaint を帯の
//   座標へ写して淡く使う。等間隔の点や格子は足さない。濃密部と暗い余白は az の
//   4つの結びと4つの隙間、内側の暗い筋、共有 grain の細部で作る。
// - 水は反射した帯を細波で少しだけゆらし、藍（墨藍→青紫）は広く静かに混ぜ、
//   薄い金色は濃密部の芯だけに細い破線で足す。二つの階調は別々の閾値・色・強さ。
// - A/B は `?night=before|after`（既定 after）。A(before) は既存の夜専用見本が
//   無いため、既存の共有空（material.js の skyF のまま）と既存の水鏡（開けた水鏡の
//   夜の動作 = tide ブロックが 0 で飛ばされる旧経路）を旧基準にする。A/B は同じ
//   三脚・同じ画角・同じ固定秒（SALT_NIGHT_PREVIEW.time）で比べる。
// - 新規の絵画素材（専用の帯パノラマ等）は作らず、Astra への引き継ぎは result_night.md。
import * as T from '../03_field/vendor/three.module.min.js';
import {lightingAt} from '../03_field/observation.js';
import {makeMaterials,twilightGauge} from '../03_field/material.js';
import {earth} from '../03_field/geometry.js';
import {
  SALT_OPEN_PANORAMA,sharedSkyCommon,saltOpenPose,createSaltOpenMirror,buildSaltOpenDressing,
} from './salt-open-panorama.js';

export const SALT_NIGHT_PREVIEW=Object.freeze({
  id:'salt-night-panorama',
  entry:'docs/salt-night-panorama.html',
  hour:23,                    // 既存の夜（deepNight=1、day=0、twilight=0）。朝夕の重みは 0 のまま。
  time:0,                     // A/B 同秒：固定した観察秒。時計は進めない。
  variantDefault:'after',
  designAspect:SALT_OPEN_PANORAMA.designAspect,
});

export function saltNightVariant(search=''){
  const m=/(?:^|[?&])night=(before|after|a|b)(?:&|$)/i.exec(String(search??''));
  if(!m)return SALT_NIGHT_PREVIEW.variantDefault;
  const value=m[1].toLowerCase();
  return value==='before'||value==='a'?'before':'after';
}

// 夜の帯と水の階調の契約。値は下の NIGHT_GLSL のリテラルと一致させる（Node 検査で照合）。
export const SALT_NIGHT_ART=Object.freeze({
  ink:Object.freeze([.020,.036,.105]),        // 墨藍：帯の高い側
  violet:Object.freeze([.105,.078,.265]),     // 青紫：地平へ沈む低い側
  gold:Object.freeze([.95,.84,.56]),          // 薄い金色：水の反射の芯にだけ
  washMix:.50,                                // 帯の色を既存の空へ混ぜる上限（加算にしない）
  tintHigh:Object.freeze([.78,.86,1.08]),     // 星の帯の色：高い側は墨藍寄り
  tintLow:Object.freeze([1.04,.84,1.04]),     //            低い側は青紫寄り
  starGain:.55,                               // 採用済み星空素材の帯内再配置の強さ（既存 1.07 未満）
  axis:Object.freeze({base:.195,slope:-.305,
    waves:Object.freeze([Object.freeze({k:3.0,phase:.4,amp:.032}),Object.freeze({k:5.0,phase:1.7,amp:.010})])}),
  width:Object.freeze({base:.050,
    waves:Object.freeze([Object.freeze({k:2.4,phase:.9,amp:.022}),Object.freeze({k:5.1,phase:-.3,amp:.012})])}),
  // 濃密部：位置・広がり・強さはすべて不揃い（等間隔ではない）。
  knots:Object.freeze([
    Object.freeze({az:-.56,spread:.115,weight:1.00}),
    Object.freeze({az:-.12,spread:.085,weight:.85}),
    Object.freeze({az:.22,spread:.125,weight:1.10}),
    Object.freeze({az:.62,spread:.075,weight:.62}),
  ]),
  // 暗い余白：帯の密度を床値まで落とす隙間。
  voids:Object.freeze([
    Object.freeze({az:-.82,spread:.055,weight:.75}),
    Object.freeze({az:-.34,spread:.065,weight:.92}),
    Object.freeze({az:.03,spread:.050,weight:.95}),
    Object.freeze({az:.44,spread:.045,weight:.85}),
  ]),
  densityFloor:.06,densityCeil:1.15,
  lane:Object.freeze({waves:Object.freeze([Object.freeze({k:4.3,phase:3.1,amp:.10}),Object.freeze({k:9.0,phase:3.0,amp:.30}),Object.freeze({k:13.7,phase:.1,amp:.10})]),width:.34}),
  sink:Object.freeze({lo:.02,hi:.36}),
  gate:Object.freeze({dayOffLo:.03,dayOffHi:.30,thermalLo:.05,thermalHi:.5,deepLo:.55,deepHi:.92,horizonLo:.012,horizonHi:.045}),
  cover:Object.freeze({sky:.40,water:.50}),
  detail:Object.freeze({az:.83,u:.59,s:1.30,v:.21,lo:.42,hi:.64}),
  stars:Object.freeze({uBase:.855,uAz:.16,vBase:.68,vS:1.10,vWave:Object.freeze({k:2.2,phase:.5,amp:.04})}),
  fallback:Object.freeze({lo:.70,hi:.84,az:2.7,u:.41,s:4.1,v:.23,color:Object.freeze([.42,.50,.80]),gain:.22}),
  water:Object.freeze({
    indigoMix:.44,
    wobbleNear:.085,wobbleFar:.028,wobbleNearDist:10,wobbleFarDist:85,azWobble:.045,
    breakLo:.34,breakHi:.62,breakFloor:.42,breakSpan:.58,
    coreWidth:.62,goldDensLo:.60,goldDensSpan:.45,
    goldDashLo:.50,goldDashHi:.64,goldGapLo:.40,goldGapHi:.54,goldLaneQuiet:.30,goldGain:.15,
  }),
});

const MIN=Math.min,MAX=Math.max;
const clamp01=x=>x<0?0:x>1?1:x;
const sat=x=>clamp01(x);
const smooth=(a,b,x)=>{const t=sat((x-a)/(b-a));return t*t*(3-2*t);};
const mixNum=(a,b,t)=>a+(b-a)*t;
const gauss=(x,c,w)=>{const d=(x-c)/w;return Math.exp(-d*d);};

// ---- 純関数の双子（NIGHT_GLSL と同じ式。Node 検査と構図の確認に使う） ----
export function saltNightDensity(az){
  const A=SALT_NIGHT_ART;let k=0,v=0;
  for(const n of A.knots)k+=n.weight*gauss(az,n.az,n.spread);
  for(const n of A.voids)v+=n.weight*gauss(az,n.az,n.spread);
  return MIN(A.densityCeil,MAX(A.densityFloor,k-v));
}
export function saltNightAxis(az){
  const A=SALT_NIGHT_ART;let el=A.axis.base+A.axis.slope*Math.sin(az);
  for(const w of A.axis.waves)el+=w.amp*Math.sin(w.k*az+w.phase);
  return el;
}
export function saltNightWidth(az){
  const A=SALT_NIGHT_ART;let w=A.width.base;
  for(const x of A.width.waves)w+=x.amp*Math.sin(x.k*az+x.phase);
  return w;
}
export function saltNightLane(az,s,w){
  const A=SALT_NIGHT_ART;let off=0;
  for(const x of A.lane.waves)off+=x.amp*Math.sin(x.k*az+x.phase);
  off*=w;const d=(s-off)/(A.lane.width*w);return Math.exp(-d*d);
}
export function saltNightSink(el){return 1-smooth(SALT_NIGHT_ART.sink.lo,SALT_NIGHT_ART.sink.hi,el);}
export function saltNightWash(el){
  const A=SALT_NIGHT_ART,t=saltNightSink(el);
  return A.ink.map((v,i)=>mixNum(v,A.violet[i],t));
}
export function saltNightTint(el){
  const A=SALT_NIGHT_ART,t=saltNightSink(el);
  return A.tintHigh.map((v,i)=>mixNum(v,A.tintLow[i],t));
}
export function saltNightGate({daylight=0,thermal=0,deepNight=1,elevation=.2}={}){
  const g=SALT_NIGHT_ART.gate;
  return (1-smooth(g.dayOffLo,g.dayOffHi,daylight))*(1-smooth(g.thermalLo,g.thermalHi,thermal))
    *smooth(g.deepLo,g.deepHi,deepNight)*smooth(g.horizonLo,g.horizonHi,elevation);
}
export function saltNightStarUV(az,s){
  const S=SALT_NIGHT_ART.stars;
  return {u:S.uBase+S.uAz*az,v:S.vBase+S.vS*s+S.vWave.amp*Math.sin(S.vWave.k*az+S.vWave.phase)};
}
// 空の帯：既存の空へ混ぜる強さ（mixToward）と、帯内の星の重み（dust）。
export function saltNightSkyLayer({az,el,gate=1,cover=0,detail=.5}){
  const A=SALT_NIGHT_ART;
  const w=saltNightWidth(az),s=el-saltNightAxis(az),env=Math.exp(-(s/w)*(s/w));
  const dens=saltNightDensity(az),lane=saltNightLane(az,s,w);
  const vein=smooth(A.detail.lo,A.detail.hi,detail);
  const open=gate*(1-cover*A.cover.sky);
  const body=sat(env*(.16+.84*MIN(dens,1))*(1-.86*lane)*(.62+.38*vein))*open;
  const dust=sat(env*MIN(dens,1)*(1-.82*lane)*(.60+.40*vein))*open;
  return {w,s,env,dens,lane,vein,body,dust,mixToward:body*A.washMix,wash:saltNightWash(el),tint:saltNightTint(el)};
}
// 水の帯：細波の4成分（ripA[1]=g, ripA[2]=b, ripB[0]=r, ripB[1]=g）から、
// 藍（mix・広い）と薄い金色（add・芯だけ・破線）を分けて返す。
export function saltNightWaterLayer({az,el,dist,gate=1,cover=0,ripA,ripB}){
  const W=SALT_NIGHT_ART.water,A=SALT_NIGHT_ART;
  const rg=ripA[1],rb=ripA[2],br=ripB[0],bg=ripB[1];
  const wob=mixNum(W.wobbleNear,W.wobbleFar,smooth(W.wobbleNearDist,W.wobbleFarDist,dist));
  const elP=el+(rg-.5)*wob,azP=az+(rb-.5)*W.azWobble;
  const wP=saltNightWidth(azP),sP=elP-saltNightAxis(azP),envP=Math.exp(-(sP/wP)*(sP/wP));
  const densP=saltNightDensity(azP),laneP=saltNightLane(azP,sP,wP);
  const door=smooth(W.breakLo,W.breakHi,br*.60+rg*.40);
  const open=gate*(1-cover*A.cover.water);
  const ind=sat(envP*(.16+.84*MIN(densP,1))*(1-.86*laneP)*(W.breakFloor+W.breakSpan*door))*open;
  const core=Math.exp(-(sP/(wP*W.coreWidth))*(sP/(wP*W.coreWidth)));
  const goldDens=sat((densP-W.goldDensLo)/W.goldDensSpan);
  const shard=smooth(W.goldDashLo,W.goldDashHi,rb*.55+bg*.45)*smooth(W.goldGapLo,W.goldGapHi,bg);
  const gold=core*goldDens*shard*open*(1-W.goldLaneQuiet*laneP);
  return {wob,elP,azP,wP,sP,envP,densP,laneP,door,open,ind,mixToward:ind*W.indigoMix,core,goldDens,shard,gold,
    wash:saltNightWash(elP),goldColor:A.gold,
    indigo:(W.breakFloor+W.breakSpan*door),goldStrength:gold*W.goldGain};
}

// 共有 common の後ろに一度だけ置く NIGHT_GLSL。新しい uniform / sampler / 反復は持たない。
export const NIGHT_GLSL=`
// 夜だけの独立非公開試作：墨藍から青紫へ沈む帯と、採用済み nightPaint を帯の座標へ
// 写した淡い星の帯。等間隔の点・格子・反復は足さず、濃密部と暗い余白を結びと隙間で作る。
float nGauss(float x,float c,float w){float d=(x-c)/w;return exp(-d*d);}
float nDens(float az){
  float k=1.00*nGauss(az,-0.56,.115)+0.85*nGauss(az,-0.12,.085)
         +1.10*nGauss(az,0.22,.125)+0.62*nGauss(az,0.62,.075);
  float v=0.75*nGauss(az,-0.82,.055)+0.92*nGauss(az,-0.34,.065)
         +0.95*nGauss(az,0.03,.050)+0.85*nGauss(az,0.44,.045);
  return clamp(k-v,.06,1.15);
}
float nAxis(float az){
  return .195-.305*sin(az)+.032*sin(3.0*az+.4)+.010*sin(5.0*az+1.7);
}
float nWidth(float az){
  return .050+.022*sin(2.4*az+.9)+.012*sin(5.1*az-.3);
}
float nLane(float az,float s,float w){
  float off=(.10*sin(az*4.3+3.1)+.30*sin(az*9.0+3.0)+.10*sin(az*13.7+.1))*w;
  float d=(s-off)/(.34*w);
  return exp(-d*d);
}
float nSink(float el){return 1.-smoothstep(.02,.36,el);}
vec3 nWash(float el){
  return mix(vec3(.020,.036,.105),vec3(.105,.078,.265),nSink(el));
}
float nGate(float dDay,float dTherm,float dDeep,float dA){
  return (1.-smoothstep(.03,.30,dDay))*(1.-smoothstep(.05,.5,dTherm))
        *smoothstep(.55,.92,dDeep)*smoothstep(.012,.045,dA);
}
float nCover(vec3 dir){
  float a=max(0.,dir.y);
  vec2 uv=dir.xz/(.12+a);
  vec4 w=texture2D(grain,uv*.069+vec2(.095+clock*.00042,-.04));
  float lower=texture2D(grain,uv*.131+vec2(.43,clock*.00038)).r;
  vec4 thin=texture2D(grain,uv*vec2(.095,.037)+vec2(-clock*.0003,.82));
  float vapour=.7*w.r+.3*lower+(thin.g-.45)*.25;
  return smoothstep(.437,.624,vapour)*smoothstep(.052,.238,a);
}
vec3 nStarDust(float az,float s){
  if(nightPaintReady>.5){
    vec2 p=vec2(.855+.16*az,.68+1.10*s+.04*sin(az*2.2+.5));
    vec3 painted=texture2D(nightPaint,p).rgb;
    return painted*painted;
  }
  float speck=smoothstep(.70,.84,texture2D(grain,vec2(az*2.7+.41,s*4.1+.23)).b);
  return vec3(.42,.50,.80)*speck*.22;
}
void nBandSky(inout vec3 col,vec3 dir){
  float el=asin(clamp(dir.y,-1.,1.)),az=atan(dir.z,dir.x);
  float w=nWidth(az),s=el-nAxis(az),env=exp(-(s/w)*(s/w));
  float dens=nDens(az),lane=nLane(az,s,w);
  float detail=texture2D(grain,vec2(az*.83+.59,s*1.30+.21)).g;
  float vein=smoothstep(.42,.64,detail);
  float gate=nGate(daylight,thermal,deepNight,dir.y)*(1.-nCover(dir)*.40);
  float body=sat(env*(.16+.84*min(dens,1.))*(1.-.86*lane)*(.62+.38*vein))*gate;
  col=mix(col,nWash(el),body*.50);
  float dust=sat(env*min(dens,1.)*(1.-.82*lane)*(.60+.40*vein))*gate;
  vec3 tint=mix(vec3(.78,.86,1.08),vec3(1.04,.84,1.04),nSink(el));
  col+=nStarDust(az,s)*tint*dust*.55;
}
void nBandWater(inout vec3 col,vec3 dir,vec3 wp,float dist){
  float el=asin(clamp(dir.y,-1.,1.)),az=atan(dir.z,dir.x);
  vec4 ripA=texture2D(grain,vec2(wp.x*.061+clock*.004,wp.z*.83+wp.x*.013));
  vec4 ripB=texture2D(grain,vec2(wp.x*.019-wp.z*.006+clock*.002,wp.z*.037+wp.x*.008));
  float wob=mix(.085,.028,smoothstep(10.,85.,dist));
  float elP=el+(ripA.g-.5)*wob;
  float azP=az+(ripA.b-.5)*.045;
  float wP=nWidth(azP),sP=elP-nAxis(azP);
  float envP=exp(-(sP/wP)*(sP/wP));
  float densP=nDens(azP),laneP=nLane(azP,sP,wP);
  float door=smoothstep(.34,.62,ripB.r*.60+ripA.g*.40);
  float gate=nGate(daylight,thermal,deepNight,1.)*(1.-nCover(dir)*.50);
  float ind=sat(envP*(.16+.84*min(densP,1.))*(1.-.86*laneP)*(.42+.58*door))*gate;
  col=mix(col,nWash(elP),ind*.44);
  float coreS=sP/(wP*.62);
  float core=exp(-coreS*coreS);
  float goldDens=sat((densP-.60)/.45);
  float shard=smoothstep(.50,.64,ripA.b*.55+ripB.g*.45)*smoothstep(.40,.54,ripB.g);
  float gold=core*goldDens*shard*gate*(1.-.30*laneP);
  col+=vec3(.95,.84,.56)*gold*.15;
}
`;

export function nightSkyFragmentSource(common){
  return common+NIGHT_GLSL+`
varying vec3 ray;
varying vec2 domeUV;
void main(){
  vec3 dir=normalize(ray);
  vec3 c=skyRadiance(dir,domeUV);
  nBandSky(c,dir);
  gl_FragColor=vec4(c,1.);
  #include <colorspace_fragment>
}
`;
}

export function nightMirrorFragmentSource(common){
  return common+NIGHT_GLSL+`
varying vec3 wp;
varying float vMirrorMask;
void main(){
  float opacity=smoothstep(0.,1.,vMirrorMask);
  if(opacity<=.001)discard;
  vec3 eye=cameraPosition-wp;float dist=length(eye);eye/=dist;
  vec3 mirrorDir=normalize(vec3(-eye.x,eye.y,-eye.z));
  vec2 mirrorDome=vec2(atan(mirrorDir.z,-mirrorDir.x+1e-6)*.15915494,1.-acos(clamp(mirrorDir.y,-1.,1.))*.31830989);
  vec3 c=skyRadiance(mirrorDir,mirrorDome);
  nBandWater(c,mirrorDir,wp,dist);
  gl_FragColor=vec4(c,opacity);
  #include <colorspace_fragment>
}
`;
}

// A(before): 何も触らず、既存 makeMaterials の sky と createSaltOpenMirror の水をそのまま残す。
// B(after): 同じメッシュ・同じ共有 uniform のまま、fragmentShader だけを夜の一枚に差し替える。
export function applySaltNightVariant(materials,mirror,variant='after',common=null){
  if(variant!=='after')return {applied:false,sky:false,mirror:false,variant:'before',time:SALT_NIGHT_PREVIEW.time};
  const base=common??sharedSkyCommon(materials.land.fragmentShader);
  const sky=materials.sky?.material;
  if(!sky||!mirror?.material)throw new Error('夜の帯を載せる共有マテリアルが見つかりません');
  sky.fragmentShader=nightSkyFragmentSource(base);
  sky.needsUpdate=true;
  mirror.material.fragmentShader=nightMirrorFragmentSource(base);
  mirror.material.needsUpdate=true;
  return {applied:true,sky:true,mirror:true,variant:'after',time:SALT_NIGHT_PREVIEW.time};
}

// A/B 共通の観察状態。同じ三脚（既存の開けた水鏡の観察点）・同じ画角・同じ固定秒。
export function saltNightFieldState(){
  const pose=saltOpenPose('day'),hour=SALT_NIGHT_PREVIEW.hour;
  return {hour,time:SALT_NIGHT_PREVIEW.time,fixedHour:hour,thermal:false,day:lightingAt(hour).day,
    x:pose.x,z:pose.z,heading:pose.heading,speed:0,steering:0};
}
export const SALT_NIGHT_TWILIGHT_GAUGE=Object.freeze(twilightGauge(saltNightFieldState()));

export function startSaltNightPanorama(canvas,options={}){
  if(!canvas)throw new Error('表示先の canvas が必要です');
  const requested=options.night??saltNightVariant(globalThis.location?.search??'');
  const variant=requested==='before'?'before':'after';
  const renderer=new T.WebGLRenderer({canvas,antialias:SALT_OPEN_PANORAMA.render.antialias,powerPreference:'high-performance',alpha:false});
  renderer.outputColorSpace=T.SRGBColorSpace;
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(SALT_OPEN_PANORAMA.fov,1,.2,SALT_OPEN_PANORAMA.render.far);
  const materials=makeMaterials(scene);
  const updateEarth=earth(scene,materials.land);
  const mirror=createSaltOpenMirror(scene,materials);
  const dressing=buildSaltOpenDressing(scene,materials.paint);
  const night=applySaltNightVariant(materials,mirror,variant);
  const pose=saltOpenPose('day');
  camera.position.set(pose.camera.x,pose.camera.y,pose.camera.z);
  const dir=new T.Vector3(pose.forward.x*Math.cos(pose.pitch),Math.sin(pose.pitch),pose.forward.z*Math.cos(pose.pitch));
  camera.lookAt(dir.add(camera.position));camera.updateMatrixWorld();
  const field=saltNightFieldState();
  const state={...field,crushedRails:new Set(),crushedProps:new Set()};
  let disposed=false,counter=0;
  function resize(){
    const w=Math.max(1,canvas.clientWidth||window.innerWidth||1),h=Math.max(1,canvas.clientHeight||window.innerHeight||1);
    const ratio=Math.min(window.devicePixelRatio||1,SALT_OPEN_PANORAMA.render.pixelRatioCap,Math.sqrt(SALT_OPEN_PANORAMA.render.maxPixels/(w*h)));
    renderer.setPixelRatio(ratio);renderer.setSize(w,h,false);
    camera.aspect=w/h;camera.updateProjectionMatrix();
  }
  function draw(){
    if(disposed)return;
    resize();materials.update(state,camera);updateEarth(camera);renderer.render(scene,camera);
    counter++;options.onRender?.({counter,camera,state,variant,night});
  }
  window.addEventListener('resize',draw);
  canvas.addEventListener('webglcontextlost',event=>event.preventDefault());
  canvas.addEventListener('webglcontextrestored',draw);
  if(typeof requestAnimationFrame==='function')requestAnimationFrame(draw);else draw();
  return {
    draw,pose,state,variant,scene,camera,renderer,materials,mirror,dressing,night,
    dispose(){disposed=true;window.removeEventListener('resize',draw);renderer.dispose();},
  };
}
