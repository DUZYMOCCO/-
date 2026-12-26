// 非公開・独立試作「塩原・夜の流星帯」（新コピー）。
// 現行の静かな藍紫の星の帯（./salt-night-panorama.js）を通常夜のまま残し、別選択の
// 特別な夜として、細い短い流星と少数の長い明るい尾を小さな群れで重ねる。
//
// - 原本・本編・既存固定敵・公開・音・セーブ・設定・朝夕見本には触れない。
//   同じ三脚・同じ画角・同じ夜（23時）の別入口だけを足す。
// - 空と水の土台は既存の共有空シェーダー skyRadiance、帯は NIGHT_GLSL をそのまま
//   読み込む。流星は新しい uniform / sampler / テクスチャ / 描画パス / 反復構文を持たず、
//   clock（固定秒）だけの純関数として METEOR_GLSL の一枚に足す。
// - 流星は 15 の小さな群れ（21 本）。長い明るい尾は 5 本だけ、残りは細く短いもの。
//   開始遅れ・方向・長さ・太さ・明るさ・周期をすべてずらし、周期ごとに開始位置と角度を
//   共有ハッシュで少しずらす（同じ直線の等間隔な繰り返しにしない）。加算は局所の細い筋
//   だけで、空全体を持ち上げない（暗い余白を潰さない）。
// - 水は mirrorDir に同じ clock の流星関数を当て、細波でわずかに揺らすだけの薄い筋にする。
//   空の筋の鏡像として地平の上下で同じ画につながる。
// - 選択: ?night=before（既存の夜の旧基準） / ?night=band（通常夜＝現行の帯、既定）
//   / ?night=meteor（流星の特別な夜）。固定秒は ?t=秒（同じ値なら同じ絵、静止）。
//   ?night=meteor のみ、?t が無ければ時間を進めて描き続ける。通常夜は静止のまま。
// - 星テクスチャ nightPaint は非同期で届くため、静止時は nightPaintReady を待って
//   一度だけ描き直す（連続ループにしない）。
// - 新規の美術素材は作らない。Astra への引き継ぎは result_night.md。
import * as T from '../03_field/vendor/three.module.min.js';
import {
  NIGHT_GLSL,applySaltNightVariant,saltNightFieldState,
} from './salt-night-panorama.js';
import {SALT_OPEN_PANORAMA,sharedSkyCommon,saltOpenPose,createSaltOpenMirror,buildSaltOpenDressing} from './salt-open-panorama.js';
import {makeMaterials} from '../03_field/material.js';
import {earth} from '../03_field/geometry.js';

export const SALT_METEOR_NIGHT=Object.freeze({
  id:'salt-meteor-night-panorama',
  entry:'docs/salt-meteor-night-panorama.html',
  hour:23,
  time:0,                       // 固定秒の既定（通常夜は現行と同じ 0 秒）
  designAspect:SALT_OPEN_PANORAMA.designAspect,
  variants:Object.freeze(['before','band','meteor']),
  variantDefault:'band',
  maxSeconds:3600,
});

// ?night=before|band|meteor。無指定・不明は現行の静かな帯（band）。
export function saltMeteorVariant(search=''){
  const m=/(?:^|[?&])night=(before|old|a|band|normal|after|b|meteor|shower)(?:&|$)/i.exec(String(search??''));
  if(!m)return SALT_METEOR_NIGHT.variantDefault;
  const v=m[1].toLowerCase();
  if(v==='before'||v==='old'||v==='a')return 'before';
  if(v==='meteor'||v==='shower')return 'meteor';
  return 'band';
}
// ?t=2.5 または ?sec=2.5 で固定秒、?still=1 で既定秒に静止。数値なしは既定秒。
export function saltMeteorSeconds(search='',fallback=SALT_METEOR_NIGHT.time){
  const s=String(search??'');
  const m=/(?:^|[?&])(?:t|sec|second)=(-?\d+(?:\.\d+)?)(?:&|$)/.exec(s);
  const still=/(?:^|[?&])still=1(?:&|$)/.test(s);
  if(m){
    const n=Number(m[1]);
    if(Number.isFinite(n))return {seconds:Math.min(Math.max(n,0),SALT_METEOR_NIGHT.maxSeconds),fixed:true};
  }
  return {seconds:fallback,fixed:still};
}
export function saltMeteorAdvance(state,dt,variant,fixed=false){
  if(variant!=='meteor'||fixed)return 0;
  const step=Math.max(0,Math.min(Number(dt)||0,.1));
  state.time+=step;return step;
}
export function saltMeteorFieldState(seconds=SALT_METEOR_NIGHT.time){
  return {...saltNightFieldState(),time:seconds};
}

