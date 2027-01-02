import { paintBranch, artReady } from './branch-art.js?v=70';
import { branchPose, releasedArrow } from './branch-pose.js?v=70';

// A live skeleton never enters NightArt's immutable sprite/material cache.
// Reuse the same pose, alpha and hand marks for the shadow, body and projectiles.
const W=264, H=216, top=144, box=[-W/2,-top,W,H];
function surface() {
  const c=document.createElement('canvas');
  c.width=W*2;c.height=H*2;
  const g=c.getContext('2d');g.setTransform(2,0,0,2,W,2*top);return g;
}
function tint(c,color,alpha=1) {
  c.globalCompositeOperation='source-atop'; c.globalAlpha=alpha;
  c.fillStyle=color;c.fillRect(...box);
}
function light(c,u,night,dir) {
  c.save();
  if(night.active && u.receiveLight!==false) {
    const {first,second,a,b}=night.sample(u);
    if(night.night){
      const g=c.createLinearGradient(0,-94,0,0);
      g.addColorStop(0,'#24305839');g.addColorStop(.38,'#18295557');g.addColorStop(1,'#080e31ba');
      tint(c,g,1-Math.min(.8,.68*a+.35*b));
    }
    for(const [lamp,amount] of [[first,a],[second,b]]) {
      if(!lamp||amount<.015) continue;
      const s=lamp.diffuse?-1:Math.sign(lamp.x-u.x)*dir||1;
      const g=c.createLinearGradient(-s*25,-44,s*29,-65);
      g.addColorStop(0,lamp.color+'00');g.addColorStop(.56,lamp.color+'3d');g.addColorStop(1,lamp.color+'ae');
      tint(c,g,Math.min(1,amount));
    }
  }
  if (u.hurtFlash>0 && !(u.reactionGrace>.26))tint(c,'#fff4d9',.61);
  c.restore();
}

export class FieldFigures {
  pool=[];
  frame=new Map();
  begin(lit,time,reduced) {
    this.frame.clear();this.lit=lit;this.time=time;this.reduced=reduced;
  }
  get(u) {
    if(!u.fieldLook||!artReady())return null;
    if(this.frame.has(u.id))return this.frame.get(u.id);
    const slot=this.pool[this.frame.size]??={color:surface()};
    const c=slot.color,dir=u.facingX<0?-1:1;
    const p=branchPose(u,this.time,this.reduced);
    c.clearRect(...box); paintBranch(c,u,p);
    light(c,u,this.lit,dir);
    const f={u,p,slot,dir};
    this.frame.set(u.id,f);return f;
  }
  mask(f,color) {
    const m=f.slot.mask??=surface();
    m.save();m.clearRect(...box);m.drawImage(f.slot.color.canvas,...box);
    m.globalCompositeOperation='source-in';m.fillStyle=color;m.fillRect(...box);m.restore();
    return m.canvas;
  }
  cast(ctx,f) {
    const mask=this.mask(f,'#020921');
    this.lit.cast(ctx,f.u,mask,W,H,H-top,null,mask);
  }
  trace(ctx,f) {
    ctx.drawImage(this.mask(f,'#71dffe'),...box);
  }
  draw(ctx,{p,u,slot,dir}) {
    ctx.save();ctx.translate(u.x,u.y);ctx.scale(dir,1);
    if((p.look.branch==='trap'||p.look.branch==='bind')&&!p.look.preview&&!this.reduced && !p.hit && p.drive>.03){
      const trap=p.look.branch==='trap';
      const echo=slot.echo??=surface();
      echo.clearRect(...box);echo.save();
      if(trap) {
        // A second slash leads the hand; a decoy faces away and remains at rest.
        const copy={...u,ninjaMeleeAnim:.078,actionAnim:0,attackMotion:null,swingAnim:0};
        paintBranch(echo,copy,branchPose(copy,this.time));
      }else{
        const copy={...u,ninjaMeleeAnim:0,actionAnim:0,attackMotion:null,swingAnim:0};
        paintBranch(echo,copy,branchPose(copy,this.time));
      }
      tint(echo,trap?'#da4834':'#a688da',trap?.51:.82);echo.restore();
      ctx.save();ctx.globalAlpha*=p.drive*(trap?.48:.35);
      ctx.translate(trap?20+p.drive*17:-24-p.drive*12,-6);
      if(!trap)ctx.scale(-1,1);
      ctx.drawImage(echo.canvas,...box);ctx.restore();
    }
    ctx.drawImage(slot.color.canvas,...box);ctx.restore();
  }
  arrow(pr) {
    const l=pr.bowLaunch;
    const f=this.frame.get(l.actorId);
    return f?.p.bow && l.dir===f.dir && l.life-pr.life<.18 ? releasedArrow(pr,f.p,f.u):null;
  }
}
