import { drawPortraitFrame } from './recruit-glasses-field.js?v=1';
import { branchPose, point, offset } from './branch-pose.js?v=68';

import { rosterHead, PORTRAIT_SHEETS } from './branch-heads.js?v=66';
import { ROBES } from './branch-pose.js?v=68';
const sheets = {};
export const SHEET_IDS = ['base','heads','arms','garb','cleric','trim',...Object.keys(PORTRAIT_SHEETS)];
let ready;
export function loadBranchArt() {
  return ready ??= Promise.all(SHEET_IDS.map(async id=>{
    const img=new Image();
    img.src=new URL('../assets/'+(PORTRAIT_SHEETS[id]||'branches/'+id)+'.webp?v=65',import.meta.url).href;
    await img.decode();
    sheets[id]=img;
  }));
}
export const artReady=()=>SHEET_IDS.every(id=>sheets[id]);
export function piece(c,s,i,p,w,h,x=.5,y=.5) {
  const img=sheets[s],cols=s==='arms'?2:4;
  const sw=img.width/cols, sh=img.height/4;
  c.save(); c.translate(p.x,p.y); c.rotate(p.r);
  c.drawImage(img, i%cols*sw+2,Math.floor(i/cols)*sh+2,sw-4,sh-4,-x*w,-y*h,w,h);
  c.restore();
}
function link(c,s,i,a,b,w,slant=0,pad=2) {
  const dx=b.x-a.x,dy=b.y-a.y;
  const len=Math.hypot(dx,dy);
  piece(c,s,i,point((a.x+b.x)/2,(a.y+b.y)/2,Math.atan2(-dx,dy)-slant),w,len+pad*2);
}