// ---- 流星の設計データ。すべての数値は下の GLSL リテラルと一致させる（Node 検査）。 ----
// angle は (右=+az, 上=+el) の接平面での進行方向（負は下向き）。
// member: delay 開始遅れ、dAz/dEl 起始のずらし、dAng 進行角のずらし、v 速度のずらし、
//         L 尾の長さ（接平面 rad）、w 太さ、b 明るさ、D 見えている秒数。
// bursts は「小さな群れ」: 長い明るい尾 1 + 細く短いもの 1（最後の群れだけ細い 2 本）。
// singles はほぼ常に何本か見えているための細く短い流星。周期・位相・位置・向きは不揃い。
const BURSTS=[
  {period:4.5,phase:3.04,az:-.480,el:.340,angle:-.49,speed:.62,members:[
    {delay:.00,dAz:-.010,dEl:.012,dAng:.06,v:0.00,L:.185,w:.0030,b:.74,D:.56,F:.42,color:[1.00,.90,.76]},
    {delay:.24,dAz:.062,dEl:-.020,dAng:-.14,v:-.10,L:.056,w:.0020,b:.44,D:.42,F:.30,color:[.82,.90,1.00]},
  ]},
  {period:6.0,phase:3.91,az:-.100,el:.360,angle:-1.16,speed:.58,members:[
    {delay:.05,dAz:.014,dEl:.004,dAng:-.05,v:0.00,L:.210,w:.0032,b:.66,D:.58,F:.42,color:[1.00,.92,.80]},
    {delay:.33,dAz:-.050,dEl:-.028,dAng:.17,v:-.08,L:.060,w:.0021,b:.41,D:.40,F:.30,color:[.84,.91,1.00]},
  ]},
  {period:4.0,phase:.87,az:.180,el:.270,angle:-.30,speed:.66,members:[
    {delay:.00,dAz:-.012,dEl:.006,dAng:.08,v:0.00,L:.160,w:.0028,b:.72,D:.52,F:.38,color:[1.00,.91,.78]},
    {delay:.19,dAz:.048,dEl:.028,dAng:.20,v:-.12,L:.050,w:.0019,b:.41,D:.40,F:.28,color:[.80,.89,1.00]},
  ]},
  {period:4.8,phase:.99,az:.520,el:.200,angle:-.66,speed:.60,members:[
    {delay:.06,dAz:.000,dEl:.014,dAng:.04,v:0.00,L:.175,w:.0030,b:.64,D:.56,F:.42,color:[1.00,.90,.74]},
    {delay:.30,dAz:-.062,dEl:.020,dAng:.18,v:.09,L:.054,w:.0020,b:.43,D:.40,F:.30,color:[.86,.91,1.00]},
  ]},
  {period:3.6,phase:.47,az:.470,el:.310,angle:-2.96,speed:.60,members:[
    {delay:.00,dAz:.006,dEl:.006,dAng:-.05,v:0.00,L:.195,w:.0031,b:.72,D:.58,F:.42,color:[1.00,.91,.79]},
    {delay:.26,dAz:-.030,dEl:-.036,dAng:.16,v:-.07,L:.062,w:.0022,b:.42,D:.42,F:.30,color:[.83,.90,1.00]},
  ]},
  {period:6.0,phase:3.31,az:.060,el:.230,angle:-.86,speed:.56,members:[
    {delay:.00,dAz:-.008,dEl:.006,dAng:.05,v:0.00,L:.064,w:.0021,b:.46,D:.42,F:.30,color:[.90,.93,1.00]},
    {delay:.32,dAz:.090,dEl:.030,dAng:.24,v:-.10,L:.046,w:.0019,b:.39,D:.38,F:.28,color:[.82,.90,1.00]},
  ]},
];
const SINGLES=[
  {period:3.0,phase:0,az:-.620,el:.310,angle:-.42,speed:.66,members:[{delay:.00,dAz:0,dEl:0,dAng:0,v:0,L:.055,w:.0020,b:.40,D:.40,F:.46,color:[.84,.91,1.00]}]},
  {period:3.0,phase:0,az:-.300,el:.350,angle:-1.22,speed:.60,members:[{delay:.27,dAz:0,dEl:0,dAng:0,v:0,L:.060,w:.0021,b:.38,D:.48,F:.44,color:[.88,.92,1.00]}]},
  {period:3.0,phase:0,az:.020,el:.330,angle:-.18,speed:.70,members:[{delay:.60,dAz:0,dEl:0,dAng:0,v:0,L:.044,w:.0018,b:.42,D:.44,F:.40,color:[.82,.90,1.00]}]},
  {period:3.0,phase:0,az:.260,el:.240,angle:-.82,speed:.62,members:[{delay:.93,dAz:0,dEl:0,dAng:0,v:0,L:.064,w:.0021,b:.36,D:.48,F:.48,color:[.92,.93,.98]}]},
  {period:3.0,phase:0,az:.480,el:.290,angle:-2.35,speed:.60,members:[{delay:1.26,dAz:0,dEl:0,dAng:0,v:0,L:.058,w:.0020,b:.44,D:.42,F:.46,color:[.96,.92,.86]}]},
  {period:3.0,phase:0,az:-.160,el:.200,angle:-.55,speed:.68,members:[{delay:1.59,dAz:0,dEl:0,dAng:0,v:0,L:.050,w:.0019,b:.41,D:.52,F:.42,color:[.84,.91,1.00]}]},
  {period:3.0,phase:0,az:.620,el:.180,angle:-2.80,speed:.64,members:[{delay:1.93,dAz:0,dEl:0,dAng:0,v:0,L:.046,w:.0019,b:.39,D:.46,F:.40,color:[.88,.92,1.00]}]},
  {period:3.0,phase:0,az:.100,el:.140,angle:-.30,speed:.72,members:[{delay:2.25,dAz:0,dEl:0,dAng:0,v:0,L:.062,w:.0020,b:.40,D:.44,F:.46,color:[.90,.92,1.00]}]},
  {period:3.0,phase:0,az:-.050,el:.280,angle:-1.65,speed:.58,members:[{delay:2.61,dAz:0,dEl:0,dAng:0,v:0,L:.052,w:.0020,b:.40,D:.44,F:.44,color:[.86,.91,1.00]}]},
];
const GROUPS=[...BURSTS,...SINGLES];

