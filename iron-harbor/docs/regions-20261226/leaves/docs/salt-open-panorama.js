// 非公開・独立試作：塩原の東側に広がる既存の浅水帯を、別入口の観察シーンとして
// 開けた水鏡に映す。既存本編の地形・道・衝突・セーブ・地名・通常カメラ・
// 既存の「峡谷の水鏡」シェーダーには触れない。新しいオープンワールド地形も作らない。
//
// - 地形は既存 world.js の heightAt / climate と geometry.js の earth() をそのまま使う。
// - 空は material.js の共有シェーダー（skyRadiance）をそのまま取り込み、二重定義しない。
// - 水鏡は既存の浅水帯の上だけに重ねる独立シーンのみの表示物。当たり判定や高さ配列は変えない。
// - 前景の塩畝と小さな目印は既存の paint シェーダーに載せる手続き幾何だけで、新規美術素材は持たない。
//   高さ・位置は既存の浅い帯のまま、低く不均一な輪郭・砂と塩の浅い筋・小さい接触影に整える。
//   `?fg=before` で以前の箱型の前景と A/B 比較できる（既定は `after`）。
// - 朝・夕の非公開見本は `?sun=dawn` / `?sun=dusk`（既定は昼のまま）。同じ固定位置
//   から共有ライトモデルの太陽方位へヨーを向け、空・水の光モデルは既存を共有する。
//   絵の新旧は `?paint=a`（直前の旧絵）/ `?paint=b`（既定の新絵）で、同じカメラ・
//   同じ時刻・同じ太陽方位のまま切り替わる。新絵の夕は、この試遊シーンの表示用
//   地形だけを低い舞台面へ寄せて左丘が地平を閉じない広い水平線にし、深い藤紫に
//   暖かい銅の大きい筆致を疎密・欠けで描く。新絵の朝は藤青に白すぎない薄桃金を
//   大きなにじみで溶かし、放射も等間隔縞も全画面フィルターも使わない。
import * as T from '../03_field/vendor/three.module.min.js';
import {heightAt,climate,smooth,xs,zs,isBlocked,roadDistance,obstacles,markers} from '../03_field/world.js';
import {lightingAt} from '../03_field/observation.js';
import {makeMaterials,twilightGauge,twilightSunVectorAt} from '../03_field/material.js';
import {earth,Batch} from '../03_field/geometry.js';

export const SALT_OPEN_PANORAMA=Object.freeze({
  id:'salt-open-panorama',
  entry:'docs/salt-open-panorama.html',
  hour:14.7,                    // 既存の「昼」。朝夕の特別色は使わない。
  observer:Object.freeze({x:412,z:-238}),
  eyeHeight:1.55,
  heading:Math.PI/2,            // 前方 = (sin, -cos) = (+x, 0) 東
  pitch:-4.5*Math.PI/180,       // 水平線を画面やや上に、手前と映り込みを広く取る
  fov:52,
  designAspect:16/9,
  mirror:Object.freeze({
    x0:405,x1:755,z0:-350,z1:-135,step:2,lift:.04,westRamp:6,
    shoreLo:.42,shoreHi:.66,roadLo:9,roadHi:14,
  }),
  render:Object.freeze({antialias:true,pixelRatioCap:1.45,maxPixels:1710000,far:1600}),
});

// 朝・夕の非公開見本。昼の既定（観察点 412,-238・東向き・14.7 時）は上の
// SALT_OPEN_PANORAMA のまま一切変えず、見本だけが同じ固定位置（x,z・眼高・
// 俯角・画角を朝夕で共有）から、共有ライトモデルの太陽方位へヨーを向ける。
// 位置は既存の浅水帯と開けた水鏡の内側で、東西どちらにも水鏡が続く。
export const SALT_OPEN_SUN_SAMPLES=Object.freeze({
  observer:Object.freeze({x:520,z:-250}),
  phase:Object.freeze({
    day:Object.freeze({hour:14.7,label:'昼'}),
    dawn:Object.freeze({hour:6.3,label:'朝'}),
    dusk:Object.freeze({hour:18.65,label:'夕'}),
  }),
});
export function saltOpenTimeHour(phase='day'){
  return SALT_OPEN_SUN_SAMPLES.phase[phase]?.hour??SALT_OPEN_SUN_SAMPLES.phase.day.hour;
}
export function saltOpenTimeVariant(search=''){
  const m=/(?:^|[?&])(?:sun|time|phase)=(day|dawn|morning|dusk|evening)(?:&|$)/i.exec(String(search??''));
  if(!m)return 'day';
  const value=m[1].toLowerCase();
  return value==='dawn'||value==='morning'?'dawn':value==='dusk'||value==='evening'?'dusk':'day';
}

// 絵の A/B 切替。`?paint=a`（または `paint=old` / `paint=before` / `art=a`）で
// 直前の朝・夕をそのまま残した旧絵、既定の `b` が今回の新しい絵。
// どちらも同じカメラ・同じ時刻・同じ太陽方位を使い、絵の層だけが変わる。
export function saltTwilightArtVariant(search=''){
  const m=/(?:^|[?&])(?:paint|art)=(a|b|old|new|before|after)(?:&|$)/i.exec(String(search??''));
  if(!m)return 'b';
  const value=m[1].toLowerCase();
  return value==='a'||value==='old'||value==='before'?'a':'b';
}

// 夕の試遊の舞台だけの地形ひらき。既存 world.js の heightAt・heights・zones は
// 一切書き換えず、この試作シーンが earth() で作った表示用の頂点だけを、
// 夕の見本で西側の遠い丘が地平を閉じないように低い舞台面へ寄せる。
// x < edge-ramp で舞台面、edge までで既存地形へ滑らかに戻る（ramp は東側だけ）。
export const SALT_DUSK_STAGE=Object.freeze({edge:412,ramp:12,level:-.12});
export function duskStageBlend(x,stage=SALT_DUSK_STAGE){
  return 1-smooth(stage.edge-stage.ramp,stage.edge,x);
}
export function duskStageHeight(x,z,stage=SALT_DUSK_STAGE){
  const h=heightAt(x,z),w=duskStageBlend(x,stage);
  if(w<=0)return h;
  return h+(Math.min(h,stage.level)-h)*w;
}
export function openDuskSaltStage(scene,stage=SALT_DUSK_STAGE){
  const terrains=[];
  scene.traverse(o=>{if(o?.isMesh&&/^路床 /.test(o.name))terrains.push(o);});
  if(!terrains.length)return {terrains:0,changed:0};
  const position=terrains[0].geometry.attributes.position,normal=terrains[0].geometry.attributes.normal;
  const nx=xs.length,nz=zs.length,H=new Float32Array(nx*nz);
  let changed=0,lowered=0;
  for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){
    const k=j*nx+i,h=duskStageHeight(xs[i],zs[j],stage);
    H[k]=h;
    if(Math.abs(position.getY(k)-h)>1e-6){position.setY(k,h);changed++;if(h<heightAt(xs[i],zs[j]))lowered++;}
  }
  for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){
    const k=j*nx+i,l=Math.max(0,i-1),r=Math.min(nx-1,i+1),a=Math.max(0,j-1),b=Math.min(nz-1,j+1);
    const dx=(H[j*nx+r]-H[j*nx+l])/(xs[r]-xs[l]),dz=(H[b*nx+i]-H[a*nx+i])/(zs[b]-zs[a]);
    const inv=1/Math.hypot(dx,1,dz);
    normal.setXYZ(k,-dx*inv,inv,-dz*inv);
  }
  position.needsUpdate=true;normal.needsUpdate=true;
  return {terrains:terrains.length,changed,lowered};
}

// 既存の浅水（climate.shallow）・既存の道・現行「峡谷の水鏡」より東、だけを許可する。
// 新しい地形や水路の定義はなく、すべて既存ワールドの値を読むだけの純関数。
export function saltOpenMirrorMask(x,z,range=SALT_OPEN_PANORAMA.mirror){
  if(!(x>=range.x0&&x<=range.x1&&z>=range.z0&&z<=range.z1))return 0;
  const c=climate(x,z);
  if(!(c.shallow>0))return 0;
  return smooth(range.x0,range.x0+range.westRamp,x)
    *smooth(range.shoreLo,range.shoreHi,c.shallow)
    *smooth(range.roadLo,range.roadHi,c.road);
}

export function saltOpenPose(phase='day'){
  if(phase!=='dawn'&&phase!=='dusk'){
    const {x,z}=SALT_OPEN_PANORAMA.observer;
    const ground=heightAt(x,z),eyeHeight=SALT_OPEN_PANORAMA.eyeHeight;
    return {
      x,z,ground,eyeHeight,
      heading:SALT_OPEN_PANORAMA.heading,
      pitch:SALT_OPEN_PANORAMA.pitch,
      fov:SALT_OPEN_PANORAMA.fov,
      camera:{x,y:ground+eyeHeight,z},
      forward:{x:Math.sin(SALT_OPEN_PANORAMA.heading),y:0,z:-Math.cos(SALT_OPEN_PANORAMA.heading)},
    };
  }
  // 朝・夕の見本は同じ固定位置（x,z・眼高・俯角・画角）を共有し、向きだけを
  // 共有ライトモデルの太陽方位へ向ける。地形・水鏡・車体は増やさない。
  const {x,z}=SALT_OPEN_SUN_SAMPLES.observer;
  const ground=heightAt(x,z),eyeHeight=SALT_OPEN_PANORAMA.eyeHeight;
  const sun=saltOpenSunVector(phase);
  const heading=Math.atan2(sun.x,-sun.z);
  return {
    x,z,ground,eyeHeight,
    heading,
    pitch:SALT_OPEN_PANORAMA.pitch,
    fov:SALT_OPEN_PANORAMA.fov,
    camera:{x,y:ground+eyeHeight,z},
    forward:{x:Math.sin(heading),y:0,z:-Math.cos(heading)},
  };
}

// 既存の shared sky/water ライトモデル（sunVectorAt / lowerTwilightSun / twilightGauge）を
// そのまま使う純関数。朝は薄い藤青寄りの低い東の太陽、夕は西の低い太陽になる。
function saltOpenBaseFieldState(phase='day'){
  const hour=saltOpenTimeHour(phase),day=lightingAt(hour).day;
  const sample=phase==='dawn'||phase==='dusk'?SALT_OPEN_SUN_SAMPLES.observer:SALT_OPEN_PANORAMA.observer;
  return {hour,time:0,fixedHour:hour,thermal:false,day,x:sample.x,z:sample.z,heading:0,speed:0,steering:0};
}
export function saltOpenTwilight(phase='day'){
  return twilightGauge(saltOpenBaseFieldState(phase));
}
export function saltOpenSunVector(phase='day',out=new T.Vector3()){
  return twilightSunVectorAt(saltOpenTimeHour(phase),out,saltOpenTwilight(phase));
}
export function saltOpenTimeFieldState(phase='day'){
  const state=saltOpenBaseFieldState(phase);
  if(phase==='dawn'||phase==='dusk'){
    const sun=saltOpenSunVector(phase);
    state.heading=Math.atan2(sun.x,-sun.z);
  }else state.heading=SALT_OPEN_PANORAMA.heading;
  return state;
}

// 前景の微かな塩畝。水鏡の上にわずかに顔を出す平行寄りの低い塩の筋。
export const SALT_RIDGES=Object.freeze([
  Object.freeze({x:415.4,z:-238.5,length:2.8,width:.30,height:.066,yaw:.025}),
  Object.freeze({x:417.9,z:-237.3,length:3.7,width:.36,height:.078,yaw:-.03}),
  Object.freeze({x:420.7,z:-238.9,length:4.4,width:.40,height:.088,yaw:.035}),
  Object.freeze({x:424.2,z:-237.7,length:5.0,width:.44,height:.096,yaw:-.02}),
  Object.freeze({x:428.6,z:-238.4,length:5.6,width:.48,height:.104,yaw:.018}),
]);
// 小さな目印：二番目の塩畝に載る低い塩の積み石と、細い棒・小さな橙の小布。
// 以前より低く小さくし、石は畝に埋めて接触影で浮きを抑える。
export const SALT_MARKER=Object.freeze({
  x:417.9,z:-236.55,ridge:1,cairnHeight:.30,stakeHeight:.42,clothHeight:.095,clothLength:.155,
});

