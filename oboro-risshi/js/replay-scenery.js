const ROOT = './oboro-risshi/assets/scenery/';
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const STAGE = 1;

export function sceneryLayout(width, height, travelX, travelY, reduce = false) {
  // Width overhang means the far edge never opens a seam when panning.
  const px = reduce ? 0 : clamp(-travelX/220, -1, 1);
  const py = reduce ? 0 : clamp(-travelY/240, -1, 1);
  const rise = clamp(height * .21, 72, 176);
  const farX = width*.032 * px;
  const cornerW = clamp(width*.145, 38, 105);
  const cornerH = Math.min(.18*height, 1.34*cornerW);
  const nearX = width*.062 * px;
  const nearY = height*.016 * py - clamp(height*.068, 29, 56);
  return {
    far: { x:-width*.12+farX, y:-rise*.065+height*.012*py, w:width*1.24, h:rise, opacity:.76 },
    left: { x:Math.min(width*.075-cornerW,-cornerW*.49+nearX), y:height-cornerH+nearY, w:cornerW, h:cornerH, opacity:.78 },
    right: { x:Math.max(width*.925,width-cornerW*.51+nearX), y:height-cornerH+nearY, w:cornerW, h:cornerH, opacity:.76 },
  };
}

export class ReplayScenery {
  constructor(enabled) {
    this.enabled = enabled;
    this.images = null;
  }

  draw(ctx, world, width, height, dpr, reduce) {
    if (!this.enabled || !world.replayPlayback || world.stage.id !== STAGE) return;
    if (!this.images) {
      this.images = {};
      for (const [layer,file] of [['far','suzaku-far'],['left','suzaku-near-left'],['right','suzaku-near-right']]) {
        const image = new Image();
        image.decoding = 'async';
        image.onload = () => { if (image.naturalWidth && image.naturalHeight) this.images[layer] = image; };
        image.src = ROOT + file + '.webp';
      }
    }
    const {far,left,right} = sceneryLayout(width,height,world.replaySceneryDX || 0,world.replaySceneryDY || 0,reduce);
    ctx.save();
    ctx.setTransform(dpr,0,0,dpr,0,0);
    // Keep the reed fringes and tree line behind all live-depth actors and effects.
    for (const [image, p] of [[this.images.far,far],[this.images.left,left],[this.images.right,right]]) {
      if (!image) continue;
      ctx.globalAlpha = p.opacity;
      ctx.drawImage(image,p.x,p.y,p.w,p.h);
    }
    ctx.restore();
  }
}