function buildMeteors(){
  const list=[];
  GROUPS.forEach((g,gi)=>g.members.forEach((m,mi)=>{
    const ang=g.angle+m.dAng;
    list.push(Object.freeze({
      id:gi+'-'+mi,group:gi,kind:m.L>=.12?'long':'short',
      period:g.period,phase:g.phase,delay:m.delay,
      az:g.az+m.dAz,el:g.el+m.dEl,angle:ang,
      dx:Math.cos(ang),dy:Math.sin(ang),v:g.speed+m.v,
      L:m.L,w:m.w,b:m.b,D:m.D,F:m.F,color:Object.freeze(m.color.slice()),
    }));
  }));
  return Object.freeze(list);
}
export const SALT_METEOR_MEMBERS=buildMeteors();
export const SALT_METEOR_ART=Object.freeze({
  groups:Object.freeze(GROUPS.map(g=>Object.freeze({period:g.period,phase:g.phase,az:g.az,el:g.el,angle:g.angle,speed:g.speed}))),
  longMinL:.12,                 // これ以上の尾を「長い明るい尾」とする
  loop:72,                      // 周期はすべて 72 秒の約数。群れの位相は 72 秒で一巡する。
  skyGain:1.0,waterGain:.62,
  skyCover:.42,waterCover:.50,
  tail:.36,tailTaper:.26,halo:.09,haloWide:.14,head:.28,headSharp:.85,
  fadeIn:.07,fadeLag:.25,
  shiftAz:.18,shiftEl:.06,shiftAngle:.34,cycleSalt:64,
  hashK:Object.freeze([1.73,2.91,4.17]),hashG:Object.freeze([7.1,3.7,5.3]),hashO:Object.freeze([.37,1.13,2.41]),
  hashMul:12.9898,hashAdd:4.1414,hashScale:43758.5453,
  waterWobbleNear:.030,waterWobbleFar:.012,waterAzWobble:.028,
  waterKeepLo:.52,waterKeepSpan:.48,
});