// neck x/y, two pupils, width/height. Hair roots, sockets and lenses
// share this transform, even when the camera or the actor is mirrored.
export const FACES = [
  [.43,.932,.66,.456,.842,.51,21.7,23],
  [.42,.93,.688,.45,.878,.51,21.5,22.5],
  [.432,.92,.695,.411,.905,.462,22,23.4],
  [.45,.94,.66,.41,.853,.46,21.2,23.7],
  [.397,.93,.67,.511,.84,.55,21,22.7],
  [.419,.93,.667,.404,.882,.45,21,22.2],
  [.402,.93,.687,.33,.914,.386,20.3,22],
  [.43,.93,.65,.434,.885,.477,21,23.2],
];
export function lenses(c,left,right) {
  const d=Math.hypot(right.x-left.x,right.y-left.y);
  c.save();c.translate(left.x,left.y);c.rotate(Math.atan2(right.y-left.y,right.x-left.x));
  c.lineWidth=.58;c.strokeStyle='#35242a';c.fillStyle='#b6eeff20';
  c.beginPath(); c.moveTo(-d*1.85,-1);c.lineTo(-d*.45,0);c.moveTo(d*.45,0);c.lineTo(d*.6,0);c.stroke();
  for(const x of [0,d]){
    c.beginPath();c.ellipse(x,0,d*.445,d*.325,0,0,Math.PI*2);c.fill();c.stroke();
    c.strokeStyle='#ffe5a9';c.lineWidth=.24;c.beginPath();c.arc(x,0,d*.36,3.5,4.45);c.stroke();
    c.lineWidth=.58;c.strokeStyle='#35242a';
  }
  c.restore();
}
// Scale the entire head socket once about the neck. Eye marks, hair roots
// and headwear stay in the same local frame at every body height.
export const headScale=form=>.775*form.head*form.height;
function paintHead(c,p,hat) {
  const {look}=p, neck=point(0,0);
  const [nx,ny,lx,ly,rx,ry,w0,h0]=FACES[look.face];
  const w=w0*.91,h=h0*.91;
  const local=(x,y)=>offset(neck,(x-nx)*w,(y-ny)*h);
  let left=local(lx,ly),right=local(rx,ry),eye=null;
  const helm=hat==='head_iron_kabuto';
  c.save();c.translate(neck.x,neck.y);c.rotate(neck.r);
  if (helm||look.hair>=0 && look.portrait) {
    c.beginPath();c.ellipse(1,-7,11,10,0,0,Math.PI*2);c.clip();
  }
  if(look.portrait) {
    eye=rosterHead(c,sheets,look);
    left=offset(neck,eye.left.x,eye.left.y);
    right=offset(neck,eye.right.x,eye.right.y);
  }else piece(c,'heads',look.face,point(0,0),w,h,nx,ny);
  c.restore();
  c.save();
  c.translate(left.x,left.y);c.rotate(neck.r);
  c.beginPath();
  c.moveTo(-38,-30);c.lineTo(32,-30);c.lineTo(32,-3.2);
  c.bezierCurveTo(8,-2,0,-7,-2.9,-3.2);
  c.quadraticCurveTo(-4.5,0,-4,9);
  c.lineTo(-38,12);c.closePath();c.clip();
  c.rotate(-neck.r);c.translate(-left.x,-left.y);
  if(hat==='head_iron_kabuto'){
    // Leave the forehead and eyes inside the open side of the kabuto.
    piece(c,'base',14,offset(left,0,-2.5),31,24,.73,.52);
  } else {
    if (look.hair>=0) {
      const hair=look.hair;
      const shape=[[1.23,1.08,.71,.55],[1.24,.97,.69,.51],[1.24,1.06,.72,.53],[1.1,.73,.68,.495]][hair];
      piece(c,'heads',8+hair,offset(left,0,-2.5),w*shape[0],h*shape[1],shape[2],shape[3]);
    }
  }
  c.restore();
  if(hat==='head_linen_band'){
    piece(c,'trim',7,offset(left,-2,-4,.09),21,10,.58,.27);
  }
  if (look.glasses) {
    if (!eye || !drawPortraitFrame(c,offset(neck,eye.lensLeft.x,eye.lensLeft.y),
        offset(neck,eye.lensRight.x,eye.lensRight.y),look.portrait,eye.mirrored)) lenses(c,left,right);
  }
}
const sets={
  assault:['base',0,40,27], guard:['garb',0,51,25],
  marksman:['garb',4,37,36], volley:['garb',8,43,20],
  trap:['garb',12,38,18], bind:['trim',0,35,20],
  fury:['cleric',0,44,26], heal:['cleric',0,37,33], ward:['cleric',0,41,30],
  soldier:['base',0,34,24], archer:['garb',4,35,27], caster:['cleric',0,36,26], shinobi:['garb',12,33,19],
};
const setFor=p=>sets[p.look.branch||p.spec.job];
function arm(c,p,side,gear) {
  const a=p[side],w=p.width,b=p.look.branch;
  const {shoulder,elbow,wrist}=a;
  const robe=p.spec.job==='caster', long=robe||b==='bind'||b==='marksman';
  if(long) {
    const sleeve=robe?Object.keys(ROBES).indexOf(p.look.robe)*4+2:b==='bind'?2:6;
    const sheet=setFor(p)[0];
    const size=(b==='heal'?34:b==='fury'?30:26)+(robe?sleeve*.28:0);
    const p0=offset(shoulder,0,-4,-shoulder.r+.1*p.stride);
    link(c,sheet,sleeve,shoulder,elbow,18*w,.29,4);
    piece(c,sheet,sleeve,p0,size*.9,size,.75,.08);
    link(c,sheet,sleeve,elbow,wrist,12*w,.35,2);
  } else if(b==='trap') {
    link(c,'garb',14,shoulder,elbow,12*w,.22,2);
    link(c,'base',5,elbow,wrist,8*w,.05);
  } else {
    const compact=b==='volley';
    link(c,compact?'garb':'base',compact?10:4,shoulder,elbow,(compact?14:13)*w,.34,3);
    link(c,'base',5,elbow,wrist,8.6*w,.05);
  }
  if(gear.hand){
    const iron=gear.hand.itemId==='hand_iron_tekko';
    link(c,iron?'base':'trim',iron?13:5,elbow,wrist,9*w,0,.7);
  }
  if(b==='guard')piece(c,'garb',2,offset(shoulder,side==='near'?-4:5,-1,side==='near'?-.2:-.47),19*w,21,.56,.20);
  if(b==='assault'&&side==='near')piece(c,'base',2,offset(shoulder,-2,0,-.14),16*w,16,.56,.20);
}
function hand(c,a,open=false) {
  const angle=a.angle+.39;
  piece(c,'base',open?7:6,point(a.wrist.x,a.wrist.y,angle),open?12:9.8,open?6.4:7.1,open?.27:.716,open?.57:.375);
}
const weaponSize = {
  sword:[0,66,12,.15,.26], axe:[1,88,26,.23,.315],
  spear:[2,108,18,.34,.19], hammer:[3,72,21,.25,.425],
  kunai:[6,31,10,.28,.20], wand:[7,73,23,.24,.35],
};
function drawBow(c,{long,nock,grip,span,draw,length,fired}) {
  const h=(long?15:14)+2*draw, w=span-3*draw;
  const y=long?.12:.56;
  const top=offset(grip,-h*(.94-y),-w*.49), bottom=offset(grip,-h*(.94-y),w*.49);
  c.save();c.beginPath();c.moveTo(top.x,top.y);c.lineTo(nock.x,nock.y);c.lineTo(bottom.x,bottom.y);
  c.strokeStyle='#30242a';c.lineWidth=1.22;c.stroke();c.strokeStyle='#f2d7a5';c.lineWidth=.54;c.stroke();
  piece(c,'arms',long?4:5,offset(grip,0,0,Math.PI/2),w,h,.5,y);
  if(!fired){
    c.translate(nock.x,nock.y);c.rotate(nock.r);
    c.fillStyle='#492d25';c.fillRect(-2,-1,length,2);
    c.fillStyle='#f8dc97';c.fillRect(0,-.55,length,1.1);
    c.fillStyle='#ffeacf';c.beginPath();c.moveTo(length,0);c.lineTo(length-5,-2);
    c.lineTo(length-5,2);c.fill();c.fillRect(1,-1.6,6,3.2);
  }
  c.restore();
}
function wield(c,p) {
  const d=weaponSize[p.weapon], far=p.far.wrist;
  if(p.bow)drawBow(c,p.bow);
  else if(p.weapon==='star')piece(c,'trim',11,p.grip,11,11);
  else if(p.weapon==='bell')piece(c,'cleric',15,offset(far,0,0,-far.r+p.stride*.18-p.drive*.3),15,21,.56,.06);
  else if(p.weapon==='ofuda'){
    const glow=offset(far,6,-4);
    piece(c,'cleric',3,glow,15+p.drive*8,20+p.drive*9);
    if(p.look.branch!=='fury')return;
    c.save();c.globalCompositeOperation='lighter';
    const g=c.createRadialGradient(glow.x,glow.y,0,glow.x,glow.y,18);
    g.addColorStop(0,'#ff640a85');g.addColorStop(1,'#f9221200');
    c.fillStyle=g;c.fillRect(glow.x-18,glow.y-18,36,36);c.restore();
  } else if(d)piece(c,'arms',d[0],p.weapon==='wand'?point(far.x,far.y,p.grip.r):p.grip,...d.slice(1));
}
function paintLegs(c,p,gear) {
  for(const {hip,knee,foot} of p.legs){
    const straw=gear.foot?.itemId==='foot_straw_sandals';
    c.save();c.translate(foot.x,foot.y);c.rotate(foot.r);
    if(foot.reverse)c.scale(-1,1);
    piece(c,straw?'trim':'base',straw?6:10,point(0,0),14.5,8.7,.312,.505);
    c.restore();
    link(c,'base',9,knee,foot,9.4*p.width,0,1.6);
    if(gear.foot?.itemId==='foot_iron_suneate')link(c,'trim',8,knee,foot,10*p.width,0,1.4);
    link(c,'base',8,hip,knee,16*p.width,.16,2);
  }
}