// 既存の地形シェーダーの fragmentShader は「共有 common + terrain 本体」で構成される。
// 共有空モデル（skyRadiance と既存の色・雲・朝夕・夜の一式）だけを切り出して再利用する。
export function sharedSkyCommon(terrainFragment){
  const marker='uniform sampler2D localShade,yardShade;';
  const at=terrainFragment.indexOf(marker);
  if(at<=0)throw new Error('既存の共有空モデルを地形シェーダーから見つけられませんでした');
  return terrainFragment.slice(0,terrainFragment[at-1]==='\n'?at-1:at);
}

export const MIRROR_VERTEX=`
attribute float mirrorMask;
varying vec3 wp;
varying float vMirrorMask;
void main(){
  wp=position;vMirrorMask=mirrorMask;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}
`;

// 朝・夕の水鏡だけに使う色と幅の契約。既存の共有空モデル（skyRadiance）と
// 共有 uniform（sunVector, tideDawn, tideDusk, grain, clock）は変えず、その
// 後の重ねとして朝は薄い藤青と細い桃金、夕は紫が残る水と幅・長さの違う
// 途切れた銅の光だけを置く。値は下の GLSL のリテラルと一致させる。
export const SALT_OPEN_TIDE_ART=Object.freeze({
  dawnWater:Object.freeze([.42,.50,.80]),
  dawnGlint:Object.freeze([1,.76,.48]),
  duskCopper:Object.freeze([.62,.16,.055]),
  duskAmber:Object.freeze([1,.46,.12]),
  duskWisteria:Object.freeze([.54,.46,.74]),
  dawnSpine:380,dawnThread:120,
  duskAxis:40,duskCore:140,duskHalo:7,
  duskQuiet:.07,duskHaloStrength:.15,duskPiece:.70,duskSunKeep:.80,
  pieceSpread:Object.freeze([.46,.66]),pieceDense:Object.freeze([.42,.58]),
  glintSpread:Object.freeze([.54,.68]),glintGap:Object.freeze([.41,.57]),
});
export function saltOpenTideLane(align,phase){
  const u=Math.min(1,Math.max(0,Number(align)||0)),A=SALT_OPEN_TIDE_ART;
  if(phase==='dawn')return {spine:u**A.dawnSpine,thread:u**A.dawnThread};
  if(phase==='dusk')return {axis:u**A.duskAxis,core:u**A.duskCore,halo:u**A.duskHalo,quiet:A.duskQuiet,haloStrength:A.duskHaloStrength};
  return {spine:0,thread:0,axis:0,core:0,halo:0,quiet:0,haloStrength:0};
}
export function saltOpenTideSunKeep(sunDot){
  return 1-SALT_OPEN_TIDE_ART.duskSunKeep*smooth(.99900,.99975,Math.max(0,sunDot));
}

// 今回の新しい朝・夕の絵（paint=b）の色と筆の契約。値は下の GLSL リテラルと一致させる。
// 夕 = 静かな深い藤紫の地に、暖かい銅の大きい筆致（疎密と欠け、細粒にしない）。
// 朝 = 藤青の地に、白すぎない薄桃金。境目はにじんでほどけ、放射も等間隔縞も作らない。
export const SALT_OPEN_PAINT_ART=Object.freeze({
  duskDeep:Object.freeze([.05,.038,.22]),
  duskWisteria:Object.freeze([.095,.062,.32]),
  duskLift:Object.freeze([.13,.095,.42]),
  duskCopper:Object.freeze([.60,.17,.045]),
  duskAmber:Object.freeze([.92,.38,.06]),
  duskBurnt:Object.freeze([.34,.09,.028]),
  duskWaterDeep:Object.freeze([.028,.018,.105]),
  duskWater:Object.freeze([.045,.032,.16]),
  dawnIndigo:Object.freeze([.04,.073,.274]),
  dawnFuji:Object.freeze([.133,.214,.571]),
  dawnLilac:Object.freeze([.275,.342,.674]),
  dawnPeach:Object.freeze([.86,.55,.32]),
  dawnRose:Object.freeze([.62,.36,.30]),
  dawnWaterDeep:Object.freeze([.045,.07,.24]),
  duskCutLo:.56,duskCutHi:.75,duskWaterCutLo:.50,duskWaterCutHi:.72,
  duskStrokeSoft:.07,duskStrokeWeight:.82,duskSkyCover:.90,duskDiskCover:.12,
  duskWaterWeight:.72,
  dawnMeltWarp:.19,dawnSunDip:.115,dawnWarmLo:.02,dawnWarmHi:.225,dawnWarmWeight:.84,
  dawnSkyCover:.90,dawnDiskCover:.10,dawnGap:Object.freeze([.30,.46]),
  grainScales:Object.freeze([.05,.057,.085,.10,.11,.14,.155,.16,.17,.19,.23,.27,.29,.41,.43,.61,.62,.95,1.05,1.15,1.37,1.53,2.1]),
});
// 夕の筆の被覆（TH と同じ閾値）。密度と太陽近さから切れ目を決め、筆の値で欠けを作る。
export function saltPaintDuskCut(density,sunNear,water=false){
  const A=SALT_OPEN_PAINT_ART,x=Math.min(1,Math.max(0,(Number(density)||0)*.55+.45*(Number(sunNear)||0)));
  const hi=water?A.duskWaterCutHi:A.duskCutHi,lo=water?A.duskWaterCutLo:A.duskCutLo;
  return hi+(lo-hi)*x;
}
export function saltPaintPiece(value,cut,soft=SALT_OPEN_PAINT_ART.duskStrokeSoft){
  const t=Math.min(1,Math.max(0,(value-cut)/soft));return t*t*(3-2*t);
}

// 新しい夕の鏡面ブロックは、共有 skyRadiance の反映を土台に、夕空の筆致を
// 同じ向き（mirrorDir）で映したあと、水の上に遠近の大きい銅の筆致を重ねる。
function saltTwilightGateGLSL(dirName,water){
  const D=dirName;
  const twilightWaterDusk=water?`
    // 水: 静かな深い藤紫へ沈め、広い水面に大きい銅の筆致を疎密・欠けで置く。
    vec3 twWDeep=vec3(.028,.018,.105),twWBase=vec3(.045,.032,.16),twWCopper=vec3(.60,.17,.045),twWAmber=vec3(.92,.38,.06);
    c=mix(c,twWDeep,sat(opacity*tideDusk*.46*smoothstep(.01,.16,twA)));
    c=mix(c,twWBase,sat(opacity*tideDusk*.30*smoothstep(.015,.16,twA)*twFacing));
    c=mix(c,twWBase,sat(opacity*tideDusk*.55*smoothstep(.025,.105,twA)*(1.-smoothstep(.22,.36,twA))));
    float twAcrossW=dot(wp.xz,twAcrossAx),twAlongW=dot(wp.xz,twSunFz);
    float twWdens=texture2D(grain,vec2(twAcrossW*.017+clock*.0005,twAlongW*.043+.37+clock*.0004)).g;
    float twWb1=texture2D(grain,vec2(twAcrossW*.082+.13,twAlongW*.27+.58+clock*.0008)).r;
    float twWb2=texture2D(grain,vec2(twAcrossW*.19-.29,twAlongW*.61-.16+clock*.0011)).g;
    float twWval=twWb1*.62+twWb2*.38;
    float twWbroad=.30+.70*smoothstep(.05,.95,twFacing);
    float twWcut=mix(.72,.50,twWdens*(.50+.50*twWbroad));
    float twWpiece=smoothstep(twWcut,twWcut+.07,twWval);
    float twWhoriz=exp(-twA*5.2);
    float twWcover=twWpiece*(.26+.74*twWhoriz)*twWbroad;
    vec3 twWtone=mix(twWCopper,twWAmber,smoothstep(.34,.80,twWb2*.55+twWdens*.45));
    twWtone=mix(twWtone,vec3(.30,.085,.026),(1.-smoothstep(.30,.60,twWb1))*.50);
    float twWkeep=1.-.84*smoothstep(.9990,.9997,max(0.,dot(${D},sunVector)));
    c=mix(c,twWtone,sat(opacity*tideDusk*twWcover*.72*twWkeep));
    c+=twWAmber*opacity*tideDusk*twWpiece*twWhoriz*twWbroad*twWkeep*.08;`:'' ;
  const twilightWaterDawn=water?`
    // 水: 藤青に沈め、太陽への道は広くほどける桃金のにじみ。針にせず欠けを残す。
    vec3 twDWDeep=vec3(.045,.07,.24),twDWBase=vec3(.095,.15,.47),twDWPeach=vec3(.86,.55,.32),twDWRose=vec3(.62,.36,.30);
    c=mix(c,twDWDeep,sat(opacity*tideDawn*.26*(1.-smoothstep(.02,.20,twA))));
    c=mix(c,twDWBase,sat(opacity*tideDawn*.52*smoothstep(.012,.12,twA)));
    float twDAcross=dot(wp.xz,twAcrossAx),twDAlong=dot(wp.xz,twSunFz);
    float twDLane=pow(twFacing,7.)*.40+pow(twFacing,26.)*.24+pow(twFacing,70.)*.10;
    float twDD1=texture2D(grain,vec2(twDAcross*.050+clock*.0004,twDAlong*.057+clock*.0004+twA*.35)).g;
    float twDD2=texture2D(grain,vec2(twDAcross*.14-.17+twDD1*.06,twDAlong*.17+.43+clock*.0007)).r;
    float twDMelt=twDD1*.58+twDD2*.42;
    float twDGap=1.-smoothstep(.30,.46,twDMelt);
    float twDWash=exp(-twA*7.);
    float twDCover=twDLane*(.70+.50*(twDMelt-.30))*(1.-twDGap*.70)*(.55+.45*twDWash);
    float twDKeep=1.-.82*smoothstep(.9990,.9997,max(0.,dot(${D},sunVector)));
    c=mix(c,mix(twDWRose,twDWPeach,smoothstep(.18,.88,twFacing)),sat(opacity*tideDawn*twDCover*.64*twDKeep));
    c=mix(c,twDWPeach,sat(opacity*tideDawn*twDWash*.16*(.45+.55*twDMelt)*twDKeep));
    c+=twDWPeach*opacity*tideDawn*twDLane*twDMelt*exp(-twA*3.2)*.07*twDKeep;`:'' ;
  return `
    float twA=max(${D}.y,0.);
    vec2 twFz=${D}.xz/max(1e-4,length(${D}.xz));
    vec2 twSunFz=sunVector.xz/max(1e-4,length(sunVector.xz));
    float twSide=dot(twFz,vec2(-twSunFz.y,twSunFz.x));
    float twFacing=max(dot(twFz,twSunFz),0.);
    float twSunDot=max(0.,dot(${D},sunVector));
    vec2 twAcrossAx=vec2(-twSunFz.y,twSunFz.x);
    if(tideDusk>.0001){
      // 夕空: 深い藤紫の地を大きなうねりで濃淡づけ、裾は左右へ広い銅の帯にする。
      vec3 twDeep=vec3(.05,.038,.22),twWist=vec3(.095,.062,.32),twLift=vec3(.13,.095,.42);
      vec3 twCopper=vec3(.60,.17,.045),twAmber=vec3(.92,.38,.06),twBurnt=vec3(.34,.09,.028);
      vec3 twD=mix(twWist,twDeep,smoothstep(.015,.34,twA));
      float twV1=texture2D(grain,vec2(twSide*.085+twA*.04+clock*.0004,twA*.62+.27)).g;
      float twV2=texture2D(grain,vec2(twSide*.23-twA*.07-.13,twA*1.15+.52)).r;
      twD=mix(twD,twLift,sat((twV1-.42)*1.1)*.50);
      twD=mix(twD,twDeep,sat((.43-twV1)*1.2)*.55);
      float twGlow=exp(-twA*14.)*mix(.06,.32,smoothstep(.1,.95,twFacing));
      twD=mix(twD,twCopper,sat(twGlow*(.55+.45*twV2)));
      // 大きい銅の筆致: 横へ長く、密度のむらと欠けで所々途切れ、裾から上へ薄れる。
      float twWarp1=texture2D(grain,vec2(twSide*.16+clock*.0006,twA*.95+.19)).g;
      float twWarp2=texture2D(grain,vec2(twSide*.41-.07-clock*.0008,twA*2.1-.23)).r;
      float twBu=twSide*.155+twWarp1*.34;
      float twBv=twA*1.05+twWarp2*.16+.31;
      float twBrush1=texture2D(grain,vec2(twBu,twBv)).r;
      float twBrush2=texture2D(grain,vec2(twBu*.61+.17,twBv*1.53-.11+clock*.0007)).g;
      float twDens=texture2D(grain,vec2(twSide*.072+.33+clock*.0003,twA*.55+.61)).g;
      float twVal=twBrush1*.60+twBrush2*.40;
      float twCut=mix(.75,.56,twDens*.55+.45*smoothstep(.05,.85,twFacing));
      float twPiece=smoothstep(twCut,twCut+.07,twVal);
      twPiece*=smoothstep(.03,.08,twA)*(1.-smoothstep(.17,.33,twA));
      vec3 twTone=mix(twCopper,twAmber,smoothstep(.36,.78,twBrush2*.6+twDens*.4));
      twTone=mix(twTone,twBurnt,(1.-smoothstep(.25,.55,twBrush1))*.55);
      twD=mix(twD,twTone,sat(twPiece*.82));
      twD=mix(twD,twAmber,sat(pow(twSunDot,40.)*.18+pow(twSunDot,120.)*.32));
      twD=mix(twD,vec3(1.,.70,.36),sat(pow(twSunDot,220.)*.45));
      float twKeep=smoothstep(.9990,.9997,twSunDot);
      c=mix(c,twD,.90-.78*twKeep);
      ${twilightWaterDusk}
    }
    if(tideDawn>.0001){
      // 朝空: 藤青の地に、薄桃金を裾と太陽まわりへ。境目は大きなにじみで溶かす。
      vec3 twFuji=vec3(.133,.214,.571),twIndigo=vec3(.04,.073,.274),twPeach=vec3(.86,.55,.32),twRose=vec3(.62,.36,.30),twLilac=vec3(.275,.342,.674);
      vec3 twM=mix(twFuji,twIndigo,smoothstep(.02,.34,twA));
      float twM1=texture2D(grain,vec2(twSide*.10+twA*.05+clock*.0004,twA*.72+.21)).g;
      float twM2=texture2D(grain,vec2(twSide*.29+twA*.07-.17-clock*.0006+twM1*.11,twA*1.37-.33+twM1*.07)).r;
      twM=mix(twM,twLilac,sat((twM1-.44)*1.0)*.45);
      twM=mix(twM,twIndigo,sat(.42-twM2)*.40);
      float twSunNear=pow(twSunDot,3.);
      float twMelt=twM1*.56+twM2*.44;
      float twT=twA+(twMelt-.5)*.19-.115*twSunNear;
      float twWarm=1.-smoothstep(.02,.225,twT);
      twM=mix(twM,mix(twRose,twPeach,smoothstep(.28,.88,twWarm)),sat(twWarm*.84));
      twM=mix(twM,twPeach,sat(pow(twSunDot,10.)*.22+pow(twSunDot,30.)*.18));
      float twMKeep=smoothstep(.9990,.9997,twSunDot);
      c=mix(c,twM,.90-.80*twMKeep);
      ${twilightWaterDawn}
    }
`;
}

