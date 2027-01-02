// Independent, transparent recruit heads keyed to the saved portrait identity.
import { FIELD_HEADS } from './recruit-head-atlas.js?v=2';

const ROW={soldier:0,archer:1,onmyoji:2,kunoichi:3};
// Pure field-art proportions. The saved face and each costume's fixed neck
// anchor never move; both pupils/glasses share the resized face transform.
const SIZE={soldier:1.15,archer:1.13,onmyoji:0.88,kunoichi:1};
export function fieldHeadScale(role) {
  return Object.hasOwn(SIZE,role) ? SIZE[role] : 1;
}

const head=(x,y,h,cut,angle=0,front=null,collar=null)=>({x,y,h,cut,angle,front,collar});
const translate=(points,dx,dy)=>points?.map(([x,y])=>[x+dx,y+dy]);
const from=(p,dx,dy)=>head(p.x+dx,p.y+dy,p.h,translate(p.cut,dx,dy),p.angle,
  translate(p.front,dx,dy),translate(p.collar,dx,dy));
// A neck landmark lies on the actual collar opening, not at the old chin.
// Foreground collar shapes preserve each original trim, pauldron or scarf.
// Those are painted after the head in the *same* pose transform.
const sword=head(67,85,33,[[38,49],[53,47],[67,42],[82,43],[107,58],[109,65],[82,67],
  [82,76],[76,81],[73,85],[63,85],[56,78],[48,71],[42,60],[38,61]],0,null,
  [[49,72],[57,75],[61,82],[68,86],[73,82],[79,76],[85,80],[81,88],[70,91],[54,84]]);
const spear=head(101,91,36,[[83,59],[89,49],[99,42],[117,47],[127,57],[120,66],
  [119,74],[112,83],[108,90],[97,91],[91,82],[85,75],[78,72],[86,66]],.04,null,
  [[79,76],[89,78],[96,86],[102,91],[106,89],[112,85],[118,89],[109,98],[91,95]]);
const bow=head(48,84,32,[[21,70],[31,67],[27,60],[34,54],[41,48],[55,49],[66,53],
  [70,62],[68,73],[59,79],[53,85],[44,84],[39,73],[28,75]],0,
  [[0,76],[107,76],[107,79],[61,79],[44,80],[0,80]],
  [[42,80],[47,85],[52,87],[58,82],[62,84],[54,91],[47,91],[38,86]]);
const ninja=head(78,65,56,[[26,75],[24,68],[36,53],[46,39],[48,21],[62,11],[86,7],
  [105,13],[117,25],[116,47],[106,58],[95,65],[81,66],[74,58],[65,54],[48,61],[40,70]],0,null,
  [[56,55],[64,56],[73,63],[84,65],[95,64],[101,68],[93,75],[70,72],[56,66]]);
const swordHit=[
  head(183,88,29,[[163,66],[179,54],[194,53],[217,70],[217,76],[202,77],[204,83],
    [196,89],[184,90],[177,86],[172,79]],-.06,[[166,61],[179,54],[196,51],[207,54],[191,62],[178,67]],
    [[171,78],[177,81],[184,87],[191,89],[197,86],[199,91],[185,96],[175,87]]),
  head(197,94,30,[[172,73],[190,58],[203,60],[229,76],[229,82],[210,82],[211,89],
    [204,95],[194,95],[187,86]],0,null,
    [[183,83],[190,88],[198,93],[205,92],[210,89],[213,94],[204,99],[189,98],[181,91]]),
  head(200,95,29,[[178,76],[196,60],[209,60],[230,77],[231,83],[214,85],[214,91],
    [208,96],[198,97],[191,90]],0,null,
    [[186,86],[195,91],[201,96],[208,94],[213,91],[217,96],[208,101],[194,100]]),
  head(185,94,30,[[163,68],[179,55],[193,57],[216,75],[216,82],[199,81],[201,88],
    [194,94],[182,95],[175,85]],0,null,
    [[173,83],[179,89],[186,94],[193,93],[200,90],[202,94],[194,101],[177,97]]),
];
const spearHit=[
  head(246,115,32,[[220,93],[230,83],[240,77],[255,77],[266,86],[270,96],[266,109],
    [258,115],[248,117],[240,113],[233,105],[220,104],[219,98]],.11,null,
    [[225,101],[235,107],[244,114],[248,117],[259,111],[264,115],[259,124],[240,122]]),
  head(245,103,33,[[220,87],[225,77],[234,66],[245,62],[259,63],[270,67],[277,79],[275,90],[268,94],
    [260,102],[248,106],[238,102],[230,96],[221,96]],.04,null,
    [[229,92],[237,96],[244,103],[249,105],[256,102],[262,98],[265,103],[256,112],[237,109]]),
  head(234,102,33,[[209,85],[222,76],[233,64],[249,65],[255,74],[260,86],[254,94],
    [247,103],[232,105],[225,102],[218,95],[211,92]],.03,null,
    [[218,91],[228,98],[235,102],[239,104],[249,99],[254,103],[246,111],[229,109]]),
  head(222,94,33,[[201,76],[211,68],[225,57],[240,59],[249,67],[254,78],[246,88],
    [239,96],[225,97],[215,92],[206,84]],.02,null,
    [[207,83],[217,90],[225,95],[231,97],[242,91],[248,95],[239,102],[219,101]]),
];
const bCut=[[137,77],[150,71],[153,62],[165,54],[181,56],[194,64],[193,75],
  [187,83],[181,88],[169,90],[164,84],[156,83],[143,83],[136,81]];
