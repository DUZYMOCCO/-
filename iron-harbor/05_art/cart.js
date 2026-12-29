import {P,PI,TAU,clamp} from './foundry.js';
// 後方バンパーに載せる実耐久ゲージ。平面HUDとも既存尾灯とも別の、面発光の目盛り板。
// 長さは常に maxHp を全長に比例させ、8区切りの刻みは固定。昼は落ち着いた青緑、
// 夜は同じ色相を少し明るくして、照明に左右されず読めるようにする。
// 11部品は同じ箱形状の1 InstancedMesh にまとめ、見た目を変えず描画を1回にする。
export const REAR_GAUGE=Object.freeze({
  name:'後方バンパー耐久ゲージ',
  segments:8,
  length:1.68,
  height:.17,
  frame:.018,
  center:Object.freeze([0,.653,2.796]),
  depth:.018,
  insetY:.012,
  tickWidth:.016,
  tickDepth:.004,
  markerWidth:.014
});
export const REAR_GAUGE_PALETTE=Object.freeze({
  day:Object.freeze({frame:0x59665f,empty:0x101718,fill:0xa8dfc2,tick:0x1a2423}),
  night:Object.freeze({frame:0x83928a,empty:0x070c0d,fill:0xcbffe2,tick:0x101718})
});
const mixHex=(a,b,k)=>{
  const channel=(shift)=>{
    const x=(a>>shift)&255,y=(b>>shift)&255;
    return Math.round(x+(y-x)*k)<<shift;
  };
  return channel(16)|channel(8)|channel(0);
};
export function rearGaugePalette(light=1){
  const k=1-clamp(Number.isFinite(light)?light:1,0,1);
  if(k===0)return REAR_GAUGE_PALETTE.day;
  if(k===1)return REAR_GAUGE_PALETTE.night;
  const day=REAR_GAUGE_PALETTE.day,night=REAR_GAUGE_PALETTE.night;
  return {
    frame:mixHex(day.frame,night.frame,k),empty:mixHex(day.empty,night.empty,k),
    fill:mixHex(day.fill,night.fill,k),tick:mixHex(day.tick,night.tick,k)
  };
}
export function rearDurabilityReading(hp,maxHp){
  const max=Number.isFinite(maxHp)&&maxHp>0?maxHp:100;
  const value=Number.isFinite(hp)?clamp(hp,0,max):max;
  const ratio=value/max;
  return {hp:value,max,ratio,length:REAR_GAUGE.length*ratio,segments:REAR_GAUGE.segments};
}
// 11 parts in fixed instance order: housing, track, fill, 7 ticks, marker.
// Values are identical to the former separate meshes so the 8-segment face
// keeps its exact size, gaps and depth layering.
export function rearGaugeParts(hp,maxHp){
  const read=rearDurabilityReading(hp,maxHp),L=REAR_GAUGE.length,H=REAR_GAUGE.height;
  const width=read.length,left=-L/2;
  const part=(name,material,position,scale,visible=true)=>({name,material,position,scale,visible});
  const parts=[
    part('rear-gauge-housing','frame',[0,0,0],[L+REAR_GAUGE.frame*2,H+REAR_GAUGE.frame*2,REAR_GAUGE.depth]),
    part('rear-gauge-track','empty',[0,0,.010],[L,H,.006]),
    part('rear-gauge-fill','fill',[left+width/2,0,.015],[width,H-REAR_GAUGE.insetY*2,.006],width>1e-6)
  ];
  for(let i=1;i<REAR_GAUGE.segments;i++)parts.push(part('rear-gauge-tick-'+i,'tick',
    [-L/2+i*L/REAR_GAUGE.segments,0,.019],[REAR_GAUGE.tickWidth,H+.018,REAR_GAUGE.tickDepth]));
  parts.push(part('rear-gauge-marker','frame',[left+width,0,.021],[REAR_GAUGE.markerWidth,H+.014,.004],width>1e-6));
  return parts;
}
// 真後ろが見えない席・望遠・遮蔽・不可視では世界内ゲージを隠す。
// 既存の平面HUD（耐久 hp / maxHp）は消さず退避表示として残す。
export function rearGaugeVisibility(input={}){
  const {gauge=true,crewView='drive',townSeat=false,tier=0,paused=false,
    bench=false,panelOpen=false,documentHidden=false,evacuationMode=null,
    thermal=false,facing=true,onScreen=true,occluded=false}=input||{};
  return !!gauge&&crewView==='drive'&&!townSeat&&!tier&&!paused&&
    !bench&&!panelOpen&&!documentHidden&&!thermal&&
    (evacuationMode==null||evacuationMode==='vehicle')&&
    facing!==false&&onScreen!==false&&occluded!==true;
}
export function rearGaugeWorld(gauge){
  if(!gauge||typeof gauge.updateWorldMatrix!=='function'||!gauge.matrixWorld)return null;
  gauge.updateWorldMatrix(true,false);
  const e=gauge.matrixWorld.elements,len=Math.hypot(e[8],e[9],e[10])||1;
  return {x:e[12],y:e[13],z:e[14],nx:e[8]/len,ny:e[9]/len,nz:e[10]/len};
}
function rearGaugeCameraMath(gauge,camera){
  const world=rearGaugeWorld(gauge),cw=camera?.matrixWorld?.elements;
  const facing=!!world&&!!cw&&world.nx*(cw[12]-world.x)+world.ny*(cw[13]-world.y)+world.nz*(cw[14]-world.z)>1e-6;
  const inv=camera?.matrixWorldInverse?.elements,proj=camera?.projectionMatrix?.elements;
  let onScreen=false;
  if(world&&inv&&proj){
    const {x,y,z}=world;
    const vx=inv[0]*x+inv[4]*y+inv[8]*z+inv[12],vy=inv[1]*x+inv[5]*y+inv[9]*z+inv[13],vz=inv[2]*x+inv[6]*y+inv[10]*z+inv[14];
    const cx=proj[0]*vx+proj[4]*vy+proj[8]*vz+proj[12],cy=proj[1]*vx+proj[5]*vy+proj[9]*vz+proj[13],
      cz=proj[2]*vx+proj[6]*vy+proj[10]*vz+proj[14],cw=proj[3]*vx+proj[7]*vy+proj[11]*vz+proj[15];
    if(cw>1e-6){
      const nx=cx/cw,ny=cy/cw,nz=cz/cw;
      onScreen=nx>=-1.015&&nx<=1.015&&ny>=-1.015&&ny<=1.015&&nz>=-1&&nz<=1;
    }
  }
  return {world,facing,onScreen};
}
export function rearGaugeFacingCamera(gauge,camera){return rearGaugeCameraMath(gauge,camera).facing;}
export function rearGaugeInView(gauge,camera){return rearGaugeCameraMath(gauge,camera).onScreen;}
export function rearGaugeCameraView(gauge,camera){return rearGaugeCameraMath(gauge,camera);}
// 初号車「鴎」- a patched cab, a slatted bed, a single flag and very little symmetry.
// Origin is the midpoint between axles, front is -Z. No driving or collision state.
export function buildCart(K,material,{passenger=false,rearDurabilityGauge=false}={}){
  const {Batch,group,xaxis,zaxis}=K;
  const car=group('鴎 / ground -Z'),body=group('車枠',car);
  const seatSocket=passenger?group('PONCO・車載座席',body,[-.56,1.432,.91]):null;
  const h=new Batch(),patchBatch=new Batch(),shellBatch=new Batch(),skiffBatch=new Batch();
  const fenderP=[P.oxide,P.enamel],axisX=[0,PI/2,0];
  // Exposed blackened axle steel with bright collars, old springs, cross-ties.
  h.box(P.mesh,[0,.73,0],[1.96,.52,4.62],null,.095);
  for(const side of [-1,1]){
    const s=x=>x*side;
    h.box(P.iron,[s(.82),.69,0],[.2,.25,5.1]);
    h.box(P.dark,[s(1.05),.86,0],[.22,.34,4.75]);
    h.box(P.edge,[s(1.14),.88,.01],[.08,.08,4.77],null,.012);
    for(const z of [-1.68,1.66]){
      h.pipe(P.iron,[0,.61,z],[s(1.33),.61,z],.164);
      h.pipe(P.steel,[s(.67),.5,z-.08],[s(1.17),1.13,z],.084);
      h.pipe(P.brass,[s(.83),.68,z-.07],[s(1.06),.96,z-.04],.118);
    }
    h.box(P.dark,[s(1.27),.67,0],[.32,.085,1.42],null,.022);
    for(let i=-4;i<=4;i++)h.box(P.edge,[s(1.31),.724,i*.146],[.18,.026,.036],null,0);
  }
  h.box(P.enamel,[0,1.081,-.17],[2.16,.4,4.84],null,.106);
  h.box(P.dark,[0,1.05,-2.52],[1.48,.608,.24],null,.08);
  h.box(P.mesh,[0,1.17,-2.657],[1.33,.46,.043]);
  for(let i=-4;i<=4;i++)h.box(i===-2?P.oxide:P.edge,[i*.127,1.17,-2.698],[.044,.368,.063],[0,0,i===-2?.16:0],.012);
  h.box(P.iron,[0,.717,-2.638],[2.56,.24,.35],[0,.013,-.018],.055);
  h.box(P.nickel,[0,.826,-2.794],[2.34,.043,.06],[0,.013,-.018],.01);
  // Slightly raised centre section and a hood split by a single bright seam.
  h.rounded(P.teal,[0,1.383,-2.05],[1.63,.315,1.11],[-.112,0,0],[.12,.098,.127],2);
  h.box(P.edge,[0,1.543,-2.08],[.034,.034,.97],[-.112,0,0],.01);
  for(const side of [-1,1]){
    const s=x=>x*side;
    for(let i=0;i<5;i++)h.box(P.mesh,[s(.47),1.572-.018*i,-1.843-i*.087],[.34,.022,.032],[-.112,0,0],0);
    const r=side<0?.221:.192;
    h.cyl(P.dark,[s(.96),1.23,-2.426],r+.08,.43,zaxis,14);
    h.cyl(P.nickel,[s(.96),1.23,-2.668],r+.015,.062,zaxis,14);
    h.cyl(side<0?P.bulb:P.amber,[s(.96),1.23,-2.709],r-.035,.024,zaxis,16);
    h.pipe(P.iron,[s(.96)-.19,1.24,-2.742],[s(.96)+.19,1.24,-2.742],.019);
    h.ring(P.oxide,[s(.83),.544,-2.794],.112,.038,null,10,5);
    for(const front of [true,false]){
      const middle=front?-1.68:1.66, paint=front?fenderP[side===1?1:0]:side<0?P.teal:P.oxide;
      const coords=[[-.97,.99],[-.712,1.346],[-.482,1.41],[.5,1.41],[.733,1.27],[.917,.974]];
      for(let j=1;j<coords.length;j++){
        const [a,y]=coords[j-1],[b,k]=coords[j];
        const m=[s(1.284),(y+k)*.5,middle+(a+b)*.5],length=Math.hypot(k-y,b-a);
        h.box(paint,m,[.689,.105,length+.016],[-Math.atan2(k-y,b-a),0,0],.023);
        h.pipe(P.edge,[s(1.625),y,middle+a],[s(1.625),k,middle+b],.024,.024,6);
      }
      h.box(P.rubber,[s(1.35),.714,middle+.902],[.495,.598,.048],[.091,0,-side*.07],.01);
      h.box(P.oxide,[s(1.35),.953,middle+.953],[.49,.077,.042],[.091,0,-side*.07],.012);
      for(const a of [-.48,.48])h.cyl(P.nickel,[s(1.54),1.477,middle+a],.046,.032,null,6);
    }
  }
  // Cab: closed doors with recessed glass, angled quarter posts and drip rail.
  h.rounded(P.teal,[0,1.37,-.644],[2.13,.716,1.983],null,[.134,.098,.125],2);
  h.box(P.glass,[0,1.993,-.528],[1.971,.744,1.452],null,.118);
  h.box(P.glass,[0,1.975,-1.299],[1.952,.833,.187],[.35,0,0],.066);
  h.box(P.iron,[0,1.96,-1.416],[.075,.84,.09],[.35,0,0],.015);
  h.box(P.dark,[0,2.338,-.526],[2.194,.113,1.77],null,.052);
  h.rounded(P.enamel,[0,2.421,-.548],[2.254,.144,1.886],null,[.133,.065,.146],2);
  h.box(P.oxide,[-.69,2.505,-.63],[.47,.038,.94],[0,-.055,0],.014);
  for(const x of [-.344,.04,.423,.79])h.box(P.nickel,[x,2.497,-.604],[.037,.029,1.4],null,.011);
  h.box(P.dark,[0,1.985,.231],[1.992,.725,.1],null,.043);
  h.box(P.teal,[0,1.624,.274],[2.078,.358,.187],null,.045);
  h.box(P.glass,[0,2.014,.301],[1.649,.466,.052],null,.024);
  for(const x of [-.81,-.433,0,.466,.812])h.pipe(P.edge,[x,1.766,.351],[x,2.273,.351],.022,.022,7);
  h.box(P.edge,[0,2.257,.358],[1.78,.046,.076],null,.012);
  for(const side of [-1,1]){
    const s=x=>x*side,paint=side<0?P.ochre:P.teal;
    h.box(P.iron,[s(1.047),1.415,-.475],[.102,.668,1.404],null,.031);
    h.box(paint,[s(1.114),1.429,-.47],[.062,.601,1.313],null,.022);
    h.box(P.edge,[s(1.156),1.627,-.113],[.087,.049,.23],null,.018);
    h.box(P.dark,[s(1.15),1.401,-.545],[.028,.209,.545],[.032,0,0],.012);
    for(const z of [-.73,-.61,-.49])h.box(P.nickel,[s(1.174),1.407,z],[.029,.13,.059],[.45,0,0],.01);
    h.pipe(P.enamel,[s(1.017),1.611,-1.527],[s(1.017),2.357,-1.236],.084,.075);
    h.box(P.edge,[s(1.027),2.01,-.61],[.061,.681,.086],null,.015);
    h.box(P.teal,[s(1.014),1.96,.204],[.163,.821,.194],null,.046);
    h.box(P.nickel,[s(1.045),1.722,-.651],[.104,.042,1.739],null,.009);
    h.pipe(P.iron,[s(1.055),1.731,-1.113],[s(1.321),1.918,-1.034],.034);
    h.box(P.edge,[s(1.353),1.965,-1.049],[.242,.319,.128],[0,side*.31,side*.09],.056);
    h.box(P.glass,[s(1.332),1.965,-.986],[.211,.277,.039],[0,side*.31,side*.09],.014);
    h.spar(P.dark,[s(.79),1.773,-1.563],[s(.21),1.882,-1.502],.026,.044,0);
  }
  // Reused timber bed, clamps, rear bumper, split lamps and hanging plate.
  h.box(P.iron,[0,1.105,1.458],[2.218,.303,2.1],null,.062);
  for(let i=-3;i<=3;i++)h.box(i%2===0?P.timber:P.canvas,[i*.286,1.285,1.46],[.273,.09,2.049],null,.012);
  for(const side of [-1,1]){
    const s=x=>x*side;
    for(let i=0;i<2;i++){
      h.box((side===1&&i===1)?P.oxide:P.timber,[s(1.071),1.374+i*.194,1.451],[.083,.17,2.089],[-.014*side,.003,0],.012);
      if(side<0)h.box(i===0?P.teal:P.timber,[0,1.351+i*.198,2.534],[2.174,.182,.105],[0,0,.009],.014);
    }
    for(const z of [.481,1.233,2.452]){
      h.box(P.iron,[s(1.134),1.445,z],[.082,.629,.093],null,.019);
      h.cyl(P.nickel,[s(1.185),1.586,z],.037,.029,xaxis,6);
    }
    h.box(P.edge,[s(.887),1.397,2.601],[.091,.584,.076],null,.015);
    h.box(P.dark,[s(.866),.993,2.553],[.54,.31,.184],null,.058);
    h.cyl(P.stop,[s(.935),1.014,2.659],.099,.051,zaxis,12);
    h.cyl(P.amber,[s(.719),1.013,2.653],.061,.055,zaxis,9);
    h.box(P.edge,[s(.702),.732,2.634],[.961,.2,.25],[0,.025,.013],.043);
    h.ring(P.oxide,[s(.811),.564,2.618],.092,.033,null,10,5);
  }
  for(const z of [.667,1.004,1.692,2.098]){
    h.box(P.iron,[1.174,1.541,z],[.037,.269,.057],null,.012);
    h.cyl(P.brass,[1.205,1.543,z],.029,.041,xaxis,6);
  }
  for(const side of [-1,1]){
    const x=side*1.049;
    h.pipe(P.dark,[x,1.774,-1.268],[x,2.312,-1.082],.036);
    h.pipe(P.dark,[x,2.27,-1.082],[x,2.28,.126],.029);
    h.pipe(P.dark,[x,1.756,-1.261],[x,1.756,.126],.027);
    h.pipe(P.edge,[x,1.774,-1.169],[x,2.269,-1.006],.018);
    h.pipe(P.edge,[x,2.28,-1.082],[x,2.29,.126],.012);
    for(const y of [1.211,1.566]){
      h.box(P.iron,[side*1.168,y,-1.105],[.082,.097,.156],null,.015);
      h.cyl(P.nickel,[side*1.22,y,-1.089],.026,.025,xaxis,6);
    }
    for(const z of [-.18,-.013])h.cyl(P.iron,[side*1.176,1.629,z],.026,.033,xaxis,6);
    h.box(P.dark,[side*.862,1.814,.296],[.073,.12,.123],null,.021);
    h.cyl(P.stop,[side*.918,1.016,2.693],.077,.039,zaxis,16);
    h.ring(P.iron,[side*.937,1.014,2.687],.109,.015,null,15,4);
  }
  h.box(P.iron,[0,.788,2.553],[2.35,.214,.249],[0,.013,-.014],.04);
  h.box(P.enamel,[-.242,.86,2.712],[.671,.26,.059],[.071,0,.104],.02);
  for(const x of [-.49,-.431,-.281,-.153,-.05])h.box(P.dark,[x,.858+(x+.242)*.102,2.748],[.025,.134,.012],[.071,0,.104],0);
  // A slung toolbox, passenger-side tank and straps, several loose salvaged links.
  const boxHeight=passenger?.66:1,boxY=y=>1.338+(y-1.338)*boxHeight;
  h.box(P.oxide,[-.47,boxY(1.576),1.882],[.899,.475*boxHeight,.94],[0,-.113,0],.051);
  h.box(P.enamel,[-.466,boxY(1.837),1.887],[.94,.124*boxHeight,.998],[0,-.113,0],.036);
  for(const x of [-.716,-.21]){
    h.box(P.dark,[x,boxY(1.918),1.881],[.072,.052*boxHeight,1.037],[0,-.113,0],.007);
    h.box(P.brass,[x-.046,boxY(1.716),2.407+(x+.46)*.11],[.097,.411*boxHeight,.064],[0,-.113,0],.01);
  }
  if(seatSocket){
    // A low working perch replaces the decorative roll, not any cargo or equipment.
    h.box(P.iron,[-.56,1.4385,.923],[.58,.223,.427],null,.03);
    h.rounded(P.teal,[-.56,1.563,.918],[.577,.096,.427],null,[.076,.023,.079],1);
    h.box(P.iron,[-.56,1.637,1.247],[.46,.318,.071],[.05,0,0],.02);
    h.box(P.teal,[-.56,1.738,1.21],[.435,.15,.069],[.05,0,0],.033);
    h.box(P.iron,[-.56,1.405,.681],[.453,.149,.258],null,.023);
    for(const x of [-.82,-.3]){
      h.pipe(P.edge,[x,1.409,1.1],[x,1.639,1.18],.022);
      h.cyl(P.brass,[x,1.615,1.18],.031,.03,null,7);
    }
  }else{
    h.rounded(P.canvas,[-.467,1.592,.89],[.871,.543,.68],[0,.065,-.031],[.161,.132,.139],2);
    h.box(P.rope,[-.6,1.865,.88],[.076,.035,.62],[0,.065,-.031],.015);
  }
  h.rounded(P.teal,[.665,1.671,2.115],[.468,.724,.389],[0,.132,.07],[.073,.073,.073],1);
  h.box(P.iron,[.652,2.079,2.129],[.231,.125,.14],[0,.133,.07],.036);
  h.box(P.ochre,[.661,1.655,2.12],[.485,.073,.412],[0,.133,.07],.017);
  h.ring(P.rubber,[.46,1.8,1.069],.422,.167,[.21,.15,0],22,8);
  h.cyl(P.edge,[.46,1.8,1.072],.286,.179,[PI/2+.21,.15,0],16);
  h.cyl(P.iron,[.473,1.777,1.181],.182,.054,[PI/2+.21,.15,0],14);
  for(let i=0;i<6;i++){
    const a=TAU*i/6;h.cyl(P.brass,[.474+Math.cos(a)*.146,1.781+Math.sin(a)*.144,1.212+Math.sin(a)*.033],.026,.043,zaxis,6);
  }
  h.spar(P.rope,[.176,1.345,1.249],[.716,2.288,1.28],.054,.053,.012);
  h.pipe(P.iron,[-.974,1.24,2.344],[-1.117,2.882,2.541],.031,.014);
  h.box(P.red,[-.981,2.748,2.565],[.282,.211,.036],[.148,-.182,-.17],.012);
  h.box(P.oxide,[-.764,2.697,2.592],[.185,.187,.031],[-.077,.44,-.217],.012);
  h.box(P.red,[-.648,2.673,2.529],[.116,.167,.031],[.081,.379,-.199],.008);
  h.box(P.enamel,[-.971,2.741,2.58],[.059,.202,.022],[.148,-.182,-.17],0);
  // Roof ring, armoured breech and rangefinder stay put as the tube recoils.
  const mount=group('arcade-cannon-mount',body,[.25,3.03,-.58]);
  // Park slightly to port so the tube clears the roof hatch in the rear view.
  mount.rotation.y=.38;
  const turret=new Batch();
  turret.cyl(P.dark,[0,-.46,0],.78,.17,null,16);
  turret.cyl(P.brass,[0,-.37,0],.75,.07,null,16);
  turret.cyl(P.hull,[0,-.29,0],.82,.13,null,16,.76);
  turret.box(P.teal,[0,.01,.035],[1.52,.79,1.55],null,.19);
  turret.box(P.hull,[0,.04,-.7],[1.1,.79,.52],[.08,0,0],.14);
  turret.cyl(P.iron,[0,.02,-.93],.405,.29,zaxis,12);
  turret.box(P.dark,[0,.015,.805],[1.04,.37,.15],null,.056);
  for(let k=-2;k<=2;k++)turret.box(P.steel,[k*.18,.025,.887],[.115,.26,.058],[0,0,-.21],.014);
  for(const side of [-1,1]){
    const x=side*.76;
    turret.box(P.hull,[x,.015,-.04],[.21,.65,1.23],null,.09);
    turret.box(P.ochre,[x,.012,.35],[.224,.66,.17],null,.04);
    turret.cyl(P.iron,[x,.02,-.42],.286,.29,xaxis,12);
    turret.cyl(P.nickel,[side*.92,.02,-.42],.154,.06,xaxis,8);
    turret.box(P.ochre,[side*.589,.041,.76],[.103,.405,.094],null,.027);
    for(const y of [-.113,.181])turret.cyl(P.nickel,[side*.59,y,.815],.032,.042,zaxis,6);
  }
  turret.cyl(P.dark,[-.22,.414,.08],.399,.07,null,12);
  turret.cyl(P.teal,[-.22,.468,.08],.37,.067,null,12);
  turret.box(P.hull,[.435,.477,-.135],[.39,.29,.54],null,.063);
  turret.box(P.glow,[.435,.492,-.41],[.25,.084,.031],null,.012);
  turret.box(P.amber,[.435,.487,.142],[.18,.047,.02]);
  turret.finish(material,'砲塔・防盾と測距器',mount);

  // One shared mesh for the field and gunner views. The bore points down -Z.
  const tube=new Batch();
  const band=(metal,z,r,d)=>tube.cyl(metal,[0,.02,-z],r,d,zaxis,16);
  band(P.dark,2.14,.209,2.6);
  band(P.teal,1.38,.31,.89);
  band(P.brass,1.75,.325,.14);
  band(P.iron,1.86,.292,.09);
  band(P.steel,2.42,.218,1.02);
  band(P.hull,2.16,.253,.37);
  band(P.nickel,2.36,.252,.052);
  for(const z of [2.66,2.79])band(P.ochre,z,.227,.078);
  band(P.dark,3.16,.299,.69);
  band(P.edge,3.49,.327,.11);
  band(P.void,3.55,.235,.018);
  tube.ring(P.iron,[0,.02,-3.555],.258,.031,null,16,5);
  for(const side of [-1,1]){
    tube.box(P.hull,[side*.267,.045,-1.36],[.185,.427,.81],null,.066);
    tube.pipe(P.nickel,[side*.259,.128,-1.6],[side*.259,.128,-2.21],.055);
    tube.box(P.teal,[side*.237,.032,-3.16],[.246,.489,.63],null,.074);
    for(const z of [2.99,3.16,3.33]){
      tube.box(P.void,[side*.357,.036,-z],[.02,.33,.088],[.19,0,0],.009);
      tube.box(P.void,[side*.19,.276,-z],[.179,.03,.085],[0,0,-side*.23],.01);
    }
    for(const z of [1.12,1.49])tube.cyl(P.nickel,[side*.19,.276,-z],.043,.055,null,6);
  }
  tube.box(P.hull,[0,.322,-1.315],[.22,.109,.69],null,.034);
  tube.box(P.ochre,[0,.38,-1.315],[.072,.015,.43]);
  tube.box(P.iron,[0,.334,-3.27],[.091,.114,.23],null,.019);
  tube.box(P.ivory,[0,.357,-3.15],[.051,.057,.018]);
  const sleeve=tube.finish(material,'arcade-cannon-sleeve',mount);
  sleeve.rotation.x=.092;
  group('arcade-muzzle-socket',sleeve,[0,.02,-3.59]);
  const structure=h.finish(material,'組継ぎキャブ・板荷台',body);
  for(const side of [-1,1]){
    const s=x=>x*side;
    patchBatch.box(side<0?P.oxide:P.steel,[s(1.217),1.515,-.416],[.11,.744,1.61],[.073,0,.022*side],.043);
    patchBatch.box(P.ochre,[s(1.291),1.444,-.361],[.061,.209,1.304],[.22,0,.022*side],.023);
    patchBatch.box(P.steel,[s(1.179),1.641,1.479],[.154,.5,1.762],[-.034,0,0],.049);
    for(const z of [-1.003,.147,.742,2.162]){
      patchBatch.cyl(P.nickel,[s(1.29),1.709,z],.062,.08,xaxis,6);
    }
    shellBatch.shell(P.hull,[[s(1.113),.922,.106,.148,1.811],[s(1.168),1.513,.111,.268,2.262],[s(1.122),1.949,.007,.137,1.738]],12,1,.6);
    for(let j=0;j<8;j++){
      const z=-1.532+j*.462;
      shellBatch.spar(j===1?P.ochre:P.steel,[s(1.397),1.138,z+.226],[s(1.406),1.803,z],.091,.119,.019);
    }
    shellBatch.box(P.ochre,[s(1.33),1.83,0],[.119,.102,3.31],null,.024);
    // Salvaged shallow-water pontoons ride above three smaller wheel pairs.
    skiffBatch.shell(P.hull,[[s(1.435),1.071,2.65,.059,.087],[s(1.435),1.134,2.327,.322,.269],[s(1.436),1.134,-2.011,.342,.297],[s(1.435),1.324,-2.662,.104,.114]],9,2,.73);
    skiffBatch.box(P.ochre,[s(1.766),1.176,.119],[.043,.097,4.066],null,.012);
    // Two broad pontoon end shoes distinguish the six-wheel hull behind the cab.
    // Same worn alloy and brass already on the side; same batch, no extra pass.
    skiffBatch.box(P.hull,[s(1.523),1.137,2.54],[.56,.45,.50],[.105,-.105*side,0],.075);
    skiffBatch.box(P.ochre,[s(1.535),1.142,2.797],[.402,.084,.031],[.105,-.103*side,0],.014);
    for(const z of [-1.67,0,1.67])skiffBatch.box(P.iron,[s(1.551),1.298,z],[.463,.324,.088],null,.04);
  }
  patchBatch.box(P.oxide,[0,1.54,2.678],[1.984,.508,.112],[0,0,-.04],.038);
  // Carry the garage illustration's salvaged teal strip, rivets and twin
  // ivory paint marks into the chase view. Reuse the existing patch batch.
  patchBatch.box(P.ochre,[0,1.776,2.733],[1.91,.049,.04],[0,0,-.04],.01);
  patchBatch.box(P.hull,[-.34,1.528,2.75],[1.20,.264,.055],[0,0,.067],.018);
  patchBatch.box(P.teal,[-.34,1.552,2.776],[1.185,.20,.046],[0,0,.067],.012);
  for(const x of [-.81,.128]){
    patchBatch.cyl(P.iron,[x,1.548+(x+.34)*.067,2.802],.069,.044,zaxis,6);
    patchBatch.cyl(P.fang,[x,1.548+(x+.34)*.067,2.831],.044,.026,zaxis,6);
  }
  for(const x of [.465,.675]){
    patchBatch.box(P.ivory,[x,1.54-x*.04,2.74],[.105,.385,.024],[0,0,-.532],0);
  }
  shellBatch.box(P.hull,[0,1.607,2.669],[2.209,.646,.224],null,.092);
  shellBatch.box(P.hull,[0,2.548,-.469],[2.412,.16,1.939],null,.074);
  for(let i=-3;i<=3;i++)shellBatch.box(i===0?P.ochre:P.steel,[i*.261,1.603,2.801],[.109,.518,.072],[0,0,.097],.021);
  const patch=patchBatch.finish(material,'重ね板',body),shell=shellBatch.finish(material,'甲殻装甲',body),skiff=skiffBatch.finish(material,'浅瀬艇・舷側材',body);
  const form=new Batch();
  form.shell(P.rubber,[[-.264,0,0,.386],[-.24,0,0,.522],[-.172,0,0,.578],[.172,0,0,.578],[.237,0,0,.508],[.276,0,0,.383]],24,0);
  for(let j=0;j<21;j++){
    const a=j*TAU/21;
    for(const s of [-1,1]){
      const q=new K.T.Quaternion().setFromEuler(new K.T.Euler(a,0,0)).multiply(new K.T.Quaternion().setFromAxisAngle(new K.T.Vector3(0,1,0),s*.26));
      form.box(j%5===0?P.rubber:P.tread,[s*.118,.573*Math.cos(a),.573*Math.sin(a)],[.233,.081,.105],q,0);
    }
  }
  form.cyl(P.iron,[.251,0,0],.338,.097,xaxis,18);
  form.ring(P.edge,[.304,0,0],.32,.027,axisX,18,5);
  form.cyl(P.oxide,[.312,0,0],.206,.045,xaxis,14);
  form.cyl(P.dark,[.351,0,0],.122,.076,xaxis,12);
  form.cyl(P.brass,[.397,0,0],.068,.033,xaxis,8);
  for(let j=0;j<7;j++){
    const a=j*TAU/7;form.cyl(P.nickel,[.348,.16*Math.cos(a),.16*Math.sin(a)],.031,.051,xaxis,6);
    form.cyl(P.void,[.306,.255*Math.cos(a),.255*Math.sin(a)],.037,.028,xaxis,7);
  }
  const template=form.finish(material,'千鳥踏板',null),wheels=[];
  for(const side of [-1,1])for(const z of [-1.68,0,1.66]){
    const o=group('転舵軸',car,[side*1.286,.612,z]),wheel=template.clone();
    wheel.scale.x=side;o.add(wheel);wheels.push({side,z,o,wheel});
  }
  const ramBatch=new Batch(),bumperBatch=new Batch();
  ramBatch.box(P.dark,[0,.68,-2.94],[2.39,.27,.46],null,.055);
  for(const side of [-1,1]){
    ramBatch.box(P.iron,[side*.55,.70,-3.16],[1.25,.37,.30],[0,side*.32,0],.06);
    ramBatch.box(P.oxide,[side*.54,.59,-3.31],[1.18,.083,.11],[0,side*.32,0],.018);
    bumperBatch.box(P.iron,[side*.94,.69,-2.99],[.43,.46,.40],null,.07);
    bumperBatch.box(P.edge,[side*.94,.76,-3.19],[.32,.22,.065],null,.025);
  }
  ramBatch.box(P.steel,[0,.74,-3.41],[.32,.40,.38],null,.065);
  bumperBatch.box(P.dark,[0,.70,-3.00],[2.60,.31,.35],null,.08);
  const ram=ramBatch.finish(material,'ラム',body),bumper=bumperBatch.finish(material,'補強バンパー',body);
  ram.visible=bumper.visible=false;
  // Opt-in only: scenes without durability (lake drive, basin cutscene) keep no gauge.
  let gauge=null,applyGaugeColors=null,applyGaugeMatrices=null;
  if(rearDurabilityGauge){
    const root=group(REAR_GAUGE.name,body,REAR_GAUGE.center),T=K.T,unit=new T.BoxGeometry(1,1,1);
    // White vertex color + per-instance color lets all 4 palette roles share one
    // MeshBasicMaterial and one draw call; the old 4 materials become 1.
    const white=new Float32Array(unit.attributes.position.count*3).fill(1);
    unit.setAttribute('color',new T.Float32BufferAttribute(white,3));
    const gaugeMat=new T.MeshBasicMaterial({color:0xffffff,vertexColors:true,fog:false,toneMapped:false});
    const count=REAR_GAUGE.segments+3;
    const mesh=new T.InstancedMesh(unit,gaugeMat,count);
    mesh.name='rear-gauge-instanced';mesh.castShadow=mesh.receiveShadow=false;
    root.add(mesh);
    const matrix=new T.Matrix4(),color=new T.Color(),slots={};
    applyGaugeColors=(parts,palette)=>{
      const byRole={frame:palette.frame,empty:palette.empty,fill:palette.fill,tick:palette.tick};
      for(let i=0;i<parts.length;i++){
        color.setHex(byRole[parts[i].material]);
        mesh.setColorAt(i,color);
      }
      if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
    };
    applyGaugeMatrices=(parts)=>{
      for(let i=0;i<parts.length;i++){
        const part=parts[i],s=part.visible===false?[0,0,0]:part.scale;
        matrix.makeScale(s[0],s[1],s[2]).setPosition(part.position[0],part.position[1],part.position[2]);
        mesh.setMatrixAt(i,matrix);
      }
      mesh.instanceMatrix.needsUpdate=true;
    };
    const initialParts=rearGaugeParts();
    for(let i=0;i<initialParts.length;i++)slots[initialParts[i].name]=i;
    applyGaugeColors(initialParts,REAR_GAUGE_PALETTE.day);
    applyGaugeMatrices(initialParts);
    mesh.computeBoundingBox();mesh.computeBoundingSphere();
    gauge={root,mesh,material:gaugeMat,slots:Object.freeze(slots),count,parts:initialParts};
  }
  let colorKey='',partsKey='';
  function updateGauge(s){
    if(!gauge)return;
    const visible=s.rearGaugeVisible===undefined?rearGaugeVisibility(s):!!s.rearGaugeVisible;
    if(gauge.root.visible!==visible)gauge.root.visible=visible;
    if(!visible)return;
    const palette=rearGaugePalette(s.light),reading=rearDurabilityReading(s.hp,s.maxHp);
    const nextPartsKey=String(reading.ratio);
    if(partsKey!==nextPartsKey){
      partsKey=nextPartsKey;gauge.parts=rearGaugeParts(s.hp,s.maxHp);applyGaugeMatrices(gauge.parts);
    }
    const parts=gauge.parts;
    const key=palette.frame+','+palette.empty+','+palette.fill+','+palette.tick;
    if(key!==colorKey){colorKey=key;applyGaugeColors(parts,palette);}
    gauge.reading=reading;
  }
  if(gauge)updateGauge({});
  let prevOdometer=0,travelSigned=0;
  function update(s){
    const delta=s.distance-prevOdometer;
    if(delta<0)travelSigned=s.distance;
    else travelSigned+=(s.speed<0?-1:1)*delta;
    prevOdometer=s.distance;
    const squat=s.chassis==='skiff';
    patch.visible=s.armor===true||s.armor==='patch';shell.visible=s.armor==='shell';skiff.visible=squat;
    ram.visible=s.front==='ram';bumper.visible=s.front==='bumper';
    body.scale.set(squat?1.04:1,squat?.914:1,1);
    const k=squat?.842:1;
    for(const {side,z,o,wheel} of wheels){
      o.visible=z!==0||squat;
      o.position.set(side*(squat?1.414:1.29),.61*k,z);
      o.scale.set(squat?.928:1,k,k);
      o.rotation.y=z<0?-clamp(s.steering,-1,1)*.39:0;
      wheel.rotation.x=-(travelSigned/(.612*k))%TAU;
    }
    updateGauge(s);
  }
  return {car,update,structure,seatSocket,rearGauge:gauge};
}