const sat=x=>x<0?0:x>1?1:x;
const smooth=(a,b,x)=>{const t=sat((x-a)/(b-a));return t*t*(3-2*t);};
const mod=(x,p)=>((x%p)+p)%p;
const fract=x=>x-Math.floor(x);
const hash=x=>fract(Math.sin(x*12.9898+4.1414)*43758.5453);
// 群れの 1 周期ごとのずらし（GLSL と同じ式・同じ定数）。
function cycleOf(m,time){
  const raw=Math.floor((time+m.phase-m.delay)/m.period);
  const cid=((raw%A.cycleSalt)+A.cycleSalt)%A.cycleSalt;
  const gi=m.group;
  const h1=hash(cid*A.hashK[0]+gi*A.hashG[0]+A.hashO[0]);
  const h2=hash(cid*A.hashK[1]+gi*A.hashG[1]+A.hashO[1]);
  const h3=hash(cid*A.hashK[2]+gi*A.hashG[2]+A.hashO[2]);
  const ang=m.angle+(h3-.5)*A.shiftAngle;
  return {sx:(h1-.5)*A.shiftAz,sy:(h2-.5)*A.shiftEl,dx:Math.cos(ang),dy:Math.sin(ang),ang};
}
const A=SALT_METEOR_ART;
// GLSL と同じ接平面座標（gnomonic）。az0,el0 の A/E/U 基底へ dir を射影する。
function localOf(az,el,m){
  const ca=Math.cos(az),sa=Math.sin(az),ce=Math.cos(el),se=Math.sin(el);
  const dx=ce*ca,dy=se,dz=ce*sa;
  const a0=Math.cos(m.el)*Math.cos(m.az),a1=Math.sin(m.el),a2=Math.cos(m.el)*Math.sin(m.az);
  const e0=-Math.sin(m.az),e2=Math.cos(m.az);
  const u0=-Math.sin(m.el)*Math.cos(m.az),u1=Math.cos(m.el),u2=-Math.sin(m.el)*Math.sin(m.az);
  const lx=(dx*e0+dz*e2)/(Math.max(dx*a0+dy*a1+dz*a2,.08));
  const ly=(dx*u0+dy*u1+dz*u2)/(Math.max(dx*a0+dy*a1+dz*a2,.08));
  return {x:lx,y:ly,sc:1/Math.sqrt(1+lx*lx+ly*ly)};
}
function bit(p,c,m,age){
  const move=Math.min(age,m.D),len=Math.min(m.L,m.v*move);
  const hx=c.sx+m.v*move*c.dx,hy=c.sy+m.v*move*c.dy;
  const rx=p.x-hx,ry=p.y-hy;
  const along=rx*c.dx+ry*c.dy;
  const perp=(-rx*c.dy+ry*c.dx)*p.sc;
  let tail=0;
  if(along<0&&along>-len){
    const t=-along/Math.max(len,1e-4),q=perp/m.w,taper=1-t;
    tail=Math.exp(-q*q)*(A.tail*taper+A.tailTaper*taper*taper)+A.halo*Math.exp(-q*q*A.haloWide)*taper*taper;
  }
  const q=perp/m.w,ah=along*p.sc/m.w;
  const head=Math.exp(-(ah*ah+q*q)*A.headSharp);
  const grow=smooth(0,A.fadeIn,age);
  const end=m.D+m.F,fade=grow*(1-smooth(m.D+A.fadeLag*m.F,end,age));
  return {bit:(tail+A.head*head)*fade,len};
}
// 時刻 time における各流星の状態（構図・可視数・水への写像の検査用）。
export function saltMeteorInfo(time=0){
  return SALT_METEOR_MEMBERS.map(m=>{
    const age=mod(time+m.phase-m.delay,m.period);
    const base={id:m.id,group:m.group,kind:m.kind,L:m.L,w:m.w,b:m.b};
    if(!(age>0&&age<m.D+m.F))return {...base,active:false};
    const c=cycleOf(m,time),move=Math.min(age,m.D),len=Math.min(m.L,m.v*move);
    const a=[Math.cos(m.el)*Math.cos(m.az),Math.sin(m.el),Math.cos(m.el)*Math.sin(m.az)];
    const e=[-Math.sin(m.az),0,Math.cos(m.az)];
    const u=[-Math.sin(m.el)*Math.cos(m.az),Math.cos(m.el),-Math.sin(m.el)*Math.sin(m.az)];
    const dirAt=(x,y)=>{const d=[a[0]+x*e[0]+y*u[0],a[1]+x*e[1]+y*u[1],a[2]+x*e[2]+y*u[2]],l=Math.hypot(...d);return {az:Math.atan2(d[2]/l,d[0]/l),el:Math.asin(d[1]/l)}};
    const hx=c.sx+m.v*move*c.dx,hy=c.sy+m.v*move*c.dy;
    const fade=smooth(0,A.fadeIn,age)*(1-smooth(m.D+A.fadeLag*m.F,m.D+m.F,age));
    return {...base,active:true,age,move,fade,angle:c.ang,head:dirAt(hx,hy),tail:dirAt(hx-len*c.dx,hy-len*c.dy)};
  });
}
// 空の流星層の双子。gate/cover は帯と同じ共有ゲート（cover は共有雲の覆い）。
export function saltMeteorSkyLayer({az,el,time=0,gate=1,cover=0}){
  let r=0,g=0,b=0;
  for(const m of SALT_METEOR_MEMBERS){
    const age=mod(time+m.phase-m.delay,m.period);
    if(!(age>0&&age<m.D+m.F))continue;
    const c=cycleOf(m,time),v=bit(localOf(az,el,m),c,m,age).bit*m.b;
    r+=v*m.color[0];g+=v*m.color[1];b+=v*m.color[2];
  }
  const open=gate*(1-cover*A.skyCover)*A.skyGain;
  return {r:r*open,g:g*open,b:b*open,intensity:(r+g+b)/3*open,open};
}
// 水の流星層の双子。mirrorDir（空の鏡像方向）へ同じ関数を当て、細波で少しだけ揺らす。
export function saltMeteorWaterLayer({az,el,time=0,gate=1,cover=0,ripA=[.5,.5,.5],ripB=[.5,.5,.5],dist=10}){
  const br=ripB[0],bg=ripB[1],rg=ripA[1],rb=ripA[2];
  const wob=(A.waterWobbleFar-A.waterWobbleNear)*smooth(10,85,dist)+A.waterWobbleNear;
  const elP=el+(rg-.5)*wob,azP=az+(rb-.5)*A.waterAzWobble;
  const keep=A.waterKeepLo+A.waterKeepSpan*smooth(.34,.62,br*.60+rg*.40);
  const sky=saltMeteorSkyLayer({az:azP,el:elP,time,gate:1,cover:0});
  const open=gate*(1-cover*A.waterCover)*A.waterGain*keep;
  return {r:sky.r*open,g:sky.g*open,b:sky.b*open,intensity:sky.intensity*open,open,keep,elP,azP};
}