// 夕・朝の新しい空の断片。共有 common と skyRadiance をそのまま先に通し、
// 共有の重み（tideDawn/tideDusk）が入っているときだけ同じ門の中で絵を重ねる。
export function twilightSkyFragmentSource(sharedCommon){
  return sharedCommon+`
varying vec3 ray;
varying vec2 domeUV;
void main(){
  vec3 twDir=normalize(ray);
  vec3 c=skyRadiance(twDir,domeUV);
  if(tideDawn+tideDusk>.0001){${saltTwilightGateGLSL('twDir',false)}
  }
  gl_FragColor=vec4(c,1.);
  #include <colorspace_fragment>
}
`;
}

// 直前の朝・夕の鏡面ブロック（paint=a の旧絵）。比較用にそのまま残す。
const LEGACY_TIDE_MIRROR_BLOCK=`
    // 非公開の朝夕見本。上の skyRadiance 鏡像（太陽円盤・光暈・空の映り）を
    // 最初にそのまま書き、その後に共有 sunVector と同じ方位の軸へだけ重ねる。
    // 昼は tideDawn=tideDusk=0 でこのブロックごと通らない。
    vec2 sunFlatM=sunVector.xz/max(1e-4,length(sunVector.xz));
    vec2 sideAxisM=vec2(-sunFlatM.y,sunFlatM.x);
    vec2 toFragM=-eye.xz;toFragM/=max(1e-4,length(toFragM));
    float alignM=sat(dot(toFragM,sunFlatM));
    float acrossM=dot(wp.xz,sideAxisM),alongM=dot(wp.xz,sunFlatM);
    float grazeM=pow(1.-sat(eye.y),3.);
    float mottleM=texture2D(grain,vec2(wp.x*.0046+wp.z*.0023+clock*.0011,wp.z*.0042+clock*.0008)).r;
    float shadeM=1.-.26*clamp(.35+.65*smoothstep(26.,170.,dist),0.,1.)*(mottleM-.5)*2.;
    // 復帰した太陽円盤と近い光暈には、朝夕とも追加色を乗せすぎない。
    float sunKeep=1.-.80*smoothstep(.99900,.99975,max(0.,dot(mirrorDir,sunVector)));
    if(tideDawn>.0001){
      // 朝: 薄い藤青の水面に、細い桃金の光を粒の破線と隙間で散らす。
      vec3 peachGold=vec3(1.,.76,.48),fujiBlue=vec3(.42,.50,.80);
      float spineM=pow(alignM,380.),threadM=pow(alignM,120.);
      float frayM=texture2D(grain,vec2(acrossM*.85+clock*.006,alongM*.033+clock*.014)).g;
      float laceM=texture2D(grain,vec2(acrossM*2.3-clock*.011,alongM*.085+clock*.021)).b;
      float strandM=smoothstep(.28,.66,frayM*.62+laceM*.38);
      float dashM=texture2D(grain,vec2(acrossM*.76+clock*.005,alongM*.45+clock*.016)).b;
      float gapM=texture2D(grain,vec2(acrossM*.27-clock*.007,alongM*.20+clock*.010)).g;
      float glintM=smoothstep(.54,.68,dashM*.58+gapM*.42)*smoothstep(.41,.57,gapM);
      c=mix(c,fujiBlue,sat(opacity*tideDawn*(.40+.16*threadM)*(.50+.50*strandM)*(.36+.64*grazeM)*shadeM*sunKeep));
      c+=peachGold*opacity*tideDawn*(spineM*.58+threadM*.18)*glintM*shadeM*exp(-dist*.0030)*.84*sunKeep;
    }
    if(tideDusk>.0001){
      // 夕: 水に紫（藤紫）を静かに残し、銅は幅も長さも違う途切れた片だけ。
      vec3 copper=vec3(.62,.16,.055),amber=vec3(1.,.46,.12),wisteria=vec3(.54,.46,.74);
      float axisM=pow(alignM,40.),haloM=pow(alignM,7.);
      float spreadM=texture2D(grain,vec2(acrossM*.16+clock*.003,alongM*.029+clock*.004)).g;
      float denseM=texture2D(grain,vec2(acrossM*.055-clock*.002,alongM*.022+clock*.003)).r;
      float dashM=texture2D(grain,vec2(acrossM*.63+clock*.011,alongM*.47-clock*.016)).b;
      float piecesM=smoothstep(.50,.64,dashM*.58+denseM*.42)*smoothstep(.42,.58,denseM);
      float laneM=mix(pow(alignM,140.),axisM,smoothstep(.46,.66,spreadM))*piecesM;
      c=mix(c,wisteria,sat(opacity*tideDusk*(.07+.15*haloM)*shadeM*sunKeep));
      c=mix(c,mix(copper,amber,.10+.22*dashM),sat(opacity*tideDusk*laneM*shadeM*.70*sunKeep));
      c+=amber*opacity*tideDusk*laneM*denseM*shadeM*.15*sunKeep;
    }
`;
export function saltTwilightMirrorBlock(sharedCommon,variant='b'){
  return variant==='a'?LEGACY_TIDE_MIRROR_BLOCK:saltTwilightGateGLSL('mirrorDir',true);
}

// ---------------------------------------------------------------------------
// 閉ざされた架空世界のための四つの空（群青・朱赤・薄桃・網雲）。
// 既存の昼・朝・夕（paint=a/b）には触れず、`?sky=...` のときだけ、同じ昼の
// 固定位置・向き・画角・時刻のまま、空ドームと水鏡へ同じ絵を描く。
// 雲も色も、方向だけを受け取る一つの関数 saltSkyArt(dir,base) の中で作る。
// 空ドームは光線 dir、水鏡は反射方向 mirrorDir を同じ関数へ渡すので、
// 地形の後塗りではなく、空の形と色がそのまま水面に一つの絵として映る。
// ---------------------------------------------------------------------------
export const SALT_OPEN_NEW_SKIES=Object.freeze({
  blue:Object.freeze({id:'blue',label:'群青',title:'群青の深い空',aliases:Object.freeze(['blue','ultramarine','cobalt','1'])}),
  red:Object.freeze({id:'red',label:'朱赤',title:'暗い赤と朱の空',aliases:Object.freeze(['red','vermilion','crimson','2'])}),
  pink:Object.freeze({id:'pink',label:'薄桃',title:'薄桃と藤色の層雲',aliases:Object.freeze(['pink','peach','wisteria','3'])}),
  melon:Object.freeze({id:'melon',label:'網雲',title:'メロン網目の雲',aliases:Object.freeze(['melon','net','cantaloupe','4'])}),
});
export const SALT_OPEN_NEW_SKY_ORDER=Object.freeze(['blue','red','pink','melon']);
export function saltOpenNewSkyVariant(value){
  const v=String(value??'').toLowerCase();
  if(!v||v==='none'||v==='day')return 'none';
  for(const key of SALT_OPEN_NEW_SKY_ORDER)if(key===v||SALT_OPEN_NEW_SKIES[key].aliases.includes(v))return key;
  return 'none';
}
export function saltOpenSkyVariant(search=''){
  const m=/(?:^|[?&])(?:sky|newsky)=([a-z0-9]+)(?:&|$)/i.exec(String(search??''));
  return m?saltOpenNewSkyVariant(m[1]):'none';
}
// 四つの空はすべて同じ昼の固定姿勢と時刻を共有する。呼び出し側で別々の
// カメラを作らず、saltOpenPose('day') と saltOpenTimeFieldState('day') を読む。
export function saltOpenNewSkySample(kind){
  const key=saltOpenNewSkyVariant(kind);
  if(key==='none')return null;
  const pose=saltOpenPose('day'),field=saltOpenTimeFieldState('day');
  return {key,id:key,label:SALT_OPEN_NEW_SKIES[key].label,title:SALT_OPEN_NEW_SKIES[key].title,
    query:`?sky=${key}`,pose,hour:field.hour,day:field.day,heading:pose.heading,pitch:pose.pitch,fov:pose.fov};
}