const bCollar=[[161,81],[169,87],[176,91],[181,87],[185,83],[193,84],[188,93],[178,97],[166,95],[157,89]];
const bowHit=[
  head(176,90,29,bCut,0,null,bCollar),
  head(176,89,29,bCut,0,[[150,76],[173,76],[179,80],[189,80],[209,81],[246,81],
    [246,84],[188,84],[179,86],[167,85],[150,84]],bCollar),
  head(177,90,29,bCut,0,[[145,69],[157,71],[164,76],[158,82],[149,76]],bCollar),
  head(177,90,30,bCut,0,null,bCollar),
];
const corpse=[
  head(56,61,37,[[15,43],[39,29],[49,33],[57,43],[60,53],[61,61],[54,65],[40,67],[16,74]],-1.36,null,
    [[52,58],[63,52],[70,53],[68,60],[61,65],[61,72],[55,70],[51,66]]),
  head(58,73,35,[[14,68],[25,53],[37,48],[50,51],[65,64],[63,76],[55,87],[43,86],[30,81],[12,80]],
    -1.05,[[7,79],[30,78],[47,83],[52,87],[51,94],[21,94],[7,91]],
    [[54,61],[63,61],[68,65],[66,73],[72,81],[67,88],[60,84],[53,77]]),
  head(64,76,34,[[13,70],[23,54],[39,50],[54,57],[65,72],[66,81],[59,88],[45,94],[29,90],[13,86]],
    -.92,[[9,82],[33,81],[52,88],[53,100],[42,102],[21,96],[9,94]],
    [[61,65],[69,65],[75,70],[72,76],[76,82],[69,91],[60,85],[58,78]]),
];
const STATIC={ally_sword:sword,ally_spear:spear,ally_bow:bow,ally_kunoichi:ninja,
  officer_mio:head(68,70,52,[[28,75],[37,53],[49,34],[52,15],[60,5],[83,3],
    [83,30],[86,39],[85,54],[79,62],[74,73],[64,74],[55,65],[42,73]],0,null,
    [[46,66],[57,68],[64,72],[69,74],[73,70],[79,68],[83,73],[75,80],[61,78],[52,75]])};
const GAIT={
  sword:from(sword,-6,-6),
  spear:head(97,91,37,[[71,62],[80,52],[94,39],[109,40],[116,49],[119,62],
    [113,76],[108,86],[105,90],[95,92],[90,85],[76,74],[68,70]],.02,null,
    [[76,74],[89,80],[95,89],[99,92],[105,88],[111,84],[115,90],[111,99],[93,97]]),
  archer:head(43,45,28,[[3,37],[12,30],[17,26],[20,20],[23,15],[30,13],[47,14],[56,19],
    [57,31],[51,39],[45,45],[34,46],[25,41],[19,43],[9,43],[3,42]],0,null,
    [[34,41],[39,46],[44,48],[48,45],[53,41],[58,43],[52,49],[43,54],[36,50],[31,46]]),
  kunoichi:from(ninja,-15,-10),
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
    const [,,sw,sh]=art.rect,h=layout.h*fieldHeadScale(unit.appearance.role),w=h*sw/sh;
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
    // Repaint only the real existing collar and occasional foreground hand /
    // bow string. All use this exact source frame (never a generic collar).
    for(const front of [layout.collar,layout.front])if(front){
      ctx.save();path(ctx,front);ctx.clip();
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