const f4=x=>{const s=Number(x).toFixed(4);return s==='-0.0000'?'0.0000':s;};
const v3=c=>`vec3(${f4(c[0])},${f4(c[1])},${f4(c[2])})`;
const f5=x=>Number(x).toFixed(5);
function memberGLSL(m){
  const ang=m.angle,T=m.D+m.F;
  const a=[Math.cos(m.el)*Math.cos(m.az),Math.sin(m.el),Math.cos(m.el)*Math.sin(m.az)];
  const e=[-Math.sin(m.az),0,Math.cos(m.az)];
  const u=[-Math.sin(m.el)*Math.cos(m.az),Math.cos(m.el),-Math.sin(m.el)*Math.sin(m.az)];
  return `  {
    float age=mod(clock+${f4(m.phase)}-${f4(m.delay)},${f4(m.period)});
    if(age<${f4(T)}){
      float move=min(age,${f4(m.D)}),cid=mod(floor((clock+${f4(m.phase)}-${f4(m.delay)})/${f4(m.period)}),${f4(A.cycleSalt)});
      float h1=mMHash(cid*${f4(A.hashK[0])}+${f4(m.group*A.hashG[0]+A.hashO[0])});
      float h2=mMHash(cid*${f4(A.hashK[1])}+${f4(m.group*A.hashG[1]+A.hashO[1])});
      float h3=mMHash(cid*${f4(A.hashK[2])}+${f4(m.group*A.hashG[2]+A.hashO[2])});
      float ang=${f4(ang)}+(h3-.5)*${f4(A.shiftAngle)},dx=cos(ang),dy=sin(ang);
      float sx=(h1-.5)*${f4(A.shiftAz)},sy=(h2-.5)*${f4(A.shiftEl)};
      vec2 p=mMLocal(dir,${v3(a)},${v3(e)},${v3(u)});
      float sc=1./sqrt(1.+p.x*p.x+p.y*p.y),len=min(${f4(m.L)},${f4(m.v)}*move);
      float bit=mMBit(p,vec2(sx+${f4(m.v)}*move*dx,sy+${f4(m.v)}*move*dy),vec2(dx,dy),len,${f4(m.L)},${f4(m.w)},age,${f4(m.D)},${f4(T)},sc);
      sum+=${v3(m.color.map(v=>v*m.b))}*bit;
    }
  }`;
}
// 共有 common + NIGHT_GLSL の後ろに一度だけ置く流星の一枚。uniform/sampler/反復は持たない。
export const METEOR_GLSL=`
// 流星の特別な夜：細く短い筋と少数の長い明るい尾。群れごとに遅れ・向き・長さ・明るさをずらす。
float mMHash(float x){return fract(sin(x*${f4(A.hashMul)}+${f4(A.hashAdd)})*${f4(A.hashScale)});}
vec2 mMLocal(vec3 dir,vec3 a,vec3 e,vec3 u){
  float inv=1./max(dot(dir,a),.08);
  return vec2(dot(dir,e)*inv,dot(dir,u)*inv);
}
float mMBit(vec2 p,vec2 head,vec2 d,float len,float L,float w,float age,float D,float T,float sc){
  vec2 r=p-head;
  float along=dot(r,d),perp=(-r.x*d.y+r.y*d.x)*sc;
  float tail=0.;
  if(along<0. && along>-len){
    float t=-along/max(len,1e-5),taper=1.-t,q=perp/w;
    tail=exp(-q*q)*(${f4(A.tail)}*taper+${f4(A.tailTaper)}*taper*taper)
        +${f4(A.halo)}*exp(-q*q*${f4(A.haloWide)})*taper*taper;
  }
  float q=perp/w,ah=along*sc/w;
  float tip=exp(-(ah*ah+q*q)*${f4(A.headSharp)});
  float fade=smoothstep(0.,${f4(A.fadeIn)},age)*(1.-smoothstep(D+${f4(A.fadeLag)}*(T-D),T,age));
  return (tail+${f4(A.head)}*tip)*fade;
}
vec3 mMSky(vec3 dir){
  vec3 sum=vec3(0.);
${SALT_METEOR_MEMBERS.map(memberGLSL).join('\n')}
  return sum;
}
void mMeteorSkyLayer(inout vec3 col,vec3 dir){
  float gate=nGate(daylight,thermal,deepNight,dir.y);
  if(gate>.001){
    float veil=1.-nCover(dir)*${f4(A.skyCover)};
    col+=mMSky(dir)*gate*veil*${f4(A.skyGain)};
  }
}
void mMeteorWaterLayer(inout vec3 col,vec3 dir,vec3 wp,float dist){
  float gate=nGate(daylight,thermal,deepNight,1.);
  if(gate>.001){
    vec4 ripA=texture2D(grain,vec2(wp.x*.061+clock*.004,wp.z*.83+wp.x*.013));
    vec4 ripB=texture2D(grain,vec2(wp.x*.019-wp.z*.006+clock*.002,wp.z*.037+wp.x*.008));
    float el=asin(clamp(dir.y,-1.,1.)),az=atan(dir.z,dir.x);
    float wob=mix(${f4(A.waterWobbleNear)},${f4(A.waterWobbleFar)},smoothstep(10.,85.,dist));
    float elP=el+(ripA.g-.5)*wob,azP=az+(ripA.b-.5)*${f4(A.waterAzWobble)};
    vec3 md=vec3(cos(elP)*cos(azP),sin(elP),cos(elP)*sin(azP));
    float keep=${f4(A.waterKeepLo)}+${f4(A.waterKeepSpan)}*smoothstep(.34,.62,ripB.r*.60+ripA.g*.40);
    float veil=1.-nCover(dir)*${f4(A.waterCover)};
    col+=mMSky(md)*gate*veil*keep*${f4(A.waterGain)};
  }
}
`;