// 色の契約（リニア値）。GLSL のリテラルはこの配列から生成し、テストでも同じ値を見る。
export const SALT_OPEN_SKY_ART=Object.freeze({
  blue:Object.freeze({
    horizon:Object.freeze([.10,.20,.30]),
    mid:Object.freeze([.014,.055,.30]),
    cobalt:Object.freeze([.008,.032,.28]),
    zenith:Object.freeze([.004,.008,.12]),
    deep:Object.freeze([.002,.004,.06]),
    veil:Object.freeze([.38,.56,.77]),
    pearl:Object.freeze([.62,.55,.38]),
  }),
  red:Object.freeze({
    dark:Object.freeze([.022,.003,.006]),
    wine:Object.freeze([.075,.008,.014]),
    brick:Object.freeze([.16,.022,.014]),
    vermilion:Object.freeze([.52,.062,.022]),
    copper:Object.freeze([.58,.19,.05]),
  }),
  pink:Object.freeze({
    peach:Object.freeze([.74,.50,.42]),
    rose:Object.freeze([.44,.26,.40]),
    wisteria:Object.freeze([.44,.33,.58]),
    wisteriaDeep:Object.freeze([.09,.06,.24]),
    cloudPeach:Object.freeze([.90,.70,.54]),
    cloudPeachShade:Object.freeze([.50,.28,.30]),
    cloudWisteria:Object.freeze([.22,.15,.40]),
    lilacLight:Object.freeze([.62,.48,.70]),
    haze:Object.freeze([.84,.70,.72]),
  }),
  melon:Object.freeze({
    low:Object.freeze([.68,.50,.30]),
    mid:Object.freeze([.48,.59,.44]),
    high:Object.freeze([.15,.28,.24]),
    deep:Object.freeze([.035,.065,.075]),
    net:Object.freeze([.86,.80,.64]),
    netShade:Object.freeze([.48,.50,.40]),
    netWarm:Object.freeze([.88,.74,.50]),
    shadow:Object.freeze([.20,.29,.23]),
  }),
});
// 形の契約。GLSL の閾値・帯・密度もこの値から生成するので、Node 側の
// 統計検査と同じ式を空と鏡の両方が使う。
export const SALT_OPEN_SKY_SHAPE=Object.freeze({
  blue:Object.freeze({
    mirror:Object.freeze([.001,.012,.015,.06,.08,.19,.22,.38]),
    veilBand:Object.freeze([.16,.19,.29,.385]),
    ribbonBand:Object.freeze([.02,.05,.095,.15]),
    cirrus:Object.freeze([.54,.64]), ribbon:Object.freeze([.48,.60]),
    baseHaze:Object.freeze([.04,28]),
  }),
  red:Object.freeze({
    bands:Object.freeze([
      Object.freeze([.015,.05,.12,.185]),
      Object.freeze([.155,.195,.27,.325]),
      Object.freeze([.30,.335,.44]),
    ]),
    cut:Object.freeze([.56,.45]),
    underShift:.022, underRange:Object.freeze([-.012,.06]),
    bodyA:Object.freeze([-.035,.025]), bodyB:Object.freeze([-.01,.045]), bodyC:Object.freeze([-.055,.025]),
    copperPatch:Object.freeze([.52,.68]), copperWeight:.50, rimWeight:.78, undersideWeight:.32,
    quiet:Object.freeze([.42,.64,.24]), baseHaze:Object.freeze([.06,26]),
  }),
  pink:Object.freeze({
    lowBand:Object.freeze([.015,.05,.115,.155]),
    upBand:Object.freeze([.22,.25,.32,.40]),
    lowCut:Object.freeze([.55,.45]), upCut:Object.freeze([.55,.45]),
    gap:Object.freeze([.185,.030,.44]),
    baseHaze:Object.freeze([.06,24]),
  }),
  melon:Object.freeze({
    cellX:Object.freeze([.17,.29]), cellY:Object.freeze([.31,.56]),
    warp:.22, wobble:Object.freeze([.045,-.032]), coordinateOffset:Object.freeze([.23,.47]),
    netLo:0, netHi:.32, brushAmp:.42, brushBase:.20,
    halo:Object.freeze([.15,.92]), haloShift:Object.freeze([-.008,.010]), haloWeight:.08,
    coverBand:Object.freeze([.025,.075,.34,.42]), coverTopKeep:.76,
    density:Object.freeze([.28,.52]), gapFloor:.05, tear:Object.freeze([.34,.56,.25]), netWeight:.96,
    baseHaze:Object.freeze([.12,24]),
  }),
});
// 網雲 B（新しい絵）の契約。A（直前の網雲）は上の SALT_OPEN_SKY_ART/SHAPE を
// そのまま読み、B は下の別契約だけを使う。既存の青・朱赤・薄桃は変えない。
export const SALT_OPEN_MELON_B_ART=Object.freeze({
  clearLow:Object.freeze([.62,.80,.78]),
  clearMid:Object.freeze([.36,.62,.66]),
  clearHigh:Object.freeze([.14,.36,.46]),
  clearDeep:Object.freeze([.04,.15,.26]),
  cloudShade:Object.freeze([.56,.49,.36]),
  cloud:Object.freeze([.84,.76,.60]),
  cloudLight:Object.freeze([.90,.83,.67]),
  net:Object.freeze([.90,.84,.68]),
  netShade:Object.freeze([.58,.52,.38]),
  netWarm:Object.freeze([.90,.76,.52]),
});
export const SALT_OPEN_MELON_B_SHAPE=Object.freeze({
  bankScale:Object.freeze([.055,.10,.21,.37,.13,.19,-.07,.61]), bankMain:.74,
  puff:Object.freeze([.24,.95,.17,.13,.14]),
  bankLo:.54, bankHi:.68, coreLo:.60, rimHi:.76,
  deckLo:.025, deckHi:.10, topLo:.26, topHi:.40, topKeep:.82,
  bodyWeight:.94, rimWeight:.85, cloudSoft:Object.freeze([.10,.14]),
  warp:Object.freeze([.17,.15,.09,.23,.21,.19,-.12,.58]), warpAmp:.14,
  slant:.42, vary:Object.freeze([.08,.07,.31,.44]), cellAlong:Object.freeze([.40,.72]), cellAcross:Object.freeze([1.55,.95]),
  coordinateOffset:Object.freeze([.23,.47]), cellShift:Object.freeze([.009,.004,.006,.007]),
  brush:Object.freeze([.23,.49,.17,.19]), brushAmp:.38, brushBase:.50,
  netThick:Object.freeze([.02,.30]), netThin:Object.freeze([.20,.44]), thinWeight:.70,
  strand:Object.freeze([1.2,2.9,.11,.53]), thread:Object.freeze([.30,.75]),
  tear:Object.freeze([.12,.09,.33,.62]), tearBand:Object.freeze([.34,.58]), gapFloor:.10,
  netWeight:.92, baseHaze:Object.freeze([.10,24]),
});
// Node 検査用：網雲の房サイズの偏りと、柔らかい網の太さ・抜けを GLSL と同じ式で返す。
export function saltSkyMelonScale(bias){
  const S=SALT_OPEN_SKY_SHAPE.melon,b=Math.min(1,Math.max(0,Number(bias)||0));
  return {x:S.cellX[0]+(S.cellX[1]-S.cellX[0])*b,y:S.cellY[0]+(S.cellY[1]-S.cellY[0])*b};
}
export function saltSkyMelonNet(cell,density,brush=.5,cover=1,tear=.5){
  const S=SALT_OPEN_SKY_SHAPE.melon,c=Math.min(1,Math.max(0,Number(cell)||0)),b=Math.min(1,Math.max(0,Number(brush)||0));
  const soft=(1-c)+S.brushAmp*(b-S.brushBase);
  let t=Math.min(1,Math.max(0,(soft-S.netLo)/(S.netHi-S.netLo)));t=t*t*(3-2*t);
  const s=Math.min(1,Math.max(0,(Math.min(1,Math.max(0,Number(density)||0))-S.density[0])/(S.density[1]-S.density[0])));
  const gaps=S.gapFloor+(1-S.gapFloor)*s*s*(3-2*s);
  const tr=Math.min(1,Math.max(0,Number(tear)||0));let u=Math.min(1,Math.max(0,(tr-S.tear[0])/(S.tear[1]-S.tear[0])));u=u*u*(3-2*u);
  const broken=S.tear[2]+(1-S.tear[2])*u;
  return Math.min(1,Math.max(0,t*gaps*broken*cover*S.netWeight));
}
// 数値を GLSL の浮動小数リテラルにする（0.5 -> .5、1 -> 1.）。
const skyNum=n=>{const v=Math.round(Number(n)*1e4)/1e4;let s=String(v);if(s.includes('.')){s=s.replace(/^(-?)0\./,'$1.');return s;}return s+'.';};
const skyVec=c=>`vec3(${c.map(skyNum).join(',')})`;

