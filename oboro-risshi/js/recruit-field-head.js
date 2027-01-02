// Independent, transparent recruit heads keyed to the saved portrait identity.
import { FIELD_HEADS } from './recruit-head-atlas.js?v=1';

const ROW={soldier:0,archer:1,onmyoji:2,kunoichi:3};
const head=(x,y,h,cut,angle=0,front=null)=>({x,y,h,cut,angle,front});
const from=(p,dx,dy)=>head(p.x+dx,p.y+dy,p.h,p.cut.map(([x,y])=>[x+dx,y+dy]),p.angle,
  p.front?.map(([x,y])=>[x+dx,y+dy]));
const sword=head(70,81,33,[[38,49],[53,47],[67,42],[82,43],[107,58],[109,65],[82,67],
  [81,74],[75,81],[65,81],[59,77],[52,70],[47,68],[44,62],[38,62]]);
const spear=head(107,84,36,[[83,59],[89,49],[99,42],[117,47],[127,57],[120,66],
  [119,74],[110,84],[99,84],[97,75],[86,75],[78,72],[86,66]]);
const bow=head(53,81,32,[[21,70],[31,67],[27,60],[34,54],[41,48],[55,49],[66,53],
  [70,62],[68,73],[59,78],[55,82],[44,79],[39,73],[28,75]],0,
  [[0,76],[107,76],[107,79],[61,79],[44,80],[0,80]]);
const ninja=head(87,67,56,[[26,75],[24,68],[36,53],[46,39],[48,21],[62,11],[86,7],
  [102,15],[110,28],[110,45],[103,57],[95,65],[81,65],[74,58],[65,54],[48,61],[40,70]]);
const swordHit=[
  head(189,86,29,[[163,66],[179,54],[194,53],[217,70],[217,76],[202,77],[204,83],[196,89],[184,87],[178,78]],
    -.06,[[166,61],[179,54],[196,51],[207,54],[191,62],[178,67]]),
  head(199,93,30,[[172,73],[190,58],[203,60],[229,76],[229,82],[210,82],[211,89],[204,95],[194,94],[187,86]]),
  head(205,94,29,[[178,76],[196,60],[209,60],[230,77],[231,83],[214,85],[214,91],[208,96],[199,96],[193,88]]),
  head(188,92,30,[[163,68],[179,55],[193,57],[216,75],[216,82],[199,81],[201,88],[194,94],[182,93],[177,83]]),
];
const spearHit=[
  head(253,115,32,[[220,93],[230,83],[240,77],[255,77],[266,86],[270,96],[266,109],
    [258,115],[248,116],[241,107],[222,104],[219,98]]),
  head(253,101,33,[[220,87],[227,79],[240,67],[253,68],[264,73],[271,83],[268,94],
    [260,102],[249,104],[242,98],[223,95]]),
  head(242,100,33,[[209,85],[222,76],[233,64],[249,65],[255,74],[260,86],[254,94],
    [247,103],[233,105],[228,98],[213,94]]),
  head(233,93,33,[[201,76],[211,68],[225,57],[240,59],[249,67],[254,78],[246,88],
    [239,96],[226,96],[222,88],[206,84]]),
];
const bCut=[[137,77],[150,71],[153,62],[165,54],[181,56],[194,64],[193,75],
  [187,83],[179,87],[166,81],[156,83],[143,83],[136,81]];
const bowHit=[
  head(176,87,29,bCut),
  head(176,87,29,bCut,0,[[150,76],[173,76],[179,80],[189,80],[209,81],[246,81],
    [246,84],[188,84],[179,86],[167,85],[150,84]]),
  head(177,87,29,bCut,0,[[145,69],[157,71],[164,76],[158,82],[149,76]]),
  head(179,88,30,bCut),
];
const corpse=[
  head(48,65,37,[[15,43],[39,29],[49,33],[57,43],[60,53],[54,65],[40,67],[16,74]],-1.36),
  head(55,84,35,[[14,68],[25,53],[37,48],[50,51],[65,64],[63,76],[55,87],[43,86],[30,81],[12,80]],
    -.87,[[7,79],[30,78],[47,83],[52,87],[51,94],[21,94],[7,91]]),
  head(58,88,34,[[13,70],[23,54],[39,50],[54,57],[65,72],[66,81],[59,88],[45,94],[29,90],[13,86]],
    -.82,[[9,82],[33,81],[52,88],[53,100],[42,102],[21,96],[9,94]]),
];
const STATIC={ally_sword:sword,ally_spear:spear,ally_bow:bow,ally_kunoichi:ninja,
  officer_mio:head(71,71,52,[[28,75],[37,53],[49,34],[52,15],[60,5],[83,3],
    [83,30],[86,39],[85,54],[79,62],[74,73],[64,72],[55,65],[42,73]])};
const GAIT={
  sword:from(sword,-6,-6),
  spear:head(103,86,37,[[71,62],[80,52],[94,39],[109,40],[116,49],[119,62],
    [113,76],[108,86],[96,86],[91,76],[76,74],[68,70]]),
  archer:head(45,44,28,[[3,37],[12,30],[17,26],[20,20],[23,15],[30,13],[47,14],[56,19],
    [57,31],[51,39],[45,44],[33,43],[25,41],[19,43],[9,43],[3,42]]),
  kunoichi:from(ninja,-15,-11),
};
const STRIP={sword:swordHit,spear:spearHit,bow:bowHit,
  kunoichi:[from(ninja,14,0),from(ninja,14,0),from(ninja,14,0),from(ninja,14,0)]};