export function meteorSkyFragmentSource(common){
  return common+NIGHT_GLSL+METEOR_GLSL+`
varying vec3 ray;
varying vec2 domeUV;
void main(){
  vec3 dir=normalize(ray);
  vec3 c=skyRadiance(dir,domeUV);
  nBandSky(c,dir);
  mMeteorSkyLayer(c,dir);
  gl_FragColor=vec4(c,1.);
  #include <colorspace_fragment>
}
`;
}
export function meteorMirrorFragmentSource(common){
  return common+NIGHT_GLSL+METEOR_GLSL+`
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
  mMeteorWaterLayer(c,mirrorDir,wp,dist);
  gl_FragColor=vec4(c,opacity);
  #include <colorspace_fragment>
}
`;
}

// before=既存の旧基準のまま / band=現行の静かな帯 / meteor=帯の上に流星の一枚。
export function applySaltMeteorVariant(materials,mirror,variant='band',common=null){
  if(variant==='before'||variant==='band'){
    const r=applySaltNightVariant(materials,mirror,variant==='before'?'before':'after',common);
    return {...r,variant:variant==='before'?'before':'band'};
  }
  const base=common??sharedSkyCommon(materials.land.fragmentShader);
  const sky=materials.sky?.material;
  if(!sky||!mirror?.material)throw new Error('流星を載せる共有マテリアルが見つかりません');
  sky.fragmentShader=meteorSkyFragmentSource(base);sky.needsUpdate=true;
  mirror.material.fragmentShader=meteorMirrorFragmentSource(base);mirror.material.needsUpdate=true;
  return {applied:true,sky:true,mirror:true,variant:'meteor',time:SALT_METEOR_NIGHT.time};
}

