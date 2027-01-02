/** Presentation and aim conventions for the fictional playable shinobi. */
import { SHINOBI_ART } from './shinobi-art.js?v=1';

export const PLAYER_SHINOBI_ART = SHINOBI_ART.shinobi;

export function ninjaThrowHand(x, y, dir, painted = true) {
  const point = painted ? PLAYER_SHINOBI_ART.throw.handDraw[1] : PLAYER_SHINOBI_ART.restHandDraw;
  return {x:x+point[0]*(dir<0?-1:1), y:y+point[1]};
}

export function ninjaThrowVisual(pr, painted = true, carrier = null) {
  const b=pr.ninjaLaunch;
  const follow=carrier?.releasePose && carrier.facingX === b.dir ? carrier : b;
  const hand=ninjaThrowHand(follow.x,follow.y,b.dir,painted);
  const age=Math.max(0,b.life-pr.life);
  const t=Math.min(1,Math.max(0,(age-.05)/.13));
  const k=t*t*(3-2*t);
  return {x:hand.x+(pr.x-hand.x)*k,y:hand.y+(pr.y-18-hand.y)*k};
}

export function aimVisibleFrom(x,y,target,pillars,camX,camY,halfW,halfH,range) {
  const dx=target.x-x,dy=target.y-y,ds=dx*dx+dy*dy;
  if (!target.alive || ds < 16 || ds > range*range ||
      Math.abs(target.x-camX) > halfW || Math.abs(target.y-camY) > halfH) return false;
  return ninjaLineClear(x,y,target.x,target.y,pillars);
}

export function ninjaLineClear(x,y,tx,ty,pillars) {
  const dx=tx-x,dy=ty-y,ds=dx*dx+dy*dy;
  if(ds===0)return true;
  for (const p of pillars || []) {
    const t=Math.max(0,Math.min(1,((p.x-x)*dx+(p.y-y)*dy)/ds));
    const r=(p.r||0)*.72;
    if ((x+t*dx-p.x)**2+(y+t*dy-p.y)**2<r*r) return false;
  }
  return true;
}