function mantle(c,p) {
  const {root,stride,look,drive,near}=p, b=look.branch;
  const sway=.12*stride+.15*drive+.34*p.run;
  const knot=offset(near.shoulder,-2,0,-root.r+sway);
  if(b==='assault'||b==='trap')piece(c,'base',3,offset(root,-6,-1,-root.r+sway),34,21,.98,.025);
  if(b==='fury'||b==='heal'||b==='bind')piece(c,'trim',b==='fury'?13:b==='heal'?12:3,knot,
    b==='heal'?32:45,b==='fury'?38:47,.92,.03);
  if(b==='volley')piece(c,'garb',11,offset(root,0,-2,-root.r+sway),49,25,.93,.05);
  if(p.spec.job==='archer'&&!look.bare)piece(c,'garb',7,offset(root,-5,-4,-.50),13,b==='marksman'?44:b==='volley'?33:37,.56,.96);
}

export function paintBranch(c,u,p) {
  const {root,neck,near,far,width:w,tall:h,look}=p;
  const gear=look.bare?{}:u.equipment||{},hat=gear.head?.itemId;
  const {hair,branch:b,robe}=look;
  const [s,base,hem,length]=setFor(p), caster=p.spec.job==='caster';
  const i=caster?Object.keys(ROBES).indexOf(robe)*4:base;
  const k=headScale(p.form);
  if(hair>=0 && hat!=='head_iron_kabuto'){
    c.save();c.translate(neck.x,neck.y);c.rotate(neck.r);c.scale(k,k);
    const back=point(-4,-15,-.12+p.stride*.13+p.run*.31);
    piece(c,'heads',hair+12,back,[24,20,13,26][hair],[26,37,16,29][hair],.88,.18);c.restore();
  }
  mantle(c,p);
  paintLegs(c,p,gear);
  arm(c,p,'far',gear);
  piece(c,s,i+1,offset(root,0,-4,-root.r*.65+p.stride*.08),hem*w,length*h,.5,.10);
  piece(c,s,i,root,26*w,30*h,.53,.93);
  if(gear.torso){
    const iron=gear.torso.itemId==='torso_iron_do';
    piece(c,iron?'base':'trim',iron?12:4,root,29*w,29*h,.53,.93);
  }
  if(b==='ward')piece(c,'trim',14,offset(root,4,-24),13,44,.48,.08);
  if(caster&&robe==='monk')piece(c,'cleric',7,offset(root,1,-24),18,22,.5,.12);
  if(gear.waist){
    const iron=gear.waist.itemId==='waist_iron_koshiate';
    if(iron)piece(c,'base',2,offset(root,-9,1),16,15,.5,.13);
    piece(c,iron?'base':'trim',iron?11:9,root,29*w,18,.5,.26);
  }
  if(b==='trap')piece(c,'garb',15,offset(root,-5,0),18,17,.5,.2);
  if(b==='bind')piece(c,'trim',15,offset(root,0,0),15,20,.5,.15);
  if(gear.charm)piece(c,'base',15,offset(root,10,0,-.28+p.stride*.19),6,15,.5,.05);
  c.save();c.translate(neck.x,neck.y);c.rotate(neck.r);
  // Only the small trapezoid inside the crossed lapels is visible below the jaw.
  c.fillStyle='#955e43';c.strokeStyle='#422c29';c.lineWidth=.44;
  c.beginPath();c.moveTo(-3.4*k,-4*k);c.lineTo(3.5*k,-3*k);
  c.lineTo(3.6*k,1.1*k);c.lineTo(.6*k,2.6*k);c.lineTo(-4.3*k,0);
  c.closePath();c.fill();c.stroke();
  c.scale(k,k);
  paintHead(c,p,hat);
  if(caster&&robe==='priest'&&!hat)piece(c,'cleric',11,point(-1,-16),21,15,.5,.8);
  c.restore();
  c.save();c.translate(neck.x,neck.y);c.rotate(root.r);
  c.scale(k,k);c.fillStyle='#dac3a0';c.strokeStyle='#523626';c.lineWidth=.55;
  c.beginPath();c.moveTo(-5.3,-1.3);c.quadraticCurveTo(-2.7,.8,.7,1.9);
  c.lineTo(4.8,-.5);c.lineTo(1.1,3.6);c.closePath();c.fill();c.stroke();c.restore();
  arm(c,p,'near',gear);
  // Keep the gaze unobstructed when a raised haft or the upper string
  // sweeps across the cheek. The hands and haft share the same depth break.
  const lifted=p.bow || (p.spec.job==='soldier' && p.grip.r<-.99);
  if(lifted) {
    c.save();c.beginPath();c.rect(-145,-160,290,240);
    c.ellipse(neck.x+k,neck.y-10*k,8.8*k,9.8*k,neck.r,0,Math.PI*2);
    c.clip('evenodd');
  }
  if(!look.bare&&!look.unarmed)wield(c,p);
  hand(c,far,look.bare||p.weapon==='ofuda'||p.spec.job==='shinobi');
  hand(c,near,look.bare||caster&&robe!=='monk');
  if(lifted)c.restore();
}

export function drawBranch(c,u,time,reduced=false) {
  const p=branchPose(u,time,reduced);
  c.save();c.translate(u.x,u.y);c.scale(u.facingX<0?-1:1,1);
  paintBranch(c,u,p);c.restore();return p;
}