// nightPaint の準備完了を待ち、一度だけ描き直して止まる（静止夜の連続ループ不要）。
export function saltMeteorReadyRedraw(isReady,draw,schedule){
  let done=false;
  const probe=()=>{
    if(done)return;
    if(isReady()){done=true;draw();return;}
    schedule(probe);
  };
  probe();
  return ()=>done;
}

export function startSaltMeteorPanorama(canvas,options={}){
  if(!canvas)throw new Error('表示先の canvas が必要です');
  const search=globalThis.location?.search??'';
  const variant=options.night??saltMeteorVariant(search);
  const timing=options.seconds!=null
    ? {seconds:Math.min(Math.max(Number(options.seconds)||0,0),SALT_METEOR_NIGHT.maxSeconds),fixed:options.fixed!==false}
    : saltMeteorSeconds(search);
  const animate=variant==='meteor'&&!timing.fixed;
  const renderer=new T.WebGLRenderer({canvas,antialias:SALT_OPEN_PANORAMA.render.antialias,powerPreference:'high-performance',alpha:false});
  renderer.outputColorSpace=T.SRGBColorSpace;
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(SALT_OPEN_PANORAMA.fov,1,.2,SALT_OPEN_PANORAMA.render.far);
  const materials=makeMaterials(scene);
  const updateEarth=earth(scene,materials.land);
  const mirror=createSaltOpenMirror(scene,materials);
  const dressing=buildSaltOpenDressing(scene,materials.paint);
  const night=applySaltMeteorVariant(materials,mirror,variant);
  const pose=saltOpenPose('day');
  camera.position.set(pose.camera.x,pose.camera.y,pose.camera.z);
  const dir=new T.Vector3(pose.forward.x*Math.cos(pose.pitch),Math.sin(pose.pitch),pose.forward.z*Math.cos(pose.pitch));
  camera.lookAt(dir.add(camera.position));camera.updateMatrixWorld();
  const state={...saltMeteorFieldState(timing.seconds),crushedRails:new Set(),crushedProps:new Set()};
  let disposed=false,counter=0,readyDone=false,rafId=0,lastTs=null;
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
  function frame(ts){
    if(disposed)return;
    const dt=lastTs==null?0:Math.min((ts-lastTs)/1000,.1);
    lastTs=ts;
    saltMeteorAdvance(state,dt,variant,timing.fixed);
    draw();
    rafId=requestAnimationFrame(frame);
  }
  function onResize(){if(!animate)draw();}
  function onRestore(){if(!animate)draw();}
  window.addEventListener('resize',onResize);
  canvas.addEventListener('webglcontextlost',event=>event.preventDefault());
  canvas.addEventListener('webglcontextrestored',onRestore);
  if(animate){
    rafId=requestAnimationFrame(frame);
  }else{
    draw();
    if(typeof requestAnimationFrame==='function'){
      rafId=requestAnimationFrame(()=>{
        if(disposed)return;
        saltMeteorReadyRedraw(
          ()=>materials.uniforms.nightPaintReady.value>.5,
          ()=>{readyDone=true;draw();},
          next=>{rafId=requestAnimationFrame(next);}
        );
      });
    }
  }
  return {
    draw,pose,state,variant,timing,animate,scene,camera,renderer,materials,mirror,dressing,night,
    get readyDrawn(){return readyDone;},
    dispose(){disposed=true;if(rafId)cancelAnimationFrame(rafId);window.removeEventListener('resize',onResize);renderer.dispose();},
  };
}