function saltSkyBlueSource(){
  const A=SALT_OPEN_SKY_ART.blue,S=SALT_OPEN_SKY_SHAPE.blue,[m0,m1,m2,m3,m4,m5,m6,m7]=S.mirror;
  const [v0,v1,v2,v3]=S.veilBand,[r0,r1,r2,r3]=S.ribbonBand,[bh,bd]=S.baseHaze;
  return `
vec3 saltSkyArt(vec3 dir,vec3 base){
  float a=max(dir.y,0.);
  float az=atan(dir.z,dir.x);
  vec3 col=mix(${skyVec(A.horizon)},${skyVec(A.mid)},smoothstep(${skyNum(m0)},${skyNum(m1)},a));
  col=mix(col,${skyVec(A.cobalt)},smoothstep(${skyNum(m2)},${skyNum(m3)},a));
  col=mix(col,${skyVec(A.zenith)},smoothstep(${skyNum(m4)},${skyNum(m5)},a));
  col=mix(col,${skyVec(A.deep)},smoothstep(${skyNum(m6)},${skyNum(m7)},a)*.84);
  float hz=texture2D(grain,vec2(az*.06+.17,a*.10+.4)).r;
  col=mix(col,${skyVec(A.pearl)},exp(-a*34.)*.14*(.55+.45*smoothstep(.3,.8,hz)));
  // 高い所の薄い巻雲。白ではなく淡い青、横に長い途切れた筆致。
  float w1=texture2D(grain,vec2(az*.22+.31,a*.80+.17)).r;
  float w2=texture2D(grain,vec2(az*.36+.11+w1*.05,a*1.30+.53)).g;
  float w3=texture2D(grain,vec2(az*.10+.66,a*.18+.71)).r;
  float cirrus=smoothstep(${skyNum(S.cirrus[0])},${skyNum(S.cirrus[1])},w1*.55+w2*.45);
  cirrus*=smoothstep(${skyNum(v0)},${skyNum(v1)},a)*(1.-smoothstep(${skyNum(v2)},${skyNum(v3)},a));
  cirrus*=smoothstep(.48,.68,w3);
  col=mix(col,${skyVec(A.veil)},cirrus*(.60+.20*w2));
  // 天頂へ沈むコバルトの濃い筋。左右にゆっくりした差だけを作る。
  float sink=smoothstep(.40,.66,texture2D(grain,vec2(az*.055+.43,a*.30+.29)).g);
  col=mix(col,${skyVec(A.cobalt)},sink*smoothstep(.15,.32,a)*.36);
  // 低い所の淡い帯。水鏡にも同じ向きで映る。
  float low=smoothstep(${skyNum(S.ribbon[0])},${skyNum(S.ribbon[1])},texture2D(grain,vec2(az*.14+.52,a*1.8+.33)).r*.6+texture2D(grain,vec2(az*.24-.08,a*2.6+.61)).g*.4);
  low*=smoothstep(${skyNum(r0)},${skyNum(r1)},a)*(1.-smoothstep(${skyNum(r2)},${skyNum(r3)},a));
  col=mix(col,${skyVec(A.veil)},low*.34);
  col=mix(col,base,${skyNum(bh)}*exp(-a*${skyNum(bd)}));
  return col;
}`;
}
function saltSkyRedSource(){
  const A=SALT_OPEN_SKY_ART.red,S=SALT_OPEN_SKY_SHAPE.red;
  const [b00,b01,b02,b03]=S.bands[0],[b10,b11,b12,b13]=S.bands[1],[b20,b21]=S.bands[2];
  const [cDense,cSparse]=S.cut,[uLo,uHi]=S.underRange,[a0,a1]=S.bodyA,[q0,q1]=S.bodyB,[c0,c1]=S.bodyC;
  const [p0,p1]=S.copperPatch,[qi0,qi1,qiW]=S.quiet,[bh,bd]=S.baseHaze;
  return `
vec3 saltSkyArt(vec3 dir,vec3 base){
  float a=max(dir.y,0.);
  float az=atan(dir.z,dir.x);
  vec3 col=mix(${skyVec(A.wine)},${skyVec(A.dark)},smoothstep(.06,.38,a));
  col=mix(col,${skyVec(A.brick)},(1.-smoothstep(.012,.065,a))*.36);
  col=mix(col,${skyVec(A.vermilion)},(1.-smoothstep(.006,.028,a))*.16);
  float warp=texture2D(grain,vec2(az*.08+.11,a*.08+.23)).r-.5;
  // 高度で横へずらし、雲の塊が縦に積み上がって炎の柱に見えないようにする。
  vec2 fUv=vec2(az*.24+a*.55+.39+warp*.10,a*.30+.17);
  vec2 fUv2=vec2(az*.42+a*.85-.07+warp*.06,a*.50-.09);
  float field=texture2D(grain,fUv).r*.66+texture2D(grain,fUv2).g*.34;
  float dens=texture2D(grain,vec2(az*.10+.61,a*.07+.44)).g;
  float cut=mix(${skyNum(cDense)},${skyNum(cSparse)},dens);
  float bandA=smoothstep(${skyNum(b00)},${skyNum(b01)},a)*(1.-smoothstep(${skyNum(b02)},${skyNum(b03)},a));
  float bandB=smoothstep(${skyNum(b10)},${skyNum(b11)},a)*(1.-smoothstep(${skyNum(b12)},${skyNum(b13)},a));
  float bandC=smoothstep(${skyNum(b20)},${skyNum(b21)},a);
  float bodyA=smoothstep(cut${skyNum(a0)},cut+${skyNum(a1)},field)*bandA;
  float bodyB=smoothstep(cut+${skyNum(q0)},cut+${skyNum(q1)},field)*bandB;
  float bodyC=smoothstep(cut${skyNum(c0)},cut+${skyNum(c1)},field)*bandC*.90;
  float cover=max(bodyA,max(bodyB,bodyC));
  float fieldLow=texture2D(grain,vec2((fUv.x-${skyNum(S.underShift*.55)}),(a-${skyNum(S.underShift)})*.30+.17)).r*.66+texture2D(grain,vec2((fUv2.x-${skyNum(S.underShift*.85)}),(a-${skyNum(S.underShift)})*.50-.09)).g*.34;
  float under=smoothstep(${skyNum(uLo)},${skyNum(uHi)},field-fieldLow);
  vec3 cloud=mix(${skyVec(A.dark)},${skyVec(A.wine)},smoothstep(cut,cut+.26,field));
  cloud=mix(cloud,${skyVec(A.brick)},smoothstep(cut+.10,cut+.32,field)*.18);
  cloud=mix(cloud,${skyVec(A.brick)},under*.55*smoothstep(cut+.01,cut+.09,field));
  col=mix(col,cloud,cover*.90);
  col=mix(col,${skyVec(A.vermilion)},under*cover*${skyNum(S.undersideWeight)});
  float rim=smoothstep(cut-.030,cut+.005,field)*(1.-smoothstep(cut+.006,cut+.050,field));
  rim*=(bandA+bandB+bandC*.75);
  col=mix(col,${skyVec(A.vermilion)},sat(rim*(.35+.55*under))*${skyNum(S.rimWeight)});
  float copperPatch=smoothstep(${skyNum(p0)},${skyNum(p1)},texture2D(grain,vec2(az*.22+.27,a*.22+.68)).r);
  float copper=rim*copperPatch*under*(.55+.45*bandA);
  col=mix(col,${skyVec(A.copper)},sat(copper)*${skyNum(S.copperWeight)});
  float quiet=smoothstep(${skyNum(qi0)},${skyNum(qi1)},texture2D(grain,vec2(az*.07+.73,a*.06+.31)).g);
  col=mix(col,${skyVec(A.dark)},quiet*${skyNum(qiW)}*(1.-cover));
  col=mix(col,base,${skyNum(bh)}*exp(-a*${skyNum(bd)}));
  return col;
}`;
}
function saltSkyPinkSource(){
  const A=SALT_OPEN_SKY_ART.pink,S=SALT_OPEN_SKY_SHAPE.pink;
  const [l0,l1,l2,l3]=S.lowBand,[u0,u1,u2,u3]=S.upBand,[lcD,lcS]=S.lowCut,[ucD,ucS]=S.upCut,[bh,bd]=S.baseHaze;
  return `
vec3 saltSkyArt(vec3 dir,vec3 base){
  float a=max(dir.y,0.);
  float az=atan(dir.z,dir.x);
  vec3 col=mix(${skyVec(A.peach)},${skyVec(A.rose)},smoothstep(.008,.06,a));
  col=mix(col,${skyVec(A.wisteria)},smoothstep(.165,.29,a));
  // 二つの雲の層のあいだに、雲の入らない淡い余白の帯を残す。
  float gd=(a-${skyNum(S.gap[0])})/${skyNum(S.gap[1])};
  col=mix(col,${skyVec(A.haze)},exp(-gd*gd)*${skyNum(S.gap[2])});
  // 下の層：丸くやわらかい薄桃の雲。房ごとに形も大きさも揃えない。
  float l1=texture2D(grain,vec2(az*.30+.13,a*.34+.27)).r;
  float l2=texture2D(grain,vec2(az*.55-.07+l1*.05,a*.60+.51)).g;
  float lowField=l1*.6+l2*.4;
  float lowDens=texture2D(grain,vec2(az*.10+.42,a*.07+.11)).g;
  float lowCut=mix(${skyNum(lcD)},${skyNum(lcS)},lowDens);
  float lowBand=smoothstep(${skyNum(l0)},${skyNum(l1)},a)*(1.-smoothstep(${skyNum(l2)},${skyNum(l3)},a));
  float lowCover=smoothstep(lowCut-.020,lowCut+.060,lowField)*lowBand;
  vec3 peachCloud=mix(${skyVec(A.cloudPeachShade)},${skyVec(A.cloudPeach)},smoothstep(lowCut-.015,lowCut+.03,lowField));
  peachCloud=mix(peachCloud,${skyVec(A.lilacLight)},smoothstep(lowCut+.10,lowCut+.26,lowField)*.20);
  col=mix(col,peachCloud,lowCover*.96);
  // 上の層：横に裂けた藤色の雲の膜。下の薄桃層とは空の余白で分ける。
  float u1=texture2D(grain,vec2(az*.22+.23,a*.26+.61)).r;
  float u2=texture2D(grain,vec2(az*.38-.31+u1*.05,a*.50+.14)).g;
  float upField=u1*.6+u2*.4;
  float upDens=texture2D(grain,vec2(az*.09+.57,a*.07+.32)).g;
  float upCut=mix(${skyNum(ucD)},${skyNum(ucS)},upDens);
  float upBand=smoothstep(${skyNum(u0)},${skyNum(u1)},a)*(1.-smoothstep(${skyNum(u2)},${skyNum(u3)},a));
  float upCover=smoothstep(upCut-.015,upCut+.050,upField)*upBand;
  vec3 wCloud=mix(${skyVec(A.wisteriaDeep)},${skyVec(A.cloudWisteria)},smoothstep(upCut,upCut+.12,upField));
  wCloud=mix(wCloud,${skyVec(A.lilacLight)},smoothstep(upCut+.11,upCut+.28,upField)*.30);
  col=mix(col,wCloud,upCover*.92);
  col=mix(col,base,${skyNum(bh)}*exp(-a*${skyNum(bd)}));
  return col;
}`;
}
function saltSkyMelonLegacySource(){
  const A=SALT_OPEN_SKY_ART.melon,S=SALT_OPEN_SKY_SHAPE.melon;
  const [x0,x1]=S.cellX,[y0,y1]=S.cellY,[w0,w1]=S.wobble,[o0,o1]=S.coordinateOffset;
  const [h0,h1]=S.halo,[hs0,hs1]=S.haloShift;
  const [c0,c1,c2,c3]=S.coverBand,[d0,d1]=S.density,[bh,bd]=S.baseHaze;
  return `
vec3 saltSkyArt(vec3 dir,vec3 base){
  float a=max(dir.y,0.);
  float az=atan(dir.z,dir.x);
  vec3 col=mix(${skyVec(A.low)},${skyVec(A.mid)},smoothstep(.012,.13,a));
  col=mix(col,${skyVec(A.high)},smoothstep(.15,.32,a));
  col=mix(col,${skyVec(A.deep)},smoothstep(.25,.40,a)*.60);
  // 房の大きさを低い周波数で偏らせ、座標を大きく曲げて格子を崩す。
  float bias=texture2D(grain,vec2(az*.07+.17,a*.06+.41)).g;
  float xb=mix(${skyNum(x0)},${skyNum(x1)},bias),yb=mix(${skyNum(y0)},${skyNum(y1)},bias);
  vec2 warp=vec2(texture2D(grain,vec2(az*.16+.09,a*.14+.23)).r,texture2D(grain,vec2(az*.18-.12,a*.16+.58)).g)-.5;
  float wob=texture2D(grain,vec2(az*.28+.37,a*.25+.07)).r-.5;
  vec2 nc=vec2(az*xb,a*yb)+warp*${skyNum(S.warp)}+wob*vec2(${skyNum(w0)},${skyNum(w1)})+vec2(${skyNum(o0)},${skyNum(o1)});
  // 少しずらした面の最小値で縁を柔らかく太くする。ずらしは小さく、輪郭線を増やさない。
  float c1=texture2D(grain,nc).a;
  float c2=texture2D(grain,nc+vec2(.007,.005)).a;
  float c3=texture2D(grain,nc-vec2(.005,.008)).a;
  float cell=min(c1,min(c2,c3));
  float brush=texture2D(grain,vec2(az*.20+.49,a*.18+.19)).g;
  // 房の内側を塗りつぶさず、筆の濃淡で網を太くしたり細くしたりする。
  float soft=(1.-cell)+${skyNum(S.brushAmp)}*(brush-${skyNum(S.brushBase)});
  float net=smoothstep(${skyNum(S.netLo)},${skyNum(S.netHi)},soft);
  float halo=1.-smoothstep(${skyNum(h0)},${skyNum(h1)},texture2D(grain,nc+vec2(${skyNum(hs0)},${skyNum(hs1)})).a);
  float cover=smoothstep(${skyNum(c0)},${skyNum(c1)},a)*(1.-smoothstep(${skyNum(c2)},${skyNum(c3)},a)*${skyNum(S.coverTopKeep)});
  float dens=texture2D(grain,vec2(az*.06+.57,a*.045+.33)).g;
  float gaps=mix(${skyNum(S.gapFloor)},1.,smoothstep(${skyNum(d0)},${skyNum(d1)},dens));
  float tear=texture2D(grain,vec2(az*.11+.33,a*.085+.62)).r;
  float broken=${skyNum(S.tear[2])}+${skyNum(1-S.tear[2])}*smoothstep(${skyNum(S.tear[0])},${skyNum(S.tear[1])},tear);
  net*=gaps*broken*cover;
  halo*=gaps*broken*cover;
  col=mix(col,${skyVec(A.shadow)},sat(halo*${skyNum(S.haloWeight)}));
  vec3 ridge=mix(${skyVec(A.netWarm)},${skyVec(A.net)},smoothstep(.25,.70,brush));
  vec3 netCol=mix(${skyVec(A.netShade)},ridge,.45+.55*smoothstep(.34,.74,brush));
  col=mix(col,netCol,sat(net*${skyNum(S.netWeight)}));
  col=mix(col,base,${skyNum(bh)}*exp(-a*${skyNum(bd)}));
  return col;
}`;
}
function saltSkyMelonSource(){
  const A=SALT_OPEN_MELON_B_ART,S=SALT_OPEN_MELON_B_SHAPE;
  const [b0,b1,b2,b3,b4,b5,b6,b7]=S.bankScale,[p0,p1,p2,p3,pa]=S.puff;
  const [w0,w1,w2,w3,w4,w5,w6,w7]=S.warp;
  const [v0,v1,v2,v3]=S.vary,[u0,u1]=S.cellAlong,[x0,x1]=S.cellAcross,[o0,o1]=S.coordinateOffset;
  const [h0,h1,h2,h3]=S.cellShift,[r0,r1,r2,r3]=S.brush;
  const [n0,n1]=S.netThick,[m0,m1]=S.netThin,[s0,s1,s2,s3]=S.strand,[q0,q1]=S.thread;
  const [e0,e1,e2,e3]=S.tear,[e4,e5]=S.tearBand,[cs0,cs1]=S.cloudSoft,[bh,bd]=S.baseHaze;
  return `
vec3 saltSkyArt(vec3 dir,vec3 base){
  float a=max(dir.y,0.);
  float az=atan(dir.z,dir.x);
  vec3 col=mix(${skyVec(A.clearLow)},${skyVec(A.clearMid)},smoothstep(.010,.16,a));
  col=mix(col,${skyVec(A.clearHigh)},smoothstep(.14,.30,a));
  col=mix(col,${skyVec(A.clearDeep)},smoothstep(.30,.44,a)*.70);
  // 低い周波数で雲の房のかたまりを決め、房と房の間に広い澄んだ切れ間を残す。
  float bank=texture2D(grain,vec2(az*${skyNum(b0)}+${skyNum(b2)},a*${skyNum(b1)}+${skyNum(b3)})).r*${skyNum(S.bankMain)}
            +texture2D(grain,vec2(az*${skyNum(b4)}${skyNum(b6)},a*${skyNum(b5)}+${skyNum(b7)})).g*${skyNum(1-S.bankMain)};
  float puff=texture2D(grain,vec2(az*${skyNum(p0)}+${skyNum(p2)},a*${skyNum(p1)}+${skyNum(p3)})).r;
  float edge=bank+(puff-.5)*${skyNum(pa)};
  float deck=smoothstep(${skyNum(S.deckLo)},${skyNum(S.deckHi)},a)*(1.-smoothstep(${skyNum(S.topLo)},${skyNum(S.topHi)},a)*${skyNum(S.topKeep)});
  float cover=smoothstep(${skyNum(S.bankLo)},${skyNum(S.bankHi)},edge)*deck;
  float core=smoothstep(${skyNum(S.coreLo)},${skyNum(S.rimHi)},edge);
  float rim=cover*(1.-core);
  // 雲の房そのもの。横に伸びたむらのある縁を厚く柔らかく残す。
  vec3 cloudCol=mix(${skyVec(A.cloudShade)},${skyVec(A.cloud)},smoothstep(${skyNum(S.bankLo)},${skyNum(S.rimHi)},edge));
  cloudCol=mix(cloudCol,${skyVec(A.cloudLight)},rim*${skyNum(S.rimWeight)});
  col=mix(col,cloudCol,sat(cover*${skyNum(S.bodyWeight)}));
  // 網は同じ斜め向きに伸ばし、房ごとに大きさを変え、切れ間と縁では細くほどく。
  float wx=texture2D(grain,vec2(az*${skyNum(w0)}+${skyNum(w2)},a*${skyNum(w1)}+${skyNum(w3)})).r-.5;
  float wy=texture2D(grain,vec2(az*${skyNum(w4)}${skyNum(w6)},a*${skyNum(w5)}+${skyNum(w7)})).g-.5;
  float px=az+wx*${skyNum(S.warpAmp)},py=a+wy*${skyNum(S.warpAmp)};
  float along=px+py*${skyNum(S.slant)},across=py-px*${skyNum(S.slant)};
  float vary=texture2D(grain,vec2(az*${skyNum(v0)}+${skyNum(v2)},a*${skyNum(v1)}+${skyNum(v3)})).g;
  float nu=along*mix(${skyNum(u0)},${skyNum(u1)},vary)+${skyNum(o0)};
  float nv=across*mix(${skyNum(x0)},${skyNum(x1)},vary)+${skyNum(o1)};
  float c1=texture2D(grain,vec2(nu,nv)).a;
  float c2=texture2D(grain,vec2(nu+${skyNum(h0)},nv+${skyNum(h1)})).a;
  float c3=texture2D(grain,vec2(nu-${skyNum(h2)},nv+${skyNum(h3)})).a;
  float cell=min(c1,min(c2,c3));
  float brush=texture2D(grain,vec2(az*${skyNum(r0)}+${skyNum(r1)},a*${skyNum(r2)}+${skyNum(r3)})).g;
  float soft=(1.-cell)+${skyNum(S.brushAmp)}*(brush-${skyNum(S.brushBase)});
  float thick=smoothstep(${skyNum(n0)},${skyNum(n1)},soft);
  float strand=texture2D(grain,vec2(along*${skyNum(s0)}+${skyNum(s2)},across*${skyNum(s1)}+${skyNum(s3)})).a;
  float thin=smoothstep(${skyNum(m0)},${skyNum(m1)},soft)*smoothstep(${skyNum(q0)},${skyNum(q1)},strand)*${skyNum(S.thinWeight)};
  float tear=texture2D(grain,vec2(az*${skyNum(e0)}+${skyNum(e2)},a*${skyNum(e1)}+${skyNum(e3)})).r;
  float gaps=${skyNum(S.gapFloor)}+${skyNum(1-S.gapFloor)}*smoothstep(${skyNum(e4)},${skyNum(e5)},tear);
  float net=mix(thin,thick,core)*gaps*cover;
  vec3 ridge=mix(${skyVec(A.netWarm)},${skyVec(A.net)},smoothstep(.25,.75,brush));
  vec3 netCol=mix(${skyVec(A.netShade)},ridge,smoothstep(.25,.72,soft));
  col=mix(col,netCol,sat(net*${skyNum(S.netWeight)}));
  col=mix(col,base,${skyNum(bh)}*exp(-a*${skyNum(bd)}));
  return col;
}`;
}
// 四つの空のうち選んだ一つだけを GLSL にする。空ドームと水鏡はこの同じ
// ソースをそのまま共有し、呼び出し側だけが違う方向を渡す。網雲だけは
// 同じ昼の姿勢のまま `?paint=a` で直前の A、既定の `?paint=b` で新しい B を返す。
export function saltSkyArtSource(kind,variant='b'){
  const key=saltOpenNewSkyVariant(kind);
  if(key==='blue')return saltSkyBlueSource();
  if(key==='red')return saltSkyRedSource();
  if(key==='pink')return saltSkyPinkSource();
  if(key==='melon'){
    const paint=variant==='a'||variant==='old'||variant==='before'?'a':'b';
    return paint==='a'?saltSkyMelonLegacySource():saltSkyMelonSource();
  }
  throw new Error('未定義の空です: '+kind);
}
export function saltSkyFragmentSource(sharedCommon,kind='blue',variant='b'){
  const art=saltSkyArtSource(kind,variant);
  return sharedCommon+`
varying vec3 ray;
varying vec2 domeUV;
${art}
void main(){
  vec3 skyDir=normalize(ray);
  vec3 c=skyRadiance(skyDir,domeUV);
  c=saltSkyArt(skyDir,c);
  gl_FragColor=vec4(c,1.);
  #include <colorspace_fragment>
}
`;
}
export function newSaltSkyMirrorFragmentSource(sharedCommon,kind='blue',variant='b'){
  const art=saltSkyArtSource(kind,variant);
  return sharedCommon+`
${art}
varying vec3 wp;
varying float vMirrorMask;
void main(){
  float opacity=smoothstep(0.,1.,vMirrorMask);
  if(opacity<=.001)discard;
  vec3 eye=cameraPosition-wp;float dist=length(eye);eye/=dist;
  vec3 mirrorDir=normalize(vec3(-eye.x,eye.y,-eye.z));
  vec2 mirrorDome=vec2(atan(mirrorDir.z,-mirrorDir.x+1e-6)*.15915494,1.-acos(clamp(mirrorDir.y,-1.,1.))*.31830989);
  vec3 c=skyRadiance(mirrorDir,mirrorDome);
  c=saltSkyArt(mirrorDir,c);
  gl_FragColor=vec4(c,opacity);
  #include <colorspace_fragment>
}
`;
}