export function fieldHeadSlot(unit) {
  const p=unit?.appearance;
  if(!unit?.isPeer||unit.isOfficer||unit.isStoryNpc||!p||!Object.hasOwn(ROW,p.role)||
     !Number.isInteger(p.tile)||!(p.variant===0||p.variant===1))return -1;
  const col=p.tile-(p.role==='kunoichi'?1:12);
  if(col<0||col>3)return -1;
  // Never use another profession's portrait on the wrong battle body.
  const w=unit.weapon, role=w==='bow'?'archer':w==='talisman'?'onmyoji':
    (w==='kunai'||w==='shuriken')?'kunoichi':
    ['katana','spear','sword','axe','hammer'].includes(w)?'soldier':null;
  return role===p.role ? ROW[role]*4+col : -1;
}
export function fieldHeadLayout(where,key,cell=0) {
  if(where==='static')return STATIC[key];
  if(where==='gait')return GAIT[key];
  if(where==='strip')return STRIP[key]?.[cell];
  if(where==='corpse')return corpse[cell];
}
const safeFrame=(image,r)=>r&&r[0]>=0&&r[1]>=0&&r[2]>0&&r[3]>0&&r[0]+r[2]<=image.width&&r[1]+r[3]<=image.height;
function path(ctx,points) {
  ctx.beginPath();
  for(let i=0;i<points.length;i++) i?ctx.lineTo(...points[i]):ctx.moveTo(...points[i]);
  ctx.closePath();
}
const MAX_AREA=1700000;
export class RecruitFieldHeads {
  constructor(){this.sheet=undefined;this.cache=new Map();this.area=0;this.ids=new WeakMap();this.seq=0;}
  load() {
    if(this.sheet!==undefined)return this.sheet;
    this.sheet=null;
    const im=new Image();
    im.decoding='async';
    im.onload=()=>{if(FIELD_HEADS.every(p=>p&&safeFrame(im,p.rect)))this.sheet=im;};
    im.src=new URL('../assets/sprites/recruit-field-heads.webp?v=1',import.meta.url).href;
    return null;
  }
  frame(original,src,unit,where,key,cell=0,tone='ordinary') {
    const slot=fieldHeadSlot(unit), layout=fieldHeadLayout(where,key,cell);
    if(slot<0||!layout||!original||!safeFrame(original,src))return null;
    const image=this.load(),art=FIELD_HEADS[slot];
    if(!image||!art)return null;
    if(!this.ids.has(original))this.ids.set(original,++this.seq);
    const tag=[this.ids.get(original),where,key,cell,slot,unit.appearance.variant,tone].join('/');
    const old=this.cache.get(tag);
    if(old){this.cache.delete(tag);this.cache.set(tag,old);return old;}
    const c=document.createElement('canvas');c.width=src[2];c.height=src[3];
    const ctx=c.getContext('2d');
    ctx.drawImage(original,...src,0,0,c.width,c.height);
    ctx.globalCompositeOperation='destination-out';path(ctx,layout.cut);ctx.fill();
    ctx.globalCompositeOperation='source-over';
    ctx.save();ctx.translate(layout.x,layout.y);ctx.rotate(layout.angle);
    const [,,sw,sh]=art.rect,h=layout.h,w=h*sw/sh;
    if(tone==='pallor')ctx.filter='grayscale(0.88) brightness(0.76)';
    if(tone==='flash')ctx.filter='brightness(0) invert(1)';
    ctx.drawImage(image,...art.rect,-w*art.neck[0],-h*art.neck[1],w,h);
    if(unit.appearance.variant===1&&tone!=='flash') {
      const pts=art.eyes.map(([x,y])=>[(x-art.neck[0])*w,(y-art.neck[1])*h]);
      const [a,b]=pts, dx=b[0]-a[0],dy=b[1]-a[1],d=Math.hypot(dx,dy);
      if(d>0){
        ctx.save();ctx.translate(a[0],a[1]);ctx.rotate(Math.atan2(dy,dx));
        const sy=d*.24,sx=d*.30;
        ctx.strokeStyle='#28242a';ctx.lineWidth=Math.max(.52,h*.020);
        ctx.beginPath();ctx.ellipse(0,0,sx,sy,0,0,Math.PI*2);ctx.stroke();
        ctx.beginPath();ctx.ellipse(d,0,sx*.81,sy*.92,0,0,Math.PI*2);ctx.stroke();
        ctx.beginPath();ctx.moveTo(sx,0);ctx.lineTo(d-sx*.81,0);ctx.stroke();
        ctx.restore();
      }
    }
    ctx.restore();
    if(layout.front){
      ctx.save();path(ctx,layout.front);ctx.clip();
      ctx.drawImage(original,...src,0,0,c.width,c.height);ctx.restore();
    }
    const pixels=c.width*c.height;
    while(this.area+pixels>MAX_AREA&&this.cache.size){
      const k=this.cache.keys().next().value,v=this.cache.get(k);
      this.area-=v.width*v.height;this.cache.delete(k);
    }
    this.cache.set(tag,c);this.area+=pixels;return c;
  }
}