export function mirrorFragmentSource(sharedCommon,variant='b',paint='b'){
  if(Object.prototype.hasOwnProperty.call(SALT_OPEN_NEW_SKIES,variant))return newSaltSkyMirrorFragmentSource(sharedCommon,variant,paint);
  return sharedCommon+`
varying vec3 wp;
varying float vMirrorMask;
void main(){
  float opacity=smoothstep(0.,1.,vMirrorMask);
  if(opacity<=.001)discard;
  vec3 eye=cameraPosition-wp;float dist=length(eye);eye/=dist;
  vec3 mirrorDir=normalize(vec3(-eye.x,eye.y,-eye.z));
  vec2 mirrorDome=vec2(atan(mirrorDir.z,-mirrorDir.x+1e-6)*.15915494,1.-acos(clamp(mirrorDir.y,-1.,1.))*.31830989);
  vec3 c=skyRadiance(mirrorDir,mirrorDome);
  if(tideDawn+tideDusk>.0001){${saltTwilightMirrorBlock(sharedCommon,variant)}
  }
  gl_FragColor=vec4(c,opacity);
  #include <colorspace_fragment>
}
`;
}

// 既存の地形高さに沿う薄い膜。範囲内の既存浅水だけに三角形を作る。
export function saltOpenMirrorGeometry(range=SALT_OPEN_PANORAMA.mirror){
  const nx=Math.round((range.x1-range.x0)/range.step)+1,nz=Math.round((range.z1-range.z0)/range.step)+1;
  const positions=new Float32Array(nx*nz*3),masks=new Float32Array(nx*nz),indices=[];
  for(let j=0;j<nz;j++){
    const z=range.z0+(range.z1-range.z0)*j/(nz-1);
    for(let i=0;i<nx;i++){
      const x=range.x0+(range.x1-range.x0)*i/(nx-1),k=j*nx+i;
      positions[k*3]=x;positions[k*3+1]=heightAt(x,z)+range.lift;positions[k*3+2]=z;
      masks[k]=saltOpenMirrorMask(x,z,range);
    }
  }
  for(let j=0;j<nz-1;j++)for(let i=0;i<nx-1;i++){
    const p=j*nx+i,q=p+1,r=p+nx,s=r+1;
    if(Math.max(masks[p],masks[q],masks[r])>.001)indices.push(p,r,q);
    if(Math.max(masks[q],masks[r],masks[s])>.001)indices.push(q,r,s);
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('mirrorMask',new T.Float32BufferAttribute(masks,1));
  geometry.setIndex(indices);
  geometry.computeBoundingBox();geometry.computeBoundingSphere();
  return {geometry,positions,masks,index:indices,nx,nz};
}

export function createSaltOpenMirror(scene,materials,variant='b',paint='b'){
  const sharedCommon=sharedSkyCommon(materials.land.fragmentShader);
  const material=new T.ShaderMaterial({
    uniforms:materials.uniforms,vertexShader:MIRROR_VERTEX,fragmentShader:mirrorFragmentSource(sharedCommon,variant,paint),
    transparent:true,depthWrite:false,side:T.FrontSide,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2,
  });
  const built=saltOpenMirrorGeometry();
  const mesh=new T.Mesh(built.geometry,material);
  mesh.name='塩原の開けた水鏡（独立試作）';mesh.renderOrder=20;mesh.frustumCulled=false;scene.add(mesh);
  return {mesh,material,sharedCommon,variant,geometry:built.geometry,positions:built.positions,masks:built.masks,index:built.index};
}

// 共有の空ドームの材質だけを試作シーンの中で差し替える。共有 common・
// skyRadiance・共有 uniform はそのまま使い、空の断片だけを渡されたものにする。
// 新しい朝・夕（paint=b）と新しい四つの空（?sky=...）は、どちらもここを通る。
export function createSaltOpenSky(scene,materials,fragment){
  const sky=scene.children.find(o=>o?.isMesh&&o.name==='斑雲・風上の光');
  if(!sky)throw new Error('共有の空ドームを見つけられませんでした');
  const sharedCommon=sharedSkyCommon(materials.land.fragmentShader);
  if(typeof fragment!=='string')fragment=twilightSkyFragmentSource(sharedCommon);
  const material=new T.ShaderMaterial({
    uniforms:materials.uniforms,vertexShader:sky.material.vertexShader,fragmentShader:fragment,
    depthWrite:false,side:T.BackSide,
  });
  const previous=sky.material;
  sky.material=material;
  return {sky,material,sharedCommon,previous};
}
export function createSaltOpenTwilightSky(scene,materials){
  const sharedCommon=sharedSkyCommon(materials.land.fragmentShader);
  return createSaltOpenSky(scene,materials,twilightSkyFragmentSource(sharedCommon));
}
// 四つの空も同じ空ドームを差し替えるだけで、メッシュ・ライト・描画パスは増やさない。
export function createSaltOpenNewSky(scene,materials,kind,variant='b'){
  const key=saltOpenNewSkyVariant(kind);
  if(key==='none')throw new Error('未定義の空です: '+kind);
  const sharedCommon=sharedSkyCommon(materials.land.fragmentShader);
  const built=createSaltOpenSky(scene,materials,saltSkyFragmentSource(sharedCommon,key,variant));
  return {...built,skyKind:key};
}

// ---------------------------------------------------------------------------
// 前景の塩畝（A/B 比較つき）
// 既定の after: 既存の浅い帯の位置・高さを保ち、低く均一でない手続き地形と
// 砂・塩の浅い筋（頂点色の帯 + 既存 paint の粒状筋）、小さい接触影、控えめな目印。
// before: 直前の箱型 20 枚をそのまま再現し、Astra 側の実画 A/B 用に残す。
// ---------------------------------------------------------------------------
const RIDGE_TINTS=[0xe8e0cf,0xdfd6c4,0xd6ccb8];

export const SALT_FOREGROUND_SHADOW=Object.freeze({
  liftAboveMirror:.0035,
  widthBase:.045,widthPerRidge:.075,
  endBase:.04,endPerRidge:.012,
  contact:0x6f7d7e,mid:0x939f9b,outer:0xc4c3b6,neutral:0xcfcdc0,
  patchInner:0x7c7664,patchOuter:0xc6b99f,
});
const SALT_BANDS=Object.freeze([
  Object.freeze([0xa89a81,0xb7a98f,0xb1a288,0xc5b69b,0xd4c8ae,0xc9bb9f,0xb4a58b,0xbdae93,0xa5977e]),
  Object.freeze([0xa3957d,0xb2a389,0xc3b499,0xb7a88d,0xd2c6ac,0xc6b89c,0xab9c82,0xb8a98e,0xa0927a]),
  Object.freeze([0xa79a82,0xb8aa90,0xb2a389,0xc7b89d,0xd5c9af,0xc4b599,0xb0a187,0xbaab90,0xa4967e]),
]);
const RIDGE_COLUMNS=Object.freeze([-1,-.75,-.5,-.25,0,.25,.5,.75,1]);
const SHADOW_COLUMNS=Object.freeze([-1,-.82,-.64,-.46,-.28,-.12,0,.12,.28,.46,.64,.82,1]);
const UNIT_BOX=new T.BoxGeometry(1,1,1);

const clamp01=v=>v<0?0:v>1?1:v;
const fract=v=>v-Math.floor(v);
const hash01=(a,b=0)=>fract(Math.sin(a*127.1+b*311.7+17.3)*43758.5453123);

// 既存 SALT_RIDGES の位置・長さ・幅・高さを読み、不均一な縦の輪郭だけを返す純関数。
export function saltRidgeProfile(index,u){
  const r=SALT_RIDGES[index],seed=index+1,uc=clamp01(u);
  const s=Math.sin(Math.PI*uc);
  const taper=Math.pow(Math.max(0,s),.62);
  const wobble=Math.min(1,Math.max(.78,
    .92+.09*Math.sin(uc*Math.PI*3.8+seed*1.9)+.05*Math.sin(uc*Math.PI*8.3-seed*.7)));
  const widthScale=Math.pow(Math.max(0,s),.5)*(.9+.1*Math.sin(uc*Math.PI*2.1+seed));
  const centerX=(Math.sin(uc*Math.PI*2.2+seed*1.7)*.6+Math.sin(uc*Math.PI*5.1-seed*.8)*.4)*r.width*.14;
  return {peak:r.height*taper*wobble,halfWidth:r.width*.5*widthScale,centerX};
}

function ridgeSurfaceAt(ridge,index,wx,wz){
  const dxw=wx-ridge.x,dzw=wz-ridge.z,ca=Math.cos(ridge.yaw),sa=Math.sin(ridge.yaw);
  const localX=dxw*ca-dzw*sa,localZ=dxw*sa+dzw*ca;
  const prof=saltRidgeProfile(index,localZ/ridge.length+.5);
  if(prof.halfWidth<1e-6)return 0;
  const t=(localX-prof.centerX)/prof.halfWidth;
  if(Math.abs(t)>=1)return 0;
  return prof.peak*(1-Math.pow(Math.abs(t),1.8));
}

export function saltRidgeSurfaceAt(index,x,z){
  return ridgeSurfaceAt(SALT_RIDGES[index],index,x,z);
}

export function saltForegroundVariant(search=''){
  const m=/(?:^|[?&])(?:fg|foreground)=(before|after|a|b)(?:&|$)/i.exec(String(search??''));
  if(!m)return 'after';
  const value=m[1].toLowerCase();
  return value==='before'||value==='a'?'before':'after';
}

function pushVertex(arrays,x,y,z,color,kind){
  arrays.p.push(x,y,z);arrays.c.push(color.r,color.g,color.b);arrays.k.push(kind);
  return arrays.p.length/3-1;
}

function ridgeBandColor(seed,j,u,index,out){
  const band=SALT_BANDS[(seed-1)%SALT_BANDS.length];
  out.set(band[j%band.length]);
  const lum=.94+.055*Math.sin(u*Math.PI*2.6+seed*1.1)+.025*Math.sin(u*Math.PI*6.4+seed*2.7+j*.15);
  const jitter=1+.03*(hash01(index*31+j*7+seed,u*17)-.5);
  return out.multiplyScalar(lum*jitter);
}

function pushRidgeBody(arrays,ridge,index){
  const seed=index+1,NL=14,NW=RIDGE_COLUMNS.length-1;
  const base=arrays.p.length/3,ca=Math.cos(ridge.yaw),sa=Math.sin(ridge.yaw),col=new T.Color();
  for(let i=0;i<=NL;i++){
    const u=i/NL,prof=saltRidgeProfile(index,u);
    for(let j=0;j<=NW;j++){
      const t=RIDGE_COLUMNS[j];
      const section=1-Math.pow(Math.abs(t),1.8);
      const rough=1+.05*(hash01(i*9+j*5+index*13,seed)-.5);
      const h=Math.min(ridge.height*.985,prof.peak*section*rough);
      const dx=prof.centerX+t*prof.halfWidth*(t<0?.97:1.03);
      const dz=(u-.5)*ridge.length;
      const x=ridge.x+dx*ca+dz*sa,z=ridge.z-dx*sa+dz*ca;
      ridgeBandColor(seed,j,u,index,col);
      pushVertex(arrays,x,heightAt(x,z)+h,z,col,2.2);
    }
  }
  for(let i=0;i<NL;i++)for(let j=0;j<NW;j++){
    const a=base+i*(NW+1)+j,b=a+1,c=a+(NW+1),d=c+1;
    arrays.i.push(a,c,b,b,c,d);
  }
}

function pushRidgeShadow(arrays,ridge,index){
  const lift=SALT_OPEN_PANORAMA.mirror.lift+1e-4;
  const seed=index+1,NSH=17,NC=SHADOW_COLUMNS.length-1;
  const L=ridge.length,mEnd=SALT_FOREGROUND_SHADOW.endBase+L*SALT_FOREGROUND_SHADOW.endPerRidge;
  const marginWidth=SALT_FOREGROUND_SHADOW.widthBase+ridge.width*SALT_FOREGROUND_SHADOW.widthPerRidge;
  const threshold=lift+SALT_FOREGROUND_SHADOW.liftAboveMirror;
  const base=arrays.p.length/3,ca=Math.cos(ridge.yaw),sa=Math.sin(ridge.yaw);
  const col=new T.Color(),tmp=new T.Color(),shadowCol=new T.Color();
  const emergence=[];
  for(let i=0;i<NSH;i++){
    const q=i/(NSH-1),sOff=-L/2-mEnd+q*(L+2*mEnd),u=clamp01(sOff/L+.5);
    const prof=saltRidgeProfile(index,u);
    const tVisible=prof.peak>threshold?Math.min(.96,Math.pow(1-threshold/prof.peak,1/1.8)):0;
    const halfVisible=prof.halfWidth*tVisible;
    const endFade=Math.sqrt(Math.max(0,1-Math.pow(q*2-1,2)));
    const emerge=smooth(threshold,threshold+.014,prof.peak);
    emergence.push(emerge);
    const margin=marginWidth*endFade*emerge;
    const halfOuter=halfVisible+margin+1e-4;
    for(let j=0;j<=NC;j++){
      const t=SHADOW_COLUMNS[j],dx=prof.centerX+t*halfOuter,dz=sOff;
      const x=ridge.x+dx*ca+dz*sa,z=ridge.z-dx*sa+dz*ca;
      const d=margin>1e-5?clamp01((Math.abs(t)*halfOuter-halfVisible)/margin):1;
      if(d<=0)shadowCol.set(SALT_FOREGROUND_SHADOW.contact);
      else if(d<.5)shadowCol.set(SALT_FOREGROUND_SHADOW.contact).lerp(tmp.set(SALT_FOREGROUND_SHADOW.mid),smooth(0,.55,d));
      else shadowCol.set(SALT_FOREGROUND_SHADOW.mid).lerp(tmp.set(SALT_FOREGROUND_SHADOW.outer),smooth(.45,1,d));
      col.set(SALT_FOREGROUND_SHADOW.neutral).lerp(shadowCol,emerge);
      pushVertex(arrays,x,heightAt(x,z)+lift+SALT_FOREGROUND_SHADOW.liftAboveMirror,z,col,3.0);
    }
  }
  for(let i=0;i<NSH-1;i++){
    if(emergence[i]<.02&&emergence[i+1]<.02)continue;
    for(let j=0;j<NC;j++){
      const a=base+i*(NC+1)+j,b=a+1,c=a+(NC+1),d=c+1;
      arrays.i.push(a,c,b,b,c,d);
    }
  }
}

function pushMarkerShadow(arrays,ridge,index,marker){
  // 積み石の足元に載る小さい楕円の接触影。中心は暗く、外へ畝の色に溶ける。
  const sectors=10,rings=[0,.55,1],radiiX=.065,radiiZ=.06;
  const base=arrays.p.length/3,col=new T.Color(),tmp=new T.Color(),ringOne=new T.Color();
  ringOne.set(SALT_FOREGROUND_SHADOW.patchInner).lerp(tmp.set(SALT_FOREGROUND_SHADOW.patchOuter),.52);
  for(let k=0;k<rings.length;k++){
    const rr=rings[k];
    col.set(k===0?SALT_FOREGROUND_SHADOW.patchInner:k===1?ringOne:SALT_FOREGROUND_SHADOW.patchOuter);
    if(k===0){
      const x=marker.x,z=marker.z;
      pushVertex(arrays,x,heightAt(x,z)+ridgeSurfaceAt(ridge,index,x,z)+.006,z,col,3.0);
    }else{
      for(let s=0;s<sectors;s++){
        const a=(s/sectors)*Math.PI*2,x=marker.x+Math.cos(a)*radiiX*rr,z=marker.z+Math.sin(a)*radiiZ*rr;
        pushVertex(arrays,x,heightAt(x,z)+ridgeSurfaceAt(ridge,index,x,z)+.006,z,col,3.0);
      }
    }
  }
  const centerIndex=base,ring1=base+1,ring2=base+1+sectors;
  for(let s=0;s<sectors;s++){
    const a=s,b=(s+1)%sectors;
    arrays.i.push(centerIndex,ring1+b,ring1+a);
    const i1=ring1+a,o1=ring2+a,i2=ring1+b,o2=ring2+b;
    arrays.i.push(i1,i2,o1,i2,o2,o1);
  }
}

function pushRock(arrays,cx,cy,cz,rx,ry,rz,yaw,seed,tints){
  const sides=7,ringDefs=[[.62,.64],[1.0,.06],[.74,-.55]];
  const rings=ringDefs.map(([rs,ys],ring)=>Array.from({length:sides},(_,k)=>{
    const phi=(k/sides)*Math.PI*2+(hash01(k*3+ring*7,seed)-.5)*.22;
    const rad=rs*(.84+.30*hash01(k*5+ring*11+2,seed+3));
    return [Math.cos(phi)*rx*rad,ys*ry*(.9+.2*hash01(k+ring*13,seed+7)),Math.sin(phi)*rz*rad];
  }));
  const top=[0,ry*.97,0],bottom=[0,-ry*.97,0];
  const faces=[];
  for(let k=0;k<sides;k++){
    const n=(k+1)%sides;
    faces.push([top,rings[0][k],rings[0][n]]);
    faces.push([rings[0][k],rings[1][k],rings[0][n]]);
    faces.push([rings[0][n],rings[1][k],rings[1][n]]);
    faces.push([rings[1][k],rings[2][k],rings[1][n]]);
    faces.push([rings[1][n],rings[2][k],rings[2][n]]);
    faces.push([bottom,rings[2][n],rings[2][k]]);
  }
  const ca=Math.cos(yaw),sa=Math.sin(yaw),col=new T.Color(),tmp=new T.Color(),v=new T.Vector3();
  const tri=[new T.Vector3(),new T.Vector3(),new T.Vector3()];
  const e1=new T.Vector3(),e2=new T.Vector3(),normal=new T.Vector3(),mid=new T.Vector3();
  for(const face of faces){
    for(let k=0;k<3;k++){v.set(face[k][0],face[k][1],face[k][2]);tri[k].copy(v);}
    e1.subVectors(tri[1],tri[0]);e2.subVectors(tri[2],tri[0]);normal.crossVectors(e1,e2);
    mid.copy(tri[0]).add(tri[1]).add(tri[2]).multiplyScalar(1/3);
    if(normal.dot(mid)<0){const swap=tri[1];tri[1]=tri[2];tri[2]=swap;}
    const f=clamp01((mid.y+ry)/(2*ry));
    col.set(tints[0]).lerp(tmp.set(tints[1]),f);
    col.multiplyScalar(1+.05*(hash01(seed+face[0][0]*17+mid.y*53,seed)-.5));
    for(const p of tri){
      const x=p.x*ca+p.z*sa+cx,z=-p.x*sa+p.z*ca+cz;
      pushVertex(arrays,x,cy+p.y,z,col,3.1);
    }
    arrays.i.push(arrays.p.length/3-3,arrays.p.length/3-2,arrays.p.length/3-1);
  }
}

function pushBox(arrays,cx,cy,cz,w,h,d,rx,ry,rz,hex,kind){
  const m=new T.Matrix4().compose(new T.Vector3(cx,cy,cz),
    new T.Quaternion().setFromEuler(new T.Euler(rx,ry,rz,'YXZ')),new T.Vector3(w,h,d));
  const src=UNIT_BOX.attributes.position,idx=UNIT_BOX.index,base=arrays.p.length/3,v=new T.Vector3(),col=new T.Color(hex);
  for(let i=0;i<src.count;i++){
    v.fromBufferAttribute(src,i).applyMatrix4(m);
    arrays.p.push(v.x,v.y,v.z);arrays.c.push(col.r,col.g,col.b);arrays.k.push(kind);
  }
  for(let i=0;i<idx.count;i++)arrays.i.push(base+idx.getX(i));
}

function refinedDressingGeometry(){
  const pos=[],pigment=[],surface=[],index=[];
  const body={p:pos,c:pigment,k:surface,i:index};
  for(let index=0;index<SALT_RIDGES.length;index++)pushRidgeBody(body,SALT_RIDGES[index],index);
  const m=SALT_MARKER,ridge=SALT_RIDGES[m.ridge],seed=m.ridge+1;
  const markerBase=heightAt(m.x,m.z)+ridgeSurfaceAt(ridge,m.ridge,m.x,m.z);
  const stones=[
    {dx:0,dz:0,rx:.075,ry:.080,rz:.072,overlap:0,yaw:.2,tints:[0xa1957f,0xc2b69f]},
    {dx:.014,dz:-.012,rx:.056,ry:.062,rz:.054,overlap:.016,yaw:.65,tints:[0x9c907a,0xbdb099]},
    {dx:-.010,dz:.014,rx:.039,ry:.042,rz:.037,overlap:.012,yaw:.05,tints:[0x978b75,0xb5a891]},
  ];
  let bottom=markerBase-.030;
  for(const s of stones){
    const cy=bottom+s.ry;
    pushRock(body,m.x+s.dx,cy,m.z+s.dz,s.rx,s.ry,s.rz,s.yaw,seed*7+s.rx*100,s.tints);
    bottom=cy+s.ry-s.overlap;
  }
  const sx=m.x+.095,sz=m.z+.012;
  const stakeBase=heightAt(sx,sz)+ridgeSurfaceAt(ridge,m.ridge,sx,sz);
  pushBox(body,sx,stakeBase+(m.stakeHeight-.028)*.5,sz,.026,m.stakeHeight+.028,.026,0,.2,.025,0x6f5a45,1.4);
  pushBox(body,sx+.009,stakeBase+m.stakeHeight-.016-m.clothHeight*.5,sz+m.clothLength*.5+.012,
    .010,m.clothHeight,m.clothLength,0,.03,.02,0xd8733a,1.2);

  const bodyGeometry=new T.BufferGeometry();
  bodyGeometry.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  bodyGeometry.setAttribute('pigment',new T.Float32BufferAttribute(pigment,3));
  bodyGeometry.setAttribute('surface',new T.Float32BufferAttribute(surface,1));
  bodyGeometry.setIndex(index);
  bodyGeometry.computeVertexNormals();
  bodyGeometry.computeBoundingSphere();

  const spos=[],spigment=[],ssurface=[],sindex=[];
  const shadow={p:spos,c:spigment,k:ssurface,i:sindex};
  for(let index=0;index<SALT_RIDGES.length;index++)pushRidgeShadow(shadow,SALT_RIDGES[index],index);
  pushMarkerShadow(shadow,ridge,m.ridge,m);
  const shadowGeometry=new T.BufferGeometry();
  shadowGeometry.setAttribute('position',new T.Float32BufferAttribute(spos,3));
  shadowGeometry.setAttribute('pigment',new T.Float32BufferAttribute(spigment,3));
  shadowGeometry.setAttribute('surface',new T.Float32BufferAttribute(ssurface,1));
  shadowGeometry.setIndex(sindex);
  shadowGeometry.computeVertexNormals();
  shadowGeometry.computeBoundingSphere();
  return {bodyGeometry,shadowGeometry};
}

function sanitizeNormals(geometry){
  const n=geometry.attributes.normal;
  for(let i=0;i<n.count;i++){
    const x=n.getX(i),y=n.getY(i),z=n.getZ(i),len=Math.hypot(x,y,z);
    if(!(len>.2))n.setXYZ(i,0,1,0);
    else if(Math.abs(len-1)>1e-4)n.setXYZ(i,x/len,y/len,z/len);
  }
  n.needsUpdate=true;
}

export function buildSaltOpenLegacyDressing(scene,paintMaterial){
  const batch=new Batch();
  // A/B の A は直前の高さの目印も含めてそのまま再現する。
  const legacyMarker={cairnHeight:.46,stakeHeight:.54,clothHeight:.18,clothLength:.24};
  for(const r of SALT_RIDGES){
    const y=heightAt(r.x,r.z);
    const segments=[
      [0,r.length*.64,r.width,r.height,r.yaw],
      [-r.length*.34,r.length*.36,r.width*.78,r.height*.76,r.yaw+.08],
      [r.length*.34,r.length*.36,r.width*.78,r.height*.76,r.yaw-.07],
    ];
    for(let n=0;n<segments.length;n++){
      const [dz,len,w,h,ry]=segments[n];
      batch.box(RIDGE_TINTS[n%RIDGE_TINTS.length],r.x,y+h*.5,r.z+dz,w,h,len,0,ry,0,3.1);
    }
  }
  const m=SALT_MARKER,ridge=SALT_RIDGES[m.ridge];
  const base=heightAt(m.x,m.z)+ridge.height*.9;
  batch.box(0xe9e2d2,m.x,base+.10,m.z,.38,.20,.38,0,.25,0,3.2);
  batch.box(0xddd5c4,m.x+.015,base+.25,m.z-.012,.30,.16,.31,0,.65,0,3.2);
  batch.box(0xd2c8b4,m.x-.01,base+.36,m.z+.015,.20,.12,.21,0,.1,0,3.2);
  batch.box(0x6f5a45,m.x+.02,base+legacyMarker.cairnHeight+legacyMarker.stakeHeight*.5,m.z+.02,.045,legacyMarker.stakeHeight,.045,0,.2,.03,1.4);
  batch.box(0xd8733a,m.x+.05,base+legacyMarker.cairnHeight+legacyMarker.stakeHeight-legacyMarker.clothHeight*.35,m.z+.10,.018,legacyMarker.clothHeight,legacyMarker.clothLength,0,.12,.10,1.2);
  const mesh=batch.mesh(paintMaterial,'前景の塩畝と小さな目印（以前の箱型）');
  scene.add(mesh);
  return {mesh,variant:'before',ridgeCount:SALT_RIDGES.length,marker:SALT_MARKER};
}

export function buildSaltOpenDressing(scene,paintMaterial,variant){
  const choice=variant??saltForegroundVariant(globalThis.location?.search??'');
  if(choice==='before')return buildSaltOpenLegacyDressing(scene,paintMaterial);
  const {bodyGeometry,shadowGeometry}=refinedDressingGeometry();
  const mesh=new T.Mesh(bodyGeometry,paintMaterial);
  mesh.name='前景の塩畝と小さな目印';
  sanitizeNormals(bodyGeometry);
  scene.add(mesh);
  // 既存 paint シェーダーをそのまま共有する接触影。水鏡の後に重ね、深度は書かない。
  const shadowMaterial=new T.ShaderMaterial({
    uniforms:paintMaterial.uniforms,
    vertexShader:paintMaterial.vertexShader,
    fragmentShader:paintMaterial.fragmentShader,
    side:paintMaterial.side,
    transparent:true,depthWrite:false,
  });
  const shadowMesh=new T.Mesh(shadowGeometry,shadowMaterial);
  shadowMesh.name='前景の塩畝の接触影';
  shadowMesh.renderOrder=30;
  sanitizeNormals(shadowGeometry);
  scene.add(shadowMesh);
  return {mesh,shadowMesh,variant:'after',ridgeCount:SALT_RIDGES.length,marker:SALT_MARKER};
}

export function startSaltOpenPanorama(canvas,options={}){
  if(!canvas)throw new Error('表示先の canvas が必要です');
  const requested=options.sun??saltOpenTimeVariant(globalThis.location?.search??'');
  const phase=requested==='dawn'||requested==='dusk'?requested:'day';
  const requestedPaint=options.paint??saltTwilightArtVariant(globalThis.location?.search??'');
  const art=phase==='day'?'day':requestedPaint==='a'?'a':'b';
  // ?sky=... は昼のときだけ働く。夕・朝の既存見本（sun/paint）が指定された
  // ときは、そちらをこれまでどおり優先する。四つの空はすべて同じ昼の姿勢。
  const requestedSky=options.sky??saltOpenSkyVariant(globalThis.location?.search??'');
  const skyKind=phase==='day'?saltOpenNewSkyVariant(requestedSky):'none';
  const renderer=new T.WebGLRenderer({canvas,antialias:SALT_OPEN_PANORAMA.render.antialias,powerPreference:'high-performance',alpha:false});
  renderer.outputColorSpace=T.SRGBColorSpace;
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(SALT_OPEN_PANORAMA.fov,1,.2,SALT_OPEN_PANORAMA.render.far);
  const materials=makeMaterials(scene);
  const updateEarth=earth(scene,materials.land);
  // 夕の新しい絵（paint=b）だけ、この試遊シーンの表示用地形を低い舞台面へ寄せ、
  // 左丘が地平を閉じない広い水平線にする。既存 world.js の高さ・地形データは読むだけ。
  const stage=phase==='dusk'&&art==='b'?openDuskSaltStage(scene):null;
  const mirrorKind=skyKind!=='none'?skyKind:(art==='a'?'a':'b');
  const skyPaint=skyKind==='melon'&&requestedPaint==='a'?'a':'b';
  const mirror=createSaltOpenMirror(scene,materials,mirrorKind,skyPaint);
  const sky=phase!=='day'&&art==='b'?createSaltOpenTwilightSky(scene,materials):null;
  const newSky=phase==='day'&&skyKind!=='none'?createSaltOpenNewSky(scene,materials,skyKind,skyPaint):null;
  const dressing=buildSaltOpenDressing(scene,materials.paint);
  const pose=saltOpenPose(phase);
  camera.position.set(pose.camera.x,pose.camera.y,pose.camera.z);
  const dir=new T.Vector3(pose.forward.x*Math.cos(pose.pitch),Math.sin(pose.pitch),pose.forward.z*Math.cos(pose.pitch));
  camera.lookAt(dir.add(camera.position));camera.updateMatrixWorld();
  const field=saltOpenTimeFieldState(phase);
  const state={
    hour:field.hour,time:0,fixedHour:field.hour,thermal:false,
    day:field.day,x:pose.x,z:pose.z,heading:pose.heading,
    speed:0,steering:0,crushedRails:new Set(),crushedProps:new Set(),
  };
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
    counter++;options.onRender?.({counter,camera,state});
  }
  window.addEventListener('resize',draw);
  canvas.addEventListener('webglcontextlost',event=>event.preventDefault());
  canvas.addEventListener('webglcontextrestored',draw);
  if(typeof requestAnimationFrame==='function')requestAnimationFrame(draw);else draw();
  return {
    draw,pose,state,phase,art,skyKind,skyPaint,mirrorKind,scene,camera,renderer,materials,mirror,dressing,stage,sky,newSky,
    dispose(){disposed=true;window.removeEventListener('resize',draw);renderer.dispose();},
  };
}

// Node検査用：この試作の条件が朝夕差分・赤外・セーブ・音に触れないことを純関数で確かめる。
export function saltOpenFieldState(){
  const pose=saltOpenPose();
  const hour=SALT_OPEN_PANORAMA.hour,day=lightingAt(hour).day;
  return {hour,time:0,fixedHour:hour,thermal:false,day,x:pose.x,z:pose.z,heading:pose.heading,speed:0,steering:0};
}
export const SALT_OPEN_TWILIGHT_GAUGE=Object.freeze(twilightGauge(saltOpenFieldState()));
export const SALT_OPEN_WORLD_COUNTS=Object.freeze({obstacles:obstacles.length,markers:markers.length});
export const SALT_OPEN_OBSERVER=Object.freeze({
  blocked:isBlocked(SALT_OPEN_PANORAMA.observer.x,SALT_OPEN_PANORAMA.observer.z,1.75),
  roadDistance:roadDistance(SALT_OPEN_PANORAMA.observer.x,SALT_OPEN_PANORAMA.observer.z),
  shallow:climate(SALT_OPEN_PANORAMA.observer.x,SALT_OPEN_PANORAMA.observer.z).shallow,
});
